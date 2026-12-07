import { FieldType, isNil } from '@activepieces/shared'
import { EntityManager, ObjectLiteral, SelectQueryBuilder } from 'typeorm'
import { TableV2Entity } from '../table/table-v2.entity'
import { DataField, DataFilterGroup, dataTableFilter } from './data-table-filter'
import { sqlNames } from './sql-names'

async function countRows({ manager, tableId }: DataTableParams): Promise<number> {
    const counted = await manager.createQueryBuilder()
        .select('CAST(count(*) AS int)', 'count')
        .from(sqlNames.dataTablePath(tableId), ROW)
        .getRawOne<{ count: number }>()
    return counted?.count ?? 0
}

async function increaseRecordCount({ manager, tableId, count, limit }: IncreaseRecordCountParams): Promise<boolean> {
    await setLockTimeout({ manager, timeout: COUNTER_LOCK_TIMEOUT })
    const increased: unknown[] = await manager.query(
        `WITH increased AS (
            UPDATE "table_v2" SET "recordCount" = "recordCount" + $2
            WHERE "id" = $1 AND (CAST($3 AS int) IS NULL OR "recordCount" + $2 <= $3)
            RETURNING "id"
        ) SELECT "id" FROM increased`,
        [tableId, count, limit],
    )
    return increased.length === 1
}

async function decreaseRecordCount({ manager, tableId, count }: DecreaseRecordCountParams): Promise<void> {
    await setLockTimeout({ manager, timeout: COUNTER_LOCK_TIMEOUT })
    await manager.query('UPDATE "table_v2" SET "recordCount" = GREATEST("recordCount" - $2, 0) WHERE "id" = $1', [tableId, count])
}

async function insertRows({ manager, tableId, fieldIds, returnFields, rows }: InsertRowsParams): Promise<DataRow[]> {
    const inserted = manager.createQueryBuilder()
        .insert()
        .into(sqlNames.dataTablePath(tableId), [ID_COLUMN, ...fieldIds.map((fieldId) => sqlNames.fieldName(fieldId))])
        .values(rows.map((row) => ({
            [ID_COLUMN]: row.id,
            ...Object.fromEntries(fieldIds.map((fieldId) => [sqlNames.fieldName(fieldId), row.values[fieldId] ?? null])),
        })))
        .returning('*')
    return selectRows({ manager, source: INSERTED_ROWS, fields: returnFields })
        .addCommonTableExpression(inserted, INSERTED_ROWS)
        .getRawMany<DataRow>()
}

async function getRow({ manager, tableId, fields, recordId }: GetRowParams): Promise<DataRow | null> {
    const row = await selectRows({ manager, source: sqlNames.dataTablePath(tableId), fields })
        .where(`${ROW}."id" = :recordId`, { recordId })
        .getRawOne<DataRow>()
    return row ?? null
}

async function listRows({ manager, tableId, fields, filters, limit }: ListRowsParams): Promise<DataRow[]> {
    const where = dataTableFilter.toWhere({ filters, fields })
    return selectRows({ manager, source: sqlNames.dataTablePath(tableId), fields })
        .where(where.sql, where.parameters)
        .orderBy(`${ROW}."created"`)
        .addOrderBy(`${ROW}."seq"`)
        .limit(limit)
        .getRawMany<DataRow>()
}

async function updateRow({ manager, tableId, fields, recordId, values }: UpdateRowParams): Promise<DataRow | null> {
    const fieldIds = Object.keys(values)
    const placeholders = fieldIds.map((_, index) => `:v${index}`)
    const changed = manager.createQueryBuilder()
        .update(sqlNames.dataTablePath(tableId))
        .set({
            ...Object.fromEntries(fieldIds.map((fieldId, index) => [sqlNames.fieldName(fieldId), (): string => placeholders[index]])),
            updated: () => 'now()',
        })
        .where(`"id" = :recordId AND (${fieldIds.map((fieldId) => sqlNames.field(fieldId)).join(', ')}, NULL) IS DISTINCT FROM (${placeholders.join(', ')}, NULL)`)
        .setParameters({ recordId, ...Object.fromEntries(fieldIds.map((fieldId, index) => [`v${index}`, values[fieldId]])) })
        .returning('*')
    const rows = await selectRows({ manager, source: CHANGED_ROWS, fields })
        .addCommonTableExpression(changed, CHANGED_ROWS)
        .getRawMany<DataRow>()
    return rows[0] ?? null
}

async function deleteRows({ manager, tableId, fields, recordIds }: DeleteRowsParams): Promise<DataRow[]> {
    const deleted = manager.createQueryBuilder()
        .delete()
        .from(sqlNames.dataTablePath(tableId))
        .where('"id" = ANY(CAST(:recordIds AS varchar[]))', { recordIds })
        .returning('*')
    return selectRows({ manager, source: DELETED_ROWS, fields })
        .addCommonTableExpression(deleted, DELETED_ROWS)
        .getRawMany<DataRow>()
}

