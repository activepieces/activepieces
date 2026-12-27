import { assertNotNullOrUndefined, isNil, spreadIfDefined } from '@activepieces/core-utils'
import { apVersionUtil, onCallService, UNKNOWN_VERSION } from '@activepieces/server-utils'
import { AgentRunSource, ExecutionType, FileCompression, FileLocation, FileType, FlowOperationType, FlowRun, FlowRunStatus, FlowStatus, SubmitPayloadsRequest, WebsocketClientEvent, WorkerToApiContract } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { Socket } from 'socket.io'
import { aiRpcHandlers } from '../../ai/ai-rpc-handlers'
import { websocketService } from '../../core/websockets.service'
import { distributedLock, distributedStore, redisConnections } from '../../database/redis-connections'
import { agentHelpers } from '../../ee/agent/agent-helpers'
import { agentRpcHandlers } from '../../ee/agent/agent-rpc-handlers'
import { chatPersonalizationService } from '../../ee/agent/personalization/chat-personalization-service'
import { eventDestinationRpcHandlers } from '../../event-destinations/event-destinations-rpc-handlers'
import { fileService, getLocationForFile } from '../../file/file.service'
import { s3Helper } from '../../file/s3-helper'
import { signedFileTransport } from '../../file/signed-file-transport'
import { flowSideEffects } from '../../flows/flow/flow-service-side-effects'
import { flowService } from '../../flows/flow/flow.service'
import { engineRunCallbackService } from '../../flows/flow-run/engine-run-callback-service'
import { flowRunService } from '../../flows/flow-run/flow-run-service'
import { flowVersionService } from '../../flows/flow-version/flow-version.service'
import { EMPTY_PREWARM_RESPONSE, preWarmWorkersService } from '../../flows/pre-warm-workers'
import { rejectedPromiseHandler } from '../../helper/promise-handler'
import { system } from '../../helper/system/system'
import { AppSystemProp } from '../../helper/system/system-props'
import { pieceMetadataService } from '../../pieces/metadata/piece-metadata-service'
import { CreditCheckSpeed, shouldBlockRunOnCredits } from '../../platform/billing-provider'
import { projectService } from '../../project/project-service'
import { dedupeService } from '../../trigger/dedupe-service'
import { triggerEventService } from '../../trigger/trigger-events/trigger-event.service'
import { triggerRunStats } from '../../trigger/trigger-run/trigger-run-stats'
import { triggerSourceService } from '../../trigger/trigger-source/trigger-source-service'
import { jobBroker } from '../job-queue/job-broker'
import { machineService } from '../machine/machine-service'
import { WorkerGroupAssignment } from '../worker-groups/worker-group-queues'
import { workerGroupRouting } from '../worker-groups/worker-group-routing'

const FLOW_BUNDLE_PUBLISH_CLAIM_TTL_SECONDS = 60

const getFlowBundlePublishClaimKey = (flowVersionId: string): string => `flow_bundle_publish_claim:${flowVersionId}`

let pagedForUnreadableAppVersion = false

function pageOnceForUnreadableAppVersion(log: FastifyBaseLogger, appVersion: string): void {
    if (pagedForUnreadableAppVersion) {
        return
    }
    pagedForUnreadableAppVersion = true
    onCallService(log, system.get(AppSystemProp.PAGE_ONCALL_WEBHOOK)).page({
        code: 'APP_VERSION_READ_FAILED',
        message: 'App could not read its release version from package.json (reported as 0.0.0); worker dispatch is gated and will NOT self-heal until the deployment is fixed (check cwd/packaging)',
        params: { appVersion },
    }).catch((pageError) => {
        log.error({ pageError }, '[workerRpc] Failed to send on-call page for unreadable app version')
    })
}

function workerVersionIsCompatible({ log, workerVersion, workerId, rpcMethod }: WorkerVersionGateParams): boolean {
    const appVersion = apVersionUtil.getCurrentRelease()
    if (apVersionUtil.versionsAreCompatible({ versionA: workerVersion, versionB: appVersion })) {
        return true
    }
    const versionUnreadable = workerVersion === UNKNOWN_VERSION || appVersion === UNKNOWN_VERSION
    const logFields = { ...spreadIfDefined('worker', isNil(workerId) ? undefined : { id: workerId }), workerVersion, appVersion }
    if (versionUnreadable) {
        log.error(logFields, `[workerRpc#${rpcMethod}] Withholding work — a release version could not be read from package.json (reported as 0.0.0); this will NOT self-heal on deploy completion, check the worker/app deployment (cwd/packaging)`)
    }
    else {
        log.warn(logFields, `[workerRpc#${rpcMethod}] Withholding work — worker version does not match app; worker will idle until upgraded`)
    }
    if (appVersion === UNKNOWN_VERSION) {
        pageOnceForUnreadableAppVersion(log, appVersion)
    }
    return false
}

