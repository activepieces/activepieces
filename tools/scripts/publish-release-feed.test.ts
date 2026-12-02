import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { createHash, generateKeyPairSync, KeyObject, verify } from 'crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { ReleaseFeedEntry } from '../../packages/core/shared/src/lib/core/release-feed'
import { releaseFeed } from './release-feed'
import { s3Client } from './s3-client'

const FEED_SCRIPT = join(import.meta.dir, 'release-feed.ts')
const DIGEST = `sha256:${'a'.repeat(64)}`
const ACCESS_KEY_ID = 'test-key-id'
const SECRET = 'test-secret-access-key'
const BUCKET = 'activepieces-releases'
const FEED_PATH = `/${BUCKET}/releases.json`
const SIGNATURE_PATH = `${FEED_PATH}.sig`
const SIGNING_KEY = generateKeyPairSync('ed25519')
const SIGNING_KEY_PEM = SIGNING_KEY.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
const SIGNING_KEY_ID = 'test-current'
const CONDITIONAL_AND_UPLOAD_HEADERS = ['if-match', 'if-none-match', 'cache-control', 'content-type']

const fake: FakeS3 = { store: new Map(), requests: [], feedPuts: 0, races: 0, signatureRaces: 0, putError: undefined, signaturePutError: undefined }
let server: ReturnType<typeof Bun.serve>
let root: string
let workDir: string

beforeAll(() => {
    server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: handle })
})

afterAll(() => {
    server.stop(true)
})

beforeEach(() => {
    fake.store = new Map()
    fake.requests = []
    fake.feedPuts = 0
    fake.races = 0
    fake.signatureRaces = 0
    fake.putError = undefined
    fake.signaturePutError = undefined
    fake.concurrent = releaseFeed.serialize({ feed: [entry({ tag: '0.99.0' })] })
    root = mkdtempSync(join(tmpdir(), 'publish-release-feed-'))
    workDir = join(root, 'clone')
    const originDir = join(root, 'origin')
    mkdirSync(join(originDir, 'docs/install/reference/releases'), { recursive: true })
    writeFileSync(join(originDir, 'docs/install/reference/releases/0.94.0.md'), '---\nversion: 0.94.0\navoid: Wait for 0.94.1.\n---\n\nNotes for 0.94.0.\n')
    git({ args: ['init', '-q', '-b', 'main'], cwd: originDir })
    git({ args: ['add', '.'], cwd: originDir })
    git({ args: ['commit', '-q', '-m', 'notes'], cwd: originDir })
    git({ args: ['checkout', '-q', '-b', 'notes-branch'], cwd: originDir })
    writeFileSync(join(originDir, 'docs/install/reference/releases/0.94.0.md'), '---\nversion: 0.94.0\n---\n\nNotes from the branch.\n')
    git({ args: ['commit', '-q', '-am', 'branch notes'], cwd: originDir })
    git({ args: ['checkout', '-q', 'main'], cwd: originDir })
    git({ args: ['clone', '-q', `file://${originDir}`, workDir], cwd: root })
    writeFileSync(join(root, 'keys.json'), JSON.stringify([{ keyId: SIGNING_KEY_ID, publicKeyPem: SIGNING_KEY.publicKey.export({ type: 'spki', format: 'pem' }).toString() }]))
    writeFileSync(join(workDir, 'releases.json'), releaseFeed.serialize({ feed: [entry({ tag: '0.94.0' })] }))
})

afterEach(() => {
    rmSync(root, { recursive: true, force: true })
})

