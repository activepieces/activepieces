import { FieldType, isNil, unique } from '@activepieces/shared'
import { EntityManager } from 'typeorm'
import { DataField, DataFilterCondition, dataTableFilter } from './data-table-filter'
import { CursorStartAfterValues, DataPagePosition, DataSortKey, dataTableOrder, PageDirection } from './data-table-order'
import { sqlNames } from './sql-names'

async function increaseRecordCount({ manager, tableId, count, limit }: IncreaseRecordCountParams): Promise<boolean> {
    await manager.query(`SET LOCAL lock_timeout = '${COUNTER_LOCK_TIMEOUT}'`)
    const rows: unknown[] = await manager.query(
        `WITH increased AS (
            UPDATE "table_v2" SET "recordCount" = "recordCount" + $2
            WHERE "id" = $1 AND ($3::int IS NULL OR "recordCount" + $2 <= $3)
            RETURNING "id"
        ) SELECT "id" FROM increased`,
        [tableId, count, limit],
    )
    return rows.length === 1
}

async function decreaseRecordCount({ manager, tableId, count }: DecreaseRecordCountParams): Promise<void> {
    await manager.query(`SET LOCAL lock_timeout = '${COUNTER_LOCK_TIMEOUT}'`)
    await manager.query('UPDATE "table_v2" SET "recordCount" = GREATEST("recordCount" - $2, 0) WHERE "id" = $1', [tableId, count])
}

async function insertRows({ manager, tableId, fieldIds, returnFields, rows }: InsertRowsParams): Promise<DataRow[]> {
    const valuesPerRow = fieldIds.length + 1
    const params = rows.flatMap((row) => [row.id, ...fieldIds.map((fieldId) => row.values[fieldId] ?? null)])
    const { selectList, optionJoins } = buildSelectSql({ fields: returnFields })
    return manager.query(
        `WITH inserted AS (
            INSERT INTO ${sqlNames.dataTable(tableId)} ("id"${fieldIds.map((fieldId) => `, ${sqlNames.field(fieldId)}`).join('')})
            VALUES ${buildSqlValueSlotRows({ rows, valuesPerRow })}
            RETURNING *
        ) SELECT ${selectList} FROM inserted AS ${ROW} ${optionJoins}`,
        params,
    )
}

async function getRow({ manager, tableId, fields, recordId }: GetRowParams): Promise<DataRow | null> {
    const { selectList, optionJoins } = buildSelectSql({ fields })
    const rows: DataRow[] = await manager.query(
        `SELECT ${selectList} FROM ${sqlNames.dataTable(tableId)} AS ${ROW} ${optionJoins} WHERE ${ROW}."id" = $1`,
        [recordId],
    )
    return rows[0] ?? null
}

async function listRows({ manager, tableId, fields, returnFields, filters, sort, position, limit }: ListRowsParams): Promise<DataPageRow[]> {
    const orderByExpressions = dataTableOrder.buildOrderByExpressions({ sort, direction: position?.direction ?? PageDirection.NEXT })
    const where = dataTableFilter.toWhere({ filters, fields })
    const condition = isNil(position) ? where : dataTableFilter.and([where, dataTableOrder.buildCursorCondition({ sort, orderByExpressions, cursorStartAfterValues: position.cursorStartAfterValues })])
    const sortedDropdownFieldIds = sort.filter((key) => key.type === FieldType.STATIC_DROPDOWN).map((key) => key.fieldId)
    const { selectList, optionJoins } = buildSelectSql({ fields: returnFields, sortedDropdownFieldIds })
    const rows: DataRow[] = await manager.query(
        `SELECT ${selectList}, ${dataTableOrder.pickCursorFields(orderByExpressions)} FROM ${sqlNames.dataTable(tableId)} AS ${ROW} ${optionJoins}
        WHERE ${condition.text}
        ORDER BY ${dataTableOrder.orderByClause(orderByExpressions)}
        LIMIT $${condition.params.length + 1}`,
        [...condition.params, limit],
    )
    return rows.map((row) => ({ row, cursorStartAfterValues: dataTableOrder.readCursorStartAfterValues({ row, sortedFieldCount: sort.length }) }))
}

async function updateRow({ manager, tableId, fields, recordId, values }: UpdateRowParams): Promise<DataRow | null> {
    const fieldIds = Object.keys(values)
    const fieldSqlNames = fieldIds.map((fieldId) => sqlNames.field(fieldId))
    const sqlValueSlots = fieldIds.map((_, index) => `$${index + 2}`)
    const setClause = `SET ${fieldSqlNames.map((field, index) => `${field} = ${sqlValueSlots[index]}`).join(', ')}, "updated" = now()`
    const { selectList, optionJoins } = buildSelectSql({ fields })
    const rows: DataRow[] = await manager.query(
        `WITH changed AS (
            UPDATE ${sqlNames.dataTable(tableId)}
            ${setClause}
            WHERE "id" = $1 AND (${fieldSqlNames.join(', ')}, NULL) IS DISTINCT FROM (${sqlValueSlots.join(', ')}, NULL)
            RETURNING *
        ) SELECT ${selectList} FROM changed AS ${ROW} ${optionJoins}`,
        [recordId, ...fieldIds.map((fieldId) => values[fieldId])],
    )
    return rows[0] ?? null
}

