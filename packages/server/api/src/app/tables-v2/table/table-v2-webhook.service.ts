import { ActivepiecesError, apId, ErrorCode, isNil, TableV2Webhook, TableWebhookEventType } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { ArrayContains, EntityManager } from 'typeorm'
import { repoFactory } from '../../core/db/repo-factory'
import { flowService } from '../../flows/flow/flow.service'
import { TableV2WebhookEntity } from './table-v2-webhook.entity'
import { tableV2Service } from './table-v2.service'

const webhookRepo = repoFactory(TableV2WebhookEntity)

export const tableV2WebhookService = {
    async create({ projectId, tableExternalId, events, flowId, log }: CreateParams): Promise<TableV2Webhook> {
        const table = await tableV2Service.getOneByExternalIdOrThrow({ projectId, externalId: tableExternalId })
        await flowService(log).getOneOrThrow({ id: flowId, projectId })
        return webhookRepo().save({ id: apId(), tableId: table.id, flowId, events })
    },

    async delete({ projectId, tableExternalId, webhookId }: DeleteParams): Promise<void> {
        const table = await tableV2Service.getOneByExternalIdOrThrow({ projectId, externalId: tableExternalId })
        const webhook = await webhookRepo().findOneBy({ id: webhookId, tableId: table.id })
        if (isNil(webhook)) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityType: 'table_webhook', entityId: webhookId },
            })
        }
        await webhookRepo().delete({ id: webhook.id, tableId: table.id })
    },

    async listForEvent({ tableId, event, manager }: ListForEventParams): Promise<TableV2Webhook[]> {
        return webhookRepo(manager).find({ where: { tableId, events: ArrayContains([event]) } })
    },
}

type CreateParams = {
    projectId: string
    tableExternalId: string
    events: TableWebhookEventType[]
    flowId: string
    log: FastifyBaseLogger
}

type DeleteParams = {
    projectId: string
    tableExternalId: string
    webhookId: string
}

type ListForEventParams = {
    tableId: string
    event: TableWebhookEventType
    manager?: EntityManager
}
