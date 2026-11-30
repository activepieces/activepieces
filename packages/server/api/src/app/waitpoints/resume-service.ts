import { apId, FlowRunId, isNil, tryCatch } from '@activepieces/core-utils'
import { EngineHttpResponse, ExecutionType, FlowRun, FlowRunStatus, isFlowRunStateTerminal, PauseType, ResumeReason } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { distributedLock, distributedStore } from '../database/redis-connections'
import { addToQueue, findFlowRunOrThrow, flowRunService } from '../flows/flow-run/flow-run-service'
import { flowRunSideEffects } from '../flows/flow-run/flow-run-side-effects'
import { streamStepProgressUtils } from '../flows/flow-run/stream-step-progress'
import { platformSettings } from '../platform/platform-settings'
import { projectService } from '../project/project-service'
import { engineResponseWatcher } from '../workers/engine-response-watcher'
import { redisMetadataKey, RunsMetadataUpsertData } from '../workers/job'
import { waitpointService } from './waitpoint-service'
import { Waitpoint, WaitpointResumePayload, WaitpointStatus } from './waitpoint-types'

export const resumeService = (log: FastifyBaseLogger) => ({
    async resumeFromWaitpoint({ flowRunId, waitpointId, resumePayload, workerHandlerId, httpRequestId }: ResumeFromWaitpointParams): Promise<ResumeFromWaitpointResult> {
        const flowRun = await findFlowRunOrThrow(flowRunId)
        const addressed = await addressedWaitpointIsBarrier({ flowRunId, waitpointId, projectId: flowRun.projectId, log })
        const refuse = addressed === 'no-such-waitpoint'
            ? await waitpointService(log).hasBarrier({ flowRunId, projectId: flowRun.projectId })
            : addressed
        if (refuse) {
            log.warn({ flowRun: { id: flowRunId }, waitpoint: { id: waitpointId } }, '[resumeService#resumeFromWaitpoint] Refused an external resume of a barrier; only the barrier predicate and its deadline may release it')
            return { flowRun, stale: true }
        }
        return this.resumeTrusted({ flowRunId, waitpointId, resumePayload, workerHandlerId, httpRequestId })
    },

    async resumeTrusted({ flowRunId, waitpointId, resumePayload, workerHandlerId, httpRequestId }: ResumeFromWaitpointParams): Promise<ResumeFromWaitpointResult> {
        return distributedLock(log).runExclusive({
            key: `runs_metadata_${flowRunId}`,
            timeoutInSeconds: 30,
            fn: () => this.resumeTrustedWithoutLock({ flowRunId, waitpointId, resumePayload, workerHandlerId, httpRequestId }),
        })
    },

    async resumeTrustedWithoutLock({ flowRunId, waitpointId, resumePayload, workerHandlerId, httpRequestId }: ResumeFromWaitpointParams): Promise<ResumeFromWaitpointResult> {
        const flowRun = await findFlowRunOrThrow(flowRunId)
        if (await hasPendingTerminalStatus({ flowRunId, projectId: flowRun.projectId })) {
            log.warn({ flowRun: { id: flowRunId } }, '[resumeService#resumeTrustedWithoutLock] Refused a resume of a run whose terminal status is already queued')
            return { flowRun, stale: true }
        }
        const processed = await waitpointService(log).handleResumeSignal({
            flowRunId,
            waitpointId,
            flowRunStatus: flowRun.status,
            projectId: flowRun.projectId,
            resumePayload: resumePayload ?? null,
            workerHandlerId,
            onReady: async (waitpoint) => {
                await recordWaitpointConsumed({ waitpointId, log })
                await enqueueResume({
                    flowRun,
                    waitpoint,
                    resumePayload,
                    workerHandlerId,
                    httpRequestId,
                }, log)
            },
        })

        if (processed) {
            const currentFlowRun = await findFlowRunOrThrow(flowRunId)
            if (currentFlowRun.status === FlowRunStatus.PAUSED) {
                const addressedWaitpoint = await waitpointService(log).findByIdAndFlowRunId({ waitpointId, flowRunId, projectId: currentFlowRun.projectId })
                if (!isNil(addressedWaitpoint) && addressedWaitpoint.status === WaitpointStatus.COMPLETED) {
                    log.info({ flowRun: { id: flowRunId } }, '[resumeService#resumeTrustedWithoutLock] Race detected: metadata worker wrote PAUSED after callback completed waitpoint; consuming waitpoint and enqueuing resume')
                    await waitpointService(log).consume({ waitpoint: addressedWaitpoint })
                    await enqueueResume({
                        flowRun: currentFlowRun,
                        waitpoint: addressedWaitpoint,
                        resumePayload: resumePayload ?? null,
                        workerHandlerId,
                        httpRequestId,
                    }, log)
                    await recordWaitpointConsumed({ waitpointId: addressedWaitpoint.id, log })
                }
            }
        }

        return { flowRun, stale: !processed }
    },

    async waitpointWasConsumed({ waitpointId, flowRunId }: WaitpointWasConsumedParams): Promise<boolean> {
        const { data: flowRun } = await tryCatch(() => findFlowRunOrThrow(flowRunId))
        if (!isNil(flowRun)) {
            const waitpoint = await waitpointService(log).findByIdAndFlowRunId({ waitpointId, flowRunId, projectId: flowRun.projectId })
            if (!isNil(waitpoint)) {
                return waitpoint.status === WaitpointStatus.COMPLETED
            }
        }
        const { data, error } = await tryCatch(() => distributedStore.get<boolean>(waitpointConsumedKey(waitpointId)))
        if (error) {
            log.error({ waitpoint: { id: waitpointId }, error: String(error) }, '[resumeService#waitpointWasConsumed] Could not read the consumption marker, assuming the response was delivered')
            return true
        }
        return data === true
    },

    async legacyResume({ flowRunId, resumePayload, workerHandlerId }: LegacyResumeParams): Promise<ResumeFromWaitpointResult> {
        return distributedLock(log).runExclusive({
            key: `runs_metadata_${flowRunId}`,
            timeoutInSeconds: 30,
            fn: async () => {
                const flowRun = await findFlowRunOrThrow(flowRunId)
                if (flowRun.status !== FlowRunStatus.PAUSED) {
                    return { flowRun, stale: true }
                }
                if (await hasPendingTerminalStatus({ flowRunId, projectId: flowRun.projectId })) {
                    log.warn({ flowRun: { id: flowRunId } }, '[resumeService#legacyResume] Refused a resume of a run whose terminal status is already queued')
                    return { flowRun, stale: true }
                }
                if (await waitpointService(log).hasBarrier({ flowRunId, projectId: flowRun.projectId })) {
                    log.warn({ flowRun: { id: flowRunId } }, '[resumeService#legacyResume] Refused an external resume of a barrier; only the barrier predicate and its deadline may release it')
                    return { flowRun, stale: true }
                }
                await enqueueResume({ flowRun, resumePayload, workerHandlerId }, log)
                return { flowRun, stale: false }
            },
        })
    },

    async handleSyncResumeFlow({ runId, waitpointId, payload, correlationId }: HandleSyncResumeFlowParams): Promise<EngineHttpResponse> {
        const flowRun = await flowRunService(log).getOnePopulatedOrThrow({
            id: runId,
            projectId: undefined,
        })

        if (isFlowRunStateTerminal({ status: flowRun.status, ignoreInternalError: false })) {
            return {
                status: StatusCodes.CONFLICT,
                body: { message: 'Flow run is not paused', flowRunStatus: flowRun.status },
                headers: {},
            }
        }

        const syncServerId = engineResponseWatcher(log).getServerId()
        const { stale } = await this.resumeFromWaitpoint({
            flowRunId: runId,
            waitpointId,
            resumePayload: payload,
            workerHandlerId: syncServerId,
            httpRequestId: correlationId,
        })

        if (stale) {
            return {
                status: StatusCodes.GONE,
                body: { message: 'This link has expired. The action may have already been processed.' },
                headers: {},
            }
        }

        return engineResponseWatcher(log).oneTimeListener<EngineHttpResponse>(correlationId, true, platformSettings.getNumberOrThrow('webhookTimeoutSeconds') * 1000, {
            status: StatusCodes.NO_CONTENT,
            body: {},
            headers: {},
        })
    },

    async legacySyncResume({ runId, payload, correlationId }: LegacySyncResumeParams): Promise<EngineHttpResponse> {
        const refusal = await distributedLock(log).runExclusive({
            key: `runs_metadata_${runId}`,
            timeoutInSeconds: 30,
            fn: async (): Promise<EngineHttpResponse | null> => {
                const flowRun = await findFlowRunOrThrow(runId)
                if (flowRun.status !== FlowRunStatus.PAUSED) {
                    return {
                        status: StatusCodes.CONFLICT,
                        body: { message: 'Flow run is not paused', flowRunStatus: flowRun.status },
                        headers: {},
                    }
                }
                if (await hasPendingTerminalStatus({ flowRunId: runId, projectId: flowRun.projectId })) {
                    log.warn({ flowRun: { id: runId } }, '[resumeService#legacySyncResume] Refused a resume of a run whose terminal status is already queued')
                    return {
                        status: StatusCodes.GONE,
                        body: { message: 'This link has expired. The action may have already been processed.' },
                        headers: {},
                    }
                }
                if (await waitpointService(log).hasBarrier({ flowRunId: runId, projectId: flowRun.projectId })) {
                    log.warn({ flowRun: { id: runId } }, '[resumeService#legacySyncResume] Refused an external resume of a barrier; only the barrier predicate and its deadline may release it')
                    return {
                        status: StatusCodes.GONE,
                        body: { message: 'This link has expired. The action may have already been processed.' },
                        headers: {},
                    }
                }
                const syncServerId = engineResponseWatcher(log).getServerId()
                await enqueueResume({ flowRun, resumePayload: payload, workerHandlerId: syncServerId, httpRequestId: correlationId }, log)
                return null
            },
        })
        if (!isNil(refusal)) {
            return refusal
        }
        return engineResponseWatcher(log).oneTimeListener<EngineHttpResponse>(correlationId, true, platformSettings.getNumberOrThrow('webhookTimeoutSeconds') * 1000, {
            status: StatusCodes.NO_CONTENT,
            body: {},
            headers: {},
        })
    },
})

