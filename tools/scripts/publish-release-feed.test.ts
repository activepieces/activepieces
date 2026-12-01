import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { createHash, generateKeyPairSync, KeyObject, verify } from 'crypto'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { ReleaseFeedEntry } from '../../packages/core/shared/src/lib/core/release-feed'
import { releaseFeed } from './release-feed'

const PUBLISH_SCRIPT = join(import.meta.dir, '../../.github/actions/publish-release-feed/publish.sh')
const FEED_SCRIPT = join(import.meta.dir, 'release-feed.ts')
const DIGEST = `sha256:${'a'.repeat(64)}`
const SECRET = 'test-secret-access-key'
const SIGNING_KEY = generateKeyPairSync('ed25519')
const SIGNING_KEY_PEM = SIGNING_KEY.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
const SIGNING_KEY_ID = 'test-current'
const FEED_URL = 'https://fra1.digitaloceanspaces.com/cdn/releases/releases.json'

const FAKE_CURL = `#!/usr/bin/env bash
set -euo pipefail
CONFIG="$(cat)"
echo "$*" >> "$FAKE_S3_DIR/calls.log"
echo "$CONFIG" >> "$FAKE_S3_DIR/config.log"
etag() { echo "\\"$(md5sum "$STORE" | cut -c1-32)\\""; }
METHOD=""; OUT=""; HEADERS_OUT=""; BODY=""; URL=""; IF_MATCH=""; IF_NONE_MATCH=""
while [ $# -gt 0 ]; do
  case "$1" in
    --request) METHOD="$2"; shift 2 ;;
    --output) OUT="$2"; shift 2 ;;
    --dump-header) HEADERS_OUT="$2"; shift 2 ;;
    --data-binary) BODY="\${2#@}"; shift 2 ;;
    -H)
      case "$2" in
        "If-Match: "*) IF_MATCH="\${2#If-Match: }" ;;
        "If-None-Match: "*) IF_NONE_MATCH="\${2#If-None-Match: }" ;;
      esac
      shift 2 ;;
    --config|--aws-sigv4|--max-time|--write-out) shift 2 ;;
    --silent|--show-error) shift ;;
    *) URL="$1"; shift ;;
  esac
done
respond() {
  printf 'HTTP/1.1 %s\\r\\n%s\\r\\n' "$1" "\${2:-}" > "$HEADERS_OUT"
  printf '%s' "$1"
}
error() {
  printf '<?xml version="1.0" encoding="UTF-8"?><Error><Code>%s</Code><Message></Message></Error>' "$2" > "$OUT"
  respond "$1"
}
case "$URL" in
  "${FEED_URL}") STORE="$FAKE_S3_DIR/object.json" ;;
  "${FEED_URL}.sig") STORE="$FAKE_S3_DIR/object.json.sig" ;;
  *) error 400 WrongUrl; exit 0 ;;
esac
if [ "$METHOD" = "GET" ]; then
  if [ ! -f "$STORE" ]; then
    error 404 NoSuchKey
    exit 0
  fi
  cp "$STORE" "$OUT"
  respond 200 "ETag: $(etag)"
  exit 0
fi
if [ "$STORE" = "$FAKE_S3_DIR/object.json.sig" ]; then
  if [ -f "$FAKE_S3_DIR/sig-put-error" ]; then
    error 403 "$(cat "$FAKE_S3_DIR/sig-put-error")"
    exit 0
  fi
  cp "$BODY" "$STORE"
  SIG_RACES=$(cat "$FAKE_S3_DIR/sig-races" 2>/dev/null || echo 0)
  if [ "$SIG_RACES" -gt 0 ]; then
    echo $(( SIG_RACES - 1 )) > "$FAKE_S3_DIR/sig-races"
    jq --arg n "$SIG_RACES" '.[0].tag = "0.98.\\($n)"' "$FAKE_S3_DIR/concurrent.json" > "$FAKE_S3_DIR/object.json"
    bun "$RELEASE_FEED_SCRIPT" sign --file "$FAKE_S3_DIR/object.json" > "$FAKE_S3_DIR/object.json.sig"
  fi
  : > "$OUT"
  respond 200 "ETag: $(etag)"
  exit 0
fi
PUTS=$(( $(cat "$FAKE_S3_DIR/puts" 2>/dev/null || echo 0) + 1 ))
echo "$PUTS" > "$FAKE_S3_DIR/puts"
if [ -f "$FAKE_S3_DIR/put-error" ]; then
  error 403 "$(cat "$FAKE_S3_DIR/put-error")"
  exit 0
fi
if [ -f "$FAKE_S3_DIR/concurrent.json" ] && { [ "$PUTS" -le "$FAKE_RACES" ]; }; then
  jq --arg n "$PUTS" '.[0].tag = "0.99.\\($n)"' "$FAKE_S3_DIR/concurrent.json" > "$STORE"
  bun "$RELEASE_FEED_SCRIPT" sign --file "$STORE" > "$STORE.sig"
fi
if { [ -n "$IF_MATCH" ] && { [ ! -f "$STORE" ] || [ "$IF_MATCH" != "$(etag)" ]; }; } || { [ "$IF_NONE_MATCH" = "*" ] && [ -f "$STORE" ]; }; then
  error 412 PreconditionFailed
  exit 0
fi
cp "$BODY" "$STORE"
: > "$OUT"
respond 200 "ETag: $(etag)"
`

