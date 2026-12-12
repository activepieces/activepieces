import { AppConnectionType } from '../../src/lib/automation/app-connection/app-connection'
import { BreakingChangeEntry } from '../../src/lib/core/breaking-change'
import { BreakingChange } from '../../src/lib/core/release-feed'
import {
    UPGRADE_CHECK_SCHEMA_VERSION,
    UpgradeCheck,
    UpgradeCheckConnectionAuthType,
    upgradeCheckValidation,
    upgradeCheckVersion,
} from '../../src/lib/core/upgrade-check'

const rows = (fields: Record<string, unknown>) => ({
    schemaVersion: 1,
    kind: 'rows',
    entity: 'app_connection',
    where: [],
    min: 1,
    subject: { field: 'connectionId', column: 'id' },
    ...fields,
})

describe('UpgradeCheck', () => {
    it.each([
        ['env present', { schemaVersion: 1, kind: 'env', name: 'AP_FLOW_WORKER_CONCURRENCY', op: 'present' }],
        ['env absent on workers', { schemaVersion: 1, kind: 'env', name: 'AP_EXECUTION_MODE', op: 'absent', on: 'workers' }],
        ['env in a set', { schemaVersion: 1, kind: 'env', name: 'AP_EXECUTION_MODE', op: 'notIn', values: ['UNSANDBOXED'] }],
        ['env numeric compare', { schemaVersion: 1, kind: 'env', name: 'AP_WORKER_CONCURRENCY', op: 'gte', value: 10 }],
        ['steps with action names', { schemaVersion: 1, kind: 'steps', pieceName: '@activepieces/piece-slack', versionRange: '<0.10.0', actions: ['send_message'] }],
        ['code with runtime', { schemaVersion: 1, kind: 'code', pattern: 'require\\(.fs.\\)', ignoreCase: true, runtime: 'deno' }],
        ['connections with auth type', { schemaVersion: 1, kind: 'connections', pieceName: '@activepieces/piece-gmail', authType: 'PLATFORM_OAUTH2' }],
        ['rows eq', rows({ where: [{ op: 'eq', column: 'pieceName', value: '@activepieces/piece-slack' }] })],
        ['rows in', rows({ where: [{ op: 'in', column: 'type', values: ['OAUTH2', 'PLATFORM_OAUTH2'] }] })],
        ['rows isNull and notNull', rows({ where: [{ op: 'isNull', column: 'externalId' }, { op: 'notNull', column: 'ownerId' }] })],
        ['rows with a projectId subject', rows({ entity: 'flow', subject: { field: 'projectId', column: 'projectId' } })],
        ['rows JSON-path eq', rows({ where: [{ op: 'eq', column: 'metadata', path: ['source', 'kind'], value: 'legacy' }] })],
        ['infra version floor', { schemaVersion: 1, kind: 'infra', probe: 'version', component: 'postgres', min: '14' }],
        ['infra setting', { schemaVersion: 1, kind: 'infra', probe: 'setting', setting: 'statement_timeout', op: 'gt', value: 0 }],
        ['infra privilege', { schemaVersion: 1, kind: 'infra', probe: 'privilege', privilege: 'create_index_concurrently' }],
        ['allOf nesting anyOf', { schemaVersion: 1, kind: 'allOf', checks: [{ kind: 'env', name: 'AP_X', op: 'present' }, { kind: 'anyOf', checks: [{ kind: 'code', pattern: 'x' }] }] }],
    ])('accepts %s', (_name, check) => {
        expect(UpgradeCheck.safeParse(check).success).toBe(true)
    })

    it.each([
        ['a check without schemaVersion', { kind: 'env', name: 'AP_X', op: 'present' }],
        ['a schemaVersion this image does not know', { schemaVersion: 2, kind: 'env', name: 'AP_X', op: 'present' }],
        ['an unknown kind', { schemaVersion: 1, kind: 'egress', host: 'example.com' }],
        ['an unknown field', { schemaVersion: 1, kind: 'env', name: 'AP_X', op: 'present', sql: 'select 1' }],
        ['an unknown field in a nested check', { schemaVersion: 1, kind: 'anyOf', checks: [{ kind: 'code', pattern: 'x', run: 'rm' }] }],
        ['an env var outside AP_', { schemaVersion: 1, kind: 'env', name: 'PATH', op: 'present' }],
        ['a set compare without values', { schemaVersion: 1, kind: 'env', name: 'AP_X', op: 'in' }],
        ['a numeric compare on a string', { schemaVersion: 1, kind: 'env', name: 'AP_X', op: 'gt', value: '10' }],
        ['a privilege this image does not check', { schemaVersion: 1, kind: 'infra', probe: 'privilege', privilege: 'create_extension' }],
        ['an empty allOf', { schemaVersion: 1, kind: 'allOf', checks: [] }],
        ['an unknown auth type', { schemaVersion: 1, kind: 'connections', pieceName: 'x', authType: 'MAGIC' }],
        ['rows with like', rows({ where: [{ op: 'like', column: 'pieceName', value: '%slack%' }] })],
        ['rows with gt', rows({ where: [{ op: 'gt', column: 'created', value: '2026-01-01' }] })],
        ['rows with raw SQL', rows({ where: [{ op: 'eq', column: 'pieceName', value: 'x', sql: '1=1' }] })],
        ['rows eq on an object value', rows({ where: [{ op: 'eq', column: 'metadata', value: { a: 1 } }] })],
        ['rows in without values', rows({ where: [{ op: 'in', column: 'type', values: [] }] })],
        ['rows isNull with a value', rows({ where: [{ op: 'isNull', column: 'externalId', value: 'x' }] })],
        ['rows an entity that is not an identifier', rows({ entity: 'flow; drop table flow' })],
        ['rows a column that is not an identifier', rows({ where: [{ op: 'isNull', column: 'id"; drop table flow; --' }] })],
        ['rows a JSON path segment that is not an identifier', rows({ where: [{ op: 'eq', column: 'metadata', path: ['a\'b'], value: 'x' }] })],
        ['rows min of zero', rows({ min: 0 })],
        ['rows subject field outside the finding subject', rows({ subject: { field: 'stepName', column: 'stepName' } })],
        ['rows projectId subject read from another column', rows({ entity: 'flow', subject: { field: 'projectId', column: 'id' } })],
    ])('rejects %s', (_name, check) => {
        expect(UpgradeCheck.safeParse(check).success).toBe(false)
    })

    it('lists every app connection type as a connections auth type', () => {
        expect(Object.values(UpgradeCheckConnectionAuthType).sort()).toEqual(Object.values(AppConnectionType).sort())
    })
})

