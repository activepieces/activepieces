import { apVersionUtil } from '@activepieces/server-utils'
import {
    ApplicationEventName,
    BreakingChange,
    BreakingChangeImpact,
    BuiltInUpgradeCheckId,
    PlatformRole,
    PrincipalType,
    ReleaseFeedEntry,
    ReleaseKind,
    ReleaseMigrations,
    upgradeBuiltInItemId,
    UpgradeItemStatus,
    UpgradeItemStatusRecord,
    UpgradeReport,
    UpgradeReportItemStatus,
} from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { rowsCheck } from '../../../../src/app/upgrades/checks/rows-check'
import * as upgradeCheckEngineModule from '../../../../src/app/upgrades/checks/upgrade-check-engine'
import { generateMockToken } from '../../../helpers/auth'
import { createMockConnection, mockBasicUser } from '../../../helpers/mocks'
import { createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

const feed = vi.hoisted(() => ({ entries: new Array<unknown>() }))

vi.mock('../../../../src/app/release-feed/release-feed.service', async (importOriginal) => ({
    ...await importOriginal<Record<string, unknown>>(),
    releaseFeedService: (): unknown => ({ get: async (): Promise<unknown> => ({ fetchedAt: '2026-12-04T00:00:00.000Z', status: 'ok', entries: feed.entries }) }),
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
    vi.stubEnv(TEST_ENV, 'on')
})

afterEach(() => {
    feed.entries = []
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
})

describe('Upgrade readiness store', () => {
    describe('POST /v1/upgrades/items/:itemId/status', () => {
        it('marks a breaking change done with a note, clears it, and audits both changes', async () => {
            const ctx = await createTestContext(app!)
            feed.entries = [entry({ tag: tagAt(1), breakingChanges: [breakingChange({ id: 'env-note', check: envPresent })] })]
            const before = await report({ ctx, target: tagAt(1) })
            expect(itemOf({ report: before, itemId: 'env-note' })).toMatchObject({ status: UpgradeReportItemStatus.AFFECTED })
            expect(itemOf({ report: before, itemId: 'env-note' })?.itemStatus).toBeUndefined()

            const marked = await setStatus({ ctx, itemId: 'env-note', body: { status: UpgradeItemStatus.DONE, note: 'Renamed on the workers' } })

            expect(marked.statusCode).toBe(StatusCodes.OK)
            expect(UpgradeItemStatusRecord.parse(marked.json())).toMatchObject({ itemId: 'env-note', status: UpgradeItemStatus.DONE, note: 'Renamed on the workers', matchCountAtChange: 1, statusChangedBy: ctx.user.id })
            const after = await report({ ctx, target: tagAt(1) })
            expect(itemOf({ report: after, itemId: 'env-note' })?.itemStatus).toMatchObject({ status: UpgradeItemStatus.DONE, note: 'Renamed on the workers' })

            const cleared = await setStatus({ ctx, itemId: 'env-note', body: { status: null } })

            expect(cleared.statusCode).toBe(StatusCodes.OK)
            expect(cleared.json()).toBeNull()
            expect(itemOf({ report: await report({ ctx, target: tagAt(1) }), itemId: 'env-note' })?.itemStatus).toBeUndefined()
            const events = await auditEvents({ platformId: ctx.platform.id, count: 2 })
            expect(events.map((event) => event.data)).toEqual(expect.arrayContaining([
                expect.objectContaining({ itemId: 'env-note', previousStatus: null, status: UpgradeItemStatus.DONE, note: 'Renamed on the workers' }),
                expect.objectContaining({ itemId: 'env-note', previousStatus: UpgradeItemStatus.DONE, status: null, note: null }),
            ]))
            expect(events.every((event) => event.userId === ctx.user.id)).toBe(true)
        })

        it('marks a built-in item by its encoded id, and refuses an item the last run has no result for', async () => {
            const ctx = await createTestContext(app!)
            feed.entries = [entry({ tag: tagAt(1), breakingChanges: [], migrations: { blocking: 1, background: 0, breaking: ['DropOldColumn'] } })]
            await report({ ctx, target: tagAt(1) })
            const itemId = `built-in/migrations/${tagAt(1)}`

            const marked = await setStatus({ ctx, itemId, body: { status: UpgradeItemStatus.NOT_APPLICABLE } })

            expect(marked.statusCode).toBe(StatusCodes.OK)
            expect(marked.json()).toMatchObject({ itemId, status: UpgradeItemStatus.NOT_APPLICABLE, note: null, matchCountAtChange: 1 })
            expect(itemOf({ report: await report({ ctx, target: tagAt(1) }), itemId })?.itemStatus?.status).toBe(UpgradeItemStatus.NOT_APPLICABLE)
            expect((await setStatus({ ctx, itemId: 'not-in-the-feed', body: { status: UpgradeItemStatus.DONE } })).statusCode).toBe(StatusCodes.NOT_FOUND)
        })

        it('marks the database changes of a target once, shows it on every release of that range through a re-check, and the statement_timeout check by its id', async () => {
            const ctx = await createTestContext(app!)
            feed.entries = [
                entry({ tag: tagAt(1), breakingChanges: [], migrations: { blocking: 2, background: 0, breaking: [] } }),
                entry({ tag: tagAt(2), breakingChanges: [], migrations: { blocking: 1, background: 1, breaking: ['DropOldColumn'] } }),
            ]
            await report({ ctx, target: tagAt(2) })
            const databaseChanges = upgradeBuiltInItemId.databaseChanges({ target: tagAt(2) })

            const marked = await setStatus({ ctx, itemId: databaseChanges, body: { status: UpgradeItemStatus.DONE } })
            const statementTimeout = await setStatus({ ctx, itemId: BuiltInUpgradeCheckId.STATEMENT_TIMEOUT, body: { status: UpgradeItemStatus.NOT_APPLICABLE } })

            expect(marked.statusCode).toBe(StatusCodes.OK)
            expect(marked.json()).toMatchObject({ itemId: databaseChanges, status: UpgradeItemStatus.DONE, matchCountAtChange: 1 })
            expect(statementTimeout.statusCode).toBe(StatusCodes.OK)
            const rechecked = await refreshAfterAMinute({ ctx, target: tagAt(2) })
            expect(rechecked.items.map((item) => [item.itemId, item.itemStatus?.status])).toEqual([
                [`built-in/migrations/${tagAt(1)}`, UpgradeItemStatus.DONE],
                [`built-in/migrations/${tagAt(2)}`, UpgradeItemStatus.DONE],
                [BuiltInUpgradeCheckId.STATEMENT_TIMEOUT, UpgradeItemStatus.NOT_APPLICABLE],
            ])
            const otherTarget = await report({ ctx, target: tagAt(1) })
            expect(otherTarget.items.map((item) => [item.itemId, item.itemStatus?.status])).toEqual([
                [`built-in/migrations/${tagAt(1)}`, undefined],
                [BuiltInUpgradeCheckId.STATEMENT_TIMEOUT, UpgradeItemStatus.NOT_APPLICABLE],
            ])
        })

        it('reopens the database changes when the range gains a migration that cannot be undone', async () => {
            const ctx = await createTestContext(app!)
            feed.entries = [entry({ tag: tagAt(1), breakingChanges: [], migrations: { blocking: 1, background: 0, breaking: ['DropOldColumn'] } })]
            await report({ ctx, target: tagAt(1) })
            const databaseChanges = upgradeBuiltInItemId.databaseChanges({ target: tagAt(1) })
            expect((await setStatus({ ctx, itemId: databaseChanges, body: { status: UpgradeItemStatus.DONE } })).statusCode).toBe(StatusCodes.OK)

            feed.entries = [entry({ tag: tagAt(1), breakingChanges: [], migrations: { blocking: 2, background: 0, breaking: ['DropOldColumn', 'DropOtherColumn'] } })]
            const more = await report({ ctx, target: tagAt(1) })

            expect(itemOf({ report: more, itemId: `built-in/migrations/${tagAt(1)}` })?.itemStatus).toBeUndefined()
            expect(await databaseConnection().getRepository('upgrade_item_status').countBy({ platformId: ctx.platform.id })).toBe(0)
        })

        it('answers only platform admins', async () => {
            const ctx = await createTestContext(app!)
            feed.entries = [entry({ tag: tagAt(1), breakingChanges: [breakingChange({ id: 'env-note', check: envPresent })] })]
            await report({ ctx, target: tagAt(1) })
            const { mockUser } = await mockBasicUser({ user: { platformId: ctx.platform.id, platformRole: PlatformRole.MEMBER } })
            const token = await generateMockToken({ type: PrincipalType.USER, id: mockUser.id, platform: { id: ctx.platform.id } })
            const headers = { authorization: `Bearer ${token}` }

            const status = await app!.inject({ method: 'POST', url: '/api/v1/upgrades/items/env-note/status', headers, body: { status: UpgradeItemStatus.DONE } })
            const refresh = await app!.inject({ method: 'POST', url: '/api/v1/upgrades/report/refresh', headers, body: { target: tagAt(1) } })

            expect([status.statusCode, refresh.statusCode]).toEqual([StatusCodes.FORBIDDEN, StatusCodes.FORBIDDEN])
            expect(await databaseConnection().getRepository('upgrade_item_status').countBy({ platformId: ctx.platform.id })).toBe(0)
        })
    })

    describe('reopen', () => {
        it('reopens a marked breaking change when a later run finds more matches than when it was marked, and keeps it on fewer', async () => {
            const ctx = await createTestContext(app!)
            feed.entries = [entry({ tag: tagAt(1), breakingChanges: [breakingChange({ id: 'slack-connections', check: slackRows })] })]
            await saveSlackConnections({ ctx, count: 2 })
            await report({ ctx, target: tagAt(1) })
            await setStatus({ ctx, itemId: 'slack-connections', body: { status: UpgradeItemStatus.DONE } })

            await databaseConnection().getRepository('app_connection').delete({ platformId: ctx.platform.id })
            await saveSlackConnections({ ctx, count: 1 })
            const fewer = await refreshAfterAMinute({ ctx, target: tagAt(1) })
            expect(itemOf({ report: fewer, itemId: 'slack-connections' })?.itemStatus?.status).toBe(UpgradeItemStatus.DONE)

            await saveSlackConnections({ ctx, count: 2 })
            const more = await refreshAfterAMinute({ ctx, target: tagAt(1) })

            expect(itemOf({ report: more, itemId: 'slack-connections' })?.findings).toHaveLength(3)
            expect(itemOf({ report: more, itemId: 'slack-connections' })?.itemStatus).toBeUndefined()
            expect(await databaseConnection().getRepository('upgrade_item_status').countBy({ platformId: ctx.platform.id })).toBe(0)
        })
    })

    describe('GET /v1/upgrades/report', () => {
        it('reuses the stored run for every target until the feed changes or the run is 24 h old', async () => {
            const ctx = await createTestContext(app!)
            feed.entries = [
                entry({ tag: tagAt(1), breakingChanges: [breakingChange({ id: 'first', check: envPresent })] }),
                entry({ tag: tagAt(2), breakingChanges: [breakingChange({ id: 'second', check: envPresent })] }),
            ]
            const first = await report({ ctx, target: tagAt(2) })
            expect(first.items.map((item) => [item.itemId, item.status])).toEqual([['first', UpgradeReportItemStatus.AFFECTED], ['second', UpgradeReportItemStatus.AFFECTED]])

            vi.stubEnv(TEST_ENV, undefined)
            const otherTarget = await report({ ctx, target: tagAt(1) })
            const sameTarget = await report({ ctx, target: tagAt(2) })

            expect(otherTarget.checkedAt).toBe(first.checkedAt)
            expect(otherTarget.items.map((item) => [item.itemId, item.status])).toEqual([['first', UpgradeReportItemStatus.AFFECTED]])
            expect(sameTarget).toEqual(first)

            feed.entries = [...feed.entries, entry({ tag: tagAt(3), breakingChanges: [breakingChange({ id: 'third' })] })]
            const feedChanged = await report({ ctx, target: tagAt(2) })
            expect(feedChanged.checkedAt).not.toBe(first.checkedAt)
            expect(feedChanged.items.map((item) => item.status)).toEqual([UpgradeReportItemStatus.PASS, UpgradeReportItemStatus.PASS])

            vi.stubEnv(TEST_ENV, 'on')
            expect((await report({ ctx, target: tagAt(2) })).checkedAt).toBe(feedChanged.checkedAt)
            await ageRun({ platformId: ctx.platform.id, minutes: 25 * 60 })
            const expired = await report({ ctx, target: tagAt(2) })
            expect(expired.checkedAt).not.toBe(feedChanged.checkedAt)
            expect(expired.items.map((item) => item.status)).toEqual([UpgradeReportItemStatus.AFFECTED, UpgradeReportItemStatus.AFFECTED])
        })

        it('keeps the check of each release when an RC and its final release share a breaking change id', async () => {
            const ctx = await createTestContext(app!)
            feed.entries = [
                entry({ tag: `${tagAt(1)}-rc.1`, kind: ReleaseKind.RC, breakingChanges: [breakingChange({ id: 'shared', check: envPresent })] }),
                entry({ tag: tagAt(1), breakingChanges: [breakingChange({ id: 'shared', check: { ...envPresent, op: 'absent' } })] }),
            ]

            const rc = await report({ ctx, target: `${tagAt(1)}-rc.1` })
            const final = await report({ ctx, target: tagAt(1) })

            expect(rc.items.map((item) => [item.itemId, item.release, item.status])).toEqual([['shared', `${tagAt(1)}-rc.1`, UpgradeReportItemStatus.AFFECTED]])
            expect(final.items.map((item) => [item.itemId, item.release, item.status])).toEqual([['shared', tagAt(1), UpgradeReportItemStatus.PASS]])
            expect(final.checkedAt).toBe(rc.checkedAt)
        })

        it('names the release of each breaking change in unsupported guidance when an RC and its final release share a check', async () => {
            const ctx = await createTestContext(app!)
            const future = { schemaVersion: 1, kind: 'egress', host: 'example.com' }
            feed.entries = [
                entry({ tag: `${tagAt(1)}-rc.1`, kind: ReleaseKind.RC, breakingChanges: [breakingChange({ id: 'shared', check: future })] }),
                entry({ tag: tagAt(1), breakingChanges: [breakingChange({ id: 'shared', check: future })] }),
            ]

            expect(itemOf({ report: await report({ ctx, target: `${tagAt(1)}-rc.1` }), itemId: 'shared' })?.runnableFrom).toBe(`${tagAt(1)}-rc.1`)
            expect(itemOf({ report: await report({ ctx, target: tagAt(1) }), itemId: 'shared' })?.runnableFrom).toBe(tagAt(1))
        })

        it('runs again after an upgrade and deletes the statuses of breaking changes at or below the new running version', async () => {
            const ctx = await createTestContext(app!)
            feed.entries = [
                entry({ tag: tagAt(1), breakingChanges: [breakingChange({ id: 'passed', check: envPresent })], migrations: { blocking: 1, background: 0, breaking: ['DropOldColumn'] } }),
                entry({ tag: tagAt(2), breakingChanges: [breakingChange({ id: 'ahead', check: envPresent })] }),
            ]
            await report({ ctx, target: tagAt(2) })
            for (const itemId of ['passed', 'ahead', `built-in/migrations/${tagAt(1)}`]) {
                expect((await setStatus({ ctx, itemId, body: { status: UpgradeItemStatus.DONE } })).statusCode).toBe(StatusCodes.OK)
            }

            vi.stubEnv('AP_RELEASE_TAG', tagAt(1))
            const upgraded = await report({ ctx, target: tagAt(2) })

            expect(upgraded.runningTag).toBe(tagAt(1))
            expect(upgraded.items.map((item) => [item.itemId, item.itemStatus?.status])).toEqual([['ahead', UpgradeItemStatus.DONE]])
            const remaining = await databaseConnection().getRepository('upgrade_item_status').findBy({ platformId: ctx.platform.id })
            expect(remaining.map((row) => row.itemId)).toEqual(['ahead'])
        })
    })

    describe('POST /v1/upgrades/report/refresh', () => {
        it('runs again at most once a minute, and concurrent refreshes share one run', async () => {
            const ctx = await createTestContext(app!)
            feed.entries = [entry({ tag: tagAt(1), breakingChanges: [breakingChange({ id: 'env-note', check: envPresent })] })]
            const first = await report({ ctx, target: tagAt(1) })

            const tooSoon = await refresh({ ctx, target: tagAt(1) })
            expect(tooSoon.checkedAt).toBe(first.checkedAt)

            await ageRun({ platformId: ctx.platform.id, minutes: 2 })
            const evaluate = vi.spyOn(upgradeCheckEngineModule, 'upgradeCheckEngine')
            const concurrent = await Promise.all([refresh({ ctx, target: tagAt(1) }), refresh({ ctx, target: tagAt(1) }), refresh({ ctx, target: tagAt(1) })])

            expect(new Set(concurrent.map((result) => result.checkedAt)).size).toBe(1)
            expect(concurrent[0].checkedAt).not.toBe(first.checkedAt)
            expect(evaluate).toHaveBeenCalledTimes(1)
            expect(await databaseConnection().getRepository('upgrade_check_run').countBy({ platformId: ctx.platform.id })).toBe(1)
        })

        it('keeps the previous result of a check that errors', async () => {
            const ctx = await createTestContext(app!)
            feed.entries = [entry({ tag: tagAt(1), breakingChanges: [breakingChange({ id: 'slack-connections', check: slackRows })] })]
            await saveSlackConnections({ ctx, count: 1 })
            const before = await report({ ctx, target: tagAt(1) })
            const previous = itemOf({ report: before, itemId: 'slack-connections' })
            expect(previous?.status).toBe(UpgradeReportItemStatus.AFFECTED)

            vi.spyOn(rowsCheck, 'evaluate').mockRejectedValue(new Error('canceling statement due to statement timeout'))
            const after = await refreshAfterAMinute({ ctx, target: tagAt(1) })

            expect(after.checkedAt).not.toBe(before.checkedAt)
            expect(itemOf({ report: after, itemId: 'slack-connections' })).toEqual(previous)
        })
    })
})

async function report({ ctx, target }: { ctx: TestContext, target: string }): Promise<UpgradeReport> {
    const response = await ctx.get('/v1/upgrades/report', { target })
    expect(response?.statusCode).toBe(StatusCodes.OK)
    return UpgradeReport.parse(response?.json())
}

async function refresh({ ctx, target }: { ctx: TestContext, target: string }): Promise<UpgradeReport> {
    const response = await ctx.post('/v1/upgrades/report/refresh', { target })
    expect(response?.statusCode).toBe(StatusCodes.OK)
    return UpgradeReport.parse(response?.json())
}

async function refreshAfterAMinute({ ctx, target }: { ctx: TestContext, target: string }): Promise<UpgradeReport> {
    await ageRun({ platformId: ctx.platform.id, minutes: 2 })
    return refresh({ ctx, target })
}

async function setStatus({ ctx, itemId, body }: { ctx: TestContext, itemId: string, body: Record<string, unknown> }): ReturnType<TestContext['post']> {
    return ctx.post(`/v1/upgrades/items/${encodeURIComponent(itemId)}/status`, body)
}

async function ageRun({ platformId, minutes }: { platformId: string, minutes: number }): Promise<void> {
    await databaseConnection().getRepository('upgrade_check_run').update({ platformId }, { checkedAt: dayjs().subtract(minutes, 'minute').toISOString() })
}

async function saveSlackConnections({ ctx, count }: { ctx: TestContext, count: number }): Promise<void> {
    const connections = Array.from({ length: count }, () => createMockConnection({ platformId: ctx.platform.id, pieceName: SLACK }, ctx.user.id))
    await databaseConnection().getRepository('app_connection').save(connections)
}

async function auditEvents({ platformId, count }: { platformId: string, count: number }): Promise<{ data: unknown, userId: string }[]> {
    const find = (): Promise<{ data: unknown, userId: string }[]> => databaseConnection().getRepository('audit_event').find({ where: { platformId, action: ApplicationEventName.UPGRADE_ITEM_STATUS_UPDATED } })
    await vi.waitUntil(async () => (await find()).length >= count, { timeout: 5000, interval: 50 })
    return find()
}

function itemOf({ report, itemId }: { report: UpgradeReport, itemId: string }): UpgradeReport['items'][number] | undefined {
    return report.items.find((item) => item.itemId === itemId)
}

function entry({ tag, kind = ReleaseKind.MINOR, breakingChanges, migrations = { blocking: 0, background: 0, breaking: [] } }: { tag: string, kind?: ReleaseKind, breakingChanges: BreakingChange[], migrations?: ReleaseMigrations }): ReleaseFeedEntry {
    return {
        tag,
        kind,
        line: tag.split('.').slice(0, 2).join('.'),
        releasedAt: '2026-12-01T14:00:00Z',
        imageDigest: `sha256:${'a'.repeat(64)}`,
        migrations,
        breakingChanges,
        pieceMigrations: [],
        supportedUntil: null,
    }
}

function breakingChange({ id, check }: { id: string, check?: Record<string, unknown> }): BreakingChange {
    return { id, title: `${id} changed`, impact: BreakingChangeImpact.FLOWS_FAIL, body: 'What you need to do.', ...(check === undefined ? {} : { check }) }
}

const TEST_ENV = 'AP_UPGRADE_READINESS_TEST_FLAG'
const SLACK = '@activepieces/piece-slack'
const envPresent = { schemaVersion: 1, kind: 'env', name: TEST_ENV, op: 'present', on: 'app' }
const slackRows = { schemaVersion: 1, kind: 'rows', entity: 'app_connection', where: [{ op: 'eq', column: 'pieceName', value: SLACK }], min: 1, subject: { field: 'connectionId', column: 'id' } }
