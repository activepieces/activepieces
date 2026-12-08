import { apVersionUtil } from '@activepieces/server-utils'
import {
    BreakingChangeImpact,
    ReleaseFeedEntry,
    ReleaseFeedStatus,
    ReleaseKind,
    ReleaseMigrations,
    UpgradeReport,
    UpgradeReportItemStatus,
} from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

const feed = vi.hoisted((): FeedState => ({ entries: [], fetchedAt: null, status: 'ok' }))

vi.mock('../../../../src/app/release-feed/release-feed.service', async (importOriginal) => ({
    ...await importOriginal<Record<string, unknown>>(),
    releaseFeedService: (): unknown => ({ get: async (): Promise<unknown> => ({ fetchedAt: feed.fetchedAt, status: feed.status, entries: feed.entries }) }),
}))

let app: FastifyInstance | null = null
const running = apVersionUtil.getRunningTag()
const [major, minor] = running.split('.').map(Number)
const tagAt = (offset: number): string => `${major}.${minor + offset}.0`

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

beforeEach(() => {
    feed.entries = []
    feed.fetchedAt = dayjs().subtract(1, 'hour').toISOString()
    feed.status = ReleaseFeedStatus.OK
})

describe('Built-in upgrade checks', () => {
    it('reports blocking and background migrations per release in (running, target] and names breaking ones', async () => {
        const ctx = await createTestContext(app!)
        feed.entries = [
            entry({ tag: running, migrations: { blocking: 9, background: 0, breaking: ['AlreadyRan1700000000000'] } }),
            entry({ tag: `${running}-hotfix.1`, migrations: { blocking: 9, background: 0, breaking: ['AlreadyRan1700000000000'] } }),
            entry({ tag: tagAt(1), migrations: { blocking: 2, background: 1, breaking: [] } }),
            entry({ tag: tagAt(2), migrations: { blocking: 0, background: 0, breaking: [] } }),
            entry({ tag: tagAt(3), migrations: { blocking: 1, background: 0, breaking: ['DropLegacyColumn1790000000000'] } }),
            entry({ tag: tagAt(4), migrations: { blocking: 5, background: 0, breaking: [] } }),
        ]

        const report = await reportFor({ ctx, target: tagAt(3) })

        const migrations = report.items.filter((item) => item.noteId.startsWith('built-in/migrations/'))
        expect(migrations.map((item) => [item.noteId, item.release, item.status, item.migrations])).toEqual([
            [`built-in/migrations/${tagAt(1)}`, tagAt(1), UpgradeReportItemStatus.PASS, { blocking: 2, background: 1, breaking: [] }],
            [`built-in/migrations/${tagAt(3)}`, tagAt(3), UpgradeReportItemStatus.AFFECTED, { blocking: 1, background: 0, breaking: ['DropLegacyColumn1790000000000'] }],
        ])
        expect(migrations[1].impact).toBe(BreakingChangeImpact.FLOWS_MAY_FAIL)
        expect(migrations[1].findings.map((finding) => [finding.checkId, finding.detail])).toEqual([
            ['built-in/migrations', `Migration DropLegacyColumn1790000000000 cannot be rolled back, so going back to ${running} after it runs needs a database backup taken before the upgrade`],
        ])
    })

    it('adds no built-in items when no release in range runs a migration', async () => {
        const ctx = await createTestContext(app!)
        feed.entries = [entry({ tag: tagAt(1), migrations: { blocking: 0, background: 0, breaking: [] } })]

        const report = await reportFor({ ctx, target: tagAt(1) })

        expect(report.items.filter((item) => item.noteId.startsWith('built-in/'))).toEqual([])
    })

    it('blocks the upgrade when the effective statement_timeout is set and the target runs migrations, honouring a more specific override', async () => {
        const ctx = await createTestContext(app!)
        feed.entries = [entry({ tag: tagAt(1), migrations: { blocking: 3, background: 1, breaking: [] } })]

        await databaseConnection().query('RESET statement_timeout')
        const unset = timeoutItem({ report: await reportFor({ ctx, target: tagAt(1) }) })
        expect(unset).toMatchObject({ status: UpgradeReportItemStatus.PASS, impact: BreakingChangeImpact.BLOCKS_UPGRADE, release: tagAt(1), findings: [] })

        try {
            await databaseConnection().query('SET statement_timeout = \'30s\'')
            const onSession = timeoutItem({ report: await reportFor({ ctx, target: tagAt(1) }) })
            expect(onSession?.status).toBe(UpgradeReportItemStatus.AFFECTED)
            expect(onSession?.findings).toEqual([expect.objectContaining({ checkId: 'built-in/statement-timeout', impact: BreakingChangeImpact.BLOCKS_UPGRADE })])
            expect(onSession?.findings[0].detail).toBe('statement_timeout is 30s in the current session for the app\'s database connection, which runs 3 blocking and 1 background migrations. Postgres cancels any statement that runs longer, so set statement_timeout to 0 for that database role before upgrading')
        }
        finally {
            await databaseConnection().query('RESET statement_timeout')
        }

        const [{ database }]: { database: string }[] = await databaseConnection().query('SELECT quote_ident(current_database()) AS "database"')
        try {
            await databaseConnection().query('ALTER ROLE CURRENT_USER SET statement_timeout = \'2min\'')
            const onRole = timeoutItem({ report: await reportFor({ ctx, target: tagAt(1) }) })
            expect(onRole?.status).toBe(UpgradeReportItemStatus.AFFECTED)
            expect(onRole?.findings[0].detail).toContain('statement_timeout is 2min on the role for the app\'s database connection, which runs 3 blocking and 1 background migrations.')

            await databaseConnection().query(`ALTER ROLE CURRENT_USER IN DATABASE ${database} SET statement_timeout = 0`)
            expect(timeoutItem({ report: await reportFor({ ctx, target: tagAt(1) }) })?.status).toBe(UpgradeReportItemStatus.PASS)
        }
        finally {
            await databaseConnection().query('ALTER ROLE CURRENT_USER RESET statement_timeout')
            await databaseConnection().query(`ALTER ROLE CURRENT_USER IN DATABASE ${database} RESET statement_timeout`)
        }
    })

    it('skips the statement_timeout check when the target runs no migrations', async () => {
        const ctx = await createTestContext(app!)
        feed.entries = [entry({ tag: tagAt(1), migrations: { blocking: 0, background: 0, breaking: [] } })]

        try {
            await databaseConnection().query('SET statement_timeout = \'30s\'')
            expect(timeoutItem({ report: await reportFor({ ctx, target: tagAt(1) }) })).toBeUndefined()
        }
        finally {
            await databaseConnection().query('RESET statement_timeout')
        }
    })

    it('marks the feed stale when the last good fetch is older than 24 h, with its age and state', async () => {
        const ctx = await createTestContext(app!)
        feed.fetchedAt = dayjs().subtract(25, 'hour').toISOString()
        feed.status = ReleaseFeedStatus.UNREACHABLE

        const stale = await reportFor({ ctx, target: tagAt(1) })

        expect(stale.feedStatus).toBe(ReleaseFeedStatus.UNREACHABLE)
        expect(stale.feedFreshness).toMatchObject({ fetchedAt: feed.fetchedAt, stale: true })
        expect(stale.feedFreshness.ageSeconds).toBeGreaterThanOrEqual(25 * 60 * 60)

        feed.fetchedAt = dayjs().subtract(23, 'hour').toISOString()
        feed.status = ReleaseFeedStatus.SIGNATURE_INVALID
        const recent = await reportFor({ ctx, target: tagAt(1) })
        expect(recent.feedStatus).toBe(ReleaseFeedStatus.SIGNATURE_INVALID)
        expect(recent.feedFreshness.stale).toBe(false)

        feed.fetchedAt = null
        feed.status = ReleaseFeedStatus.UNREACHABLE
        expect((await reportFor({ ctx, target: tagAt(1) })).feedFreshness).toEqual({ fetchedAt: null, ageSeconds: null, stale: true })
    })
})

async function reportFor({ ctx, target }: { ctx: TestContext, target: string }): Promise<UpgradeReport> {
    await databaseConnection().getRepository('upgrade_check_run').delete({ platformId: ctx.platform.id })
    const response = await ctx.get('/v1/upgrades/report', { target })
    expect(response?.statusCode).toBe(StatusCodes.OK)
    return UpgradeReport.parse(response?.json())
}

function timeoutItem({ report }: { report: UpgradeReport }): UpgradeReport['items'][number] | undefined {
    return report.items.find((item) => item.noteId === 'built-in/statement-timeout')
}

function entry({ tag, migrations }: { tag: string, migrations: ReleaseMigrations }): ReleaseFeedEntry {
    return {
        tag,
        kind: ReleaseKind.MINOR,
        line: tag.split('.').slice(0, 2).join('.'),
        releasedAt: '2026-12-01T14:00:00Z',
        imageDigest: `sha256:${'a'.repeat(64)}`,
        migrations,
        notes: [],
        pieceMigrations: [],
        supportedUntil: null,
    }
}

type FeedState = {
    entries: ReleaseFeedEntry[]
    fetchedAt: string | null
    status: string
}