describe('release-feed.ts publish', () => {
    it('creates the object with If-None-Match when there is none', async () => {
        fake.concurrent = undefined
        const { exitCode, output } = await publish({})
        expect(output).toContain(`Attempt 1: published, signed with key ${SIGNING_KEY_ID}.`)
        expect(exitCode).toBe(0)
        expect(storedTags()).toEqual(['0.94.0'])
        expect(feedPuts()).toHaveLength(1)
        expect(feedPuts()[0].headers['if-none-match']).toBe('*')
        const stored = releaseFeed.parseFeed({ text: storedText(), source: 'store' })
        expect(stored[0].avoid).toEqual({ reason: 'Wait for 0.94.1.' })
        expect(stored[0].releaseNotes).toBe('Notes for 0.94.0.')
        expect(signaturePuts()).toHaveLength(1)
        expectSignatureAfterLastFeedPut()
        expectStoredFeedSigned()
    })

    it('re-reads and retries after a 412, keeping the tag the concurrent publish wrote', async () => {
        seedPublished({ tags: ['0.93.0'] })
        fake.races = 1
        const { exitCode, output } = await publish({})
        expect(output).toContain('Attempt 1: another publish changed the feed after it was read (412)')
        expect(output).toContain(`Attempt 2: published, signed with key ${SIGNING_KEY_ID}.`)
        expect(exitCode).toBe(0)
        expect(storedTags()).toEqual(['0.99.1', '0.94.0'])
        expect(feedPuts()).toHaveLength(2)
        expect(feedPuts()[0].headers['if-match']).toStartWith('"')
        expect(feedPuts()[1].headers['if-match']).toStartWith('"')
        expect(feedPuts()[0].headers['if-match']).not.toBe(feedPuts()[1].headers['if-match'])
        expect(signaturePuts()).toHaveLength(1)
        expectSignatureAfterLastFeedPut()
        expectStoredFeedSigned()
    })

    it('retries with If-Match when a concurrent publish created the object first', async () => {
        fake.races = 1
        const { exitCode, output } = await publish({})
        expect(output).toContain('Attempt 1: no published feed yet')
        expect(output).toContain('Attempt 2: read the published feed at ETag')
        expect(exitCode).toBe(0)
        expect(storedTags()).toEqual(['0.99.1', '0.94.0'])
        expect(feedPuts()[0].headers['if-none-match']).toBe('*')
        expect(feedPuts()[1].headers['if-match']).toStartWith('"')
        expect(signaturePuts()).toHaveLength(1)
        expectSignatureAfterLastFeedPut()
        expectStoredFeedSigned()
    })

    it('merges and signs again when another publish replaced the feed while the signature was uploaded', async () => {
        seedPublished({ tags: ['0.93.0'] })
        fake.signatureRaces = 1
        const { exitCode, output } = await publish({})
        expect(output).toContain('Attempt 1: another publish wrote the feed while this one uploaded its signature')
        expect(output).toContain(`Attempt 2: published, signed with key ${SIGNING_KEY_ID}.`)
        expect(exitCode).toBe(0)
        expect(storedTags()).toEqual(['0.98.1', '0.94.0'])
        expect(feedPuts()).toHaveLength(2)
        expect(signaturePuts()).toHaveLength(2)
        expectSignatureAfterLastFeedPut()
        expectStoredFeedSigned()
    })

    it('fails without any request when the signing key is missing', async () => {
        fake.concurrent = undefined
        for (const missing of [{ signingKey: '' }, { signingKeyId: '' }]) {
            const { exitCode, output } = await publish(missing)
            expect(exitCode).toBe(1)
            expect(output).toContain('RELEASE_FEED_SIGNING_KEY and RELEASE_FEED_SIGNING_KEY_ID must both be set')
            expect(fake.requests).toHaveLength(0)
        }
    })

    it('fails without any request when the bucket credentials are missing', async () => {
        const { exitCode, output } = await publish({ env: { RELEASE_FEED_R2_SECRET_ACCESS_KEY: '' } })
        expect(exitCode).toBe(1)
        expect(output).toContain('RELEASE_FEED_R2_SECRET_ACCESS_KEY is required.')
        expect(fake.requests).toHaveLength(0)
    })

    it('fails before the feed PUT when the signing key is not an Ed25519 key', async () => {
        fake.concurrent = undefined
        const { exitCode, output } = await publish({ signingKey: 'not a key' })
        expect(exitCode).toBe(1)
        expect(output).toContain('RELEASE_FEED_SIGNING_KEY is not an Ed25519 private key')
        expect(feedPuts()).toHaveLength(0)
        expect(fake.store.has(FEED_PATH)).toBe(false)
    })

    it('stops with an error when the signature upload fails after the feed was written', async () => {
        fake.concurrent = undefined
        fake.signaturePutError = 'AccessDenied'
        const { exitCode, output } = await publish({})
        expect(exitCode).toBe(1)
        expect(output).toContain('Writing releases.json.sig returned HTTP 403.')
        expect(output).toContain('<Code>AccessDenied</Code>')
        expect(fake.store.has(SIGNATURE_PATH)).toBe(false)
    })

    it('reads again when the published feed does not match its signature yet, and gives up without writing', async () => {
        seedPublished({ tags: ['0.93.0'], sign: false })
        const { exitCode, output } = await publish({ maxAttempts: 2 })
        expect(output).toContain('Attempt 1: the published feed and its signature do not match yet')
        expect(output).toContain('Attempt 2: the published feed and its signature do not match yet')
        expect(exitCode).toBe(1)
        expect(feedPuts()).toHaveLength(0)
        expect(signaturePuts()).toHaveLength(0)
    })

    it('publishes from the repo only when the published feed keeps not matching its signature, dropping its unchecked tags', async () => {
        seedPublished({ tags: ['0.93.0'] })
        fake.store.set(FEED_PATH, Buffer.from(releaseFeed.serialize({ feed: [entry({ tag: '0.93.5' }), entry({ tag: '0.93.0' })] })))
        const { exitCode, output } = await publish({})
        expect(output).toContain('Attempt 2: the published feed and its signature do not match yet')
        expect(output).toContain('still does not match its signature after 3 reads')
        expect(output).toContain('Tags only the published copy had are dropped: 0.93.0, 0.93.5.')
        expect(output).toContain(`Attempt 3: published, signed with key ${SIGNING_KEY_ID}.`)
        expect(exitCode).toBe(0)
        expect(storedTags()).toEqual(['0.94.0'])
        expect(feedPuts()).toHaveLength(1)
        expect(feedPuts()[0].headers['if-match']).toStartWith('"')
        expectStoredFeedSigned()
    })

    it('publishes once the signature of the published feed catches up', async () => {
        seedPublished({ tags: ['0.93.0'] })
        fake.store.set(FEED_PATH, Buffer.from(releaseFeed.serialize({ feed: [entry({ tag: '0.93.1' }), entry({ tag: '0.93.0' })] })))
        const first = await publish({ maxAttempts: 1 })
        expect(first.exitCode).toBe(1)
        expect(first.output).toContain('Attempt 1: the published feed and its signature do not match yet')
        seedPublished({ tags: ['0.93.1', '0.93.0'] })
        const retried = await publish({})
        expect(retried.exitCode).toBe(0)
        expect(storedTags()).toEqual(['0.94.0', '0.93.1', '0.93.0'])
        expectStoredFeedSigned()
    })

    it('refuses to merge a published feed signed by a key that is not embedded', async () => {
        seedPublished({ tags: ['0.93.0', '0.92.9'], privateKey: generateKeyPairSync('ed25519').privateKey })
        const { exitCode, output } = await publish({})
        expect(exitCode).toBe(1)
        expect(output).toContain('is not signed by any embedded release-feed key')
        expect(feedPuts()).toHaveLength(0)
        expect(signaturePuts()).toHaveLength(0)
        expect(storedTags()).toEqual(['0.93.0', '0.92.9'])
    })

    it('gives up after the last attempt without overwriting the feed', async () => {
        seedPublished({ tags: ['0.93.0'] })
        fake.races = 3
        const { exitCode, output } = await publish({ maxAttempts: 3 })
        expect(exitCode).toBe(1)
        expect(output).toContain('changed under every one of 3 attempts')
        expect(storedTags()).toEqual(['0.99.3'])
        expect(signaturePuts()).toHaveLength(0)
    })

    it('stops on an error that is not a 412', async () => {
        fake.putError = 'AccessDenied'
        fake.concurrent = undefined
        const { exitCode, output } = await publish({})
        expect(exitCode).toBe(1)
        expect(output).toContain('Writing releases.json returned HTTP 403.')
        expect(output).toContain('<Code>AccessDenied</Code>')
        expect(feedPuts()).toHaveLength(1)
        expect(signaturePuts()).toHaveLength(0)
        expect(fake.store.has(FEED_PATH)).toBe(false)
    })

    it('stops on a read error that is not a 404', async () => {
        seedPublished({ tags: ['0.93.0'] })
        const { exitCode, output } = await publish({ env: { RELEASE_FEED_R2_BUCKET: 'other-bucket' } })
        expect(exitCode).toBe(1)
        expect(output).toContain('Reading releases.json returned HTTP 400.')
        expect(fake.requests.filter((request) => request.method === 'PUT')).toHaveLength(0)
    })

    it('signs every request with SigV4, signs every header it sends, and never sends a secret', async () => {
        fake.concurrent = undefined
        await publish({})
        expect(fake.requests.length).toBeGreaterThan(0)
        for (const request of fake.requests) {
            expect(request.signatureValid).toBe(true)
            expect(request.headers.authorization).toStartWith(`AWS4-HMAC-SHA256 Credential=${ACCESS_KEY_ID}/`)
            expect(request.headers.authorization).toContain('/auto/s3/aws4_request')
            const signed = signedHeaderNames({ authorization: request.headers.authorization })
            for (const name of [...CONDITIONAL_AND_UPLOAD_HEADERS, 'x-amz-date', 'x-amz-content-sha256', 'host'].filter((header) => header === 'host' || request.headers[header] !== undefined)) {
                expect(signed).toContain(name)
            }
            expect(JSON.stringify(request.headers)).not.toContain(SECRET)
            expect(JSON.stringify(request.headers)).not.toContain(SIGNING_KEY_PEM.split('\n')[1])
        }
        for (const put of [feedPuts()[0], signaturePuts()[0]]) {
            expect(put.headers['content-type']).toBe('application/json')
            expect(put.headers['cache-control']).toBe('max-age=300')
            expect(put.headers['x-amz-acl']).toBeUndefined()
        }
        expect(signaturePuts()[0].headers['if-match']).toBeUndefined()
        expect(signaturePuts()[0].headers['if-none-match']).toBeUndefined()
    })

    it('asks for the stored bytes with Accept-Encoding: identity, so the store returns a strong ETag that If-Match can match', async () => {
        seedPublished({ tags: ['0.93.0'] })
        const { exitCode } = await publish({})
        expect(exitCode).toBe(0)
        expect(feedPuts()[0].headers['if-match']).toStartWith('"')
        expect(fake.requests.length).toBeGreaterThan(0)
        for (const request of fake.requests) {
            expect(request.headers['accept-encoding']).toBe('identity')
            expect(signedHeaderNames({ authorization: request.headers['authorization'] })).toContain('accept-encoding')
        }
    })

    it('writes to FEED_KEY and reads the notes from NOTES_REF', async () => {
        const { exitCode } = await publish({ env: { FEED_KEY: 'test-sre-350/releases.json', NOTES_REF: 'notes-branch' } })
        expect(exitCode).toBe(0)
        expect(fake.store.has(FEED_PATH)).toBe(false)
        const stored = releaseFeed.parseFeed({ text: fake.store.get(`/${BUCKET}/test-sre-350/releases.json`)?.toString('utf-8') ?? '', source: 'store' })
        expect(stored.map((stored) => stored.tag)).toEqual(['0.94.0'])
        expect(stored[0].avoid).toBeUndefined()
        expect(stored[0].releaseNotes).toBe('Notes from the branch.')
        expect(fake.store.has(`/${BUCKET}/test-sre-350/releases.json.sig`)).toBe(true)
    })
})