export function createHandlers(log: FastifyBaseLogger, assignment: WorkerGroupAssignment | null = null, socket?: Pick<Socket, 'id' | 'connected'>): WorkerToApiContract {
    return {
        async poll(input) {
            log.info({ worker: { id: input.workerId }, workerGroup: assignment ?? undefined }, '[workerRpc#poll] Poll request received')
            await machineService(log).onConnection(input, assignment)
            if (!workerVersionIsCompatible({ log, workerVersion: input.workerProps.version, workerId: input.workerId, rpcMethod: 'poll' })) {
                return null
            }
            const pollQueueName = workerGroupRouting.resolveQueueForWorker(assignment)
            const job = await jobBroker(log).poll(pollQueueName, socket)
            if (job) {
                log.info({ worker: { id: input.workerId }, job: { id: job.jobId, type: job.jobData.jobType } }, '[workerRpc#poll] Returning job to worker')
            }
            else {
                log.debug({ worker: { id: input.workerId } }, '[workerRpc#poll] No job available, returning null')
            }
            return job
        },

        async completeJob(input) {
            log.info({ job: { id: input.jobId }, status: input.status }, '[workerRpc#completeJob] Job completed by worker')
            await jobBroker(log).completeJob(input)
        },

        async uploadRunLog(input) {
            await engineRunCallbackService(log).uploadRunLog({ projectId: input.projectId, request: input })
        },

        async submitPayloads(input) {
            if (isNil(input.reservedRunId)) {
                return startRunsForPayloads({ input, log })
            }
            return distributedLock(log).runExclusive({
                key: `runs_metadata_${input.reservedRunId}`,
                timeoutInSeconds: 30,
                fn: () => startRunsForPayloads({ input, log }),
            })
        },

        async savePayloads(input) {
            const { flowId, projectId, payloads } = input
            const savePayloads = payloads.map((payload) =>
                rejectedPromiseHandler(triggerEventService(log).saveEvent({
                    flowId,
                    payload,
                    projectId,
                }), log),
            )
            rejectedPromiseHandler(Promise.all(savePayloads), log)
            if (payloads.length > 0) {
                await triggerSourceService(log).disable({
                    flowId,
                    projectId,
                    simulate: true,
                    ignoreError: true,
                })
            }
        },

        async getFlowVersion(input) {
            const flowVersion = await flowVersionService(log).getOne(input.versionId)
            if (isNil(flowVersion)) {
                return null
            }
            const flow = await flowService(log).getOneById(flowVersion.flowId)
            if (isNil(flow)) {
                return null
            }
            return flowVersion
        },

        async getPiece(input) {
            return pieceMetadataService(log).get({
                name: input.name,
                version: input.version,
                projectId: input.projectId,
                platformId: input.platformId,
            })
        },

        async recordTriggerRun(input) {
            const redisConnection = await redisConnections.useExisting()
            await triggerRunStats(log, redisConnection).save(input)
        },

        async getPrewarmData(input) {
            if (!workerVersionIsCompatible({ log, workerVersion: input.workerVersion, rpcMethod: 'getPrewarmData' })) {
                return EMPTY_PREWARM_RESPONSE
            }
            return preWarmWorkersService(log).getPrewarmData(input)
        },

        async getPrewarmScopeFile(input) {
            const file = await fileService(log).getFile({
                fileId: input.fileId,
                type: FileType.PREWARM_SCOPE,
            })
            if (isNil(file)) {
                return null
            }
            if (signedFileTransport.isEnabled(file)) {
                assertNotNullOrUndefined(file.s3Key, 's3Key')
                const url = await s3Helper(log).getS3SignedUrl(file.s3Key, file.fileName ?? file.id)
                return { kind: 'url', url }
            }
            const { data } = await fileService(log).getDataOrThrow({
                fileId: input.fileId,
                type: FileType.PREWARM_SCOPE,
            })
            return { kind: 'inline', data }
        },

        async extendLock(input) {
            await jobBroker(log).extendLock(input)
        },

        async beginShutdown() {
            if (isNil(socket)) {
                return
            }
            log.info({ connection: { id: socket.id } }, '[workerRpc#beginShutdown] Worker is stopping; no further jobs will be dispatched')
            jobBroker(log).markWorkerShuttingDown(socket.id)
        },

        async getPieceArchive(input) {
            const { data } = await fileService(log).getDataOrThrow({
                fileId: input.archiveId,
                type: FileType.PACKAGE_ARCHIVE,
            })
            return data
        },

        async getFlowBundle(input) {
            // Two intentional lookups (not the redundant double-read): the metadata
            // read decides the transport, so S3-backed bundles never load their bytes
            // into app memory — the worker pulls them straight from S3 via a signed URL.
            const file = await fileService(log).getFile({
                fileId: input.flowVersionId,
                projectId: input.projectId,
                type: FileType.FLOW_BUNDLE,
            })
            if (isNil(file)) {
                return null
            }
            if (signedFileTransport.isEnabled(file)) {
                assertNotNullOrUndefined(file.s3Key, 's3Key')
                const url = await s3Helper(log).getS3SignedUrl(file.s3Key, file.fileName ?? file.id)
                return { kind: 'url', url }
            }
            const { data } = await fileService(log).getDataOrThrow({
                fileId: input.flowVersionId,
                projectId: input.projectId,
                type: FileType.FLOW_BUNDLE,
            })
            return { kind: 'inline', data }
        },

        async prepareFlowBundleUpload(input) {
            // Bundles are only worth persisting on S3-backed storage. On DB storage the
            // bundle would just bloat the database (and a null-data pre-save would throw),
            // so tell the worker to skip publishing and always build inline.
            if (getLocationForFile(FileType.FLOW_BUNDLE) !== FileLocation.S3) {
                return { kind: 'skip' }
            }
            // The bundle for a flowVersionId is immutable, and a burst of workers can
            // finish provisioning the same version at once. Only the first claimer
            // publishes; losing the claim is a normal outcome, not an error. Without
            // this, concurrent callers race the deterministic file PK (duplicate key
            // on the file table) and hammer the same S3 key (503 Slow Down). The
            // claim expires so a publish that died mid-upload gets retried.
            const claimed = await distributedStore.putIfAbsent(getFlowBundlePublishClaimKey(input.flowVersionId), 1, FLOW_BUNDLE_PUBLISH_CLAIM_TTL_SECONDS)
            if (!claimed) {
                return { kind: 'skip' }
            }
            // S3 without signed URLs: the worker streams the bytes back via uploadFlowBundle.
            if (!signedFileTransport.shouldRedirectForType(FileType.FLOW_BUNDLE)) {
                return { kind: 'inline' }
            }
            // Signed-PUT path: persist the row (data null) so the s3Key exists, then
            // hand back a signed PUT URL for a direct-to-S3 upload.
            const file = await fileService(log).save({
                fileId: input.flowVersionId,
                projectId: input.projectId,
                platformId: input.platformId,
                type: FileType.FLOW_BUNDLE,
                data: null,
                size: input.size,
                compression: FileCompression.NONE,
            })
            assertNotNullOrUndefined(file.s3Key, 's3Key')
            const url = await s3Helper(log).putS3SignedUrl({
                s3Key: file.s3Key,
                contentLength: input.size,
            })
            return { kind: 'url', url }
        },

        async uploadFlowBundle(input) {
            await fileService(log).save({
                fileId: input.flowVersionId,
                projectId: input.projectId,
                platformId: input.platformId,
                type: FileType.FLOW_BUNDLE,
                data: input.data,
                size: input.data.length,
                compression: FileCompression.NONE,
            })
        },

        async disableFlow(input) {
            const { flowId, projectId } = input
            const flow = await flowService(log).getOneOrThrow({ id: flowId, projectId })
            if (flow.status === FlowStatus.DISABLED) {
                return
            }
            const platformId = await projectService(log).getPlatformId(projectId)
            const disabledFlow = await flowService(log).update({
                id: flowId,
                userId: null,
                projectId,
                platformId,
                emitEvents: false,
                operation: {
                    type: FlowOperationType.CHANGE_STATUS,
                    request: { status: FlowStatus.DISABLED },
                },
            })
            flowSideEffects(log).onDisabledByWorker({ flow: disabledFlow, projectId, platformId })
            log.info({ flow: { id: flowId }, project: { id: projectId } }, '[workerRpc#disableFlow] Flow disabled by worker request')
        },

        async sendAgentEvent(input) {
            const { userId, conversationId, runId, event } = input
            websocketService.to(userId).emit(WebsocketClientEvent.CHAT_MESSAGE_CHUNK, {
                conversationId,
                runId,
                ...event,
            })
        },

        async getAgentConfig(input) {
            const config = await agentRpcHandlers(agentRpcLog(log, input)).getAgentConfig(input)
            const { conversationId, runId, source } = input
            const flowStepReplyUndeliverable = socket?.connected === false && source === AgentRunSource.FLOW_STEP && !isNil(runId)
            if (flowStepReplyUndeliverable) {
                log.warn({ conversation: { id: conversationId }, run: { id: runId } }, '[workerRpc#getAgentConfig] Worker disconnected before the config reply, handing the lock to the redelivered copy')
                await agentHelpers.handLockToRedelivery({ conversationId, runId })
            }
            return config
        },

        async saveAgentMessages(input) {
            return agentRpcHandlers(agentRpcLog(log, input)).saveAgentMessages(input)
        },
        async beginAgentTask(input) {
            return agentRpcHandlers(agentRpcLog(log, input)).beginAgentTask(input)
        },
        async finishAgentTask(input) {
            return agentRpcHandlers(agentRpcLog(log, input)).finishAgentTask(input)
        },

        async saveAgentFile(input) {
            return agentRpcHandlers(agentRpcLog(log, input)).saveAgentFile(input)
        },

        async readAgentFile(input) {
            return agentRpcHandlers(agentRpcLog(log, input)).readAgentFile(input)
        },

        async updateAgentProgress(input) {
            return agentRpcHandlers(agentRpcLog(log, input)).updateAgentProgress(input)
        },

        async heartbeatAgentConversation(input) {
            return agentRpcHandlers(agentRpcLog(log, input)).heartbeatAgentConversation(input)
        },
        async getOrCreateBrowserSession(input) {
            return agentRpcHandlers(agentRpcLog(log, input)).getOrCreateBrowserSession(input)
        },
        async getBrowserSessionStatus(input) {
            return agentRpcHandlers(agentRpcLog(log, input)).getBrowserSessionStatus(input)
        },
        async touchBrowserSession(input) {
            return agentRpcHandlers(agentRpcLog(log, input)).touchBrowserSession(input)
        },
        async closeBrowserSession(input) {
            return agentRpcHandlers(agentRpcLog(log, input)).closeBrowserSession(input)
        },
        async agentCreditsLeft(input) {
            return agentRpcHandlers(agentRpcLog(log, input)).agentCreditsLeft(input)
        },

        async updateProjectContext(input) {
            return agentRpcHandlers(agentRpcLog(log, input)).updateProjectContext(input)
        },

        async executeAgentTool(input) {
            const runId = typeof input.toolInput.runId === 'string' ? input.toolInput.runId : undefined
            const conversationId = input.conversationId ?? (typeof input.toolInput.conversationId === 'string' ? input.toolInput.conversationId : undefined)
            return agentRpcHandlers(agentRpcLog(log, { conversationId, runId, platformId: input.platformId, userId: input.userId })).executeAgentTool(input)
        },

        async executePieceTool(input) {
            return agentRpcHandlers(agentRpcLog(log, { conversationId: input.conversationId })).executePieceTool(input)
        },

        async executeKnowledgeBaseTool(input) {
            return agentRpcHandlers(agentRpcLog(log, { conversationId: input.conversationId })).executeKnowledgeBaseTool(input)
        },

        async executeFlowTool(input) {
            return agentRpcHandlers(agentRpcLog(log, { conversationId: input.conversationId })).executeFlowTool(input)
        },

        async updateFlowStepProgress(input) {
            return agentRpcHandlers(agentRpcLog(log, { conversationId: input.conversationId })).updateFlowStepProgress(input)
        },

        async resolveAiProvider(input) {
            return aiRpcHandlers(log).resolveAiProvider(input)
        },
        async resolveAiModelCandidates(input) {
            return aiRpcHandlers(log).resolveAiModelCandidates(input)
        },
        async reportAiKeyOutcome(input) {
            return aiRpcHandlers(log).reportAiKeyOutcome(input)
        },
        async resolveEventDestinationHeaders(input) {
            return eventDestinationRpcHandlers(log).resolveEventDestinationHeaders(input)
        },
        async saveFlowStepFile(input) {
            return aiRpcHandlers(log).saveFlowStepFile(input)
        },
        async readFlowStepFile(input) {
            return aiRpcHandlers(log).readFlowStepFile(input)
        },
        async reportAiUsage(input) {
            return aiRpcHandlers(log).reportAiUsage(input)
        },
        async resumeAiStep(input) {
            return aiRpcHandlers(log).resumeAiStep(input)
        },
        async resumeFlowStep(input) {
            return agentRpcHandlers(agentRpcLog(log, { conversationId: input.conversationId })).resumeFlowStep(input)
        },

        async sendAgentEmail(input) {
            return agentRpcHandlers(agentRpcLog(log, { conversationId: input.conversationId, platformId: input.platformId, userId: input.userId })).sendAgentEmail(input)
        },

        async getPersonalizationConfig(input) {
            return chatPersonalizationService(log).getConfigForWorker(input)
        },

        async getPersonalizationPrefillConfig(input) {
            return chatPersonalizationService(log).getPrefillConfigForWorker(input)
        },

        async savePersonalizationResult(input) {
            return chatPersonalizationService(log).saveResult(input)
        },

        async savePersonalizationPrefill(input) {
            return chatPersonalizationService(log).savePrefill(input)
        },

        async sendPersonalizationProgress(input) {
            return chatPersonalizationService(log).sendProgress(input)
        },
    }
}

