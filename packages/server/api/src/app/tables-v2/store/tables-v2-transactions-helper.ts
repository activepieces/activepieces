export const TABLES_V2_LOCK_TIMEOUT = '3s'
import { tryCatch } from '@activepieces/shared'
import { EntityManager } from 'typeorm'
import { databaseConnection } from '../../database/database-connection'
import { system } from '../../helper/system/system'
import { AppSystemProp } from '../../helper/system/system-props'
import { tableV2Errors } from '../table-v2-errors'

async function transaction<T>({ access, operation }: TransactionParams<T>): Promise<T> {
    const { data, error } = await tryCatch(() => databaseConnection().transaction(async (manager) => {
        await manager.query('SELECT set_config(\'statement_timeout\', $1, true)', [String(statementTimeoutMs(access))])
        return operation(manager)
    }))
    if (error === null) {
        return data
    }
    throw tableV2Errors.toRecordsError(error)
}

function statementTimeoutMs(access: TablesAccess): number {
    return access === TablesAccess.READ
        ? system.getNumberOrThrow(AppSystemProp.TABLES_QUERY_TIMEOUT_MS)
        : WRITE_TIMEOUT_MS
}

const WRITE_TIMEOUT_MS = 30_000

export const tablesV2TransactionsHelper = {
    transaction,
}

export const TABLES_V2_LOCK_TIMEOUT = '3s'

export enum TablesAccess {
    READ = 'READ',
    WRITE = 'WRITE',
}

type TransactionParams<T> = {
    access: TablesAccess
    operation: (manager: EntityManager) => Promise<T>
}