describe('BreakingChangeEntry and the release feed', () => {
    it('accepts an entry with a check', () => {
        const entry = BreakingChangeEntry.safeParse({ id: 'alpha', title: 'x', added: '2026-12-03', check: { schemaVersion: 1, kind: 'env', name: 'AP_X', op: 'present' } })
        expect(entry.success).toBe(true)
    })

    it('rejects an entry with a malformed check', () => {
        const entry = BreakingChangeEntry.safeParse({ id: 'alpha', title: 'x', added: '2026-12-03', check: { schemaVersion: 1, kind: 'env' } })
        expect(entry.success).toBe(false)
    })

    it('keeps a feed breaking change whose check a later image added', () => {
        const breakingChange = BreakingChange.parse({ id: 'alpha', title: 'x', body: 'Body.', check: { schemaVersion: 2, kind: 'egress', host: 'example.com' } })
        expect(breakingChange.check).toEqual({ schemaVersion: 2, kind: 'egress', host: 'example.com' })
    })
})

describe('upgradeCheckValidation.problems', () => {
    const problemsOf = (check: Record<string, unknown>) => upgradeCheckValidation.problems({ check: UpgradeCheck.parse(check) })

    it('validates a rows check by shape only, whatever entity and columns it names', () => {
        expect(problemsOf(rows({ entity: 'flow_run', where: [{ op: 'notNull', column: 'value' }, { op: 'eq', column: 'pieceName', path: ['a'], value: 'x' }], subject: { field: 'connectionId', column: 'pieceName' } }))).toEqual([])
    })

    it('checks semver ranges, version floors and patterns inside composed checks', () => {
        expect(problemsOf({
            schemaVersion: 1,
            kind: 'anyOf',
            checks: [
                { kind: 'steps', pieceName: 'x', versionRange: 'not-a-range' },
                { kind: 'allOf', checks: [{ kind: 'code', pattern: '(' }, { kind: 'infra', probe: 'version', component: 'redis', min: 'latest' }] },
            ],
        })).toEqual([
            'check.checks.0.versionRange: "not-a-range" is not a semver range',
            'check.checks.1.checks.0.pattern: "(" is not a valid regular expression',
            'check.checks.1.checks.1.min: "latest" is not a version',
        ])
    })
})

