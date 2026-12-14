import { isNil } from '@activepieces/shared'
import { EntityManager } from 'typeorm'
import { tableV2Service } from '../table/table-v2.service'
import { sqlNames } from './sql-names'

async function recountRecords({ manager, tableId }: DataTableParams): Promise<RecountResult | null> {
    const lockedTable = await tableV2Service.lockOne({ where: { id: tableId }, manager })
    if (isNil(lockedTable)) {
        return null
    }
    const before = lockedTable.recordCount
    const after = await countRows({ manager, tableId })
    if (before !== after) {
        await manager.query('UPDATE "table_v2" SET "recordCount" = $2 WHERE "id" = $1', [tableId, after])
    }
    return { before, after }
}

async function countRows({ manager, tableId }: DataTableParams): Promise<number> {
    const counted = await manager.createQueryBuilder()
        .select('CAST(count(*) AS int)', 'count')
        .from(sqlNames.dataTablePath(tableId), ROW)
        .getRawOne<{ count: number }>()
    return counted?.count ?? 0
}

const ROW = sqlNames.DATA_ROW_ALIAS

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
