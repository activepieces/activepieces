import { ActivepiecesError, ErrorCode, isNil, tryCatch } from '@activepieces/shared'
import { DataSource, EntityManager } from 'typeorm'
import { databaseConnection } from '../../database/database-connection'
import { system } from '../../helper/system/system'
import { AppSystemProp } from '../../helper/system/system-props'
import { tableV2Errors } from '../table-v2-errors'

async function transaction<T>({ access, operation }: TransactionParams<T>): Promise<T> {
    const dataSource = await connection()
    const { data, error } = await tryCatch(() => dataSource.transaction(async (manager) => {
        await manager.query('SELECT set_config(\'statement_timeout\', $1, true)', [String(statementTimeoutMs(access))])
        return operation(manager)
    }))
    if (error === null) {
        return data
    }
    if (error instanceof Error && error.message.includes(POOL_WAIT_TIMEOUT_MESSAGE)) {
        throw new ActivepiecesError({
            code: ErrorCode.TABLES_BUSY,
            params: { message: `Tables are busy right now. Try again in ${BUSY_RETRY_AFTER_SECONDS} seconds.`, retryAfterSeconds: BUSY_RETRY_AFTER_SECONDS },
        })
    }
    throw tableV2Errors.toRecordsError(error)
}

async function destroy(): Promise<void> {
    const pending = state.dataSource
    state.dataSource = null
    const dataSource = isNil(pending) ? null : await pending
    if (!isNil(dataSource) && dataSource !== databaseConnection() && dataSource.isInitialized) {
        await dataSource.destroy()
    }
}

function connection(): Promise<DataSource> {
    if (isNil(state.dataSource)) {
        state.dataSource = openConnection().catch((error: unknown) => {
            state.dataSource = null
            throw error
        })
    }
    return state.dataSource
}

async function openConnection(): Promise<DataSource> {
    const main = databaseConnection()
    const options = main.options
    if (options.type !== 'postgres' || !isNil(options.driver)) {
        return main
    }
    const dedicated = new DataSource({
        ...options,
        poolSize: poolSize(options.poolSize),
        migrations: [],
        migrationsRun: false,
        extra: { ...options.extra, connectionTimeoutMillis: POOL_WAIT_MS },
    })
    return dedicated.initialize()
}

function poolSize(mainPoolSize: number | undefined): number {
    const configured = system.getNumber(AppSystemProp.TABLES_POSTGRES_POOL_SIZE)
    if (!isNil(configured)) {
        return configured
    }
    return Math.max(1, Math.floor((mainPoolSize ?? NODE_POSTGRES_DEFAULT_POOL_SIZE) / 2))
}

function statementTimeoutMs(access: TablesAccess): number {
    return access === TablesAccess.READ
        ? system.getNumberOrThrow(AppSystemProp.TABLES_QUERY_TIMEOUT_MS)
        : WRITE_TIMEOUT_MS
}

const state: { dataSource: Promise<DataSource> | null } = { dataSource: null }
const NODE_POSTGRES_DEFAULT_POOL_SIZE = 10
const POOL_WAIT_MS = 2_000
const POOL_WAIT_TIMEOUT_MESSAGE = 'timeout exceeded when trying to connect'
const WRITE_TIMEOUT_MS = 30_000
const BUSY_RETRY_AFTER_SECONDS = 5

export const tablesDatabase = {
    transaction,
    destroy,
}

export enum TablesAccess {
    READ = 'READ',
    WRITE = 'WRITE',
}

type TransactionParams<T> = {
    access: TablesAccess
    operation: (manager: EntityManager) => Promise<T>
}
