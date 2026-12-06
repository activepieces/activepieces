import { isNil } from '@activepieces/core-utils'
import { BreakingChangeImpact, BuiltInUpgradeCheckId, UpgradeFindingLevel, UpgradeReportItem, UpgradeReportItemStatus } from '@activepieces/shared'
import { DataSource } from 'typeorm'
import { databaseConnection, migrationDatabaseConnection } from '../../database/database-connection'
import { BuiltInUpgradeCheck, BuiltInUpgradeCheckParams, StatementTimeout } from '../built-in-checks'
import { migrationsCheck } from './migrations-check'

async function run({ runningTag, runningEntry, target, entries, statementTimeouts }: BuiltInUpgradeCheckParams): Promise<UpgradeReportItem[]> {
    const releases = migrationsCheck.releasesWithMigrations({ entries, runningTag, runningEntry })
    const blocking = releases.reduce((total, entry) => total + entry.migrations.blocking, 0)
    const background = releases.reduce((total, entry) => total + entry.migrations.background, 0)
    if (blocking + background === 0) {
        return []
    }
    const connections = await migrationConnections({ blocking, background })
    const timed = await Promise.all(connections.map(async (connection) => ({ ...connection, timeout: await cachedTimeout({ ds: connection.ds, cache: statementTimeouts }) })))
    const active = timed.filter((connection) => connection.timeout.ms !== 0)
    const base = {
        noteId: BuiltInUpgradeCheckId.STATEMENT_TIMEOUT,
        release: target,
        title: 'statement_timeout must not cancel the upgrade migrations',
        impact: BreakingChangeImpact.BLOCKS_UPGRADE,
    }
    if (active.length === 0) {
        return [{ ...base, status: UpgradeReportItemStatus.PASS, findings: [] }]
    }
    const parts = active.map((connection) => `${display({ timeout: connection.timeout })} ${connection.timeout.where} for ${connection.label}, which runs ${migrationsText({ blocking: connection.blocking, background: connection.background })}`)
    return [{
        ...base,
        status: UpgradeReportItemStatus.AFFECTED,
        findings: [{
            noteId: base.noteId,
            checkId: BuiltInUpgradeCheckId.STATEMENT_TIMEOUT,
            impact: BreakingChangeImpact.BLOCKS_UPGRADE,
            level: UpgradeFindingLevel.AFFECTED,
            subject: {},
            detail: `statement_timeout is ${parts.join(', and ')}. Postgres cancels any statement that runs longer, so set statement_timeout to 0 for that database role before upgrading`,
        }],
    }]
}

async function migrationConnections({ blocking, background }: { blocking: number, background: number }): Promise<MigrationConnection[]> {
    const app = databaseConnection()
    const migration = background > 0 ? await migrationDatabaseConnection() : app
    if (migration === app) {
        return [{ ds: app, label: APP_CONNECTION, blocking, background }]
    }
    return [
        { ds: app, label: APP_CONNECTION, blocking, background: 0 },
        { ds: migration, label: 'the AP_POSTGRES_MIGRATION_URL connection', blocking: 0, background },
    ].filter((connection) => connection.blocking + connection.background > 0)
}

async function cachedTimeout({ ds, cache }: { ds: DataSource, cache: Map<DataSource, Promise<StatementTimeout>> | undefined }): Promise<StatementTimeout> {
    const cached = cache?.get(ds)
    if (!isNil(cached)) {
        return cached
    }
    const read = effectiveTimeout({ ds })
    cache?.set(ds, read)
    return read
}

async function effectiveTimeout({ ds }: { ds: DataSource }): Promise<StatementTimeout> {
    const current: CurrentRow[] = await ds.query('SELECT setting AS "value", source AS "source" FROM pg_settings WHERE name = $1', ['statement_timeout'])
    const stored: StoredRow[] = await ds.query(`SELECT CASE WHEN s.setrole = 0 THEN 'on the database' WHEN s.setdatabase = 0 THEN 'on the role' ELSE 'on the role in this database' END AS "where",
        substring(o.cfg from '^statement_timeout=(.*)$') AS "value"
        FROM pg_db_role_setting s CROSS JOIN LATERAL unnest(s.setconfig) AS o(cfg)
        WHERE o.cfg LIKE 'statement_timeout=%'
        AND s.setrole IN (0, (SELECT oid FROM pg_roles WHERE rolname = current_user))
        AND s.setdatabase IN (0, (SELECT oid FROM pg_database WHERE datname = current_database()))
        ORDER BY (s.setrole <> 0)::int * 2 + (s.setdatabase <> 0)::int DESC
        LIMIT 1`)
    const session = current[0]
    const winner = stored[0]
    if (!isNil(winner) && (isNil(session) || !CONNECTION_SOURCES.includes(session.source))) {
        return { where: winner.where, raw: winner.value, ms: toMs({ raw: winner.value }) }
    }
    if (isNil(session)) {
        return { where: '', raw: '0', ms: 0 }
    }
    return { where: SOURCE_PLACES[session.source] ?? 'on the Postgres server', raw: session.value, ms: toMs({ raw: session.value }) }
}

function migrationsText({ blocking, background }: { blocking: number, background: number }): string {
    const kinds = [blocking > 0 ? `${blocking} blocking` : null, background > 0 ? `${background} background` : null].filter((kind) => kind !== null)
    return `${kinds.join(' and ')} ${blocking + background === 1 ? 'migration' : 'migrations'}`
}

function toMs({ raw }: { raw: string }): number | null {
    const match = /^\s*(\d+(?:\.\d+)?)\s*(ms|s|min|h|d)?\s*$/i.exec(raw)
    if (isNil(match)) {
        return null
    }
    return Number(match[1]) * UNIT_MS[(match[2] ?? 'ms').toLowerCase()]
}

function display({ timeout }: { timeout: StatementTimeout }): string {
    const { ms } = timeout
    if (isNil(ms)) {
        return timeout.raw
    }
    const [unit, size] = DISPLAY_UNITS.find(([, unitMs]) => ms % unitMs === 0) ?? ['ms', 1]
    return `${ms / size}${unit}`
}

const APP_CONNECTION = 'the app\'s database connection'

const CONNECTION_SOURCES = ['client', 'session']

const SOURCE_PLACES: Record<string, string> = {
    'client': 'in the connection settings',
    'session': 'in the current session',
    'configuration file': 'in the Postgres configuration',
}

const UNIT_MS: Record<string, number> = { ms: 1, s: 1000, min: 60_000, h: 3_600_000, d: 86_400_000 }

const DISPLAY_UNITS: [string, number][] = [['h', 3_600_000], ['min', 60_000], ['s', 1000]]

export const statementTimeoutCheck = { id: BuiltInUpgradeCheckId.STATEMENT_TIMEOUT, run } satisfies BuiltInUpgradeCheck

type MigrationConnection = {
    ds: DataSource
    label: string
    blocking: number
    background: number
}


type CurrentRow = {
    value: string
    source: string
}

type StoredRow = {
    where: string
    value: string
}