let root: string
let s3Dir: string
let workDir: string
let binDir: string

function run({ command, cwd }: { command: string[], cwd: string }): void {
    const result = Bun.spawnSync(command, { cwd, stdout: 'pipe', stderr: 'pipe' })
    if (result.exitCode !== 0) {
        throw new Error(`${command.join(' ')} failed: ${result.stderr.toString()}`)
    }
}

function entry({ tag }: { tag: string }): ReleaseFeedEntry {
    return releaseFeed.buildEntry({ tag, releasedAt: '2026-11-24T14:00:00Z', imageDigest: DIGEST, migrations: { blocking: 0, background: 0, breaking: [] }, entries: [] })
}

function publish({ races, maxAttempts = 5, endpoint = 'https://fra1.digitaloceanspaces.com', signingKey = SIGNING_KEY_PEM, signingKeyId = SIGNING_KEY_ID }: { races: number, maxAttempts?: number, endpoint?: string, signingKey?: string, signingKeyId?: string }): { exitCode: number, output: string } {
    const result = Bun.spawnSync(['bash', PUBLISH_SCRIPT], {
        cwd: workDir,
        stdout: 'pipe',
        stderr: 'pipe',
        env: {
            ...process.env,
            PATH: `${binDir}:${process.env.PATH ?? ''}`,
            BUCKET: 'cdn',
            ENDPOINT: endpoint,
            AWS_ACCESS_KEY_ID: 'test-key-id',
            AWS_SECRET_ACCESS_KEY: SECRET,
            RELEASE_FEED_SCRIPT: FEED_SCRIPT,
            WORK_DIR: join(root, 'work'),
            RETRY_DELAY: '0',
            MAX_ATTEMPTS: String(maxAttempts),
            FAKE_S3_DIR: s3Dir,
            FAKE_RACES: String(races),
            RELEASE_FEED_SIGNING_KEY: signingKey,
            RELEASE_FEED_SIGNING_KEY_ID: signingKeyId,
            RELEASE_FEED_PUBLIC_KEYS_FILE: join(root, 'keys.json'),
        },
    })
    return { exitCode: result.exitCode, output: result.stdout.toString() + result.stderr.toString() }
}

function seedPublished({ tags, privateKey = SIGNING_KEY.privateKey, sign = true }: { tags: string[], privateKey?: KeyObject, sign?: boolean }): void {
    const text = releaseFeed.serialize({ feed: tags.map((tag) => entry({ tag })) })
    writeFileSync(join(s3Dir, 'object.json'), text)
    if (sign) {
        const privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
        writeFileSync(join(s3Dir, 'object.json.sig'), JSON.stringify(releaseFeed.sign({ bytes: Buffer.from(text), privateKeyPem, keyId: SIGNING_KEY_ID })))
    }
}

function storedTags(): string[] {
    return releaseFeed.parseFeed({ text: readFileSync(join(s3Dir, 'object.json'), 'utf-8'), source: 'store' }).map((stored) => stored.tag)
}

function calls(): string[] {
    return readFileSync(join(s3Dir, 'calls.log'), 'utf-8').split('\n').filter((line) => line.length > 0)
}

function puts(): string[] {
    return calls().filter((line) => line.includes('--request PUT') && line.endsWith(FEED_URL))
}

function signaturePuts(): string[] {
    return calls().filter((line) => line.includes('--request PUT') && line.endsWith(`${FEED_URL}.sig`))
}

