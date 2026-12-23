import { SeekPage } from '@activepieces/core-utils'
import { ApId, CountTableV2RecordsRequest, CountTableV2RecordsResponse, DeleteTableV2RecordsRequest, DeleteTableV2RecordsResponse, formErrors, InsertTableV2RecordsRequest, InsertTableV2RecordsResponse, isNil, ListTableV2RecordsRequest, PrincipalType, SERVICE_KEY_SECURITY_OPENAPI, TABLE_V2_RECORD_LIMITS, TableV2ProjectQuery, TableV2Record, UpdateTableV2RecordsRequest, UpdateTableV2RecordsResponse } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { tableV2Security } from '../table-v2-security'
import { tableV2RecordEvents } from './table-v2-record-events'
import { tableV2RecordService } from './table-v2-record.service'

export const tableV2RecordController: FastifyPluginAsyncZod = async (app) => {
    app.post('/list', ListRequest, async (request) => {
        return tableV2RecordService.list({
            projectId: request.projectId,
            tableExternalId: request.params.tableExternalId,
            limit: request.body.limit,
            filters: request.body.filters,
            sort: request.body.sort,
            fieldExternalIds: request.body.fieldExternalIds,
            cursor: request.body.cursor,
        })
    })

    app.post('/count', CountRequest, async (request) => {
        const count = await tableV2RecordService.count({
            projectId: request.projectId,
            tableExternalId: request.params.tableExternalId,
            filters: request.body.filters,
        })
        return { count }
    })

    app.post('/update', UpdateRequest, async (request) => {
        const { records } = await tableV2RecordService.update({
            projectId: request.projectId,
            tableExternalId: request.params.tableExternalId,
            records: request.body.records,
            typecast: request.body.typecast ?? false,
            source: tableV2RecordEvents.sourceOf(request.principal),
            log: request.log,
        })
        return { records }
    })

    app.post('/', InsertRequest, async (request, reply) => {
        tableV2Security.assertOnlyUsersChooseIds({
            callerIsUser: request.principal.type === PrincipalType.USER,
            choosesIds: request.body.records.some((record) => !isNil(record.id)),
            idOwner: 'a record',
        })
        const records = await tableV2RecordService.insert({
            projectId: request.projectId,
            platformId: request.principal.platform.id,
            tableExternalId: request.params.tableExternalId,
            records: request.body.records,
            typecast: request.body.typecast ?? false,
            source: tableV2RecordEvents.sourceOf(request.principal),
            log: request.log,
        })
        return reply.status(StatusCodes.CREATED).send({ records })
    })

    app.delete('/', DeleteRequest, async (request) => {
        const deletedIds = await tableV2RecordService.delete({
            projectId: request.projectId,
            tableExternalId: request.params.tableExternalId,
            recordIds: request.body.ids,
            source: tableV2RecordEvents.sourceOf(request.principal),
            log: request.log,
        })
        return { records: deletedIds.map((id) => ({ id, deleted: true as const })) }
    })

    app.get('/:recordId', GetRequest, async (request) => {
        return tableV2RecordService.getOne({
            projectId: request.projectId,
            tableExternalId: request.params.tableExternalId,
            recordId: request.params.recordId,
        })
    })
}

const TableParams = z.object({ tableExternalId: z.string() })
const RecordParams = TableParams.extend({ recordId: z.string() })

const ListRequest = {
    config: { security: tableV2Security.read() },
    schema: {
        tags: ['tables-v2'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'List one page of the records of a v2 Table, oldest first unless sort is set. Optional filters: one group { operator: and | or, items }, where each item is a condition { fieldExternalId, operator, value } or another group, nested at most 3 levels deep, with at most 300 conditions. Empty groups are skipped. Optional sort: up to 10 { fieldExternalId, order } keys; empty values always come last; a Dropdown sorts by option order. Optional fieldExternalIds: return only these Fields. Send next or previous back as cursor, with the same sort, to get the next or previous page. A cursor from another Table or sort is refused with 400.',
        params: TableParams,
        querystring: TableV2ProjectQuery,
        body: ListTableV2RecordsRequest,
        response: { [StatusCodes.OK]: SeekPage(TableV2Record) },
    },
}

const CountRequest = {
    config: { security: tableV2Security.read() },
    schema: {
        tags: ['tables-v2'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Count the records of a v2 Table that match the filters, with the same filters as the list. With no filters, count every record.',
        params: TableParams,
        querystring: TableV2ProjectQuery,
        body: CountTableV2RecordsRequest,
        response: { [StatusCodes.OK]: CountTableV2RecordsResponse },
    },
}

const UpdateRequest = {
    config: { security: tableV2Security.write() },
    schema: {
        tags: ['tables-v2'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Update the given Fields of 1 to 200 records, in one transaction. An unknown record id writes nothing and gives 404. Returns every record, in no fixed order; list the records to read them in order.',
        params: TableParams,
        querystring: TableV2ProjectQuery,
        body: UpdateTableV2RecordsRequest,
        response: { [StatusCodes.OK]: UpdateTableV2RecordsResponse },
    },
}

const InsertBody = InsertTableV2RecordsRequest.extend({
    records: z.array(InsertTableV2RecordsRequest.shape.records.element.extend({
        id: z.optional(ApId).meta({ 'x-internal': true }),
    })).min(1, formErrors.atLeastOne).max(TABLE_V2_RECORD_LIMITS.maxPerRequest, formErrors.atMostTwoHundred),
})

const InsertRequest = {
    config: { security: tableV2Security.write() },
    schema: {
        tags: ['tables-v2'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Add 1 to 200 records to a v2 Table, in one transaction',
        params: TableParams,
        querystring: TableV2ProjectQuery,
        body: InsertBody,
        response: { [StatusCodes.CREATED]: InsertTableV2RecordsResponse },
    },
}

const GetRequest = {
    config: { security: tableV2Security.read() },
    schema: {
        tags: ['tables-v2'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Get one record of a v2 Table',
        params: RecordParams,
        querystring: TableV2ProjectQuery,
        response: { [StatusCodes.OK]: TableV2Record },
    },
}

const DeleteRequest = {
    config: { security: tableV2Security.write() },
    schema: {
        tags: ['tables-v2'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Delete 1 to 200 records by id. Ids that do not exist are skipped.',
        params: TableParams,
        querystring: TableV2ProjectQuery,
        body: DeleteTableV2RecordsRequest,
        response: { [StatusCodes.OK]: DeleteTableV2RecordsResponse },
    },
}
