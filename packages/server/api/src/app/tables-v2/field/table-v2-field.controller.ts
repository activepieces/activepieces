import { CreateTableV2FieldRequest, PrincipalType, SERVICE_KEY_SECURITY_OPENAPI, TableV2FieldResponse, TableV2ProjectQuery, UpdateTableV2FieldRequest } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { tableV2Security } from '../table-v2-security'
import { tableV2FieldService } from './table-v2-field.service'

export const tableV2FieldController: FastifyPluginAsyncZod = async (app) => {
    app.get('/', ListRequest, async (request) => {
        return tableV2FieldService.list({ projectId: request.projectId, tableExternalId: request.params.tableExternalId })
    })

    app.post('/', CreateRequest, async (request, reply) => {
        const field = await tableV2FieldService.create({
            projectId: request.projectId,
            tableExternalId: request.params.tableExternalId,
            field: request.body,
        })
        return reply.status(StatusCodes.CREATED).send(field)
    })

    app.post('/:fieldExternalId', UpdateRequest, async (request) => {
        return tableV2FieldService.update({
            projectId: request.projectId,
            tableExternalId: request.params.tableExternalId,
            fieldExternalId: request.params.fieldExternalId,
            request: request.body,
            callerIsUser: request.principal.type === PrincipalType.USER,
        })
    })

    app.post('/:fieldExternalId/restore', RestoreRequest, async (request) => {
        return tableV2FieldService.restore({
            projectId: request.projectId,
            tableExternalId: request.params.tableExternalId,
            fieldExternalId: request.params.fieldExternalId,
        })
    })

    app.delete('/:fieldExternalId', DeleteRequest, async (request, reply) => {
        await tableV2FieldService.delete({
            projectId: request.projectId,
            tableExternalId: request.params.tableExternalId,
            fieldExternalId: request.params.fieldExternalId,
        })
        return reply.status(StatusCodes.NO_CONTENT).send()
    })
}

const TableParams = z.object({ tableExternalId: z.string() })
const FieldParams = TableParams.extend({ fieldExternalId: z.string() })

const ListRequest = {
    config: { security: tableV2Security.read() },
    schema: {
        tags: ['tables-v2'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'List the Fields of a v2 Table, in position order',
        params: TableParams,
        querystring: TableV2ProjectQuery,
        response: { [StatusCodes.OK]: z.array(TableV2FieldResponse) },
    },
}

const CreateRequest = {
    config: { security: tableV2Security.write() },
    schema: {
        tags: ['tables-v2'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Add a Field to a v2 Table',
        params: TableParams,
        querystring: TableV2ProjectQuery,
        body: CreateTableV2FieldRequest,
        response: { [StatusCodes.CREATED]: TableV2FieldResponse },
    },
}

const UpdateRequest = {
    config: { security: tableV2Security.write() },
    schema: {
        tags: ['tables-v2'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Rename a Field, move it, or replace its Dropdown options. The type must be the Field\'s own type. Options are matched by id: an option left out is deleted, and its cells read as empty.',
        params: FieldParams,
        querystring: TableV2ProjectQuery,
        body: UpdateTableV2FieldRequest,
        response: { [StatusCodes.OK]: TableV2FieldResponse },
    },
}

const DeleteRequest = {
    config: { security: tableV2Security.write() },
    schema: {
        tags: ['tables-v2'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Delete a Field and its values',
        params: FieldParams,
        querystring: TableV2ProjectQuery,
    },
}

const RestoreRequest = {
    config: { security: tableV2Security.writeAsUser() },
    schema: {
        hide: true,
        params: FieldParams,
        querystring: TableV2ProjectQuery,
        response: { [StatusCodes.OK]: TableV2FieldResponse },
    },
}
