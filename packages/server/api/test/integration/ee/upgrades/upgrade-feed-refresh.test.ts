import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { apVersionUtil, safeHttp } from '@activepieces/server-utils'
import { ReleaseFeedEntry, ReleaseKind, UpgradeReport } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { ReleaseFeedPublicKey } from '../../../../src/app/release-feed/release-feed-keys'
import { DEFAULT_RELEASE_FEED_URL } from '../../../../src/app/release-feed/release-feed.service'
import { createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

const embeddedKeys = vi.hoisted(() => ({ list: new Array<ReleaseFeedPublicKey>() }))

vi.mock('../../../../src/app/release-feed/release-feed-keys', () => ({ RELEASE_FEED_PUBLIC_KEYS: embeddedKeys.list }))

const signingKey = generateKeyPairSync('ed25519')
embeddedKeys.list.push({ keyId: 'test-current', publicKeyPem: signingKey.publicKey.export({ type: 'spki', format: 'pem' }).toString() })

let app: FastifyInstance | null = null
let clockOffsetMs = 0
let served: { feed: Buffer, signature: Buffer } = signedFeed({ entries: [] })
let feedFetches = 0

const realNow = Date.now.bind(Date)
const running = apVersionUtil.getRunningTag()
const [major, minor] = running.split('.').map(Number)
const tagAt = (offset: number): string => `${major}.${minor + offset}.0`

beforeAll(async () => {
    vi.spyOn(Date, 'now').mockImplementation(() => realNow() + clockOffsetMs)
    const realGet = safeHttp.axios.get.bind(safeHttp.axios)
    vi.spyOn(safeHttp.axios, 'get').mockImplementation(async (url, config) => {
        if (url === DEFAULT_RELEASE_FEED_URL) {
            feedFetches++
            return { data: served.feed }
        }
        if (url === `${DEFAULT_RELEASE_FEED_URL}.sig`) {
            return { data: served.signature }
        }
        return realGet(url, config)
    })
    app = await setupTestEnvironment()
})

afterAll(async () => {
    vi.restoreAllMocks()
    await teardownTestEnvironment()
})

describe('POST /v1/upgrades/report/refresh', () => {
    it('fetches the release feed again inside the cache hour, at most once a minute, and concurrent refreshes share one fetch', async () => {
        served = signedFeed({ entries: [entry({ tag: tagAt(1) })] })
        clockOffsetMs += 2 * HOUR_MS
        const ctx = await createTestContext(app!)
        expect(tagsOf({ report: await report({ ctx }) })).toEqual([tagAt(1)])

        served = signedFeed({ entries: [entry({ tag: tagAt(1) }), entry({ tag: tagAt(2) })] })
        const fetchesBefore = feedFetches
        expect(tagsOf({ report: await report({ ctx }) })).toEqual([tagAt(1)])
        expect(feedFetches).toBe(fetchesBefore)

        clockOffsetMs += 2 * MINUTE_MS
        const refreshed = await refresh({ ctx })
        expect(tagsOf({ report: refreshed })).toEqual([tagAt(2), tagAt(1)])
        expect(refreshed.target).toBe(tagAt(2))
        expect(feedFetches).toBe(fetchesBefore + 1)

        served = signedFeed({ entries: [entry({ tag: tagAt(3) })] })
        expect(tagsOf({ report: await refresh({ ctx }) })).toEqual([tagAt(2), tagAt(1)])
        expect(feedFetches).toBe(fetchesBefore + 1)

        clockOffsetMs += 2 * MINUTE_MS
        const concurrent = await Promise.all([refresh({ ctx }), refresh({ ctx }), refresh({ ctx })])
        expect(concurrent.map((result) => tagsOf({ report: result }))).toEqual([[tagAt(3)], [tagAt(3)], [tagAt(3)]])
        expect(feedFetches).toBe(fetchesBefore + 2)
    })
})

async function report({ ctx }: { ctx: TestContext }): Promise<UpgradeReport> {
    const response = await ctx.get('/v1/upgrades/report')
    expect(response?.statusCode).toBe(StatusCodes.OK)
    return UpgradeReport.parse(response?.json())
}

async function refresh({ ctx }: { ctx: TestContext }): Promise<UpgradeReport> {
    const response = await ctx.post('/v1/upgrades/report/refresh', {})
    expect(response?.statusCode).toBe(StatusCodes.OK)
    return UpgradeReport.parse(response?.json())
}

function tagsOf({ report }: { report: UpgradeReport }): string[] {
    return report.releases.map((release) => release.tag)
}

function signedFeed({ entries }: { entries: ReleaseFeedEntry[] }): { feed: Buffer, signature: Buffer } {
    const feed = Buffer.from(JSON.stringify(entries))
    const sha256 = createHash('sha256').update(feed).digest('hex')
    const signature = { sha256, keyId: 'test-current', signature: sign(null, feed, signingKey.privateKey).toString('base64') }
    return { feed, signature: Buffer.from(JSON.stringify(signature)) }
}

function entry({ tag }: { tag: string }): ReleaseFeedEntry {
    return {
        tag,
        kind: ReleaseKind.MINOR,
        line: tag.split('.').slice(0, 2).join('.'),
        releasedAt: '2026-11-24T14:00:00Z',
        imageDigest: `sha256:${'a'.repeat(64)}`,
        migrations: { blocking: 0, background: 0, breaking: [] },
        breakingChanges: [],
        pieceMigrations: [],
        supportedUntil: null,
    }
}

const MINUTE_MS = 60 * 1000
const HOUR_MS = 60 * MINUTE_MS
