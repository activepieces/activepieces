import { isNil, tryCatch, tryCatchSync } from '@activepieces/core-utils'
import { safeHttp } from '@activepieces/server-utils'
import { GetReleaseFeedResponse, ReleaseFeedEntry, ReleaseFeedStatus } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { system } from '../helper/system/system'
import { AppSystemProp } from '../helper/system/system-props'
import { RELEASE_FEED_PUBLIC_KEYS } from './release-feed-keys'
import { releaseFeedSignature, ReleaseFeedSignatureCheck } from './release-feed-signature'

let cached: GetReleaseFeedResponse = { fetchedAt: null, status: ReleaseFeedStatus.UNREACHABLE, entries: [] }
let nextFetchAt = 0
let lastFetchStartedAt = 0
let mismatchRetryPending = false
let inFlight: Promise<void> | undefined

export const releaseFeedService = (log: FastifyBaseLogger) => ({
    async get({ force = false }: { force?: boolean } = {}): Promise<GetReleaseFeedResponse> {
        const forced = force && Date.now() - lastFetchStartedAt >= FORCED_FETCH_INTERVAL_MS
        if (isNil(inFlight) && !forced && Date.now() < nextFetchAt) {
            return cached
        }
        inFlight ??= refresh({ log }).finally(() => {
            inFlight = undefined
        })
        await inFlight
        return cached
    },
})

async function refresh({ log }: { log: FastifyBaseLogger }): Promise<void> {
    lastFetchStartedAt = Date.now()
    const url = feedUrl()
    const [feed, signatureFile] = await Promise.all([
        download({ url }),
        download({ url: `${url}.sig` }),
    ])
    const feedBytes = feed.bytes
    if (isNil(feedBytes)) {
        mismatchRetryPending = false
        keepLastCopy({ status: ReleaseFeedStatus.UNREACHABLE })
        log.warn({ error: feed.error, releaseFeed: { url, fetchedAt: cached.fetchedAt } }, '[releaseFeedService#refresh] Failed to fetch the release feed, keeping the last copy')
        return
    }
    const check = releaseFeedSignature.check({ feed: feedBytes, signatureFile: signatureFile.bytes, keys: RELEASE_FEED_PUBLIC_KEYS })
    if (check === ReleaseFeedSignatureCheck.MISMATCH && !mismatchRetryPending) {
        mismatchRetryPending = true
        nextFetchAt = Date.now() + MISMATCH_RETRY_DELAY_MS
        log.info({ releaseFeed: { url, signatureFound: !isNil(signatureFile.bytes) } }, '[releaseFeedService#refresh] The release feed signature does not match the feed yet, fetching both again shortly')
        return
    }
    mismatchRetryPending = false
    if (check === ReleaseFeedSignatureCheck.MISMATCH) {
        keepLastCopy({ status: ReleaseFeedStatus.UNVERIFIED })
        log.warn({ releaseFeed: { url, fetchedAt: cached.fetchedAt, signatureFound: !isNil(signatureFile.bytes) } }, '[releaseFeedService#refresh] The release feed signature is missing or does not match the feed, keeping the last copy')
        return
    }
    if (check === ReleaseFeedSignatureCheck.INVALID) {
        keepLastCopy({ status: ReleaseFeedStatus.SIGNATURE_INVALID })
        log.error({ releaseFeed: { url, fetchedAt: cached.fetchedAt, sha256: releaseFeedSignature.sha256Hex({ bytes: feedBytes }) } }, '[releaseFeedService#refresh] The release feed signature does not verify with any embedded key, keeping the last copy')
        return
    }
    const { data: json } = tryCatchSync<unknown>(() => JSON.parse(feedBytes.toString('utf-8')))
    const parsed = PublishedFeed.safeParse(json)
    if (!parsed.success) {
        keepLastCopy({ status: ReleaseFeedStatus.UNREACHABLE })
        log.warn({ releaseFeed: { url, fetchedAt: cached.fetchedAt, issues: parsed.error.issues.slice(0, 5) } }, '[releaseFeedService#refresh] The release feed is not a JSON list, keeping the last copy')
        return
    }
    const entries = parsed.data.flatMap((raw) => {
        const entry = ReleaseFeedEntry.safeParse(raw)
        return entry.success ? [entry.data] : []
    })
    if (entries.length < parsed.data.length) {
        log.warn({ releaseFeed: { url, skipped: parsed.data.length - entries.length } }, '[releaseFeedService#refresh] Skipped release feed entries that do not match the schema')
    }
    cached = { fetchedAt: new Date().toISOString(), status: ReleaseFeedStatus.OK, entries }
    nextFetchAt = Date.now() + CACHE_TTL_MS
}

function keepLastCopy({ status }: { status: ReleaseFeedStatus }): void {
    cached = { ...cached, status }
    nextFetchAt = Date.now() + FAILURE_BACKOFF_MS
}

async function download({ url }: { url: string }): Promise<Download> {
    const { data: response, error } = await tryCatch(() => safeHttp.axios.get<unknown>(url, { timeout: REQUEST_TIMEOUT_MS, responseType: 'arraybuffer' }))
    if (isNil(response)) {
        return { bytes: null, error }
    }
    if (Buffer.isBuffer(response.data)) {
        return { bytes: response.data, error: null }
    }
    if (response.data instanceof ArrayBuffer) {
        return { bytes: Buffer.from(response.data), error: null }
    }
    return { bytes: null, error: new Error('The response body is not binary') }
}

function feedUrl(): string {
    return system.get(AppSystemProp.RELEASE_FEED_URL) ?? DEFAULT_RELEASE_FEED_URL
}

const PublishedFeed = z.array(z.unknown())

const CACHE_TTL_MS = 60 * 60 * 1000
const FAILURE_BACKOFF_MS = 5 * 60 * 1000
const MISMATCH_RETRY_DELAY_MS = 10_000
const REQUEST_TIMEOUT_MS = 10_000
const FORCED_FETCH_INTERVAL_MS = 60 * 1000

export const DEFAULT_RELEASE_FEED_URL = 'https://releases.activepieces.com/releases.json'

type Download = {
    bytes: Buffer | null
    error: Error | null
}
