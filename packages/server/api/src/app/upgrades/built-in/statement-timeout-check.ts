import { isNil } from '@activepieces/core-utils'
import { BreakingChangeImpact, BuiltInUpgradeCheckId, UpgradeFindingLevel, UpgradeReportItem, UpgradeReportItemStatus } from '@activepieces/shared'
import { databaseConnection } from '../../database/database-connection'
import { BuiltInUpgradeCheck, BuiltInUpgradeCheckParams } from '../built-in-checks'
import { migrationsCheck } from './migrations-check'

async function run({ target, entries }: BuiltInUpgradeCheckParams): Promise<UpgradeReportItem[]> {
    const migrations = migrationsCheck.releasesWithMigrations({ entries }).reduce((total, entry) => total + entry.migrations.blocking + entry.migrations.background, 0)
    if (migrations === 0) {
        return []
    }
    const timeouts = (await readTimeouts()).filter((timeout) => timeout.ms !== 0)
    const base = {
        noteId: BuiltInUpgradeCheckId.STATEMENT_TIMEOUT,
        release: target,
        title: 'statement_timeout must not cancel the upgrade migrations',
        impact: BreakingChangeImpact.BLOCKS_UPGRADE,
    }
    if (timeouts.length === 0) {
        return [{ ...base, status: UpgradeReportItemStatus.PASS, findings: [] }]
    }
    const where = timeouts.map((timeout) => `${display({ timeout })} ${timeout.where}`).join(' and ')
    return [{
        ...base,
        status: UpgradeReportItemStatus.AFFECTED,
        findings: [{
            noteId: base.noteId,
            checkId: BuiltInUpgradeCheckId.STATEMENT_TIMEOUT,
            impact: BreakingChangeImpact.BLOCKS_UPGRADE,
            level: UpgradeFindingLevel.AFFECTED,
            subject: {},
            detail: `statement_timeout is ${where}, and this upgrade runs ${migrations} ${migrations === 1 ? 'migration' : 'migrations'}. Postgres cancels any statement that runs longer, so set statement_timeout to 0 for the database role before upgrading`,
        }],
    }]
}

async function readTimeouts(): Promise<Timeout[]> {
    const session: SessionRow[] = await databaseConnection().query('SELECT setting AS "value" FROM pg_settings WHERE name = $1', ['statement_timeout'])
    const stored: StoredRow[] = await databaseConnection().query(`SELECT CASE WHEN s.setrole = 0 THEN 'on the database' WHEN s.setdatabase = 0 THEN 'on the role' ELSE 'on the role in this database' END AS "where", substring(o.cfg from '^statement_timeout=(.*)$') AS "value"
        FROM pg_db_role_setting s CROSS JOIN LATERAL unnest(s.setconfig) AS o(cfg)
        WHERE o.cfg LIKE 'statement_timeout=%'
        AND s.setrole IN (0, (SELECT oid FROM pg_roles WHERE rolname = current_user))
        AND s.setdatabase IN (0, (SELECT oid FROM pg_database WHERE datname = current_database()))`)
    const sources = [...session.map((row) => ({ where: 'on the app\'s database session', value: row.value })), ...stored]
    return sources.map((source) => ({ where: source.where, raw: source.value, ms: toMs({ raw: source.value }) }))
}

function toMs({ raw }: { raw: string }): number | null {
    const match = /^\s*(\d+(?:\.\d+)?)\s*(ms|s|min|h|d)?\s*$/i.exec(raw)
    if (isNil(match)) {
        return null
    }
    return Number(match[1]) * UNIT_MS[(match[2] ?? 'ms').toLowerCase()]
}

function display({ timeout }: { timeout: Timeout }): string {
    const { ms } = timeout
    if (isNil(ms)) {
        return timeout.raw
    }
    const [unit, size] = DISPLAY_UNITS.find(([, unitMs]) => ms % unitMs === 0) ?? ['ms', 1]
    return `${ms / size}${unit}`
}

const UNIT_MS: Record<string, number> = { ms: 1, s: 1000, min: 60_000, h: 3_600_000, d: 86_400_000 }

const DISPLAY_UNITS: [string, number][] = [['h', 3_600_000], ['min', 60_000], ['s', 1000]]

export const statementTimeoutCheck = { id: BuiltInUpgradeCheckId.STATEMENT_TIMEOUT, run } satisfies BuiltInUpgradeCheck

type Timeout = {
    where: string
    raw: string
    ms: number | null
}

type SessionRow = {
    value: string
}

type StoredRow = {
    where: string
    value: string
}
