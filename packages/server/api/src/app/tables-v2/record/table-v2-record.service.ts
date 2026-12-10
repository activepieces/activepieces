import { ActivepiecesError, apId, ErrorCode, isNil, PlatformUsageMetric, SeekPage, TableV2Field, TableV2FilterGroup, TableV2Record, TableV2SortKey, TableWebhookEventType, tryCatch } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { EntityManager } from 'typeorm'
import { paginationHelper } from '../../helper/pagination/pagination-utils'
import { tableV2FieldService } from '../field/table-v2-field.service'
import { DataRow, dataTableDml } from '../store/data-table-dml'
import { TablesAccess, tablesDatabase } from '../store/tables-database'
import { tableV2LimitsHooks } from '../table/table-v2-limits-hooks'
import { tableV2Service } from '../table/table-v2.service'
import { tableV2Errors } from '../table-v2-errors'
import { recordCursor, RecordSortKey } from './record-cursor'
import { recordFilters } from './record-filters'
import { recordValues } from './record-values'
import { tableV2RecordEvents } from './table-v2-record-events'

const MAX_RECORDS_PER_REQUEST = 200
const DEFAULT_PAGE_SIZE = 100
const MAX_PAGE_SIZE = 200

async function loadTable({ manager, projectId, tableExternalId }: LoadTableParams): Promise<{ table: { id: string }, fields: TableV2Field[] }> {
    const table = await tableV2Service.getOneByExternalIdOrThrow({ projectId, externalId: tableExternalId, manager })
    const fields = await tableV2FieldService.getAll({ tableId: table.id, manager })
    return { table, fields }
}

function assertEveryRecordFound({ recordIds, rows }: { recordIds: string[], rows: DataRow[] }): void {
    const foundRecordIds = new Set(rows.map((row) => row.id))
    const missingRecordId = recordIds.find((recordId) => !foundRecordIds.has(recordId))
    if (!isNil(missingRecordId)) {
        throw recordNotFound(missingRecordId)
    }
}

function sortWithInternalFieldIds({ sort, fields }: { sort: TableV2SortKey[], fields: TableV2Field[] }): RecordSortKey[] {
    const sortedFieldExternalIds = sort.map((key) => key.fieldExternalId)
    const repeatedFieldExternalId = sortedFieldExternalIds.find((externalId, index) => sortedFieldExternalIds.indexOf(externalId) !== index)
    if (!isNil(repeatedFieldExternalId)) {
        throw tableV2Errors.invalidListRequest(`The sort names the Field "${repeatedFieldExternalId}" more than once.`)
    }
    return sort.map((key) => {
        const field = getFieldByExternalIdOrThrow({ fields, externalId: key.fieldExternalId })
        return { fieldExternalId: key.fieldExternalId, fieldId: field.id, type: field.type, order: key.order }
    })
}

function pickReturnedFields({ fieldExternalIds, fields }: { fieldExternalIds: string[] | undefined, fields: TableV2Field[] }): TableV2Field[] {
    if (isNil(fieldExternalIds)) {
        return fields
    }
    const requestedFieldIdsToBeInResponse = new Set(fieldExternalIds.map((externalId) => getFieldByExternalIdOrThrow({ fields, externalId }).id))
    return fields.filter((field) => requestedFieldIdsToBeInResponse.has(field.id))
}

function getFieldByExternalIdOrThrow({ fields, externalId }: { fields: TableV2Field[], externalId: string }): TableV2Field {
    const field = fields.find((candidate) => candidate.externalId === externalId)
    if (isNil(field)) {
        throw tableV2Errors.invalidListRequest(`The Field "${externalId}" is not in this Table.`)
    }
    return field
}

function assertCountWithinRange({ count, max }: { count: number, max: number }): void {
    if (!Number.isInteger(count) || count < 1 || count > max) {
        throw new ActivepiecesError({
            code: ErrorCode.TABLES_LIMIT_EXCEEDED,
            params: { message: `Send between 1 and ${max} items in one request.` },
        })
    }
}

function assertNoRepeatedRecordId(recordIds: string[]): void {
    const repeatedRecordId = recordIds.find((recordId, index) => recordIds.indexOf(recordId) !== index)
    if (!isNil(repeatedRecordId)) {
        throw new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: { message: `The record "${repeatedRecordId}" is in the request more than once.` },
        })
    }
}

function recordNotFound(recordId: string): ActivepiecesError {
    return new ActivepiecesError({
        code: ErrorCode.ENTITY_NOT_FOUND,
        params: { entityType: 'record', entityId: recordId },
    })
}

