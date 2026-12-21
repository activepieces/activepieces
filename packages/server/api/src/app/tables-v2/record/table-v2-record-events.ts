import { chunk, EnginePrincipal, isNil, PrincipalType, ServicePrincipal, TableV2Record, TableV2RecordEvent, TableV2RecordEventSource, TableV2RecordEventSourceType, TableV2Webhook, TableWebhookEventType, tryCatch, UserPrincipal } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { WebhookFlowVersionToRun, webhookService } from '../../webhooks/webhook.service'
import { tableV2WebhookService } from '../table/table-v2-webhook.service'

async function send({ tableId, event, records, source, log }: SendParams): Promise<void> {
    if (records.length === 0) {
        return
    }
    const { data: webhooks, error } = await tryCatch(() => tableV2WebhookService.listForEvent({ tableId, event }))
    if (error !== null) {
        log.error({ error, table: { id: tableId }, event }, 'Tables v2 record event was not sent')
        return
    }
    await sendToWebhooks({ tableId, event, records, source, webhooks, log })
}

async function sendToWebhooks({ tableId, event, records, source, webhooks, log }: SendToWebhooksParams): Promise<void> {
    if (records.length === 0 || webhooks.length === 0) {
        return
    }
    const { error } = await tryCatch(() => dispatch({ tableId, event, records, source, webhooks, log }))
    if (error !== null) {
        log.error({ error, table: { id: tableId }, event }, 'Tables v2 record event was not sent')
    }
}

async function dispatch({ tableId, event, records, source, webhooks, log }: SendToWebhooksParams): Promise<void> {
    const dispatches = records.flatMap((record) => webhooks.map((webhook) => ({ record, flowId: webhook.flowId })))
    for (const batch of chunk(dispatches, MAX_CONCURRENT_DISPATCHES)) {
        const results = await Promise.allSettled(batch.map(({ record, flowId }) => webhookService.handleWebhook({
            async: true,
            flowId,
            flowVersionToRun: WebhookFlowVersionToRun.LOCKED_FALL_BACK_TO_LATEST,
            saveSampleData: false,
            data: async () => ({ method: 'POST', headers: {}, body: eventBody({ record, source }), queryParams: {} }),
            execute: true,
            logger: log,
            failParentOnFailure: true,
        })))
        results.forEach((result, index) => {
            if (result.status === 'rejected') {
                log.error({ error: result.reason, table: { id: tableId }, flow: { id: batch[index].flowId }, event }, 'Tables v2 record event was not sent')
            }
        })
    }
}

function eventBody({ record, source }: { record: TableV2Record, source: TableV2RecordEventSource }): TableV2RecordEvent {
    return { record, metadata: { source } }
}

function sourceOf(principal: RecordWriterPrincipal): TableV2RecordEventSource {
    switch (principal.type) {
        case PrincipalType.USER:
            return { type: TableV2RecordEventSourceType.USER, userId: principal.id }
        case PrincipalType.ENGINE:
            return engineSourceOf(principal)
        case PrincipalType.SERVICE:
            return { type: TableV2RecordEventSourceType.API_KEY, apiKeyId: principal.id }
    }
}

function engineSourceOf({ flowId, flowRunId }: EnginePrincipal): TableV2RecordEventSource {
    if (isNil(flowId) || isNil(flowRunId)) {
        return { type: TableV2RecordEventSourceType.ACTION_RUN }
    }
    return { type: TableV2RecordEventSourceType.FLOW, flowId, flowRunId }
}

const MAX_CONCURRENT_DISPATCHES = 50

export const tableV2RecordEvents = {
    send,
    sendToWebhooks,
    sourceOf,
}

type SendParams = {
    tableId: string
    event: TableWebhookEventType
    records: TableV2Record[]
    source: TableV2RecordEventSource
    log: FastifyBaseLogger
}

type RecordWriterPrincipal = UserPrincipal | EnginePrincipal | ServicePrincipal

type SendToWebhooksParams = SendParams & {
    webhooks: TableV2Webhook[]
}