async function hasPendingTerminalStatus({ flowRunId, projectId }: HasPendingTerminalStatusParams): Promise<boolean> {
    const pending = await distributedStore.hgetJson<RunsMetadataUpsertData>(redisMetadataKey({ projectId, runId: flowRunId }))
    if (isNil(pending) || isNil(pending.status)) {
        return false
    }
    return isFlowRunStateTerminal({ status: pending.status, ignoreInternalError: false })
}

async function addressedWaitpointIsBarrier({ flowRunId, waitpointId, projectId, log }: AddressedWaitpointIsBarrierParams): Promise<AddressedWaitpointVerdict> {
    const waitpoint = await waitpointService(log).findByIdAndFlowRunId({ waitpointId, flowRunId, projectId })
    if (isNil(waitpoint)) {
        return 'no-such-waitpoint'
    }
    return waitpoint.type === PauseType.BARRIER
}

async function recordWaitpointConsumed({ waitpointId, log }: RecordWaitpointConsumedParams): Promise<void> {
    const { error } = await tryCatch(() => distributedStore.put(waitpointConsumedKey(waitpointId), true, WAITPOINT_CONSUMED_TTL_SECONDS))
    if (isNil(error)) {
        return
    }
    log.error({ waitpoint: { id: waitpointId }, error: String(error) }, '[resumeService#recordWaitpointConsumed] Could not record the consumption marker, rolling the resume back so the caller can retry')
    throw error
}