describe('upgradeCheckVersion.toCurrent', () => {
    const env = { kind: 'env', name: 'AP_X', op: 'present' }

    it('returns a check at the current version unchanged', () => {
        const check = { schemaVersion: UPGRADE_CHECK_SCHEMA_VERSION, ...env }
        expect(upgradeCheckVersion.toCurrent({ check })).toEqual(check)
    })

    it.each([
        ['a newer version', { schemaVersion: UPGRADE_CHECK_SCHEMA_VERSION + 1, ...env }],
        ['no version', env],
        ['a version written as a string', { schemaVersion: String(UPGRADE_CHECK_SCHEMA_VERSION), ...env }],
        ['a version that is not an integer', { schemaVersion: UPGRADE_CHECK_SCHEMA_VERSION - 0.5, ...env }],
        ['an older version with no translator', { schemaVersion: 0, ...env }],
        ['a value that is not an object', 'env'],
    ])('rejects %s', (_name, check) => {
        expect(upgradeCheckVersion.toCurrent({ check })).toBeNull()
    })

    it('translates an older check through each translator in order, and sets the version after each step', () => {
        const seen: unknown[] = []
        const translators = {
            0: (check: Record<string, unknown>) => {
                seen.push(check)
                return { ...check, kind: 'env', name: check.variable, op: 'present', variable: undefined }
            },
            1: (check: Record<string, unknown>) => {
                seen.push(check)
                return { ...check, on: 'app' }
            },
        }

        const current = upgradeCheckVersion.toCurrent({ check: { schemaVersion: 0, kind: 'env-set', variable: 'AP_X' }, translators, current: 2 })

        expect(seen).toEqual([
            { schemaVersion: 0, kind: 'env-set', variable: 'AP_X' },
            { schemaVersion: 1, kind: 'env', name: 'AP_X', op: 'present', variable: undefined },
        ])
        expect(current).toEqual({ schemaVersion: 2, kind: 'env', name: 'AP_X', op: 'present', variable: undefined, on: 'app' })
    })

    it('rejects a check when one step of the chain has no translator', () => {
        const translators = { 1: (check: Record<string, unknown>) => check }
        expect(upgradeCheckVersion.toCurrent({ check: { schemaVersion: 0, ...env }, translators, current: 2 })).toBeNull()
    })

    it('translates a check one version behind to the current shape, and the result parses', () => {
        const previous = UPGRADE_CHECK_SCHEMA_VERSION - 1
        const translators = { [previous]: (check: Record<string, unknown>) => ({ schemaVersion: check.schemaVersion, kind: 'env', name: check.variable, op: 'present' }) }
        const current = upgradeCheckVersion.toCurrent({ check: { schemaVersion: previous, kind: 'env-set', variable: 'AP_X' }, translators })
        expect(UpgradeCheck.safeParse(current).success).toBe(true)
    })
})