function expectStoredFeedSigned(): void {
    const feed = readFileSync(join(s3Dir, 'object.json'))
    const signature = JSON.parse(readFileSync(join(s3Dir, 'object.json.sig'), 'utf-8'))
    expect(signature.keyId).toBe(SIGNING_KEY_ID)
    expect(signature.sha256).toBe(createHash('sha256').update(feed).digest('hex'))
    expect(verify(null, feed, SIGNING_KEY.publicKey, Buffer.from(signature.signature, 'base64'))).toBe(true)
}

function expectSignatureAfterLastFeedPut(): void {
    const log = calls()
    const lastFeedPut = log.findLastIndex((line) => line.includes('--request PUT') && line.endsWith(FEED_URL))
    const lastSignaturePut = log.findLastIndex((line) => line.includes('--request PUT') && line.endsWith(`${FEED_URL}.sig`))
    expect(lastFeedPut).toBeGreaterThanOrEqual(0)
    expect(lastSignaturePut).toBeGreaterThan(lastFeedPut)
}

beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'publish-release-feed-'))
    s3Dir = join(root, 's3')
    binDir = join(root, 'bin')
    workDir = join(root, 'clone')
    const originDir = join(root, 'origin')
    mkdirSync(s3Dir)
    mkdirSync(binDir)
    writeFileSync(join(binDir, 'curl'), FAKE_CURL)
    chmodSync(join(binDir, 'curl'), 0o755)
    mkdirSync(join(originDir, 'docs/install/reference/releases'), { recursive: true })
    writeFileSync(join(originDir, 'docs/install/reference/releases/0.94.0.md'), '---\nversion: 0.94.0\navoid: Wait for 0.94.1.\n---\n\nNotes for 0.94.0.\n')
    run({ command: ['git', 'init', '-q', '-b', 'main'], cwd: originDir })
    run({ command: ['git', '-c', 'user.email=t@example.com', '-c', 'user.name=t', 'add', '.'], cwd: originDir })
    run({ command: ['git', '-c', 'user.email=t@example.com', '-c', 'user.name=t', 'commit', '-q', '-m', 'notes'], cwd: originDir })
    run({ command: ['git', 'clone', '-q', `file://${originDir}`, workDir], cwd: root })
    writeFileSync(join(root, 'keys.json'), JSON.stringify([{ keyId: SIGNING_KEY_ID, publicKeyPem: SIGNING_KEY.publicKey.export({ type: 'spki', format: 'pem' }).toString() }]))
    writeFileSync(join(workDir, 'releases.json'), releaseFeed.serialize({ feed: [entry({ tag: '0.94.0' })] }))
    writeFileSync(join(s3Dir, 'concurrent.json'), releaseFeed.serialize({ feed: [entry({ tag: '0.99.0' })] }))
})

afterEach(() => {
    rmSync(root, { recursive: true, force: true })
})

