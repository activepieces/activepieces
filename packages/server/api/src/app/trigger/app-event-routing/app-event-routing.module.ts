import { EventPayload } from '@activepieces/core-piece-types'
import { ActivepiecesError, apId, assertNotNullOrUndefined, ErrorCode, isNil } from '@activepieces/core-utils'
import { facebookLeads } from '@activepieces/piece-facebook-leads'
import { intercom } from '@activepieces/piece-intercom'
import { microsoftTeamsBot } from '@activepieces/piece-microsoft-teams-bot'
import { slack } from '@activepieces/piece-slack'
import { square } from '@activepieces/piece-square'
import { Piece, PieceAuthProperty } from '@activepieces/pieces-framework'
import { FlowStatus, LATEST_JOB_DATA_SCHEMA_VERSION, RunEnvironment, WorkerJobType } from '@activepieces/shared'
import { FastifyBaseLogger, FastifyRequest } from 'fastify'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { securityAccess } from '../../core/security/authorization/fastify-security'
import { distributedLock, distributedStore } from '../../database/redis-connections'
import { flowService } from '../../flows/flow/flow.service'
import { domainHelper } from '../../helper/domain-helper'
import { rejectedPromiseHandler } from '../../helper/promise-handler'
import { projectService } from '../../project/project-service'
import { WebhookFlowVersionToRun, webhookService } from '../../webhooks/webhook.service'
import { jobQueue, JobType } from '../../workers/job-queue/job-queue'
import { payloadOffloader } from '../../workers/payload-offloader'
import { triggerSourceService } from '../trigger-source/trigger-source-service'
import { appEventRoutingService } from './app-event-routing.service'

const appWebhooks: Record<string, Piece<PieceAuthProperty | PieceAuthProperty[] | undefined>> = {
    slack,
    square,
    'facebook-leads': facebookLeads,
    intercom,
    'microsoft-teams-bot': microsoftTeamsBot,
}
const pieceNames: Record<string, string> = {
    slack: '@activepieces/piece-slack',
    square: '@activepieces/piece-square',
    'facebook-leads': '@activepieces/piece-facebook-leads',
    intercom: '@activepieces/piece-intercom',
    'microsoft-teams-bot': '@activepieces/piece-microsoft-teams-bot',
}

export const appEventRoutingModule: FastifyPluginAsyncZod = async (app) => {
    await app.register(appEventRoutingController, { prefix: '/v1/app-events' })
}

export const appEventRoutingController: FastifyPluginAsyncZod = async (
    fastify,
) => {
    fastify.all(
        '/:pieceUrl',
        {
            config: {
                rawBody: true,
                security: securityAccess.public(),
            },
        },
        async (
            request: FastifyRequest<{
                Body: unknown
                Params: {
                    pieceUrl: string
                }
            }>,
            requestReply,
        ) => {
            const pieceUrl = request.params.pieceUrl
            const payload = {
                headers: request.headers as Record<string, string>,
                body: request.body,
                rawBody: request.rawBody,
                method: request.method,
                queryParams: request.query as Record<string, string>,
            }
            const piece = appWebhooks[pieceUrl]
            if (isNil(piece)) {
                throw new ActivepiecesError({
                    code: ErrorCode.ENTITY_NOT_FOUND,
                    params: {
                        entityType: 'piece',
                        entityId: pieceUrl,
                        message: 'Piece is not found in app event routing',
                    },
                })
            }
            const appName = pieceNames[pieceUrl]
            assertNotNullOrUndefined(piece.events, 'Event is possible in this piece')
            const { reply, event, identifierValue } = piece.events.parseAndReply({
                payload,
                server: {
                    publicUrl: await domainHelper.getPublicUrl({ path: '' }),
                },
            })
            if (!isNil(reply)) {
                request.log.info(
                    {
                        reply,
                        piece: pieceUrl,
                    },
                    '[AppEventRoutingController#event] reply',
                )
                return requestReply
                    .status(StatusCodes.OK)
                    .headers(reply?.headers ?? {})
                    .send(reply?.body ?? {})
            }
            request.log.info(
                {
                    event,
                    identifierValue,
                },
                '[AppEventRoutingController#event] event',
            )
            if (isNil(event) || isNil(identifierValue)) {
                return requestReply.status(StatusCodes.BAD_REQUEST).send({})
            }
            const listeners = await appEventRoutingService.listListeners({
                appName,
                event,
                identifierValue,
            })
            const eventId = providerEventId({ body: request.body })
            const eventsQueue = listeners.map(async (listener) => {
                if (isNil(eventId)) {
                    return queueRun({ listener, payload, log: request.log })
                }
                const queuedKey = `app-event-queued:${pieceUrl}:${listener.flowId}:${eventId}`
                return distributedLock(request.log).runExclusive({
                    key: `${queuedKey}:lock`,
                    timeoutInSeconds: REDELIVERY_LOCK_TIMEOUT_SECONDS,
                    fn: async () => {
                        if (!isNil(await distributedStore.get(queuedKey))) {
                            request.log.info({ flow: { id: listener.flowId }, appEvent: { id: eventId } }, '[AppEventRoutingController#event] skipped a redelivered event')
                            return
                        }
                        await queueRun({ listener, payload, jobId: `app-event-${pieceUrl}-${listener.flowId}-${eventId}`, log: request.log })
                        await distributedStore.put(queuedKey, true, REDELIVERY_WINDOW_SECONDS)
                    },
                })
            })
            rejectedPromiseHandler(Promise.all(eventsQueue), request.log)
            return requestReply.status(StatusCodes.OK).send({})
        },
    )
}

async function queueRun({ listener, payload, jobId, log }: QueueRunParams): Promise<void> {
    const requestId = apId()
    const flow = await flowService(log).getOne({ id: listener.flowId, projectId: listener.projectId })
    if (isNil(flow)) {
        return
    }
    const isSimulating = await triggerSourceService(log).existsByFlowId({
        flowId: listener.flowId,
        simulate: true,
    })
    const flowVersionIdToRun = await webhookService.getFlowVersionIdToRun(
        isSimulating ? WebhookFlowVersionToRun.LATEST : WebhookFlowVersionToRun.LOCKED_FALL_BACK_TO_LATEST,
        flow,
    )
    const platformId = await projectService(log).getPlatformId(listener.projectId)
    const jobPayload = await payloadOffloader.offloadPayload(log, payload, listener.projectId, platformId)
    await jobQueue(log).add({
        id: jobId ?? requestId,
        type: JobType.ONE_TIME,
        data: {
            platformId,
            projectId: listener.projectId,
            schemaVersion: LATEST_JOB_DATA_SCHEMA_VERSION,
            requestId,
            payload: jobPayload,
            flowId: listener.flowId,
            jobType: WorkerJobType.EXECUTE_WEBHOOK,
            runEnvironment: isSimulating ? RunEnvironment.TESTING : RunEnvironment.PRODUCTION,
            saveSampleData: isSimulating,
            flowVersionIdToRun,
            execute: flow.status === FlowStatus.ENABLED,
        },
    })
}

function providerEventId({ body }: { body: unknown }): string | null {
    if (typeof body !== 'object' || body === null || !('event_id' in body) || typeof body.event_id !== 'string') {
        return null
    }
    return body.event_id
}

const REDELIVERY_WINDOW_SECONDS = 60 * 60
const REDELIVERY_LOCK_TIMEOUT_SECONDS = 30

type QueueRunParams = {
    listener: { flowId: string, projectId: string }
    payload: EventPayload
    jobId?: string
    log: FastifyBaseLogger
}