describe('release-feed.ts pull', () => {
    it('writes the published feed and exits 0, 3 or 4 by its signature', async () => {
        const out = join(root, 'pulled.json')
        seedPublished({ tags: ['0.93.0'] })
        expect((await pull({ out })).exitCode).toBe(0)
        expect(readFileSync(out, 'utf-8')).toBe(storedText())
        seedPublished({ tags: ['0.93.0'], sign: false })
        fake.store.delete(SIGNATURE_PATH)
        expect((await pull({ out })).exitCode).toBe(3)
        seedPublished({ tags: ['0.93.0'], privateKey: generateKeyPairSync('ed25519').privateKey })
        expect((await pull({ out })).exitCode).toBe(4)
        fake.store.clear()
        const missing = await pull({ out })
        expect(missing.exitCode).toBe(1)
        expect(missing.output).toContain('Reading releases.json returned HTTP 404.')
    })
})

async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const body = Buffer.from(await request.arrayBuffer())
    const headers = Object.fromEntries([...request.headers.entries()].map(([name, value]) => [name.toLowerCase(), value]))
    const recorded: RecordedRequest = { method: request.method, path: url.pathname, headers, signatureValid: signatureMatches({ method: request.method, url, headers, body }) }
    fake.requests.push(recorded)
    if (!recorded.signatureValid) {
        return error({ status: 403, code: 'SignatureDoesNotMatch' })
    }
    if (!url.pathname.startsWith(`/${BUCKET}/`)) {
        return error({ status: 400, code: 'WrongUrl' })
    }
    const isSignature = url.pathname.endsWith('.sig')
    if (request.method === 'GET') {
        const stored = fake.store.get(url.pathname)
        if (stored === undefined) {
            return error({ status: 404, code: 'NoSuchKey' })
        }
        const etag = headers['accept-encoding'] === 'identity' ? etagOf({ bytes: stored }) : `W/${etagOf({ bytes: stored })}`
        return new Response(Uint8Array.from(stored), { status: 200, headers: { etag } })
    }
    if (request.method !== 'PUT') {
        return error({ status: 405, code: 'MethodNotAllowed' })
    }
    if (isSignature) {
        if (fake.signaturePutError !== undefined) {
            return error({ status: 403, code: fake.signaturePutError })
        }
        fake.store.set(url.pathname, body)
        if (fake.signatureRaces > 0 && fake.concurrent !== undefined) {
            const feedPath = url.pathname.slice(0, -'.sig'.length)
            writeSigned({ path: feedPath, text: withFirstTag({ text: fake.concurrent, tag: `0.98.${fake.signatureRaces}` }) })
            fake.signatureRaces--
        }
        return new Response(null, { status: 200, headers: { etag: etagOf({ bytes: body }) } })
    }
    fake.feedPuts++
    if (fake.putError !== undefined) {
        return error({ status: 403, code: fake.putError })
    }
    if (fake.concurrent !== undefined && fake.feedPuts <= fake.races) {
        writeSigned({ path: url.pathname, text: withFirstTag({ text: fake.concurrent, tag: `0.99.${fake.feedPuts}` }) })
    }
    const current = fake.store.get(url.pathname)
    const ifMatch = headers['if-match']
    const ifNoneMatch = headers['if-none-match']
    if ((ifMatch !== undefined && (current === undefined || ifMatch !== etagOf({ bytes: current }))) || (ifNoneMatch === '*' && current !== undefined)) {
        return error({ status: 412, code: 'PreconditionFailed' })
    }
    fake.store.set(url.pathname, body)
    return new Response(null, { status: 200, headers: { etag: etagOf({ bytes: body }) } })
}