describe('publish.sh', () => {
    it('creates the object with If-None-Match when there is none', () => {
        rmSync(join(s3Dir, 'concurrent.json'))
        const { exitCode, output } = publish({ races: 0 })
        expect(output).toContain(`Attempt 1: published, signed with key ${SIGNING_KEY_ID}.`)
        expect(exitCode).toBe(0)
        expect(storedTags()).toEqual(['0.94.0'])
        expect(puts()).toHaveLength(1)
        expect(puts()[0]).toContain('If-None-Match: *')
        const stored = releaseFeed.parseFeed({ text: readFileSync(join(s3Dir, 'object.json'), 'utf-8'), source: 'store' })
        expect(stored[0].avoid).toEqual({ reason: 'Wait for 0.94.1.' })
        expect(stored[0].releaseNotes).toBe('Notes for 0.94.0.')
        expect(signaturePuts()).toHaveLength(1)
        expectSignatureAfterLastFeedPut()
        expectStoredFeedSigned()
    })

    it('re-reads and retries after a 412, keeping the tag the concurrent publish wrote', () => {
        seedPublished({ tags: ['0.93.0'] })
        const { exitCode, output } = publish({ races: 1 })
        expect(output).toContain('Attempt 1: another publish changed the feed after it was read (412)')
        expect(output).toContain(`Attempt 2: published, signed with key ${SIGNING_KEY_ID}.`)
        expect(exitCode).toBe(0)
        expect(storedTags()).toEqual(['0.99.1', '0.94.0'])
        expect(puts()).toHaveLength(2)
        expect(puts()[0]).toContain('If-Match: "')
        expect(puts()[1]).toContain('If-Match: "')
        expect(puts()[0]).not.toBe(puts()[1])
        expect(signaturePuts()).toHaveLength(1)
        expectSignatureAfterLastFeedPut()
        expectStoredFeedSigned()
    })

    it('retries with If-Match when a concurrent publish created the object first', () => {
        const { exitCode, output } = publish({ races: 1 })
        expect(output).toContain('Attempt 1: no published feed yet')
        expect(output).toContain('Attempt 2: read the published feed at ETag')
        expect(exitCode).toBe(0)
        expect(storedTags()).toEqual(['0.99.1', '0.94.0'])
        expect(puts()[0]).toContain('If-None-Match: *')
        expect(puts()[1]).toContain('If-Match: "')
        expect(signaturePuts()).toHaveLength(1)
        expectSignatureAfterLastFeedPut()
        expectStoredFeedSigned()
    })

    it('merges and signs again when another publish replaced the feed while the signature was uploaded', () => {
        seedPublished({ tags: ['0.93.0'] })
        writeFileSync(join(s3Dir, 'sig-races'), '1')
        const { exitCode, output } = publish({ races: 0 })
        expect(output).toContain('Attempt 1: another publish wrote the feed while this one uploaded its signature')
        expect(output).toContain(`Attempt 2: published, signed with key ${SIGNING_KEY_ID}.`)
        expect(exitCode).toBe(0)
        expect(storedTags()).toEqual(['0.98.1', '0.94.0'])
        expect(puts()).toHaveLength(2)
        expect(signaturePuts()).toHaveLength(2)
        expectSignatureAfterLastFeedPut()
        expectStoredFeedSigned()
    })

    it('fails without uploading anything when the signing key is missing', () => {
        rmSync(join(s3Dir, 'concurrent.json'))
        for (const missing of [{ signingKey: '' }, { signingKeyId: '' }]) {
            const { exitCode, output } = publish({ races: 0, ...missing })
            expect(exitCode).toBe(1)
            expect(output).toContain('RELEASE_FEED_SIGNING_KEY and RELEASE_FEED_SIGNING_KEY_ID must both be set')
            expect(existsSync(join(s3Dir, 'calls.log'))).toBe(false)
        }
    })

    it('fails before the feed PUT when the signing key is not an Ed25519 key', () => {
        rmSync(join(s3Dir, 'concurrent.json'))
        const { exitCode, output } = publish({ races: 0, signingKey: 'not a key' })
        expect(exitCode).toBe(1)
        expect(output).toContain('RELEASE_FEED_SIGNING_KEY is not an Ed25519 private key')
        expect(output).not.toContain('not a key\n')
        expect(puts()).toHaveLength(0)
        expect(existsSync(join(s3Dir, 'object.json'))).toBe(false)
    })

    it('stops with an error when the signature upload fails after the feed was written', () => {
        rmSync(join(s3Dir, 'concurrent.json'))
        writeFileSync(join(s3Dir, 'sig-put-error'), 'AccessDenied')
        const { exitCode, output } = publish({ races: 0 })
        expect(exitCode).toBe(1)
        expect(output).toContain('Writing releases/releases.json.sig returned HTTP 403.')
        expect(existsSync(join(s3Dir, 'object.json.sig'))).toBe(false)
    })

    it('reads again when the published feed does not match its signature yet, and gives up without writing', () => {
        seedPublished({ tags: ['0.93.0'], sign: false })
        const { exitCode, output } = publish({ races: 0, maxAttempts: 2 })
        expect(output).toContain('Attempt 1: the published feed and its signature do not match yet')
        expect(output).toContain('Attempt 2: the published feed and its signature do not match yet')
        expect(exitCode).toBe(1)
        expect(puts()).toHaveLength(0)
        expect(signaturePuts()).toHaveLength(0)
    })

    it('publishes from the repo only when the published feed keeps not matching its signature, dropping its unchecked tags', () => {
        seedPublished({ tags: ['0.93.0'] })
        writeFileSync(join(s3Dir, 'object.json'), releaseFeed.serialize({ feed: [entry({ tag: '0.93.5' }), entry({ tag: '0.93.0' })] }))
        const { exitCode, output } = publish({ races: 0 })
        expect(output).toContain('Attempt 2: the published feed and its signature do not match yet')
        expect(output).toContain('still does not match its signature after 3 reads')
        expect(output).toContain('Tags only the published copy had are dropped: 0.93.0, 0.93.5.')
        expect(output).toContain(`Attempt 3: published, signed with key ${SIGNING_KEY_ID}.`)
        expect(exitCode).toBe(0)
        expect(storedTags()).toEqual(['0.94.0'])
        expect(puts()).toHaveLength(1)
        expect(puts()[0]).toContain('If-Match: "')
        expectStoredFeedSigned()
    })

    it('publishes once the signature of the published feed catches up', () => {
        seedPublished({ tags: ['0.93.0'] })
        writeFileSync(join(s3Dir, 'object.json'), releaseFeed.serialize({ feed: [entry({ tag: '0.93.1' }), entry({ tag: '0.93.0' })] }))
        const { exitCode, output } = publish({ races: 0, maxAttempts: 1 })
        expect(exitCode).toBe(1)
        expect(output).toContain('Attempt 1: the published feed and its signature do not match yet')
        seedPublished({ tags: ['0.93.1', '0.93.0'] })
        const retried = publish({ races: 0 })
        expect(retried.exitCode).toBe(0)
        expect(storedTags()).toEqual(['0.94.0', '0.93.1', '0.93.0'])
        expectStoredFeedSigned()
    })

    it('refuses to merge a published feed signed by a key that is not embedded', () => {
        seedPublished({ tags: ['0.93.0', '0.92.9'], privateKey: generateKeyPairSync('ed25519').privateKey })
        const { exitCode, output } = publish({ races: 0 })
        expect(exitCode).toBe(1)
        expect(output).toContain('is not signed by any embedded release-feed key')
        expect(puts()).toHaveLength(0)
        expect(signaturePuts()).toHaveLength(0)
        expect(storedTags()).toEqual(['0.93.0', '0.92.9'])
    })

    it('gives up after the last attempt without overwriting the feed', () => {
        seedPublished({ tags: ['0.93.0'] })
        const { exitCode, output } = publish({ races: 3, maxAttempts: 3 })
        expect(exitCode).toBe(1)
        expect(output).toContain('changed under every one of 3 attempts')
        expect(storedTags()).toEqual(['0.99.3'])
        expect(signaturePuts()).toHaveLength(0)
    })

    it('stops on an error that is not a 412', () => {
        writeFileSync(join(s3Dir, 'put-error'), 'AccessDenied')
        const { exitCode, output } = publish({ races: 0 })
        expect(exitCode).toBe(1)
        expect(output).toContain('Writing releases/releases.json returned HTTP 403.')
        expect(output).toContain('<Code>AccessDenied</Code>')
        expect(puts()).toHaveLength(1)
        expect(signaturePuts()).toHaveLength(0)
        expect(existsSync(join(s3Dir, 'object.json'))).toBe(false)
    })

    it('stops on a read error that is not a 404', () => {
        seedPublished({ tags: ['0.93.0'] })
        const { exitCode, output } = publish({ races: 0, endpoint: 'https://ams3.digitaloceanspaces.com' })
        expect(exitCode).toBe(1)
        expect(output).toContain('Reading releases/releases.json returned HTTP 400.')
        expect(existsSync(join(s3Dir, 'puts'))).toBe(false)
    })

    it('signs every request and keeps the credentials out of the command line', () => {
        rmSync(join(s3Dir, 'concurrent.json'))
        publish({ races: 0 })
        const log = readFileSync(join(s3Dir, 'calls.log'), 'utf-8')
        const signingKeyBody = SIGNING_KEY_PEM.split('\n')[1]
        expect(log).not.toContain(SECRET)
        expect(log).not.toContain(signingKeyBody)
        expect(readFileSync(join(s3Dir, 'config.log'), 'utf-8')).not.toContain(signingKeyBody)
        expect(calls().every((line) => line.includes('--aws-sigv4 aws:amz:us-east-1:s3'))).toBe(true)
        expect(readFileSync(join(s3Dir, 'config.log'), 'utf-8')).toContain(`user = "test-key-id:${SECRET}"`)
        expect(puts()[0]).toContain('-H Content-Type: application/json -H Cache-Control: max-age=300 -H x-amz-acl: public-read')
        expect(signaturePuts()[0]).toContain('-H Content-Type: application/json -H Cache-Control: max-age=300 -H x-amz-acl: public-read')
        expect(signaturePuts()[0]).not.toContain('If-Match')
    })
})
