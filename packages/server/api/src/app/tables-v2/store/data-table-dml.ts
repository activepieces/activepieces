import { EntityManager } from 'typeorm'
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

async function insertRows({ manager, tableId, fieldIds, returnFieldIds, rows }: InsertRowsParams): Promise<DataRow[]> {
    const width = fieldIds.length + 1
    const tuples = rows.map((_, rowIndex) => `(${Array.from({ length: width }, (_, column) => `$${rowIndex * width + column + 1}`).join(', ')})`)
    const params = rows.flatMap((row) => [row.id, ...fieldIds.map((fieldId) => row.values[fieldId] ?? null)])
    return manager.query(
        `INSERT INTO ${sqlNames.dataTable(tableId)} ("id"${fieldIds.map((fieldId) => `, ${sqlNames.fieldColumn(fieldId)}`).join('')})
        VALUES ${tuples.join(', ')}
        RETURNING ${selectList(returnFieldIds)}`,
        params,
    )
}

async function getRow({ manager, tableId, fieldIds, recordId }: GetRowParams): Promise<DataRow | null> {
    const rows: DataRow[] = await manager.query(`SELECT ${selectList(fieldIds)} FROM ${sqlNames.dataTable(tableId)} WHERE "id" = $1`, [recordId])
    return rows[0] ?? null
}

async function listRows({ manager, tableId, fieldIds, limit }: ListRowsParams): Promise<DataRow[]> {
    return manager.query(`SELECT ${selectList(fieldIds)} FROM ${sqlNames.dataTable(tableId)} ORDER BY "created", "seq" LIMIT $1`, [limit])
}

async function updateRow({ manager, tableId, fieldIds, recordId, values }: UpdateRowParams): Promise<DataRow | null> {
    const changedIds = Object.keys(values)
    const columns = changedIds.map((fieldId) => sqlNames.fieldColumn(fieldId))
    const slots = changedIds.map((_, index) => `$${index + 2}`)
    const rows: DataRow[] = await manager.query(
        `WITH changed AS (
            UPDATE ${sqlNames.dataTable(tableId)}
            SET ${columns.map((column, index) => `${column} = ${slots[index]}`).join(', ')}, "updated" = now()
            WHERE "id" = $1 AND (${columns.join(', ')}, NULL) IS DISTINCT FROM (${slots.join(', ')}, NULL)
            RETURNING ${selectList(fieldIds)}
        ) SELECT * FROM changed`,
        [recordId, ...changedIds.map((fieldId) => values[fieldId])],
    )
    return rows[0] ?? null
}

async function deleteRows({ manager, tableId, fieldIds, recordIds }: DeleteRowsParams): Promise<DataRow[]> {
    return manager.query(
        `WITH deleted AS (
            DELETE FROM ${sqlNames.dataTable(tableId)} WHERE "id" = ANY($1::varchar[]) RETURNING ${selectList(fieldIds)}
        ) SELECT * FROM deleted`,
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

function selectList(fieldIds: string[]): string {
    return ['"id"', '"created"', '"updated"', ...fieldIds.map((fieldId) => `${sqlNames.fieldColumn(fieldId)} AS ${sqlNames.quoteIdentifier(fieldId)}`)].join(', ')
}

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
    returnFieldIds: string[]
    rows: { id: string, values: Record<string, string | null> }[]
}

type GetRowParams = {
    manager: EntityManager
    tableId: string
    fieldIds: string[]
    recordId: string
}

type ListRowsParams = {
    manager: EntityManager
    tableId: string
    fieldIds: string[]
    limit: number
}

type UpdateRowParams = {
    manager: EntityManager
    tableId: string
    fieldIds: string[]
    recordId: string
    values: Record<string, string | null>
}

type DeleteRowsParams = {
    manager: EntityManager
    tableId: string
    fieldIds: string[]
    recordIds: string[]
}

type RecountResult = {
    before: number
    after: number
}