async function clearRows({ manager, tableId }: DataTableParams): Promise<number> {
    await setLockTimeout({ manager, timeout: TRUNCATE_LOCK_TIMEOUT })
    const recordCount = await lockRecordCount({ manager, tableId })
    await manager.query(`TRUNCATE ${sqlNames.dataTable(tableId)}`)
    await manager.query('UPDATE "table_v2" SET "recordCount" = 0 WHERE "id" = $1', [tableId])
    return recordCount ?? 0
}

async function recountRecords({ manager, tableId }: DataTableParams): Promise<RecountResult | null> {
    await setLockTimeout({ manager, timeout: RECOUNT_LOCK_TIMEOUT })
    const before = await lockRecordCount({ manager, tableId })
    if (isNil(before)) {
        return null
    }
    const after = await countRows({ manager, tableId })
    if (before !== after) {
        await manager.query('UPDATE "table_v2" SET "recordCount" = $2 WHERE "id" = $1', [tableId, after])
    }
    return { before, after }
}

async function setLockTimeout({ manager, timeout }: { manager: EntityManager, timeout: string }): Promise<void> {
    await manager.query(`SET LOCAL lock_timeout = '${timeout}'`)
}

async function lockRecordCount({ manager, tableId }: DataTableParams): Promise<number | null> {
    const counter = await manager.createQueryBuilder()
        .select('counter.recordCount', 'recordCount')
        .from(TableV2Entity, 'counter')
        .where('counter.id = :tableId', { tableId })
        .setLock('pessimistic_write')
        .getRawOne<{ recordCount: number }>()
    return counter?.recordCount ?? null
}

function selectRows({ manager, source, fields }: SelectRowsParams): SelectQueryBuilder<ObjectLiteral> {
    const returnedDropdownFieldIds = fields.filter((field) => field.type === FieldType.STATIC_DROPDOWN).map((field) => field.id)
    const query = manager.createQueryBuilder()
        .select(`${ROW}."id"`, 'id')
        .addSelect(`${ROW}."created"`, 'created')
        .addSelect(`${ROW}."updated"`, 'updated')
        .from(source, ROW)
    for (const field of fields) {
        query.addSelect(fieldSelect(field), field.id)
    }
    for (const fieldId of returnedDropdownFieldIds) {
        query.leftJoin(sqlNames.OPTION_TABLE, sqlNames.optionJoinAliasName(fieldId), `${sqlNames.optionJoinAlias(fieldId)}."id" = ${ROW}.${sqlNames.field(fieldId)}`)
    }
    return query
}

function fieldSelect(field: DataField): string {
    const fieldSql = `${ROW}.${sqlNames.field(field.id)}`
    switch (field.type) {
        case FieldType.STATIC_DROPDOWN:
            return `${sqlNames.optionJoinAlias(field.id)}."value"`
        case FieldType.DATE:
            return `to_char(${fieldSql}, 'YYYY-MM-DD')`
        case FieldType.TEXT:
        case FieldType.NUMBER:
        case FieldType.DATETIME:
            return fieldSql
    }
}

const ROW = sqlNames.DATA_ROW_ALIAS
const ID_COLUMN = 'id'
const INSERTED_ROWS = 'inserted'
const CHANGED_ROWS = 'changed'
const DELETED_ROWS = 'deleted'
const RECOUNT_LOCK_TIMEOUT = '2s'
const COUNTER_LOCK_TIMEOUT = '5s'
const TRUNCATE_LOCK_TIMEOUT = '2s'

export const dataTableDml = {
    increaseRecordCount,
    decreaseRecordCount,
    insertRows,
    getRow,
    listRows,
    countRows,
    updateRow,
    deleteRows,
    clearRows,
    recountRecords,
}

export type DataRow = Record<string, unknown> & {
    id: string
    created: string
    updated: string
}

type DataTableParams = {
    manager: EntityManager
    tableId: string
}

type ListRowsParams = DataTableParams & {
    fields: DataField[]
    filters: DataFilterGroup | undefined
    limit: number
}

type SelectRowsParams = {
    manager: EntityManager
    source: string
    fields: DataField[]
}

type IncreaseRecordCountParams = DataTableParams & {
    count: number
    limit: number | null
}

type DecreaseRecordCountParams = DataTableParams & {
    count: number
}

type InsertRowsParams = DataTableParams & {
    fieldIds: string[]
    returnFields: DataField[]
    rows: { id: string, values: Record<string, string | null> }[]
}

type GetRowParams = DataTableParams & {
    fields: DataField[]
    recordId: string
}

type UpdateRowParams = DataTableParams & {
    fields: DataField[]
    recordId: string
    values: Record<string, string | null>
}

type DeleteRowsParams = DataTableParams & {
    fields: DataField[]
    recordIds: string[]
}

type RecountResult = {
    before: number
    after: number
}
