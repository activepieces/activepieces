import { BuiltInUpgradeCheckId, ReleaseFeedEntry, ReleaseKind, UpgradeReportItemStatus } from '@activepieces/shared'
import Fastify from 'fastify'
import { BUILT_IN_UPGRADE_CHECKS } from '../../../../src/app/upgrades/built-in-checks'
import { migrationsCheck } from '../../../../src/app/upgrades/built-in/migrations-check'

describe('built-in upgrade checks', () => {
    it('keep their check ids, so Done and Dismiss stay attached across releases', () => {
        expect(BUILT_IN_UPGRADE_CHECKS.map((check) => check.id)).toEqual(['built-in/migrations', 'built-in/statement-timeout', 'built-in/piece-migrations'])
        expect(Object.values(BuiltInUpgradeCheckId)).toEqual(['built-in/migrations', 'built-in/statement-timeout', 'built-in/piece-migrations'])
    })

    it('reports each release on the upgrade path with the migrations its tag adds, and names breaking ones', async () => {
        const entries = [
            entry({ tag: '0.80.0', migrations: { blocking: 3, background: 1, breaking: [] } }),
            entry({ tag: '0.81.0', migrations: { blocking: 0, background: 0, breaking: [] } }),
            entry({ tag: '0.82.0', migrations: { blocking: 1, background: 0, breaking: ['DropLegacyColumn1790000000000'] } }),
            entry({ tag: '0.82.0-hotfix.1', kind: ReleaseKind.HOTFIX, migrations: { blocking: 1, background: 0, breaking: [] } }),
        ]

        const items = await migrationsCheck.run({ platformId: 'platform', runningTag: '0.79.0', runningEntry: undefined, target: '0.82.0-hotfix.1', entries, log: LOG })

        expect(items.map((item) => [item.itemId, item.release, item.status, item.impact, item.backupSuggested, item.migrations])).toEqual([
            ['built-in/migrations/0.80.0', '0.80.0', UpgradeReportItemStatus.PASS, undefined, undefined, { blocking: 3, background: 1, breaking: [] }],
            ['built-in/migrations/0.82.0', '0.82.0', UpgradeReportItemStatus.AFFECTED, undefined, true, { blocking: 1, background: 0, breaking: ['DropLegacyColumn1790000000000'] }],
            ['built-in/migrations/0.82.0-hotfix.1', '0.82.0-hotfix.1', UpgradeReportItemStatus.PASS, undefined, undefined, { blocking: 1, background: 0, breaking: [] }],
        ])
        expect(items[0]).toMatchObject({ title: '0.80.0 runs 3 blocking migrations at startup and 1 background migration after it', findings: [] })
        expect(items[1].findings).toEqual([expect.objectContaining({ itemId: 'built-in/migrations/0.82.0', checkId: 'built-in/migrations' })])
        expect(items[1].findings[0].impact).toBeUndefined()
        expect(items[1].findings[0].detail).toContain('DropLegacyColumn1790000000000 cannot be rolled back, so going back to 0.79.0')
    })

    it('leaves out hotfixes of another line, whose migrations the next release already counts', async () => {
        const entries = [
            entry({ tag: '0.82.0-hotfix.1', kind: ReleaseKind.HOTFIX, migrations: { blocking: 1, background: 0, breaking: ['DropLegacyColumn1790000000000'] } }),
            entry({ tag: '0.83.0', migrations: { blocking: 2, background: 0, breaking: [] } }),
        ]

        const items = await migrationsCheck.run({ platformId: 'platform', runningTag: '0.82.0', runningEntry: undefined, target: '0.83.0', entries, log: LOG })

        expect(items.map((item) => [item.itemId, item.migrations])).toEqual([['built-in/migrations/0.83.0', { blocking: 2, background: 0, breaking: [] }]])
    })

    it('adds up the hotfixes after the running tag on the target line', async () => {
        const running = entry({ tag: '0.82.0-hotfix.1', kind: ReleaseKind.HOTFIX, migrations: { blocking: 1, background: 0, breaking: [] } })
        const entries = [
            entry({ tag: '0.82.0-hotfix.2', kind: ReleaseKind.HOTFIX, migrations: { blocking: 0, background: 0, breaking: [] } }),
            entry({ tag: '0.82.0-hotfix.3', kind: ReleaseKind.HOTFIX, migrations: { blocking: 1, background: 1, breaking: ['DropLegacyColumn1790000000000'] } }),
        ]

        const items = await migrationsCheck.run({ platformId: 'platform', runningTag: '0.82.0-hotfix.1', runningEntry: running, target: '0.82.0-hotfix.3', entries, log: LOG })

        expect(items.map((item) => [item.itemId, item.migrations])).toEqual([
            ['built-in/migrations/0.82.0-hotfix.3', { blocking: 1, background: 1, breaking: ['DropLegacyColumn1790000000000'] }],
        ])
    })

    it('reports the migrations a release adds after the running release candidate', async () => {
        const running = entry({ tag: '0.95.0-rc.1', kind: ReleaseKind.RC, migrations: { blocking: 2, background: 0, breaking: [] } })
        const entries = [
            entry({ tag: '0.95.0', migrations: { blocking: 3, background: 0, breaking: ['DropLegacyColumn1790000000000'] } }),
        ]

        const items = await migrationsCheck.run({ platformId: 'platform', runningTag: '0.95.0-rc.1', runningEntry: running, target: '0.95.0', entries, log: LOG })

        expect(items.map((item) => [item.itemId, item.status, item.migrations])).toEqual([
            ['built-in/migrations/0.95.0', UpgradeReportItemStatus.AFFECTED, { blocking: 1, background: 0, breaking: ['DropLegacyColumn1790000000000'] }],
        ])
    })

    it('counts every migration of the release and says so when the running release candidate is not in the feed', async () => {
        const entries = [
            entry({ tag: '0.95.0', migrations: { blocking: 3, background: 0, breaking: [] } }),
            entry({ tag: '0.96.0', migrations: { blocking: 1, background: 0, breaking: [] } }),
        ]

        const items = await migrationsCheck.run({ platformId: 'platform', runningTag: '0.95.0-rc.1', runningEntry: undefined, target: '0.96.0', entries, log: LOG })

        expect(items.map((item) => [item.itemId, item.migrations])).toEqual([
            ['built-in/migrations/0.95.0', { blocking: 3, background: 0, breaking: [] }],
            ['built-in/migrations/0.96.0', { blocking: 1, background: 0, breaking: [] }],
        ])
        expect(items[0].title).toBe('0.95.0 runs 3 blocking migrations at startup and 0 background migrations after it, counting all of them because 0.95.0-rc.1 is not in the release feed, so some may already have run')
        expect(items[1].title).toBe('0.96.0 runs 1 blocking migration at startup and 0 background migrations after it')
    })
})

function entry({ tag, kind = ReleaseKind.MINOR, migrations }: { tag: string, kind?: ReleaseKind, migrations: ReleaseFeedEntry['migrations'] }): ReleaseFeedEntry {
    return { tag, kind, line: tag.split('.').slice(0, 2).join('.'), releasedAt: '2026-12-01T14:00:00Z', imageDigest: `sha256:${'a'.repeat(64)}`, migrations, breakingChanges: [], pieceMigrations: [], supportedUntil: null }
}

const LOG = Fastify({ logger: false }).log
