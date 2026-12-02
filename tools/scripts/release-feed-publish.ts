import { mkdirSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { tryCatch, tryCatchSync } from '../../packages/core/utils/src/lib/try-catch'
import { S3Client, s3Client, S3Response } from './s3-client'

async function publish({ feedFile, env, ops }: PublishParams): Promise<number> {
    const config = readConfig({ env })
    if (typeof config === 'string') {
        log({ line: `::error::${config}` })
        return 1
    }
    const client = s3Client.create({ endpoint: config.endpoint, bucket: config.bucket, credentials: config.credentials, region: R2_REGION })
    const signatureKey = `${config.feedKey}.sig`
    mkdirSync(config.workDir, { recursive: true })
    let mismatches = 0
    for (let attempt = 1; attempt <= config.maxAttempts; attempt++) {
        const notesDir = fetchNotes({ workDir: config.workDir, attempt, notesRef: config.notesRef })
        const read = await request({ client, method: 'GET', key: config.feedKey })
        let published: string
        let condition: Record<string, string>
        if (read.status === 200) {
            const etag = read.headers.get('etag')
            if (etag === null || etag.trim().length === 0) {
                log({ line: `::error::Reading ${config.feedKey} returned no ETag, so it cannot be written with a compare-and-swap.` })
                return 1
            }
            if (etag.trim().startsWith('W/')) {
                log({ line: `::error::Reading ${config.feedKey} returned the weak ETag ${etag.trim()}, which If-Match never matches, so it cannot be written with a compare-and-swap.` })
                return 1
            }
            const signatureRead = await request({ client, method: 'GET', key: signatureKey })
            if (signatureRead.status !== 200 && signatureRead.status !== 404) {
                return failWithBody({ line: `::error::Reading ${signatureKey} returned HTTP ${signatureRead.status}.`, response: signatureRead })
            }
            const check = ops.verify({ bytes: read.body, signatureText: signatureRead.status === 200 ? signatureRead.body.toString('utf-8') : undefined })
            if (check === 'invalid') {
                log({ line: `::error::The published feed at ${config.feedKey} is not signed by any embedded release-feed key, so it was not written by this workflow. Nothing was uploaded: its entries are never merged into a signed feed. Restore it from releases.json on main, or delete it, before publishing again.` })
                return 1
            }
            if (check === 'mismatch') {
                mismatches++
                if (mismatches < config.mismatchLimit) {
                    log({ line: `Attempt ${attempt}: the published feed and its signature do not match yet (a publish in flight), reading again.` })
                    await Bun.sleep(config.retryDelayMs)
                    continue
                }
                const dropped = droppedTags({ published: read.body, repoFile: feedFile })
                log({ line: `::warning::The published feed still does not match its signature after ${mismatches} reads (a failed signature upload or a hand edit), so it is not trusted. Publishing from releases.json on main only. Tags only the published copy had are dropped: ${dropped.length === 0 ? 'none' : dropped.join(', ')}. Rerun add-release-to-feed.yml for each of them.` })
                published = '[]'
            }
            else {
                mismatches = 0
                log({ line: `Attempt ${attempt}: the signature of the published feed verifies.` })
                published = read.body.toString('utf-8')
            }
            condition = { 'If-Match': etag.trim() }
            log({ line: `Attempt ${attempt}: read the published feed at ETag ${etag.trim()}.` })
        }
        else if (read.status === 404) {
            published = '[]'
            condition = { 'If-None-Match': '*' }
            log({ line: `Attempt ${attempt}: no published feed yet, creating it.` })
        }
        else {
            return failWithBody({ line: `::error::Reading ${config.feedKey} returned HTTP ${read.status}.`, response: read })
        }

        const merged = Buffer.from(ops.merge({ repoFile: feedFile, cdnText: published, notesDir }))
        const signature = Buffer.from(ops.sign({ bytes: merged }))
        const write = await request({ client, method: 'PUT', key: config.feedKey, body: merged, headers: { ...UPLOAD_HEADERS, ...condition } })
        if (write.status === 412) {
            log({ line: `Attempt ${attempt}: another publish changed the feed after it was read (412), reading it again.` })
            await Bun.sleep(config.retryDelayMs)
            continue
        }
        if (write.status !== 200) {
            return failWithBody({ line: `::error::Writing ${config.feedKey} returned HTTP ${write.status}.`, response: write })
        }
        const signatureWrite = await request({ client, method: 'PUT', key: signatureKey, body: signature, headers: UPLOAD_HEADERS })
        if (signatureWrite.status !== 200) {
            return failWithBody({ line: `::error::Writing ${signatureKey} returned HTTP ${signatureWrite.status}. The feed at ${config.feedKey} was written but its signature was not, so instances report it as unverified until a publish succeeds.`, response: signatureWrite })
        }
        const readBack = await request({ client, method: 'GET', key: config.feedKey })
        if (readBack.status !== 200) {
            return failWithBody({ line: `::error::Reading ${config.feedKey} back after signing it returned HTTP ${readBack.status}.`, response: readBack })
        }
        if (!readBack.body.equals(merged)) {
            log({ line: `Attempt ${attempt}: another publish wrote the feed while this one uploaded its signature, merging and signing again.` })
            await Bun.sleep(config.retryDelayMs)
            continue
        }
        writeFileSync(join(config.workDir, 'uploaded.json'), merged)
        writeFileSync(join(config.workDir, 'uploaded.json.sig'), signature)
        log({ line: `Attempt ${attempt}: published, signed with key ${config.signingKeyId}.` })
        return 0
    }
    log({ line: `::error::The release feed changed under every one of ${config.maxAttempts} attempts, nothing was published.` })
    return 1
}

async function pull({ env, ops, out }: { env: Record<string, string | undefined>, ops: Pick<FeedOps, 'verify'>, out: string }): Promise<number> {
    const config = readStorageConfig({ env })
    if (typeof config === 'string') {
        log({ line: `::error::${config}` })
        return 1
    }
    const client = s3Client.create({ endpoint: config.endpoint, bucket: config.bucket, credentials: config.credentials, region: R2_REGION })
    const read = await request({ client, method: 'GET', key: config.feedKey })
    if (read.status !== 200) {
        return failWithBody({ line: `::error::Reading ${config.feedKey} returned HTTP ${read.status}.`, response: read })
    }
    const signatureRead = await request({ client, method: 'GET', key: `${config.feedKey}.sig` })
    const check = ops.verify({ bytes: read.body, signatureText: signatureRead.status === 200 ? signatureRead.body.toString('utf-8') : undefined })
    writeFileSync(out, read.body)
    log({ line: `${out}: ${config.feedKey} read, signature ${check}.` })
    return PULL_EXIT_CODES[check]
}

function readStorageConfig({ env }: { env: Record<string, string | undefined> }): StorageConfig | string {
    const missing = [BUCKET_ENV, ENDPOINT_ENV, ACCESS_KEY_ID_ENV, SECRET_ACCESS_KEY_ENV].filter((name) => isBlank({ value: env[name] }))
    if (missing.length > 0) {
        return `${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} required.`
    }
    return {
        bucket: env[BUCKET_ENV] ?? '',
        endpoint: env[ENDPOINT_ENV] ?? '',
        credentials: { accessKeyId: env[ACCESS_KEY_ID_ENV] ?? '', secretAccessKey: env[SECRET_ACCESS_KEY_ENV] ?? '' },
        feedKey: isBlank({ value: env.FEED_KEY }) ? DEFAULT_FEED_KEY : env.FEED_KEY ?? DEFAULT_FEED_KEY,
    }
}

function readConfig({ env }: { env: Record<string, string | undefined> }): PublishConfig | string {
    const storage = readStorageConfig({ env })
    if (typeof storage === 'string') {
        return storage
    }
    if (isBlank({ value: env.RELEASE_FEED_SIGNING_KEY }) || isBlank({ value: env.RELEASE_FEED_SIGNING_KEY_ID })) {
        return 'RELEASE_FEED_SIGNING_KEY and RELEASE_FEED_SIGNING_KEY_ID must both be set (secrets of the release-feed environment). Nothing was uploaded: the feed is never published unsigned.'
    }
    return {
        ...storage,
        notesRef: env.NOTES_REF ?? 'main',
        maxAttempts: positiveNumber({ value: env.MAX_ATTEMPTS, fallback: 5 }),
        mismatchLimit: positiveNumber({ value: env.MISMATCH_LIMIT, fallback: 3 }),
        retryDelayMs: positiveNumber({ value: env.RETRY_DELAY, fallback: 3 }) * 1000,
        workDir: env.WORK_DIR ?? join(env.RUNNER_TEMP ?? '/tmp', 'release-feed'),
        signingKeyId: (env.RELEASE_FEED_SIGNING_KEY_ID ?? '').trim(),
    }
}

function fetchNotes({ workDir, attempt, notesRef }: { workDir: string, attempt: number, notesRef: string }): string {
    const notesRoot = join(workDir, `notes-${attempt}`)
    const archive = join(workDir, `notes-${attempt}.tar`)
    mkdirSync(notesRoot, { recursive: true })
    run({ command: ['git', 'fetch', '--no-tags', '--depth=1', 'origin', notesRef] })
    run({ command: ['git', 'archive', `--output=${archive}`, 'FETCH_HEAD', NOTES_PATH] })
    run({ command: ['tar', '-x', '-f', archive, '-C', notesRoot] })
    return join(notesRoot, NOTES_PATH)
}

function run({ command }: { command: string[] }): void {
    const result = Bun.spawnSync(command, { stdout: 'inherit', stderr: 'inherit' })
    if (result.exitCode !== 0) {
        throw new Error(`${command.join(' ')} exited with ${result.exitCode}`)
    }
}

async function request({ client, method, key, body, headers }: { client: S3Client, method: 'GET' | 'PUT', key: string, body?: Buffer, headers?: Record<string, string> }): Promise<S3Response> {
    const { data: response, error } = await tryCatch(() => client.request({ method, key, body, headers }))
    if (response === null) {
        return { status: 0, headers: new Headers(), body: Buffer.from(error.message) }
    }
    return response
}

function droppedTags({ published, repoFile }: { published: Buffer, repoFile: string }): string[] {
    const repoTags = new Set(tagsOf({ text: readFileSync(repoFile, 'utf-8') }))
    return [...new Set(tagsOf({ text: published.toString('utf-8') }))].filter((tag) => !repoTags.has(tag)).sort()
}

function tagsOf({ text }: { text: string }): string[] {
    const { data: parsed } = tryCatchSync<unknown>(() => JSON.parse(text))
    if (!Array.isArray(parsed)) {
        return []
    }
    return parsed.flatMap((entry: unknown) => typeof entry === 'object' && entry !== null && 'tag' in entry && typeof entry.tag === 'string' ? [entry.tag] : [])
}

function failWithBody({ line, response }: { line: string, response: S3Response }): number {
    log({ line })
    if (response.body.length > 0) {
        log({ line: response.body.toString('utf-8') })
    }
    return 1
}

function positiveNumber({ value, fallback }: { value: string | undefined, fallback: number }): number {
    const parsed = Number(value)
    return value === undefined || value.trim().length === 0 || !Number.isFinite(parsed) || parsed < 0 ? fallback : parsed
}

function isBlank({ value }: { value: string | undefined }): boolean {
    return value === undefined || value.trim().length === 0
}

function log({ line }: { line: string }): void {
    console.log(line)
}

const NOTES_PATH = 'docs/install/reference/releases'
const DEFAULT_FEED_KEY = 'releases.json'
const UPLOAD_HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=300' }
const R2_REGION = 'auto'
const BUCKET_ENV = 'RELEASE_FEED_R2_BUCKET'
const ENDPOINT_ENV = 'RELEASE_FEED_R2_ENDPOINT'
const ACCESS_KEY_ID_ENV = 'RELEASE_FEED_R2_ACCESS_KEY_ID'
const SECRET_ACCESS_KEY_ENV = 'RELEASE_FEED_R2_SECRET_ACCESS_KEY'
const PULL_EXIT_CODES: Record<SignatureCheck, number> = { verified: 0, mismatch: 3, invalid: 4 }

export const releaseFeedPublish = { publish, pull }

export type SignatureCheck = 'verified' | 'mismatch' | 'invalid'

export type FeedOps = {
    merge: (params: { repoFile: string, cdnText: string, notesDir: string }) => string
    sign: (params: { bytes: Buffer }) => string
    verify: (params: { bytes: Buffer, signatureText: string | undefined }) => SignatureCheck
}

type PublishParams = {
    feedFile: string
    env: Record<string, string | undefined>
    ops: FeedOps
}

type StorageConfig = {
    bucket: string
    endpoint: string
    credentials: { accessKeyId: string, secretAccessKey: string }
    feedKey: string
}

type PublishConfig = StorageConfig & {
    notesRef: string
    maxAttempts: number
    mismatchLimit: number
    retryDelayMs: number
    workDir: string
    signingKeyId: string
}
