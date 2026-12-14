import { isNil, spreadIfDefined, tryCatch } from '@activepieces/core-utils'
import { createLogger, wideEvent } from '@activepieces/server-utils'
import { FastifyBaseLogger } from 'fastify'
import { DataSource, QueryRunner } from 'typeorm'
import { BackgroundMigration } from './background-migration'
import { databaseConnection, migrationDatabaseConnection } from './database-connection'
import { BackgroundMigrationNotCompleteError } from './migration-helpers'
import { getBackgroundMigrations } from './postgres-connection'
import { distributedLock } from './redis-connections'

export const backgroundMigrationRunner = {
    async ensureTable({ dataSource }: { dataSource?: DataSource } = {}): Promise<void> {
        const ds = dataSource ?? databaseConnection()
        await ensureBackgroundMigrationsTable(ds)
    },

    listNames(): string[] {
        return getBackgroundMigrations().map(MigrationClass => new MigrationClass().name)
    },

    async run({
        log,
        migrations,
        dataSource,
        expectedMigrations,
    }: {
        log: FastifyBaseLogger
        migrations?: (new () => BackgroundMigration)[]
        dataSource?: DataSource
        expectedMigrations?: string[]
    }): Promise<void> {
        const ds = dataSource ?? databaseConnection()
        const source = migrations ?? getBackgroundMigrations()
        const sourceNames = new Set(source.map(MigrationClass => new MigrationClass().name))
        const unknownMigrations = (expectedMigrations ?? []).filter(name => !sourceNames.has(name))
        if (unknownMigrations.length > 0) {
            throw new Error(`This server does not ship background migrations ${unknownMigrations.join(', ')}; an older version picked up the job during a rolling upgrade, so it is retried for a newer server`)
        }
        await ensureBackgroundMigrationsTable(ds)
        const completed = await getCompletedNames(ds)
        const pending = source
            .map(MigrationClass => new MigrationClass())
            .filter(instance => !completed.has(instance.name))

        log.info({ migration: { pendingCount: pending.length } }, '[backgroundMigrationRunner] Starting run')
        wideEvent.set({ migration: { pendingCount: pending.length } })

        for (const migration of pending) {
            await runOne({ migration, log, dataSource: ds })
        }
    },

    async runMigrationsWithCatchup({
        dataSource,
        log,
    }: {
        dataSource: DataSource
        log: FastifyBaseLogger
    }): Promise<void> {
        await ensureBackgroundMigrationsTable(dataSource)
        for (let attempt = 1; attempt <= MAX_CATCHUP_ATTEMPTS; attempt++) {
            const { error } = await tryCatch(async () => dataSource.runMigrations())
            if (!error) return
            if (!(error instanceof BackgroundMigrationNotCompleteError)) throw error
            const name = new error.migration().name
            log.info({ migration: { name } }, '[runMigrationsWithCatchup] Catching up prior-release backfill before retrying blocking migrations')
            const { error: catchupError } = await tryCatch(async () =>
                backgroundMigrationRunner.run({ log, migrations: [error.migration], dataSource }),
            )
            if (catchupError) {
                throw new Error(
                    `Boot catchup for background migration "${name}" failed. See background_migrations.last_error.`,
                    { cause: catchupError },
                )
            }
        }
        throw new Error(`runMigrationsWithCatchup exceeded ${MAX_CATCHUP_ATTEMPTS} attempts; too many distinct backfill dependencies or a loop`)
    },

    async getStatus({
        migrations,
        dataSource,
    }: {
        migrations?: (new () => BackgroundMigration)[]
        dataSource?: DataSource
    } = {}): Promise<BackgroundMigrationStatus> {
        const { data, error } = await tryCatch(async () => {
            const ds = dataSource ?? databaseConnection()
            const source = migrations ?? getBackgroundMigrations()
            const sourceNames = source.map(MigrationClass => new MigrationClass().name)
            const pendingCount = (await backgroundMigrationRunner.listPending({ migrations: source, dataSource: ds })).length
            const failedMigration = await getLatestFailure(ds, sourceNames)
            return {
                pendingCount,
                completedCount: source.length - pendingCount,
                error: null,
                failedMigration,
            }
        })
        if (error) {
            return { pendingCount: 0, completedCount: 0, error: error instanceof Error ? error.message : String(error), failedMigration: null }
        }
        return data
    },

    async listPending({
        migrations,
        dataSource,
    }: {
        migrations?: (new () => BackgroundMigration)[]
        dataSource?: DataSource
    } = {}): Promise<string[]> {
        const ds = dataSource ?? databaseConnection()
        const source = migrations ?? getBackgroundMigrations()
        await ensureBackgroundMigrationsTable(ds)
        const completed = await getCompletedNames(ds)
        return source.map(MigrationClass => new MigrationClass().name).filter(name => !completed.has(name))
    },
}

