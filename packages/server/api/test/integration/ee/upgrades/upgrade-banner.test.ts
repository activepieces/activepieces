import { apVersionUtil } from '@activepieces/server-utils'
import { PlatformRole, PrincipalType, ReleaseFeedEntry, ReleaseFeedStatus, ReleaseKind, UpgradeBannerState } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { generateMockToken } from '../../../helpers/auth'
import { mockBasicUser } from '../../../helpers/mocks'
import { createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

const feed = vi.hoisted((): FeedFake => ({ fetchedAt: null, status: 'ok', entries: [] }))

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
    serveFeed({ entries: [] })
})

describe('Upgrade banner API', () => {
    it('shows the banner and the dot when the feed has a release newer than the running one', async () => {
        serveFeed({ entries: [entry({ tag: tagAt(1) }), entry({ tag: tagAt(2) })] })
        const ctx = await createTestContext(app!)

        expect(await banner({ ctx })).toEqual({ runningTag: running, latestTag: tagAt(2), dismissedTag: null, show: true, dot: true })
    })

    it('shows neither when the running release is the newest, or only a release candidate or an avoided release is newer', async () => {
        const ctx = await createTestContext(app!)
        serveFeed({ entries: [entry({ tag: running })] })
        expect(await banner({ ctx })).toMatchObject({ latestTag: running, show: false, dot: false })

        serveFeed({ entries: [entry({ tag: running }), entry({ tag: `${tagAt(1)}-rc.1`, kind: ReleaseKind.RC }), { ...entry({ tag: tagAt(1) }), avoid: { reason: 'Broken migration' } }] })
        expect(await banner({ ctx })).toMatchObject({ latestTag: running, show: false, dot: false })
    })

    it('shows neither when the feed is unreachable, unverified or stale', async () => {
        const ctx = await createTestContext(app!)
        const entries = [entry({ tag: tagAt(1) })]

        serveFeed({ entries, fetchedAt: null, status: ReleaseFeedStatus.UNREACHABLE })
        expect(await banner({ ctx })).toMatchObject({ show: false, dot: false })

        serveFeed({ entries, status: ReleaseFeedStatus.UNREACHABLE })
        expect(await banner({ ctx })).toMatchObject({ show: false, dot: false })

        serveFeed({ entries, status: ReleaseFeedStatus.SIGNATURE_INVALID })
        expect(await banner({ ctx })).toMatchObject({ show: false, dot: false })

        serveFeed({ entries, fetchedAt: new Date(Date.now() - 25 * HOUR_MS).toISOString() })
        expect(await banner({ ctx })).toMatchObject({ show: false, dot: false })

        serveFeed({ entries, fetchedAt: new Date(Date.now() - 23 * HOUR_MS).toISOString() })
        expect(await banner({ ctx })).toMatchObject({ show: true, dot: true })
    })

    it('hides a dismissed banner until the newest release changes, keeps the dot, and stores the dismissal per admin', async () => {
        serveFeed({ entries: [entry({ tag: tagAt(1) })] })
        const ctx = await createTestContext(app!)
        const { mockUser: otherAdmin } = await mockBasicUser({ user: { platformId: ctx.platform.id, platformRole: PlatformRole.ADMIN } })
        const otherToken = await generateMockToken({ type: PrincipalType.USER, id: otherAdmin.id, platform: { id: ctx.platform.id } })

        const dismissed = await ctx.post('/v1/upgrades/banner/dismiss', { tag: tagAt(1) })

        expect(dismissed?.statusCode).toBe(StatusCodes.OK)
        expect(UpgradeBannerState.parse(dismissed?.json())).toMatchObject({ dismissedTag: tagAt(1), show: false, dot: true })
        expect(await banner({ ctx })).toMatchObject({ latestTag: tagAt(1), dismissedTag: tagAt(1), show: false, dot: true })
        expect(await databaseConnection().getRepository('user').findOneByOrFail({ id: ctx.user.id })).toMatchObject({ releaseBannerDismissedFor: tagAt(1) })

        const other = await app!.inject({ method: 'GET', url: '/api/v1/upgrades/banner', headers: { authorization: `Bearer ${otherToken}` } })
        expect(UpgradeBannerState.parse(other.json())).toMatchObject({ dismissedTag: null, show: true, dot: true })

        serveFeed({ entries: [entry({ tag: tagAt(1) }), entry({ tag: tagAt(2) })] })
        expect(await banner({ ctx })).toMatchObject({ latestTag: tagAt(2), dismissedTag: tagAt(1), show: true, dot: true })
    })

    it('answers only platform admins and rejects a dismissal that is not a release tag', async () => {
        const ctx = await createTestContext(app!)
        expect((await ctx.post('/v1/upgrades/banner/dismiss', { tag: 'latest' }))?.statusCode).toBe(StatusCodes.BAD_REQUEST)

        const { mockUser } = await mockBasicUser({ user: { platformId: ctx.platform.id, platformRole: PlatformRole.MEMBER } })
        const token = await generateMockToken({ type: PrincipalType.USER, id: mockUser.id, platform: { id: ctx.platform.id } })
        const member = await app!.inject({ method: 'GET', url: '/api/v1/upgrades/banner', headers: { authorization: `Bearer ${token}` } })
        expect(member.statusCode).toBe(StatusCodes.FORBIDDEN)
        const memberDismiss = await app!.inject({ method: 'POST', url: '/api/v1/upgrades/banner/dismiss', headers: { authorization: `Bearer ${token}` }, body: { tag: tagAt(1) } })
        expect(memberDismiss.statusCode).toBe(StatusCodes.FORBIDDEN)
        expect(await databaseConnection().getRepository('user').findOneByOrFail({ id: mockUser.id })).toMatchObject({ releaseBannerDismissedFor: null })
    })
})

async function banner({ ctx }: { ctx: TestContext }): Promise<UpgradeBannerState> {
    const response = await ctx.get('/v1/upgrades/banner')
    expect(response?.statusCode).toBe(StatusCodes.OK)
    return UpgradeBannerState.parse(response?.json())
}

function serveFeed({ entries, fetchedAt = new Date().toISOString(), status = ReleaseFeedStatus.OK }: { entries: unknown[], fetchedAt?: string | null, status?: ReleaseFeedStatus }): void {
    feed.entries = entries
    feed.fetchedAt = fetchedAt
    feed.status = status
}

function entry({ tag, kind = ReleaseKind.MINOR }: { tag: string, kind?: ReleaseKind }): ReleaseFeedEntry {
    return {
        tag,
        kind,
        line: tag.split('.').slice(0, 2).join('.'),
        releasedAt: '2026-12-01T14:00:00Z',
        imageDigest: `sha256:${'a'.repeat(64)}`,
        migrations: { blocking: 0, background: 0, breaking: [] },
        breakingChanges: [],
        pieceMigrations: [],
        supportedUntil: null,
    }
}

const HOUR_MS = 60 * 60 * 1000

type FeedFake = {
    fetchedAt: string | null
    status: string
    entries: unknown[]
}
