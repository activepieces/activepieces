import { ActivepiecesError, apId, ErrorCode, isNil, PlatformUsageMetric, SeekPage, TableV2Field, TableV2Record } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { EntityManager } from 'typeorm'
import { tableV2FieldService } from '../field/table-v2-field.service'
import { dataTableDml } from '../store/data-table-dml'
import { TablesAccess, tablesDatabase } from '../store/tables-database'
import { tableV2LimitsHooks } from '../table/table-v2-limits-hooks'
import { tableV2Service } from '../table/table-v2.service'
import { recordValues } from './record-values'

export const tableV2RecordService = {
    async insert({ projectId, platformId, tableExternalId, records, typecast, log }: InsertParams): Promise<TableV2Record[]> {
        assertCountWithinRange({ count: records.length, max: MAX_RECORDS_PER_REQUEST })
        return tablesDatabase.transaction({
            access: TablesAccess.WRITE,
            operation: async (manager) => {
                const { table, fields } = await loadTable({ manager, projectId, tableExternalId })
                const fieldValues = await recordValues.validateAndCast({ manager, fields, records: records.map((record) => record.fields), typecast })
                const limit = await tableV2LimitsHooks.get(log).getRecordsPerTableLimit({ platformId, manager })
                if (!await dataTableDml.increaseRecordCount({ manager, tableId: table.id, count: records.length, limit })) {
                    throw new ActivepiecesError({
                        code: ErrorCode.QUOTA_EXCEEDED,
                        params: { metric: PlatformUsageMetric.TABLE_RECORDS, limit: limit ?? undefined, message: `This Table can hold at most ${limit} records.` },
                    })
                }
                const ids = fieldValues.map(() => apId())
                const rows = await dataTableDml.insertRows({
                    manager,
                    tableId: table.id,
                    fieldIds: [...new Set(fieldValues.flatMap((values) => Object.keys(values)))],
                    returnFields: fields,
                    rows: fieldValues.map((values, index) => ({ id: ids[index], values })),
                })
                const rowsById = new Map(rows.map((row) => [row.id, row]))
                return ids.flatMap((id) => {
                    const row = rowsById.get(id)
                    return isNil(row) ? [] : recordValues.keyByExternalId({ rows: [row], fields })
                })
            },
        })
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

    async list({ projectId, tableExternalId, limit = DEFAULT_PAGE_SIZE }: ListParams): Promise<SeekPage<TableV2Record>> {
        assertCountWithinRange({ count: limit, max: MAX_PAGE_SIZE })
        return tablesDatabase.transaction({
            access: TablesAccess.READ,
            operation: async (manager) => {
                const { table, fields } = await loadTable({ manager, projectId, tableExternalId })
                const rows = await dataTableDml.listRows({ manager, tableId: table.id, fields, limit })
                return { data: recordValues.keyByExternalId({ rows, fields }), next: null, previous: null }
            },
        })
    },

    async update({ projectId, tableExternalId, recordId, fields: values, typecast }: UpdateParams): Promise<UpdateResult> {
        return tablesDatabase.transaction({
            access: TablesAccess.WRITE,
            operation: async (manager) => {
                const { table, fields } = await loadTable({ manager, projectId, tableExternalId })
                const [fieldValues] = await recordValues.validateAndCast({ manager, fields, records: [values], typecast })
                const changedRow = Object.keys(fieldValues).length === 0
                    ? null
                    : await dataTableDml.updateRow({ manager, tableId: table.id, fields, recordId, values: fieldValues })
                const row = changedRow ?? await dataTableDml.getRow({ manager, tableId: table.id, fields, recordId })
                if (isNil(row)) {
                    throw recordNotFound(recordId)
                }
                const [record] = recordValues.keyByExternalId({ rows: [row], fields })
                return { record, changed: !isNil(changedRow) }
            },
        })
    },

    async delete({ projectId, tableExternalId, recordIds }: DeleteParams): Promise<string[]> {
        assertCountWithinRange({ count: recordIds.length, max: MAX_RECORDS_PER_REQUEST })
        return tablesDatabase.transaction({
            access: TablesAccess.WRITE,
            operation: async (manager) => {
                const table = await tableV2Service.getOneByExternalIdOrThrow({ projectId, externalId: tableExternalId, manager })
                const deletedIds = await dataTableDml.deleteRows({ manager, tableId: table.id, recordIds })
                if (deletedIds.length > 0) {
                    await dataTableDml.decreaseRecordCount({ manager, tableId: table.id, count: deletedIds.length })
                }
                return deletedIds
            },
        })
    },

    async clear({ projectId, tableExternalId }: ClearParams): Promise<void> {
        await tablesDatabase.transaction({
            access: TablesAccess.WRITE,
            operation: async (manager) => {
                const table = await tableV2Service.getOneByExternalIdOrThrow({ projectId, externalId: tableExternalId, manager })
                await dataTableDml.clearRows({ manager, tableId: table.id })
            },
        })
    },
}

async function loadTable({ manager, projectId, tableExternalId }: LoadTableParams): Promise<{ table: { id: string }, fields: TableV2Field[] }> {
    const table = await tableV2Service.getOneByExternalIdOrThrow({ projectId, externalId: tableExternalId, manager })
    const fields = await tableV2FieldService.getAll({ tableId: table.id, manager })
    return { table, fields }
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
}

type UpdateResult = {
    record: TableV2Record
    changed: boolean
}

type DeleteParams = {
    projectId: string
    tableExternalId: string
    recordIds: string[]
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