export const tableV2RecordService = {
    async insert({ projectId, platformId, tableExternalId, records: recordsToInsert, typecast, log }: InsertParams): Promise<TableV2Record[]> {
        assertCountWithinRange({ count: recordsToInsert.length, max: MAX_RECORDS_PER_REQUEST })
        const { tableId, insertedRecords } = await tablesDatabase.transaction({
            access: TablesAccess.WRITE,
            operation: async (manager) => {
                const { table, fields } = await loadTable({ manager, projectId, tableExternalId })
                const castValuesPerRecordToInsert = await recordValues.validateAndCast({ manager, fields, records: recordsToInsert.map((record) => record.fields), typecast })
                const limit = await tableV2LimitsHooks.get(log).getRecordsPerTableLimit({ platformId, manager })
                if (!await dataTableDml.increaseRecordCount({ manager, tableId: table.id, count: recordsToInsert.length, limit })) {
                    throw new ActivepiecesError({
                        code: ErrorCode.QUOTA_EXCEEDED,
                        params: { metric: PlatformUsageMetric.TABLE_RECORDS, limit: limit ?? undefined, message: `This Table can hold at most ${limit} records.` },
                    })
                }
                const rowsToInsert = recordsToInsert.map((record, index) => ({ id: record.id ?? apId(), values: castValuesPerRecordToInsert[index] }))
                const insertedRows = await dataTableDml.insertRows({
                    manager,
                    tableId: table.id,
                    fieldIds: [...new Set(castValuesPerRecordToInsert.flatMap((values) => Object.keys(values)))],
                    returnFields: fields,
                    rows: rowsToInsert,
                })
                const insertedRowsById = new Map(insertedRows.map((row) => [row.id, row]))
                const insertedRecordsInRequestOrder = rowsToInsert.flatMap(({ id }) => {
                    const insertedRow = insertedRowsById.get(id)
                    return isNil(insertedRow) ? [] : recordValues.keyByExternalId({ rows: [insertedRow], fields })
                })
                return { tableId: table.id, insertedRecords: insertedRecordsInRequestOrder }
            },
        })
        await tableV2RecordEvents.send({ tableId, event: TableWebhookEventType.RECORD_CREATED, records: insertedRecords, log })
        return insertedRecords
    },

    async getOne({ projectId, tableExternalId, recordId }: GetOneParams): Promise<TableV2Record> {
        return tablesDatabase.transaction({
            access: TablesAccess.READ,
            operation: async (manager) => {
                const { table, fields } = await loadTable({ manager, projectId, tableExternalId })
                const row = await dataTableDml.getRow({ manager, tableId: table.id, fields, recordId })
                if (isNil(row)) {
                    throw recordNotFound(recordId)
                }
                const [record] = recordValues.keyByExternalId({ rows: [row], fields })
                return record
            },
        })
    },

    async list({ projectId, tableExternalId, limit = DEFAULT_PAGE_SIZE, filters, sort = [], fieldExternalIds, cursor }: ListParams): Promise<SeekPage<TableV2Record>> {
        assertCountWithinRange({ count: limit, max: MAX_PAGE_SIZE })
        return tablesDatabase.transaction({
            access: TablesAccess.READ,
            operation: async (manager) => {
                const { table, fields } = await loadTable({ manager, projectId, tableExternalId })
                const returnFields = pickReturnedFields({ fieldExternalIds, fields })
                const sortWithFieldIds = sortWithInternalFieldIds({ sort, fields })
                const position = isNil(cursor) ? null : recordCursor.decode({ encodedCursor: cursor, request: { tableExternalId, sort: sortWithFieldIds } })
                const { data: pageRows, error } = await tryCatch(() => dataTableDml.listRows({
                    manager,
                    tableId: table.id,
                    fields,
                    returnFields,
                    filters: recordFilters.withInternalFieldIds({ filters, fields }),
                    sort: sortWithFieldIds,
                    position,
                    limit: limit + 1,
                }))
                if (error !== null) {
                    throw !isNil(position) && tableV2Errors.isDataException(error) ? tableV2Errors.invalidCursor() : error
                }
                const page = recordCursor.toPage({ pageRows, limit, position, tableExternalId, sort: sortWithFieldIds })
                return paginationHelper.createPage(recordValues.keyByExternalId({ rows: page.rows, fields: returnFields }), page.cursor)
            },
        })
    },

    async count({ projectId, tableExternalId, filters }: CountParams): Promise<number> {
        return tablesDatabase.transaction({
            access: TablesAccess.READ,
            operation: async (manager) => {
                const { table, fields } = await loadTable({ manager, projectId, tableExternalId })
                return dataTableDml.countRows({ manager, tableId: table.id, fields, filters: recordFilters.withInternalFieldIds({ filters, fields }) })
            },
        })
    },

    async update({ projectId, tableExternalId, records, typecast, log }: UpdateParams): Promise<UpdateResult> {
        assertCountWithinRange({ count: records.length, max: MAX_RECORDS_PER_REQUEST })
        assertNoRepeatedRecordId(records.map((record) => record.id))
        const { tableId, result } = await tablesDatabase.transaction({
            access: TablesAccess.WRITE,
            operation: async (manager) => {
                const { table, fields } = await loadTable({ manager, projectId, tableExternalId })
                const castValuesPerRecord = await recordValues.validateAndCast({ manager, fields, records: records.map((record) => record.fields), typecast })
                const changedRows = await dataTableDml.updateRows({
                    manager,
                    tableId: table.id,
                    fields,
                    rows: records.map((record, recordIndex) => ({ id: record.id, values: castValuesPerRecord[recordIndex] })),
                })
                const changedRecordIds = new Set(changedRows.map((row) => row.id))
                const unchangedRows = await dataTableDml.getRows({
                    manager,
                    tableId: table.id,
                    fields,
                    recordIds: records.map((record) => record.id).filter((recordId) => !changedRecordIds.has(recordId)),
                })
                const updatedRows = [...changedRows, ...unchangedRows]
                assertEveryRecordFound({ recordIds: records.map((record) => record.id), rows: updatedRows })
                const updatedRecords = recordValues.keyByExternalId({ rows: updatedRows, fields })
                return {
                    tableId: table.id,
                    result: {
                        records: updatedRecords,
                        changedRecords: updatedRecords.filter((record) => changedRecordIds.has(record.id)),
                    },
                }
            },
        })
        if (result.changedRecords.length > 0) {
            await tableV2RecordEvents.send({ tableId, event: TableWebhookEventType.RECORD_UPDATED, records: result.changedRecords, log })
        }
        return result
    },

    async delete({ projectId, tableExternalId, recordIds, log }: DeleteParams): Promise<string[]> {
        assertCountWithinRange({ count: recordIds.length, max: MAX_RECORDS_PER_REQUEST })
        const { tableId, deleted } = await tablesDatabase.transaction({
            access: TablesAccess.WRITE,
            operation: async (manager) => {
                const { table, fields } = await loadTable({ manager, projectId, tableExternalId })
                const rows = await dataTableDml.deleteRows({ manager, tableId: table.id, fields, recordIds })
                if (rows.length > 0) {
                    await dataTableDml.decreaseRecordCount({ manager, tableId: table.id, count: rows.length })
                }
                return { tableId: table.id, deleted: recordValues.keyByExternalId({ rows, fields }) }
            },
        })
        await tableV2RecordEvents.send({ tableId, event: TableWebhookEventType.RECORD_DELETED, records: deleted, log })
        return deleted.map((record) => record.id)
    },

    async clear({ projectId, tableExternalId }: ClearParams): Promise<number> {
        return tablesDatabase.transaction({
            access: TablesAccess.WRITE,
            operation: async (manager) => {
                const table = await tableV2Service.getOneByExternalIdOrThrow({ projectId, externalId: tableExternalId, manager })
                return dataTableDml.clearRows({ manager, tableId: table.id })
            },
        })
    },
}

type RecordFields = Record<string, unknown>

type InsertParams = {
    projectId: string
    platformId: string
    tableExternalId: string
    records: { id?: string, fields: RecordFields }[]
    typecast: boolean
    log: FastifyBaseLogger
}

type GetOneParams = {
    projectId: string
    tableExternalId: string
    recordId: string
}

type ListParams = {
    projectId: string
    tableExternalId: string
    limit?: number
    filters?: TableV2FilterGroup
    sort?: TableV2SortKey[]
    fieldExternalIds?: string[]
    cursor?: string
}

type CountParams = {
    projectId: string
    tableExternalId: string
    filters?: TableV2FilterGroup
}

type UpdateParams = {
    projectId: string
    tableExternalId: string
    records: { id: string, fields: RecordFields }[]
    typecast: boolean
    log: FastifyBaseLogger
}

type UpdateResult = {
    records: TableV2Record[]
    changedRecords: TableV2Record[]
}
type DeleteParams = {
    projectId: string
    tableExternalId: string
    recordIds: string[]
    log: FastifyBaseLogger
}

type ClearParams = {
    projectId: string
    tableExternalId: string
}

type LoadTableParams = {
    manager: EntityManager
    projectId: string
    tableExternalId: string
}