async function runOne({
    migration,
    log,
    dataSource,
}: {
    migration: BackgroundMigration
    log: FastifyBaseLogger
    dataSource: DataSource
}): Promise<void> {
    await distributedLock(log).runExclusive({
        key: backgroundMigrationLockKey(migration.name),
        timeoutInSeconds: BACKGROUND_MIGRATION_LOCK_TIMEOUT_SECONDS,
        fn: async () => {
            const completed = await getCompletedNames(dataSource)
            if (completed.has(migration.name)) {
                log.info({ migration: { name: migration.name } }, '[backgroundMigrationRunner] Migration already completed under another lock holder, skipping')
                return
            }
            wideEvent.set({ migration: { name: migration.name } })
            await wideEvent.timed({
                name: 'backgroundMigration',
                fn: () => executeMigrationBody({ migration, log, dataSource }),
            })
        },
    })
}

async function executeMigrationBody({
    migration,
    log,
    dataSource,
}: {
    migration: BackgroundMigration
    log: FastifyBaseLogger
    dataSource: DataSource
}): Promise<void> {
    const startedAt = Date.now()
    let finished = false
    let backendPid: number | undefined
    emitProgress({ migrationName: migration.name, phase: 'started' })
    const heartbeat = setInterval(() => {
        emitHeartbeat({ migrationName: migration.name, startedAt, backendPid, isFinished: () => finished }).catch(() => undefined)
    }, BACKGROUND_MIGRATION_HEARTBEAT_INTERVAL_MS)
    try {
        const executionDs = await migrationDatabaseConnection()
        const queryRunner = executionDs.createQueryRunner()
        try {
            backendPid = await readBackendPid({ queryRunner })
            await migration.up(queryRunner)
        }
        finally {
            await queryRunner.release()
        }
    }
    catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        const { error: recordError } = await tryCatch(async () => dataSource.query(
            `INSERT INTO "${BACKGROUND_MIGRATIONS_TABLE}" ("name", "failed_at", "last_error") VALUES ($1, NOW(), $2)
             ON CONFLICT ("name") DO UPDATE SET "failed_at" = NOW(), "last_error" = EXCLUDED."last_error"`,
            [migration.name, message],
        ))
        if (recordError) {
            log.error({ migration: { name: migration.name }, error: recordError instanceof Error ? recordError.message : String(recordError) }, '[backgroundMigrationRunner] Failed to persist migration failure; original error follows')
        }
        emitProgress({ migrationName: migration.name, phase: 'failed', elapsedMs: Date.now() - startedAt, error })
        throw error
    }
    finally {
        finished = true
        clearInterval(heartbeat)
    }

    await dataSource.query(
        `INSERT INTO "${BACKGROUND_MIGRATIONS_TABLE}" ("name", "executed_at") VALUES ($1, NOW())
         ON CONFLICT ("name") DO UPDATE SET "executed_at" = NOW(), "failed_at" = NULL, "last_error" = NULL`,
        [migration.name],
    )
    emitProgress({ migrationName: migration.name, phase: 'completed', elapsedMs: Date.now() - startedAt })
}

function emitProgress({ migrationName, phase, elapsedMs, error, details }: EmitProgressParams): void {
    const logger = createLogger({
        event: 'background-migration.progress',
        migration: { name: migrationName, phase, ...spreadIfDefined('elapsedMs', elapsedMs), ...details },
    })
    if (!isNil(error)) {
        logger.error(error instanceof Error ? error : new Error(String(error)))
    }
    logger.emit({ _forceKeep: true })
}

async function emitHeartbeat({ migrationName, startedAt, backendPid, isFinished }: EmitHeartbeatParams): Promise<void> {
    const createIndexProgress = isNil(backendPid) ? undefined : await readCreateIndexProgress({ backendPid })
    if (isFinished()) {
        return
    }
    emitProgress({
        migrationName,
        phase: 'running',
        elapsedMs: Date.now() - startedAt,
        details: isNil(createIndexProgress) ? undefined : { createIndexProgress },
    })
}

async function readBackendPid({ queryRunner }: { queryRunner: QueryRunner }): Promise<number | undefined> {
    const { data } = await tryCatch(async () => {
        const rows: unknown = await queryRunner.query('SELECT pg_backend_pid() AS "pid"')
        if (!Array.isArray(rows) || rows.length === 0) return undefined
        const [row] = rows
        if (row === null || typeof row !== 'object' || !('pid' in row) || typeof row.pid !== 'number') return undefined
        return row.pid
    })
    return data ?? undefined
}

