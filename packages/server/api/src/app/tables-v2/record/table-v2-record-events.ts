import { chunk, TableV2Record, TableV2Webhook, TableWebhookEventType, tryCatch } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { WebhookFlowVersionToRun, webhookService } from '../../webhooks/webhook.service'
import { tableV2WebhookService } from '../table/table-v2-webhook.service'

async function send({ tableId, event, records, log }: SendParams): Promise<void> {
    if (records.length === 0) {
        return
    }
    const { data: webhooks, error } = await tryCatch(() => tableV2WebhookService.listForEvent({ tableId, event }))
    if (error !== null) {
        log.error({ error, table: { id: tableId }, event }, 'Tables v2 record event was not sent')
        return
    }
    await sendToWebhooks({ tableId, event, records, webhooks, log })
}

async function sendToWebhooks({ tableId, event, records, webhooks, log }: SendToWebhooksParams): Promise<void> {
    if (records.length === 0 || webhooks.length === 0) {
        return
    }
    const { error } = await tryCatch(() => dispatch({ tableId, event, records, webhooks, log }))
    if (error !== null) {
        log.error({ error, table: { id: tableId }, event }, 'Tables v2 record event was not sent')
    }
}

async function dispatch({ tableId, event, records, webhooks, log }: SendToWebhooksParams): Promise<void> {
    const dispatches = records.flatMap((record) => webhooks.map((webhook) => ({ record, flowId: webhook.flowId })))
    for (const batch of chunk(dispatches, MAX_CONCURRENT_DISPATCHES)) {
        const results = await Promise.allSettled(batch.map(({ record, flowId }) => webhookService.handleWebhook({
            async: true,
            flowId,
            flowVersionToRun: WebhookFlowVersionToRun.LOCKED_FALL_BACK_TO_LATEST,
            saveSampleData: false,
            data: async () => ({ method: 'POST', headers: {}, body: { record }, queryParams: {} }),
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

const MAX_CONCURRENT_DISPATCHES = 50

export const tableV2RecordEvents = {
    send,
    sendToWebhooks,
}

type SendParams = {
    tableId: string
    event: TableWebhookEventType
    records: TableV2Record[]
    log: FastifyBaseLogger
}

type SendToWebhooksParams = SendParams & {
    webhooks: TableV2Webhook[]
}
