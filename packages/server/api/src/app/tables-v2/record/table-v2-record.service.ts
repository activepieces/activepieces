import { ActivepiecesError, apId, ErrorCode, FieldType, isNil, PlatformUsageMetric, SeekPage, TableV2Field, TableV2Record, TableWebhookEventType } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { EntityManager } from 'typeorm'
import { tableV2FieldService } from '../field/table-v2-field.service'
import { dataTableDml } from '../store/data-table-dml'
import { TablesAccess, tablesDatabase } from '../store/tables-database'
import { tableV2LimitsHooks } from '../table/table-v2-limits-hooks'
import { tableV2Service } from '../table/table-v2.service'
import { recordValues } from './record-values'
import { tableV2RecordEvents } from './table-v2-record-events'

export const tableV2RecordService = {
    async insert({ projectId, platformId, tableExternalId, records, typecast, log }: InsertParams): Promise<TableV2Record[]> {
        assertCountWithinRange({ count: records.length, max: MAX_RECORDS_PER_REQUEST })
        const { tableId, added } = await tablesDatabase.transaction({
            access: TablesAccess.WRITE,
            operation: async (manager) => {
                const { table, fields } = await loadTable({ manager, projectId, tableExternalId })
                const columnValues = await recordValues.validateAndCast({ manager, fields, records: records.map((record) => record.fields), typecast })
                const limit = await tableV2LimitsHooks.get(log).getRecordsPerTableLimit({ platformId, manager })
                if (!await dataTableDml.increaseRecordCount({ manager, tableId: table.id, count: records.length, limit })) {
                    throw new ActivepiecesError({
                        code: ErrorCode.QUOTA_EXCEEDED,
                        params: { metric: PlatformUsageMetric.TABLE_RECORDS, limit: limit ?? undefined, message: `This Table can hold at most ${limit} records.` },
                    })
                }
                const ids = columnValues.map(() => apId())
                const rows = await dataTableDml.insertRows({
                    manager,
                    tableId: table.id,
                    fieldIds: [...new Set(columnValues.flatMap((values) => Object.keys(values)))],
                    returnFieldIds: fields.map((field) => field.id),
                    rows: columnValues.map((values, index) => ({ id: ids[index], values })),
                })
                const rowsById = new Map(rows.map((row) => [row.id, row]))
                const options = await tableV2FieldService.listOptions({ manager, fieldIds: dropdownFieldIds(fields) })
                const ordered = ids.flatMap((id) => {
                    const row = rowsById.get(id)
                    return isNil(row) ? [] : recordValues.toRecords({ rows: [row], fields, options })
                })
                return { tableId: table.id, added: ordered }
            },
        })
        await tableV2RecordEvents.send({ tableId, event: TableWebhookEventType.RECORD_CREATED, records: added, log })
        return added
    },

    async getOne({ projectId, tableExternalId, recordId }: GetOneParams): Promise<TableV2Record> {
        return tablesDatabase.transaction({
            access: TablesAccess.READ,
            operation: async (manager) => {
                const { table, fields } = await loadTable({ manager, projectId, tableExternalId })
                const row = await dataTableDml.getRow({ manager, tableId: table.id, fieldIds: fields.map((field) => field.id), recordId })
                if (isNil(row)) {
                    throw recordNotFound(recordId)
                }
                const options = await tableV2FieldService.listOptions({ manager, fieldIds: dropdownFieldIds(fields) })
                const [record] = recordValues.toRecords({ rows: [row], fields, options })
                return record
            },
        })
    },

    async list({ projectId, tableExternalId, limit = DEFAULT_PAGE_SIZE }: ListParams): Promise<SeekPage<TableV2Record>> {
        assertCountWithinRange({ count: limit, max: MAX_PAGE_SIZE })
        return tablesDatabase.transaction({
            access: TablesAccess.READ,
            operation: async (manager) => {
                const { table, fields } = await loadTable({ manager, projectId, tableExternalId })
                const rows = await dataTableDml.listRows({ manager, tableId: table.id, fieldIds: fields.map((field) => field.id), limit })
                const options = await tableV2FieldService.listOptions({ manager, fieldIds: dropdownFieldIds(fields) })
                return { data: recordValues.toRecords({ rows, fields, options }), next: null, previous: null }
            },
        })
    },

    async update({ projectId, tableExternalId, recordId, fields: values, typecast, log }: UpdateParams): Promise<UpdateResult> {
        const { tableId, result } = await tablesDatabase.transaction({
            access: TablesAccess.WRITE,
            operation: async (manager) => {
                const { table, fields } = await loadTable({ manager, projectId, tableExternalId })
                const [columnValues] = await recordValues.validateAndCast({ manager, fields, records: [values], typecast })
                const fieldIds = fields.map((field) => field.id)
                const changedRow = Object.keys(columnValues).length === 0
                    ? null
                    : await dataTableDml.updateRow({ manager, tableId: table.id, fieldIds, recordId, values: columnValues })
                const row = changedRow ?? await dataTableDml.getRow({ manager, tableId: table.id, fieldIds, recordId })
                if (isNil(row)) {
                    throw recordNotFound(recordId)
                }
                const options = await tableV2FieldService.listOptions({ manager, fieldIds: dropdownFieldIds(fields) })
                const [record] = recordValues.toRecords({ rows: [row], fields, options })
                return { tableId: table.id, result: { record, changed: !isNil(changedRow) } }
            },
        })
        if (result.changed) {
            await tableV2RecordEvents.send({ tableId, event: TableWebhookEventType.RECORD_UPDATED, records: [result.record], log })
        }
        return result
    },

    async delete({ projectId, tableExternalId, recordIds, log }: DeleteParams): Promise<string[]> {
        assertCountWithinRange({ count: recordIds.length, max: MAX_RECORDS_PER_REQUEST })
        const { tableId, deleted } = await tablesDatabase.transaction({
            access: TablesAccess.WRITE,
            operation: async (manager) => {
                const { table, fields } = await loadTable({ manager, projectId, tableExternalId })
                const rows = await dataTableDml.deleteRows({ manager, tableId: table.id, fieldIds: fields.map((field) => field.id), recordIds })
                if (rows.length > 0) {
                    await dataTableDml.decreaseRecordCount({ manager, tableId: table.id, count: rows.length })
                }
                const options = await tableV2FieldService.listOptions({ manager, fieldIds: dropdownFieldIds(fields) })
                return { tableId: table.id, deleted: recordValues.toRecords({ rows, fields, options }) }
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

async function loadTable({ manager, projectId, tableExternalId }: LoadTableParams): Promise<{ table: { id: string }, fields: TableV2Field[] }> {
    const table = await tableV2Service.getOneByExternalIdOrThrow({ projectId, externalId: tableExternalId, manager })
    const fields = await tableV2FieldService.getAll({ tableId: table.id, manager })
    return { table, fields }
}

function dropdownFieldIds(fields: TableV2Field[]): string[] {
    return fields.filter((field) => field.type === FieldType.STATIC_DROPDOWN).map((field) => field.id)
}

function assertCountWithinRange({ count, max }: { count: number, max: number }): void {
    if (!Number.isInteger(count) || count < 1 || count > max) {
        throw new ActivepiecesError({
            code: ErrorCode.TABLES_LIMIT_EXCEEDED,
            params: { message: `Send between 1 and ${max} items in one request.` },
        })
    }
}

function recordNotFound(recordId: string): ActivepiecesError {
    return new ActivepiecesError({
        code: ErrorCode.ENTITY_NOT_FOUND,
        params: { entityType: 'record', entityId: recordId },
    })
}

const MAX_RECORDS_PER_REQUEST = 200
const DEFAULT_PAGE_SIZE = 100
const MAX_PAGE_SIZE = 200

type RecordFields = Record<string, unknown>

type InsertParams = {
    projectId: string
    platformId: string
    tableExternalId: string
    records: { fields: RecordFields }[]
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
}

type UpdateParams = {
    projectId: string
    tableExternalId: string
    recordId: string
    fields: RecordFields
    typecast: boolean
    log: FastifyBaseLogger
}

type UpdateResult = {
    record: TableV2Record
    changed: boolean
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