async function startRunsForPayloads({ input, log }: StartRunsForPayloadsParams): Promise<FlowRun[]> {
    const { flowVersionId, projectId, payloads, httpRequestId, streamStepProgress, environment, parentRunId, failParentOnFailure, reservedRunId } = input

    const flowVersion = await flowVersionService(log).getOne(flowVersionId)
    if (!flowVersion) {
        return []
    }

    const platformId = await projectService(log).getPlatformId(projectId)
    const filterPayloads = await dedupeService.filterUniquePayloads(flowVersionId, payloads)
    const reservedRunStatus = isNil(reservedRunId) ? null : await flowRunService(log).getLatestStatus({ id: reservedRunId, projectId })
    const reservedRunAlreadyStarted = !isNil(reservedRunStatus) && reservedRunStatus !== FlowRunStatus.QUEUED
    const payloadsToStart = reservedRunAlreadyStarted ? filterPayloads.slice(1) : filterPayloads
    const firstRunId = reservedRunAlreadyStarted ? undefined : reservedRunId

    const creditsExhausted = await shouldBlockRunOnCredits({
        platformId,
        environment,
        creditCheckSpeed: CreditCheckSpeed.BACKGROUND,
        log: log.child({ rpc: 'submitPayloads', flowVersion: { id: flowVersionId } }),
    })

    const flowRuns = await Promise.all(
        payloadsToStart.map((payload, index) =>
            creditsExhausted
                ? flowRunService(log).createQuotaExceededRun({
                    id: index === 0 ? firstRunId : undefined,
                    flowVersion,
                    payload,
                    projectId,
                    environment,
                    parentRunId,
                    failParentOnFailure,
                    shouldExecuteTriggerOnRetry: false,
                })
                : flowRunService(log).start({
                    id: index === 0 ? firstRunId : undefined,
                    flowId: flowVersion.flowId,
                    environment,
                    flowVersionId,
                    payload,
                    projectId,
                    platformId,
                    httpRequestId,
                    workerHandlerId: undefined,
                    executionType: ExecutionType.BEGIN,
                    streamStepProgress,
                    executeTrigger: false,
                    parentRunId,
                    failParentOnFailure,
                }),
        ),
    )
    return flowRuns
}

// Binds conversation/run/platform/user to the per-call logger so every chat RPC
// log line correlates with the worker turn and the analyze-logs timeline.
function agentRpcLog(log: FastifyBaseLogger, ids: { conversationId?: string, runId?: string, platformId?: string, userId?: string }): FastifyBaseLogger {
    return log.child({
        ...spreadIfDefined('conversation', isNil(ids.conversationId) ? undefined : { id: ids.conversationId }),
        ...spreadIfDefined('run', isNil(ids.runId) ? undefined : { id: ids.runId }),
        ...spreadIfDefined('platform', isNil(ids.platformId) ? undefined : { id: ids.platformId }),
        ...spreadIfDefined('user', isNil(ids.userId) ? undefined : { id: ids.userId }),
    })
}

type WorkerVersionGateParams = {
    log: FastifyBaseLogger
    workerVersion: string | undefined
    workerId?: string
    rpcMethod: string
}

type StartRunsForPayloadsParams = {
    input: SubmitPayloadsRequest
    log: FastifyBaseLogger
}
