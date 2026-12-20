import { UPGRADE_CHECK_SCHEMA_VERSION, UpgradeCheckStatus } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { upgradeCheckEngine } from '../../../../src/app/upgrades/checks/upgrade-check-engine'

describe('upgradeCheckEngine schemaVersion', () => {
    beforeEach(() => {
        process.env[TEST_ENV] = 'on'
    })

    afterEach(() => {
        delete process.env.AP_UPGRADE_CHECK_ENGINE_UNIT_FLAG
    })

    it('runs a check written for its own schemaVersion', async () => {
        const result = await evaluate({ check: envCheck({ schemaVersion: UPGRADE_CHECK_SCHEMA_VERSION }) })

        expect(result.status).toBe(UpgradeCheckStatus.AFFECTED)
        expect(result.findings.map((finding) => finding.subject)).toEqual([{ envVar: TEST_ENV }])
    })

    it.each([
        ['a newer schemaVersion', envCheck({ schemaVersion: UPGRADE_CHECK_SCHEMA_VERSION + 1 })],
        ['an older schemaVersion with no translator', envCheck({ schemaVersion: UPGRADE_CHECK_SCHEMA_VERSION - 1 })],
        ['no schemaVersion', envCheck({})],
        ['an unknown field', { ...envCheck({ schemaVersion: UPGRADE_CHECK_SCHEMA_VERSION }), sql: 'select 1' }],
        ['an unknown kind', { schemaVersion: UPGRADE_CHECK_SCHEMA_VERSION, kind: 'egress', host: 'example.com' }],
        ['an unknown op', { ...envCheck({ schemaVersion: UPGRADE_CHECK_SCHEMA_VERSION }), op: 'matches' }],
        ['a nested check with a newer schemaVersion', { kind: 'allOf', schemaVersion: UPGRADE_CHECK_SCHEMA_VERSION, checks: [envCheck({ schemaVersion: UPGRADE_CHECK_SCHEMA_VERSION + 1 })] }],
    ])('reports %s as unsupported, with the release that can run it', async (_name, check) => {
        const result = await evaluate({ check })

        expect(result.status).toBe(UpgradeCheckStatus.UNSUPPORTED)
        expect(result.runnableFrom).toBe(RELEASE)
    })
})

function envCheck({ schemaVersion }: { schemaVersion?: number }): Record<string, unknown> {
    return { ...(schemaVersion === undefined ? {} : { schemaVersion }), kind: 'env', name: TEST_ENV, op: 'present', on: 'app' }
}

function evaluate({ check }: { check: unknown }) {
    return upgradeCheckEngine(log).evaluate({ platformId: 'platform-id', breakingChange: { id: 'note-id', release: RELEASE, check } })
}

const TEST_ENV = 'AP_UPGRADE_CHECK_ENGINE_UNIT_FLAG'
const RELEASE = '0.99.0'
const log = { warn: () => undefined } as unknown as FastifyBaseLogger
