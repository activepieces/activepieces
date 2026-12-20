import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { apVersionUtil, safeHttp } from '@activepieces/server-utils'
import { PlatformRole, PrincipalType, ReleaseFeedEntry, ReleaseFeedStatus, ReleaseKind } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { ReleaseFeedPublicKey } from '../../../../src/app/release-feed/release-feed-keys'
import { DEFAULT_RELEASE_FEED_URL } from '../../../../src/app/release-feed/release-feed.service'
import { generateMockToken } from '../../../helpers/auth'
import { mockAndSaveBasicSetup, mockBasicUser } from '../../../helpers/mocks'
import { createTestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

const embeddedKeys = vi.hoisted(() => ({ list: new Array<ReleaseFeedPublicKey>() }))

vi.mock('../../../../src/app/release-feed/release-feed-keys', () => ({ RELEASE_FEED_PUBLIC_KEYS: embeddedKeys.list }))

const signingKey = generateKeyPairSync('ed25519')
embeddedKeys.list.push({ keyId: 'test-current', publicKeyPem: signingKey.publicKey.export({ type: 'spki', format: 'pem' }).toString() })

let app: FastifyInstance | null = null
let clockOffsetMs = 0
let feedResponse: () => Promise<{ data: unknown }> = () => Promise.reject(new Error('ENOTFOUND releases.activepieces.com'))
let signatureResponse: () => Promise<{ data: unknown }> = () => Promise.reject(new Error('ENOTFOUND releases.activepieces.com'))
const fetchedUrls: string[] = []

const realNow = Date.now.bind(Date)
const current = apVersionUtil.getCurrentRelease()
const [major, minor] = current.split('.').map(Number)
const olderLine = `${major}.${minor - 1}`
const newerLine = `${major}.${minor + 1}`

beforeAll(async () => {
    vi.spyOn(Date, 'now').mockImplementation(() => realNow() + clockOffsetMs)
    const realGet = safeHttp.axios.get.bind(safeHttp.axios)
    vi.spyOn(safeHttp.axios, 'get').mockImplementation((url, config) => {
        if (url === DEFAULT_RELEASE_FEED_URL) {
            fetchedUrls.push(url)
            return feedResponse()
        }
        if (url === `${DEFAULT_RELEASE_FEED_URL}.sig`) {
            fetchedUrls.push(url)
            return signatureResponse()
        }
        return realGet(url, config)
    })
    app = await setupTestEnvironment()
})

afterAll(async () => {
    vi.restoreAllMocks()
    await teardownTestEnvironment()
})

describe('Release feed API', () => {
    it('reports no feed and an unknown latest version when the feed was never fetched', async () => {
        const ctx = await createTestContext(app!)

        const releases = await ctx.get('/v1/releases')
        expect(releases?.statusCode).toBe(StatusCodes.OK)
        expect(releases?.json()).toEqual({ fetchedAt: null, status: ReleaseFeedStatus.UNREACHABLE, entries: [] })

        const health = await ctx.get('/v1/health/system')
        expect(health?.statusCode).toBe(StatusCodes.OK)
        expect(health?.json()).toMatchObject({ latestVersion: null, hotfixOnYourLine: null, releaseFeedStatus: ReleaseFeedStatus.UNREACHABLE })
    })

    it('serves the fetched feed with fetchedAt and skips entries that do not match the schema', async () => {
        clockOffsetMs += 6 * MINUTE_MS
        serveSigned({ feed: [...FEED, { tag: 'not-a-release' }, { ...feedEntry({ tag: `${major}.${minor + 3}.0`, kind: ReleaseKind.MINOR }), tag: `${major}.0${minor + 3}.0` }] })
        const ctx = await createTestContext(app!)

        const response = await ctx.get('/v1/releases')

        expect(response?.statusCode).toBe(StatusCodes.OK)
        const body = response?.json()
        expect(body.fetchedAt).toEqual(expect.any(String))
        expect(body.status).toBe(ReleaseFeedStatus.OK)
        expect(body.entries.map((entry: ReleaseFeedEntry) => entry.tag)).toEqual(FEED.map((entry) => entry.tag))
    })

    it('reads the latest release and a hotfix on the running line from the feed', async () => {
        const ctx = await createTestContext(app!)

        const response = await ctx.get('/v1/health/system')

        expect(response?.statusCode).toBe(StatusCodes.OK)
        expect(response?.json()).toMatchObject({
            latestVersion: `${newerLine}.1`,
            hotfixOnYourLine: `${current}-hotfix.1`,
            releaseFeedStatus: ReleaseFeedStatus.OK,
        })
    })

    it('serves the cached copy within the hour without fetching again', async () => {
        const ctx = await createTestContext(app!)
        const first = await ctx.get('/v1/releases')
        clockOffsetMs += 30 * MINUTE_MS
        serveSigned({ feed: [] })

        const second = await ctx.get('/v1/releases')

        expect(second?.json()).toEqual(first?.json())
        expect(second?.json().entries).toHaveLength(FEED.length)
    })

    it('keeps the last copy and its fetchedAt when a fetch fails after the hour', async () => {
        const before = (await (await createTestContext(app!)).get('/v1/releases'))?.json()
        clockOffsetMs += 2 * HOUR_MS
        feedResponse = () => Promise.reject(new Error('ETIMEDOUT'))
        const ctx = await createTestContext(app!)

        const after = await ctx.get('/v1/releases')
        const health = await ctx.get('/v1/health/system')

        expect(after?.statusCode).toBe(StatusCodes.OK)
        expect(after?.json()).toEqual({ ...before, status: ReleaseFeedStatus.UNREACHABLE })
        expect(health?.json().latestVersion).toBe(`${newerLine}.1`)
        expect(health?.json().releaseFeedStatus).toBe(ReleaseFeedStatus.UNREACHABLE)
    })

    it('reports signature-invalid and keeps the last good copy when the feed was changed and its sha256 rewritten', async () => {
        const before = await refetchAfterBackoff({ serve: () => serveSigned({ feed: FEED }) })
        expect(before.status).toBe(ReleaseFeedStatus.OK)
        const signed = signedFeed({ feed: FEED })
        const tampered = Buffer.from(signed.feed.toString('utf-8').replace(`"${newerLine}.1"`, `"${major}.${minor + 9}.0"`))
        const oldSignature = JSON.parse(signed.signature.toString('utf-8'))

        const after = await refetchAfterBackoff({ serve: () => serveBytes({ feed: tampered, signature: Buffer.from(JSON.stringify({ ...oldSignature, sha256: sha256Hex({ bytes: tampered }) })) }) })
        const health = (await (await createTestContext(app!)).get('/v1/health/system'))?.json()

        expect(after).toEqual({ ...before, status: ReleaseFeedStatus.SIGNATURE_INVALID })
        expect(health.releaseFeedStatus).toBe(ReleaseFeedStatus.SIGNATURE_INVALID)
        expect(health.latestVersion).toBe(`${newerLine}.1`)
    })

    it('reports signature-invalid when the feed is signed with a key the image does not embed', async () => {
        await refetchAfterBackoff({ serve: () => serveSigned({ feed: FEED }) })
        const stranger = generateKeyPairSync('ed25519')
        const feed = Buffer.from(JSON.stringify(FEED))
        const signature = Buffer.from(JSON.stringify({ sha256: sha256Hex({ bytes: feed }), keyId: 'test-current', signature: sign(null, feed, stranger.privateKey).toString('base64') }))

        const after = await refetchAfterBackoff({ serve: () => serveBytes({ feed, signature }) })

        expect(after.status).toBe(ReleaseFeedStatus.SIGNATURE_INVALID)
    })

    it('retries once when the signature file is missing, then reports unverified and keeps the last good copy', async () => {
        const before = await refetchAfterBackoff({ serve: () => serveSigned({ feed: FEED }) })
        const signed = signedFeed({ feed: [FEED[0]] })
        feedResponse = () => Promise.resolve({ data: signed.feed })
        signatureResponse = () => Promise.reject(new Error('Request failed with status code 404'))
        clockOffsetMs += 2 * HOUR_MS
        fetchedUrls.length = 0
        const ctx = await createTestContext(app!)

        const duringRetry = (await ctx.get('/v1/releases'))?.json()
        clockOffsetMs += 11 * SECOND_MS
        const afterRetry = (await ctx.get('/v1/releases'))?.json()

        expect(duringRetry).toEqual(before)
        expect(afterRetry).toEqual({ ...before, status: ReleaseFeedStatus.UNVERIFIED })
        expect(fetchedUrls.filter((url) => url === DEFAULT_RELEASE_FEED_URL)).toHaveLength(2)
        expect(fetchedUrls.filter((url) => url === `${DEFAULT_RELEASE_FEED_URL}.sig`)).toHaveLength(2)
    })

    it('retries once when the sha256 in the signature file does not match, then reports unverified', async () => {
        const before = await refetchAfterBackoff({ serve: () => serveSigned({ feed: FEED }) })
        const stale = signedFeed({ feed: FEED })
        const published = signedFeed({ feed: [FEED[0]] })
        feedResponse = () => Promise.resolve({ data: published.feed })
        signatureResponse = () => Promise.resolve({ data: stale.signature })
        clockOffsetMs += 2 * HOUR_MS
        fetchedUrls.length = 0
        const ctx = await createTestContext(app!)

        const duringRetry = (await ctx.get('/v1/releases'))?.json()
        clockOffsetMs += 11 * SECOND_MS
        const afterRetry = (await ctx.get('/v1/releases'))?.json()

        expect(duringRetry).toEqual(before)
        expect(afterRetry).toEqual({ ...before, status: ReleaseFeedStatus.UNVERIFIED })
        expect(fetchedUrls.filter((url) => url === DEFAULT_RELEASE_FEED_URL)).toHaveLength(2)
    })

    it('uses the feed when the retry finds the signature file caught up', async () => {
        await refetchAfterBackoff({ serve: () => serveSigned({ feed: FEED }) })
        const stale = signedFeed({ feed: FEED })
        const published = signedFeed({ feed: [FEED[0]] })
        feedResponse = () => Promise.resolve({ data: published.feed })
        signatureResponse = () => Promise.resolve({ data: stale.signature })
        clockOffsetMs += 2 * HOUR_MS
        const ctx = await createTestContext(app!)

        await ctx.get('/v1/releases')
        signatureResponse = () => Promise.resolve({ data: published.signature })
        clockOffsetMs += 11 * SECOND_MS
        const afterRetry = (await ctx.get('/v1/releases'))?.json()

        expect(afterRetry.status).toBe(ReleaseFeedStatus.OK)
        expect(afterRetry.entries.map((entry: ReleaseFeedEntry) => entry.tag)).toEqual([FEED[0].tag])
    })

    it('rejects a platform member who is not an admin', async () => {
        const { mockPlatform } = await mockAndSaveBasicSetup()
        const { mockUser } = await mockBasicUser({
            user: {
                platformId: mockPlatform.id,
                platformRole: PlatformRole.MEMBER,
            },
        })
        const token = await generateMockToken({
            type: PrincipalType.USER,
            id: mockUser.id,
            platform: { id: mockPlatform.id },
        })

        const response = await app?.inject({
            method: 'GET',
            url: '/api/v1/releases',
            headers: { authorization: `Bearer ${token}` },
        })

        expect(response?.statusCode).toBe(StatusCodes.FORBIDDEN)
    })
})

async function refetchAfterBackoff({ serve }: { serve: () => void }): Promise<{ fetchedAt: string | null, status: ReleaseFeedStatus, entries: ReleaseFeedEntry[] }> {
    serve()
    clockOffsetMs += 2 * HOUR_MS
    const response = await (await createTestContext(app!)).get('/v1/releases')
    return response?.json()
}

function signedFeed({ feed }: { feed: unknown }): { feed: Buffer, signature: Buffer } {
    const bytes = Buffer.from(JSON.stringify(feed, null, 2) + '\n')
    const signature = { sha256: sha256Hex({ bytes }), keyId: 'test-current', signature: sign(null, bytes, signingKey.privateKey).toString('base64') }
    return { feed: bytes, signature: Buffer.from(JSON.stringify(signature)) }
}

function serveSigned({ feed }: { feed: unknown }): void {
    serveBytes(signedFeed({ feed }))
}

function serveBytes({ feed, signature }: { feed: Buffer, signature: Buffer }): void {
    feedResponse = () => Promise.resolve({ data: feed })
    signatureResponse = () => Promise.resolve({ data: signature })
}

function sha256Hex({ bytes }: { bytes: Buffer }): string {
    return createHash('sha256').update(bytes).digest('hex')
}

function feedEntry({ tag, kind }: { tag: string, kind: ReleaseKind }): ReleaseFeedEntry {
    return {
        tag,
        kind,
        line: tag.split('.').slice(0, 2).join('.'),
        releasedAt: '2026-11-24T14:00:00Z',
        imageDigest: `sha256:${'a'.repeat(64)}`,
        migrations: { blocking: 0, background: 0, breaking: [] },
        breakingChanges: [],
        pieceMigrations: [],
        supportedUntil: null,
    }
}

const SECOND_MS = 1000
const MINUTE_MS = 60 * SECOND_MS
const HOUR_MS = 60 * MINUTE_MS

const FEED: ReleaseFeedEntry[] = [
    feedEntry({ tag: `${major}.${minor + 2}.0-rc.1`, kind: ReleaseKind.RC }),
    feedEntry({ tag: `${newerLine}.1`, kind: ReleaseKind.PATCH }),
    feedEntry({ tag: `${newerLine}.0`, kind: ReleaseKind.MINOR }),
    feedEntry({ tag: `${current}-hotfix.1`, kind: ReleaseKind.HOTFIX }),
    feedEntry({ tag: `${olderLine}.3-hotfix.1`, kind: ReleaseKind.HOTFIX }),
]
