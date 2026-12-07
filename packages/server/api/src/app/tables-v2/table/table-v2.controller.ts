import { SeekPage } from '@activepieces/core-utils'
import { ClearTableV2Response, CreateTableV2Request, CreateTableV2WebhookRequest, ListTablesV2Request, SERVICE_KEY_SECURITY_OPENAPI, TableV2, TableV2ProjectQuery, TableV2Webhook, UpdateTableV2Request } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { entitiesMustBeOwnedByCurrentProject } from '../../authentication/authorization'
import { tableV2RecordService } from '../record/table-v2-record.service'
import { tableV2Security } from '../table-v2-security'
import { tableV2WebhookService } from './table-v2-webhook.service'
import { tableV2Service } from './table-v2.service'

export const tableV2Controller: FastifyPluginAsyncZod = async (app) => {
    app.addHook('preSerialization', entitiesMustBeOwnedByCurrentProject)

    app.get('/', ListRequest, async (request) => {
        const { cursor, limit, name, externalIds, folderId, folderIds, sortBy, order } = request.query
        return tableV2Service.list({ projectId: request.projectId, cursor, limit, name, externalIds, folderId, folderIds, sortBy, order })
    })

    app.post('/', CreateRequest, async (request, reply) => {
        const table = await tableV2Service.create({
            projectId: request.projectId,
            platformId: request.principal.platform.id,
            name: request.body.name,
            externalId: request.body.externalId,
            folderId: request.body.folderId,
            log: request.log,
        })
        return reply.status(StatusCodes.CREATED).send(table)
    })

    app.get('/:tableExternalId', GetRequest, async (request) => {
        return tableV2Service.getOneByExternalIdOrThrow({ projectId: request.projectId, externalId: request.params.tableExternalId })
    })

    app.post('/:tableExternalId', UpdateRequest, async (request) => {
        return tableV2Service.update({
            projectId: request.projectId,
            externalId: request.params.tableExternalId,
            name: request.body.name,
            folderId: request.body.folderId,
            log: request.log,
        })
    })

    app.delete('/:tableExternalId', DeleteRequest, async (request, reply) => {
        await tableV2Service.delete({ projectId: request.projectId, externalId: request.params.tableExternalId })
        return reply.status(StatusCodes.NO_CONTENT).send()
    })

    app.post('/:tableExternalId/clear', ClearRequest, async (request) => {
        const deletedCount = await tableV2RecordService.clear({ projectId: request.projectId, tableExternalId: request.params.tableExternalId })
        return { deletedCount }
    })

    app.post('/:tableExternalId/webhooks', CreateWebhookRequest, async (request, reply) => {
        const webhook = await tableV2WebhookService.create({
            projectId: request.projectId,
            tableExternalId: request.params.tableExternalId,
            events: request.body.events,
            flowId: request.body.flowId,
            log: request.log,
        })
        return reply.status(StatusCodes.CREATED).send(webhook)
    })

    app.delete('/:tableExternalId/webhooks/:webhookId', DeleteWebhookRequest, async (request, reply) => {
        await tableV2WebhookService.delete({
            projectId: request.projectId,
            tableExternalId: request.params.tableExternalId,
            webhookId: request.params.webhookId,
        })
        return reply.status(StatusCodes.NO_CONTENT).send()
    })
}

const TableParams = z.object({ tableExternalId: z.string() })

const ListRequest = {
    config: { security: tableV2Security.read() },
    schema: {
        tags: ['tables-v2'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'List the v2 Tables of a project',
        querystring: ListTablesV2Request,
        response: { [StatusCodes.OK]: SeekPage(TableV2) },
    },
}

const CreateRequest = {
    config: { security: tableV2Security.write() },
    schema: {
        tags: ['tables-v2'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Create a v2 Table',
        querystring: TableV2ProjectQuery,
        body: CreateTableV2Request,
        response: { [StatusCodes.CREATED]: TableV2 },
    },
}

const GetRequest = {
    config: { security: tableV2Security.read() },
    schema: {
        tags: ['tables-v2'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Get a v2 Table by its external id',
        params: TableParams,
        querystring: TableV2ProjectQuery,
        response: { [StatusCodes.OK]: TableV2 },
    },
}

const UpdateRequest = {
    config: { security: tableV2Security.write() },
    schema: {
        tags: ['tables-v2'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Rename a v2 Table or move it to a folder',
        params: TableParams,
        querystring: TableV2ProjectQuery,
        body: UpdateTableV2Request,
        response: { [StatusCodes.OK]: TableV2 },
    },
}

const DeleteRequest = {
    config: { security: tableV2Security.write() },
    schema: {
        tags: ['tables-v2'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Delete a v2 Table and its records',
        params: TableParams,
        querystring: TableV2ProjectQuery,
    },
}

const ClearRequest = {
    config: { security: tableV2Security.write() },
    schema: {
        tags: ['tables-v2'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Delete every record of a v2 Table. Sends no Record Deleted events.',
        params: TableParams,
        querystring: TableV2ProjectQuery,
        response: { [StatusCodes.OK]: ClearTableV2Response },
    },
}

const CreateWebhookRequest = {
    config: { security: tableV2Security.write() },
    schema: {
        hide: true,
        params: TableParams,
        querystring: TableV2ProjectQuery,
        body: CreateTableV2WebhookRequest,
        response: { [StatusCodes.CREATED]: TableV2Webhook },
    },
}

const DeleteWebhookRequest = {
    config: { security: tableV2Security.write() },
    schema: {
        hide: true,
        params: TableParams.extend({ webhookId: z.string() }),
        querystring: TableV2ProjectQuery,
    },
}