function signatureMatches({ method, url, headers, body }: { method: string, url: URL, headers: Record<string, string>, body: Buffer }): boolean {
    const authorization = headers.authorization
    const amzDate = headers['x-amz-date']
    if (authorization === undefined || amzDate === undefined || headers['x-amz-content-sha256'] !== createHash('sha256').update(body).digest('hex')) {
        return false
    }
    const signed = signedHeaderNames({ authorization }).filter((name) => !['host', 'x-amz-date', 'x-amz-content-sha256'].includes(name))
    const now = new Date(`${amzDate.slice(0, 4)}-${amzDate.slice(4, 6)}-${amzDate.slice(6, 8)}T${amzDate.slice(9, 11)}:${amzDate.slice(11, 13)}:${amzDate.slice(13, 15)}Z`)
    const expected = s3Client.signedHeaders({
        method,
        url,
        headers: Object.fromEntries(signed.map((name) => [name, headers[name] ?? ''])),
        body,
        credentials: { accessKeyId: ACCESS_KEY_ID, secretAccessKey: SECRET },
        region: 'auto',
        service: 's3',
        now,
    })
    return expected.authorization === authorization
}

function signedHeaderNames({ authorization }: { authorization: string | undefined }): string[] {
    return /SignedHeaders=([^,]+)/.exec(authorization ?? '')?.[1].split(';') ?? []
}

