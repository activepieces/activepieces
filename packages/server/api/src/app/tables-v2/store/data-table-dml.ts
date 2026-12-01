import { FieldType, TableV2FilterCondition } from '@activepieces/shared'
import { EntityManager } from 'typeorm'
import { DataColumn, dataTableFilter } from './data-table-filter'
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

async function insertRows({ manager, tableId, fieldIds, returnColumns, rows }: InsertRowsParams): Promise<DataRow[]> {
    const columnCount = fieldIds.length + 1
    const params = rows.flatMap((row) => [row.id, ...fieldIds.map((fieldId) => row.values[fieldId] ?? null)])
    const { selectList, optionJoins } = buildSelectSql(returnColumns)
    return manager.query(
        `WITH inserted AS (
            INSERT INTO ${sqlNames.dataTable(tableId)} ("id"${fieldIds.map((fieldId) => `, ${sqlNames.fieldColumn(fieldId)}`).join('')})
            VALUES ${buildSqlValueSlotRows({ rows, columnCount })}
            RETURNING *
        ) SELECT ${selectList} FROM inserted AS ${ROW} ${optionJoins}`,
        params,
    )
}

async function getRow({ manager, tableId, columns, recordId }: GetRowParams): Promise<DataRow | null> {
    const { selectList, optionJoins } = buildSelectSql(columns)
    const rows: DataRow[] = await manager.query(
        `SELECT ${selectList} FROM ${sqlNames.dataTable(tableId)} AS ${ROW} ${optionJoins} WHERE ${ROW}."id" = $1`,
        [recordId],
    )
    return rows[0] ?? null
}

async function listRows({ manager, tableId, columns, limit, filter }: ListRowsParams): Promise<DataRow[]> {
    const { selectList, optionJoins } = buildSelectSql(columns)
    const where = dataTableFilter.toWhere({ filter, columns })
    return manager.query(
        `SELECT ${selectList} FROM ${sqlNames.dataTable(tableId)} AS ${ROW} ${optionJoins}
        WHERE ${where.text}
        ORDER BY ${ROW}."created", ${ROW}."seq"
        LIMIT $${where.params.length + 1}`,
        [...where.params, limit],
    )
}

async function updateRow({ manager, tableId, columns, recordId, values }: UpdateRowParams): Promise<DataRow | null> {
    const changedIds = Object.keys(values)
    const changedColumns = changedIds.map((fieldId) => sqlNames.fieldColumn(fieldId))
    const sqlValueSlots = changedIds.map((_, index) => `$${index + 2}`)
    const { selectList, optionJoins } = buildSelectSql(columns)
    const rows: DataRow[] = await manager.query(
        `WITH changed AS (
            UPDATE ${sqlNames.dataTable(tableId)}
            SET ${changedColumns.map((column, index) => `${column} = ${sqlValueSlots[index]}`).join(', ')}, "updated" = now()
            WHERE "id" = $1 AND (${changedColumns.join(', ')}, NULL) IS DISTINCT FROM (${sqlValueSlots.join(', ')}, NULL)
            RETURNING *
        ) SELECT ${selectList} FROM changed AS ${ROW} ${optionJoins}`,
        [recordId, ...changedIds.map((fieldId) => values[fieldId])],
    )
    return rows[0] ?? null
}

async function deleteRows({ manager, tableId, columns, recordIds }: DeleteRowsParams): Promise<DataRow[]> {
    const { selectList, optionJoins } = buildSelectSql(columns)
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

function buildSqlValueSlotRows({ rows, columnCount }: { rows: InsertRowsParams['rows'], columnCount: number }): string {
    return rows
        .map((_, rowIndex) => {
            const firstSlot = rowIndex * columnCount + 1
            const sqlValueSlots = Array.from({ length: columnCount }, (_, index) => `$${firstSlot + index}`)
            return `(${sqlValueSlots.join(', ')})`
        })
        .join(', ')
}

function buildSelectSql(columns: DataColumn[]): SelectSql {
    const parts = columns.map((column, index) => {
        const alias = sqlNames.quoteIdentifier(column.id)
        if (column.type !== FieldType.STATIC_DROPDOWN) {
            return { select: `${ROW}.${sqlNames.fieldColumn(column.id)} AS ${alias}`, join: null }
        }
        const option = `o${index}`
        return {
            select: `${option}."value" AS ${alias}`,
            join: `LEFT JOIN "table_v2_field_option" AS ${option} ON ${option}."id" = ${ROW}.${sqlNames.fieldColumn(column.id)}`,
        }
    })
    return {
        selectList: [`${ROW}."id"`, `${ROW}."created"`, `${ROW}."updated"`, ...parts.map((part) => part.select)].join(', '),
        optionJoins: parts.flatMap((part) => part.join === null ? [] : [part.join]).join(' '),
    }
}

const ROW = 'r'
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
    created: Date | string
    updated: Date | string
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
    returnColumns: DataColumn[]
    rows: { id: string, values: Record<string, string | null> }[]
}

type GetRowParams = {
    manager: EntityManager
    tableId: string
    columns: DataColumn[]
    recordId: string
}

type ListRowsParams = {
    manager: EntityManager
    tableId: string
    columns: DataColumn[]
    limit: number
    filter: TableV2FilterCondition[][]
}

type UpdateRowParams = {
    manager: EntityManager
    tableId: string
    columns: DataColumn[]
    recordId: string
    values: Record<string, string | null>
}

type DeleteRowsParams = {
    manager: EntityManager
    tableId: string
    columns: DataColumn[]
    recordIds: string[]
}

type RecountResult = {
    before: number
    after: number
}
