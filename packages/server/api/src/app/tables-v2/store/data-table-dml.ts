import { isNil } from '@activepieces/shared'
import { EntityManager } from 'typeorm'
import { TableV2Entity } from '../table/table-v2.entity'
import { sqlNames } from './sql-names'

async function countRows({ manager, tableId }: DataTableParams): Promise<number> {
    const counted = await manager.createQueryBuilder()
        .select('CAST(count(*) AS int)', 'count')
        .from(sqlNames.dataTablePath(tableId), ROW)
        .getRawOne<{ count: number }>()
    return counted?.count ?? 0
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

const ROW = sqlNames.DATA_ROW_ALIAS
const RECOUNT_LOCK_TIMEOUT = '2s'

export const dataTableDml = {
    countRows,
    recountRecords,
}

type DataTableParams = {
    manager: EntityManager
    tableId: string
}

type RecountResult = {
    before: number
    after: number
}