function error({ status, code }: { status: number, code: string }): Response {
    return new Response(`<?xml version="1.0" encoding="UTF-8"?><Error><Code>${code}</Code><Message></Message></Error>`, { status, headers: { 'content-type': 'application/xml' } })
}

function etagOf({ bytes }: { bytes: Buffer }): string {
    return `"${createHash('md5').update(bytes).digest('hex')}"`
}

function withFirstTag({ text, tag }: { text: string, tag: string }): string {
    const feed = releaseFeed.parseFeed({ text, source: 'concurrent' })
    return releaseFeed.serialize({ feed: [{ ...feed[0], tag }, ...feed.slice(1)] })
}

function writeSigned({ path, text, privateKey = SIGNING_KEY.privateKey }: { path: string, text: string, privateKey?: KeyObject }): void {
    const privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
    fake.store.set(path, Buffer.from(text))
    fake.store.set(`${path}.sig`, Buffer.from(JSON.stringify(releaseFeed.sign({ bytes: Buffer.from(text), privateKeyPem, keyId: SIGNING_KEY_ID }))))
}

function seedPublished({ tags, privateKey = SIGNING_KEY.privateKey, sign = true }: { tags: string[], privateKey?: KeyObject, sign?: boolean }): void {
    const text = releaseFeed.serialize({ feed: tags.map((tag) => entry({ tag })) })
    if (sign) {
        writeSigned({ path: FEED_PATH, text, privateKey })
        return
    }
    fake.store.set(FEED_PATH, Buffer.from(text))
}