async function enqueueResume(params: EnqueueResumeParams, log: FastifyBaseLogger): Promise<void> {
    const { flowRun, waitpoint, resumePayload, workerHandlerId, httpRequestId } = params
    const platformId = await projectService(log).getPlatformId(flowRun.projectId)
    // Namespace the BullMQ job with waitpoint id so it cannot be deduplicated
    // against the still-active BEGIN job or a consecutive resume for a different waitpoint
    const waitpointId = waitpoint?.id ?? 'legacy'
    await addToQueue({
        payload: resumePayload,
        flowRun,
        platformId,
        workerHandlerId: workerHandlerId ?? waitpoint?.workerHandlerId ?? undefined,
        httpRequestId: httpRequestId ?? waitpoint?.httpRequestId ?? apId(),
        streamStepProgress: await streamStepProgressUtils.forResume({ flowRun, log }),
        executionType: ExecutionType.RESUME,
        resumeReason: ResumeReason.WAITPOINT,
        jobId: `${flowRun.id}-resume-${waitpointId}`,
    }, log)
    await flowRunSideEffects(log).onResume({ flowRun, platformId })
}

const WAITPOINT_CONSUMED_TTL_SECONDS = 3600
const waitpointConsumedKey = (waitpointId: string): string => `waitpoint_consumed:${waitpointId}`

type WaitpointWasConsumedParams = {
    waitpointId: string
    flowRunId: string
}

type RecordWaitpointConsumedParams = {
    waitpointId: string
    log: FastifyBaseLogger
}

type SyncResumePayload = {
    body?: unknown
    headers?: Record<string, string>
    queryParams?: Record<string, string>
}

type HandleSyncResumeFlowParams = {
    runId: string
    waitpointId: string
    payload: SyncResumePayload
    correlationId: string
}

type LegacySyncResumeParams = {
    runId: string
    payload: SyncResumePayload
    correlationId: string
}

type ResumeFromWaitpointParams = {
    flowRunId: FlowRunId
    waitpointId: string
    resumePayload: WaitpointResumePayload
    workerHandlerId?: string
    httpRequestId?: string
}

type HasPendingTerminalStatusParams = {
    flowRunId: FlowRunId
    projectId: string
}

type AddressedWaitpointVerdict = boolean | 'no-such-waitpoint'

type AddressedWaitpointIsBarrierParams = {
    flowRunId: FlowRunId
    waitpointId: string
    projectId: string
    log: FastifyBaseLogger
}

type LegacyResumeParams = {
    flowRunId: FlowRunId
    resumePayload: WaitpointResumePayload
    workerHandlerId?: string
}

type ResumeFromWaitpointResult = {
    flowRun: FlowRun
    stale: boolean
}

type EnqueueResumeParams = {
    flowRun: FlowRun
    waitpoint?: Waitpoint
    resumePayload: WaitpointResumePayload
    workerHandlerId?: string
    httpRequestId?: string
}