async function deleteRows({ manager, tableId, fields, recordIds }: DeleteRowsParams): Promise<DataRow[]> {
    const { selectList, optionJoins } = buildSelectSql({ fields })
    return manager.query(
        `WITH deleted AS (
            DELETE FROM ${sqlNames.dataTable(tableId)} WHERE "id" = ANY($1::varchar[]) RETURNING *
        ) SELECT ${selectList} FROM deleted AS ${ROW} ${optionJoins}`,
        [recordIds],
    )
}

async function clearRows({ manager, tableId }: { manager: EntityManager, tableId: string }): Promise<number> {
    await manager.query(`SET LOCAL lock_timeout = '${TRUNCATE_LOCK_TIMEOUT}'`)
    const counts: { recordCount: number }[] = await manager.query('SELECT "recordCount" FROM "table_v2" WHERE "id" = $1 FOR UPDATE', [tableId])
    await manager.query(`TRUNCATE ${sqlNames.dataTable(tableId)}`)
    await manager.query('UPDATE "table_v2" SET "recordCount" = 0 WHERE "id" = $1', [tableId])
    return counts[0]?.recordCount ?? 0
}

async function recountRecords({ manager, tableId }: { manager: EntityManager, tableId: string }): Promise<RecountResult | null> {
    await manager.query(`SET LOCAL lock_timeout = '${RECOUNT_LOCK_TIMEOUT}'`)
    const entries: { recordCount: number }[] = await manager.query('SELECT "recordCount" FROM "table_v2" WHERE "id" = $1 FOR UPDATE', [tableId])
    if (entries.length === 0) {
        return null
    }
    const counts: { count: number }[] = await manager.query(`SELECT count(*)::int AS count FROM ${sqlNames.dataTable(tableId)}`)
    const before = entries[0].recordCount
    const after = counts[0].count
    if (before !== after) {
        await manager.query('UPDATE "table_v2" SET "recordCount" = $2 WHERE "id" = $1', [tableId, after])
    }
    return { before, after }
}

function buildSqlValueSlotRows({ rows, valuesPerRow }: { rows: InsertRowsParams['rows'], valuesPerRow: number }): string {
    return rows
        .map((_, rowIndex) => {
            const firstSlot = rowIndex * valuesPerRow + 1
            const sqlValueSlots = Array.from({ length: valuesPerRow }, (_, index) => `$${firstSlot + index}`)
            return `(${sqlValueSlots.join(', ')})`
        })
        .join(', ')
}

function buildSelectSql({ fields, sortedDropdownFieldIds = [] }: BuildSelectSqlParams): SelectSql {
    const fieldSelects = fields.map((field) => `${buildFieldSelect(field)} AS ${sqlNames.quoteIdentifier(field.id)}`)
    const returnedDropdownFieldIds = fields.filter((field) => field.type === FieldType.STATIC_DROPDOWN).map((field) => field.id)
    return {
        selectList: [`${ROW}."id"`, `${ROW}."created"`, `${ROW}."updated"`, ...fieldSelects].join(', '),
        optionJoins: unique([...returnedDropdownFieldIds, ...sortedDropdownFieldIds]).map(buildOptionJoin).join(' '),
    }
}

function buildFieldSelect(field: DataField): string {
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

function buildOptionJoin(fieldId: string): string {
    const option = sqlNames.optionJoinAlias(fieldId)
    return `LEFT JOIN "table_v2_field_option" AS ${option} ON ${option}."id" = ${ROW}.${sqlNames.field(fieldId)}`
}

const ROW = sqlNames.DATA_ROW_ALIAS
const RECOUNT_LOCK_TIMEOUT = '2s'
const COUNTER_LOCK_TIMEOUT = '5s'
const TRUNCATE_LOCK_TIMEOUT = '2s'

export const dataTableDml = {
    increaseRecordCount,
    decreaseRecordCount,
    insertRows,
    getRow,
    listRows,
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

export type DataPageRow = {
    row: DataRow
    cursorStartAfterValues: CursorStartAfterValues
}

type ListRowsParams = {
    manager: EntityManager
    tableId: string
    fields: DataField[]
    returnFields: DataField[]
    filters: DataFilterCondition[][]
    sort: DataSortKey[]
    position: DataPagePosition | null
    limit: number
}

type BuildSelectSqlParams = {
    fields: DataField[]
    sortedDropdownFieldIds?: string[]
}

type SelectSql = {
    selectList: string
    optionJoins: string
}

type IncreaseRecordCountParams = {
    manager: EntityManager
    tableId: string
    count: number
    limit: number | null
}

type DecreaseRecordCountParams = {
    manager: EntityManager
    tableId: string
    count: number
}

type InsertRowsParams = {
    manager: EntityManager
    tableId: string
    fieldIds: string[]
    returnFields: DataField[]
    rows: { id: string, values: Record<string, string | null> }[]
}

type GetRowParams = {
    manager: EntityManager
    tableId: string
    fields: DataField[]
    recordId: string
}

type UpdateRowParams = {
    manager: EntityManager
    tableId: string
    fields: DataField[]
    recordId: string
    values: Record<string, string | null>
}

type DeleteRowsParams = {
    manager: EntityManager
    tableId: string
    fields: DataField[]
    recordIds: string[]
}

type RecountResult = {
    before: number
    after: number
}