async function publish({ maxAttempts = 5, signingKey = SIGNING_KEY_PEM, signingKeyId = SIGNING_KEY_ID, env = {} }: { maxAttempts?: number, signingKey?: string, signingKeyId?: string, env?: Record<string, string> }): Promise<{ exitCode: number, output: string }> {
    return runScript({ args: ['publish'], env: { MAX_ATTEMPTS: String(maxAttempts), RELEASE_FEED_SIGNING_KEY: signingKey, RELEASE_FEED_SIGNING_KEY_ID: signingKeyId, ...env } })
}

async function pull({ out }: { out: string }): Promise<{ exitCode: number, output: string }> {
    return runScript({ args: ['pull', '--out', out], env: {} })
}

async function runScript({ args, env }: { args: string[], env: Record<string, string> }): Promise<{ exitCode: number, output: string }> {
    const child = Bun.spawn(['bun', FEED_SCRIPT, ...args], {
        cwd: workDir,
        stdout: 'pipe',
        stderr: 'pipe',
        env: {
            ...process.env,
            RELEASE_FEED_R2_BUCKET: BUCKET,
            RELEASE_FEED_R2_ENDPOINT: `http://127.0.0.1:${server.port}`,
            RELEASE_FEED_R2_ACCESS_KEY_ID: ACCESS_KEY_ID,
            RELEASE_FEED_R2_SECRET_ACCESS_KEY: SECRET,
            WORK_DIR: join(root, 'work'),
            RETRY_DELAY: '0',
            RELEASE_FEED_PUBLIC_KEYS_FILE: join(root, 'keys.json'),
            FEED_KEY: '',
            NOTES_REF: 'main',
            ...env,
        },
    })
    const [stdout, stderr, exitCode] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
    return { exitCode, output: stdout + stderr }
}

function git({ args, cwd }: { args: string[], cwd: string }): void {
    const result = Bun.spawnSync(['git', '-c', 'user.email=t@example.com', '-c', 'user.name=t', ...args], { cwd, stdout: 'pipe', stderr: 'pipe' })
    if (result.exitCode !== 0) {
        throw new Error(`git ${args.join(' ')} failed: ${result.stderr.toString()}`)
    }
}

function entry({ tag }: { tag: string }): ReleaseFeedEntry {
    return releaseFeed.buildEntry({ tag, releasedAt: '2026-11-24T14:00:00Z', imageDigest: DIGEST, migrations: { blocking: 0, background: 0, breaking: [] }, entries: [] })
}

function storedText(): string {
    return fake.store.get(FEED_PATH)?.toString('utf-8') ?? ''
}

function storedTags(): string[] {
    return releaseFeed.parseFeed({ text: storedText(), source: 'store' }).map((stored) => stored.tag)
}

function feedPuts(): RecordedRequest[] {
    return fake.requests.filter((request) => request.method === 'PUT' && !request.path.endsWith('.sig'))
}

function signaturePuts(): RecordedRequest[] {
    return fake.requests.filter((request) => request.method === 'PUT' && request.path.endsWith('.sig'))
}

function expectStoredFeedSigned(): void {
    const feed = fake.store.get(FEED_PATH) ?? Buffer.alloc(0)
    const signature = JSON.parse(fake.store.get(SIGNATURE_PATH)?.toString('utf-8') ?? '{}')
    expect(signature.keyId).toBe(SIGNING_KEY_ID)
    expect(signature.sha256).toBe(createHash('sha256').update(feed).digest('hex'))
    expect(verify(null, feed, SIGNING_KEY.publicKey, Buffer.from(signature.signature, 'base64'))).toBe(true)
}

function expectSignatureAfterLastFeedPut(): void {
    const lastFeedPut = fake.requests.findLastIndex((request) => request.method === 'PUT' && !request.path.endsWith('.sig'))
    const lastSignaturePut = fake.requests.findLastIndex((request) => request.method === 'PUT' && request.path.endsWith('.sig'))
    expect(lastFeedPut).toBeGreaterThanOrEqual(0)
    expect(lastSignaturePut).toBeGreaterThan(lastFeedPut)
}

type RecordedRequest = {
    method: string
    path: string
    headers: Record<string, string>
    signatureValid: boolean
}

type FakeS3 = {
    store: Map<string, Buffer>
    requests: RecordedRequest[]
    feedPuts: number
    races: number
    signatureRaces: number
    putError: string | undefined
    signaturePutError: string | undefined
    concurrent?: string
}
