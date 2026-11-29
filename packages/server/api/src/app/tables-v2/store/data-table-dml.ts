import { EntityManager } from 'typeorm'
import { sqlNames } from './sql-names'

async function applyDateRules({ manager }: { manager: EntityManager }): Promise<void> {
    await manager.query('SELECT set_config(\'DateStyle\', \'ISO, MDY\', true), set_config(\'TimeZone\', \'UTC\', true)')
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

const RECOUNT_LOCK_TIMEOUT = '2s'

export const dataTableDml = {
    applyDateRules,
    recountRecords,
}

type RecountResult = {
    before: number
    after: number
}
