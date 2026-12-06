import { isNil } from '@activepieces/core-utils'
import { UpgradeCheckInfraComponent, UpgradeCheckInfraPrivilege, UpgradeInfraCheck } from '@activepieces/shared'
import semver from 'semver'
import { redisConnections } from '../../database/redis-connections'
import { rowsCheck } from './rows-check'
import { UpgradeCheckMatch } from './upgrade-check-types'

async function evaluate({ check }: { check: UpgradeInfraCheck }): Promise<UpgradeCheckMatch[]> {
    switch (check.probe) {
        case 'version':
            return versionMatches({ component: check.component, min: check.min })
        case 'privilege':
            return privilegeMatches({ privilege: check.privilege })
        case 'setting':
            return settingMatches({ check })
    }
}

async function versionMatches({ component, min }: { component: UpgradeCheckInfraComponent, min: string }): Promise<UpgradeCheckMatch[]> {
    const floor = semver.coerce(min)
    if (isNil(floor)) {
        throw new Error(`min "${min}" is not a version`)
    }
    const running = await runningVersion({ component })
    if (isNil(running)) {
        return [{ subject: {}, detail: `${COMPONENT_NAMES[component]} is not available, and ${min} or later is needed` }]
    }
    const parsed = semver.coerce(running)
    if (isNil(parsed)) {
        throw new Error(`Could not read the ${COMPONENT_NAMES[component]} version from "${running}"`)
    }
    return semver.lt(parsed, floor) ? [{ subject: {}, detail: `${COMPONENT_NAMES[component]} ${running} is older than ${min}` }] : []
}

async function runningVersion({ component }: { component: UpgradeCheckInfraComponent }): Promise<string | null> {
    switch (component) {
        case UpgradeCheckInfraComponent.NODE:
            return process.versions.node
        case UpgradeCheckInfraComponent.REDIS: {
            const info = await withDeadline({ promise: redisConnections.useExisting().then((redis) => redis.info('server')), ms: REDIS_DEADLINE_MS })
            return /^redis_version:(\S+)/m.exec(info)?.[1] ?? null
        }
        case UpgradeCheckInfraComponent.POSTGRES:
            return (await select<VersionRow>({ sql: 'SELECT current_setting(\'server_version\') AS "version"' }))?.version ?? null
        case UpgradeCheckInfraComponent.PGVECTOR: {
            const installed = await select<VersionRow>({ sql: 'SELECT extversion AS "version" FROM pg_extension WHERE extname = $1', params: ['vector'] })
            const available = isNil(installed) ? await select<VersionRow>({ sql: 'SELECT default_version AS "version" FROM pg_available_extensions WHERE name = $1', params: ['vector'] }) : installed
            return available?.version ?? null
        }
    }
}

function withDeadline<T>({ promise, ms }: { promise: Promise<T>, ms: number }): Promise<T> {
    return Promise.race([promise, new Promise<never>((_resolve, reject) => setTimeout(() => reject(new Error(`No answer within ${ms} ms`)), ms).unref())])
}

async function privilegeMatches({ privilege }: { privilege: UpgradeCheckInfraPrivilege }): Promise<UpgradeCheckMatch[]> {
    switch (privilege) {
        case UpgradeCheckInfraPrivilege.CREATE_EXTENSION: {
            const row = await select<CreateExtensionRow>({ sql: 'SELECT (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS "superuser", has_database_privilege(current_database(), \'CREATE\') AS "canCreate"' })
            return createExtensionMatches({ superuser: row?.superuser === true, canCreate: row?.canCreate === true })
        }
        case UpgradeCheckInfraPrivilege.CREATE_INDEX_CONCURRENTLY: {
            const row = await select<NotOwnedRow>({ sql: 'SELECT count(*)::int AS "notOwned" FROM pg_tables WHERE schemaname = current_schema() AND NOT pg_has_role(current_user, tableowner, \'USAGE\')' })
            const notOwned = row?.notOwned ?? 0
            return notOwned === 0 ? [] : [{ subject: {}, detail: `The database role does not own ${notOwned} ${notOwned === 1 ? 'table' : 'tables'}, so it cannot create indexes on them` }]
        }
    }
}

function createExtensionMatches({ superuser, canCreate }: { superuser: boolean, canCreate: boolean }): UpgradeCheckMatch[] {
    if (superuser) {
        return []
    }
    if (canCreate) {
        return [{ subject: {}, detail: 'The database role is not a superuser, so it can create trusted extensions only; an untrusted extension needs a superuser or your provider\'s extension allow list' }]
    }
    return [{ subject: {}, detail: 'The database role is not a superuser and has no CREATE privilege on the database, so it cannot create extensions' }]
}

async function settingMatches({ check }: { check: Extract<UpgradeInfraCheck, { probe: 'setting' }> }): Promise<UpgradeCheckMatch[]> {
    const row = await select<SettingRow>({ sql: 'SELECT reset_val AS "value" FROM pg_settings WHERE name = $1', params: [check.setting] })
    if (isNil(row) || !comparisonMatches({ check, value: row.value })) {
        return []
    }
    return [{ subject: {}, detail: `Postgres setting ${check.setting} is ${row.value}` }]
}

function comparisonMatches({ check, value }: { check: Extract<UpgradeInfraCheck, { probe: 'setting' }>, value: string }): boolean {
    const numeric = Number(value)
    switch (check.op) {
        case 'in':
            return check.values.includes(value)
        case 'notIn':
            return !check.values.includes(value)
        case 'gt':
            return Number.isFinite(numeric) && numeric > check.value
        case 'gte':
            return Number.isFinite(numeric) && numeric >= check.value
        case 'lt':
            return Number.isFinite(numeric) && numeric < check.value
        case 'lte':
            return Number.isFinite(numeric) && numeric <= check.value
    }
}

async function select<T>({ sql, params = [] }: { sql: string, params?: unknown[] }): Promise<T | null> {
    return rowsCheck.readOnly({
        fn: async (manager) => {
            const rows: T[] = await manager.query(sql, params)
            return rows[0] ?? null
        },
    })
}

const COMPONENT_NAMES: Record<UpgradeCheckInfraComponent, string> = {
    [UpgradeCheckInfraComponent.POSTGRES]: 'Postgres',
    [UpgradeCheckInfraComponent.REDIS]: 'Redis',
    [UpgradeCheckInfraComponent.PGVECTOR]: 'pgvector',
    [UpgradeCheckInfraComponent.NODE]: 'Node.js',
}

const REDIS_DEADLINE_MS = 5000

export const infraCheck = { evaluate, createExtensionMatches, withDeadline }

type VersionRow = {
    version: string | null
}

type CreateExtensionRow = {
    superuser: boolean | null
    canCreate: boolean
}

type NotOwnedRow = {
    notOwned: number
}

type SettingRow = {
    value: string
}