async function readCreateIndexProgress({ backendPid }: { backendPid: number }): Promise<unknown[] | undefined> {
    const { data } = await tryCatch(async () => Promise.race([
        queryCreateIndexProgress({ backendPid }),
        rejectAfter({ ms: BACKGROUND_MIGRATION_PROGRESS_READ_TIMEOUT_MS }),
    ]))
    return data ?? undefined
}

async function queryCreateIndexProgress({ backendPid }: { backendPid: number }): Promise<unknown[] | undefined> {
    const executionDs = await migrationDatabaseConnection()
    const rows: unknown = await executionDs.query(
        `SELECT p."phase",
                p."index_relid"::regclass::text AS "indexName",
                p."blocks_done" AS "blocksDone",
                p."blocks_total" AS "blocksTotal",
                p."tuples_done" AS "tuplesDone",
                p."tuples_total" AS "tuplesTotal"
           FROM pg_stat_progress_create_index p
          WHERE p."pid" = $1`,
        [backendPid],
    )
    return Array.isArray(rows) && rows.length > 0 ? rows : undefined
}

function rejectAfter({ ms }: { ms: number }): Promise<never> {
    return new Promise((_resolve, reject) => {
        setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms).unref()
    })
}

async function ensureBackgroundMigrationsTable(dataSource: DataSource): Promise<void> {
    await dataSource.query(
        `CREATE TABLE IF NOT EXISTS "${BACKGROUND_MIGRATIONS_TABLE}" (
            "id" BIGSERIAL PRIMARY KEY,
            "name" TEXT NOT NULL UNIQUE,
            "executed_at" TIMESTAMPTZ NULL,
            "failed_at" TIMESTAMPTZ NULL,
            "last_error" TEXT NULL
        )`,
    )
}

async function getCompletedNames(dataSource: DataSource): Promise<Set<string>> {
    const rows: unknown = await dataSource.query(
        `SELECT "name" FROM "${BACKGROUND_MIGRATIONS_TABLE}" WHERE "executed_at" IS NOT NULL`,
    )
    const names = new Set<string>()
    if (!Array.isArray(rows)) return names
    for (const row of rows) {
        if (row !== null && typeof row === 'object' && 'name' in row && typeof row.name === 'string') {
            names.add(row.name)
        }
    }
    return names
}

async function getLatestFailure(dataSource: DataSource, sourceNames: string[]): Promise<FailedBackgroundMigration | null> {
    if (sourceNames.length === 0) return null
    const rows: unknown = await dataSource.query(
        `SELECT "name", "failed_at", "last_error"
           FROM "${BACKGROUND_MIGRATIONS_TABLE}"
          WHERE "executed_at" IS NULL
            AND "failed_at" IS NOT NULL
            AND "name" = ANY($1)
          ORDER BY "failed_at" DESC
          LIMIT 1`,
        [sourceNames],
    )
    if (!Array.isArray(rows) || rows.length === 0) return null
    const [row] = rows
    if (row === null || typeof row !== 'object') return null
    if (!('name' in row) || typeof row.name !== 'string') return null
    if (!('failed_at' in row)) return null
    if (!('last_error' in row) || typeof row.last_error !== 'string') return null
    const failedAt = row.failed_at instanceof Date ? row.failed_at.toISOString() : String(row.failed_at)
    return { name: row.name, failedAt, lastError: row.last_error }
}

const MAX_CATCHUP_ATTEMPTS = 10

export const backgroundMigrationLockKey = (migrationName: string): string => `background_migration:${migrationName}`
export const BACKGROUND_MIGRATION_LOCK_TIMEOUT_SECONDS = 240
export const BACKGROUND_MIGRATION_HEARTBEAT_INTERVAL_MS = 5 * 60 * 1000
export const BACKGROUND_MIGRATION_PROGRESS_READ_TIMEOUT_MS = 10_000

export const BACKGROUND_MIGRATIONS_TABLE = 'background_migrations'

export type FailedBackgroundMigration = {
    name: string
    failedAt: string
    lastError: string
}

export type BackgroundMigrationStatus = {
    pendingCount: number
    completedCount: number
    error: string | null
    failedMigration: FailedBackgroundMigration | null
}

type BackgroundMigrationPhase = 'started' | 'running' | 'completed' | 'failed'

type EmitProgressParams = {
    migrationName: string
    phase: BackgroundMigrationPhase
    elapsedMs?: number
    error?: unknown
    details?: Record<string, unknown>
}

type EmitHeartbeatParams = {
    migrationName: string
    startedAt: number
    backendPid: number | undefined
    isFinished: () => boolean
}
