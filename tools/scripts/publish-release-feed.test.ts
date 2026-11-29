import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { ReleaseFeedEntry } from '../../packages/core/shared/src/lib/core/release-feed'
import { releaseFeed } from './release-feed'

const PUBLISH_SCRIPT = join(import.meta.dir, '../../.github/actions/publish-release-feed/publish.sh')
const FEED_SCRIPT = join(import.meta.dir, 'release-feed.ts')
const DIGEST = `sha256:${'a'.repeat(64)}`

const FAKE_AWS = `#!/usr/bin/env bash
set -euo pipefail
STORE="$FAKE_S3_DIR/object.json"
echo "$*" >> "$FAKE_S3_DIR/calls.log"
etag() { echo "\\"$(md5sum "$STORE" | cut -c1-32)\\""; }
if [ "$1" = "--version" ]; then
  echo "aws-cli/$FAKE_AWS_VERSION Python/3.12.6 Linux/6.8.0 exe/x86_64.ubuntu.24"
  exit 0
fi
OP="$2"; shift 2
BODY=""; IF_MATCH=""; IF_NONE_MATCH=""; OUT=""
while [ $# -gt 0 ]; do
  case "$1" in
    --body) BODY="$2"; shift 2 ;;
    --if-match) IF_MATCH="$2"; shift 2 ;;
    --if-none-match) IF_NONE_MATCH="$2"; shift 2 ;;
    --bucket|--key|--endpoint-url|--query|--output|--content-type|--cache-control|--acl) shift 2 ;;
    *) OUT="$1"; shift ;;
  esac
done
if [ "$OP" = "get-object" ]; then
  if [ ! -f "$STORE" ]; then
    echo "An error occurred (NoSuchKey) when calling the GetObject operation: The specified key does not exist." >&2
    exit 254
  fi
  cp "$STORE" "$OUT"
  etag
  exit 0
fi
PUTS=$(( $(cat "$FAKE_S3_DIR/puts" 2>/dev/null || echo 0) + 1 ))
echo "$PUTS" > "$FAKE_S3_DIR/puts"
if [ -f "$FAKE_S3_DIR/put-error" ]; then
  cat "$FAKE_S3_DIR/put-error" >&2
  exit 254
fi
if [ -f "$FAKE_S3_DIR/concurrent.json" ] && { [ "$PUTS" -le "$FAKE_RACES" ]; }; then
  jq --arg n "$PUTS" '.[0].tag = "0.99.\\($n)"' "$FAKE_S3_DIR/concurrent.json" > "$STORE"
fi
if { [ -n "$IF_MATCH" ] && { [ ! -f "$STORE" ] || [ "$IF_MATCH" != "$(etag)" ]; }; } || { [ "$IF_NONE_MATCH" = "*" ] && [ -f "$STORE" ]; }; then
  echo "An error occurred (PreconditionFailed) when calling the PutObject operation: At least one of the pre-conditions you specified did not hold" >&2
  exit 254
fi
cp "$BODY" "$STORE"
echo '{"ETag": "ok"}'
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

function publish({ races, awsVersion = '2.31.0', maxAttempts = 5 }: { races: number, awsVersion?: string, maxAttempts?: number }): { exitCode: number, output: string } {
    const result = Bun.spawnSync(['bash', PUBLISH_SCRIPT], {
        cwd: workDir,
        stdout: 'pipe',
        stderr: 'pipe',
        env: {
            ...process.env,
            PATH: `${binDir}:${process.env.PATH ?? ''}`,
            BUCKET: 'cdn',
            ENDPOINT: 'https://r2.example.com',
            RELEASE_FEED_SCRIPT: FEED_SCRIPT,
            WORK_DIR: join(root, 'work'),
            RETRY_DELAY: '0',
            MAX_ATTEMPTS: String(maxAttempts),
            FAKE_S3_DIR: s3Dir,
            FAKE_RACES: String(races),
            FAKE_AWS_VERSION: awsVersion,
        },
    })
    return { exitCode: result.exitCode, output: result.stdout.toString() + result.stderr.toString() }
}

function storedTags(): string[] {
    return releaseFeed.parseFeed({ text: readFileSync(join(s3Dir, 'object.json'), 'utf-8'), source: 'store' }).map((stored) => stored.tag)
}

function puts(): string[] {
    return readFileSync(join(s3Dir, 'calls.log'), 'utf-8').split('\n').filter((line) => line.startsWith('s3api put-object'))
}

beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'publish-release-feed-'))
    s3Dir = join(root, 's3')
    binDir = join(root, 'bin')
    workDir = join(root, 'clone')
    const originDir = join(root, 'origin')
    mkdirSync(s3Dir)
    mkdirSync(binDir)
    writeFileSync(join(binDir, 'aws'), FAKE_AWS)
    chmodSync(join(binDir, 'aws'), 0o755)
    mkdirSync(join(originDir, 'docs/install/reference/releases'), { recursive: true })
    writeFileSync(join(originDir, 'docs/install/reference/releases/0.94.0.md'), '---\nversion: 0.94.0\navoid: Wait for 0.94.1.\n---\n\nNotes for 0.94.0.\n')
    run({ command: ['git', 'init', '-q', '-b', 'main'], cwd: originDir })
    run({ command: ['git', '-c', 'user.email=t@example.com', '-c', 'user.name=t', 'add', '.'], cwd: originDir })
    run({ command: ['git', '-c', 'user.email=t@example.com', '-c', 'user.name=t', 'commit', '-q', '-m', 'notes'], cwd: originDir })
    run({ command: ['git', 'clone', '-q', `file://${originDir}`, workDir], cwd: root })
    writeFileSync(join(workDir, 'releases.json'), releaseFeed.serialize({ feed: [entry({ tag: '0.94.0' })] }))
    writeFileSync(join(s3Dir, 'concurrent.json'), releaseFeed.serialize({ feed: [entry({ tag: '0.99.0' })] }))
})

afterEach(() => {
    rmSync(root, { recursive: true, force: true })
})

describe('publish.sh', () => {
    it('creates the object with --if-none-match when there is none', () => {
        rmSync(join(s3Dir, 'concurrent.json'))
        const { exitCode, output } = publish({ races: 0 })
        expect(output).toContain('Attempt 1: published.')
        expect(exitCode).toBe(0)
        expect(storedTags()).toEqual(['0.94.0'])
        expect(puts()).toHaveLength(1)
        expect(puts()[0]).toContain('--if-none-match *')
        const stored = releaseFeed.parseFeed({ text: readFileSync(join(s3Dir, 'object.json'), 'utf-8'), source: 'store' })
        expect(stored[0].avoid).toEqual({ reason: 'Wait for 0.94.1.' })
        expect(stored[0].releaseNotes).toBe('Notes for 0.94.0.')
    })

    it('re-reads and retries after a 412, keeping the tag the concurrent publish wrote', () => {
        writeFileSync(join(s3Dir, 'object.json'), releaseFeed.serialize({ feed: [entry({ tag: '0.93.0' })] }))
        const { exitCode, output } = publish({ races: 1 })
        expect(output).toContain('Attempt 1: another publish changed the feed after it was read (412)')
        expect(output).toContain('Attempt 2: published.')
        expect(exitCode).toBe(0)
        expect(storedTags()).toEqual(['0.99.1', '0.94.0'])
        expect(puts()).toHaveLength(2)
        expect(puts()[0]).toContain('--if-match')
        expect(puts()[1]).toContain('--if-match')
        expect(puts()[0]).not.toBe(puts()[1])
    })

    it('retries with --if-match when a concurrent publish created the object first', () => {
        const { exitCode, output } = publish({ races: 1 })
        expect(output).toContain('Attempt 1: no published feed yet')
        expect(output).toContain('Attempt 2: read the published feed at ETag')
        expect(exitCode).toBe(0)
        expect(storedTags()).toEqual(['0.99.1', '0.94.0'])
        expect(puts()[0]).toContain('--if-none-match *')
        expect(puts()[1]).toContain('--if-match')
    })

    it('gives up after the last attempt without overwriting the feed', () => {
        writeFileSync(join(s3Dir, 'object.json'), releaseFeed.serialize({ feed: [entry({ tag: '0.93.0' })] }))
        const { exitCode, output } = publish({ races: 3, maxAttempts: 3 })
        expect(exitCode).toBe(1)
        expect(output).toContain('changed under every one of 3 attempts')
        expect(storedTags()).toEqual(['0.99.3'])
    })

    it('stops on an error that is not a 412', () => {
        writeFileSync(join(s3Dir, 'put-error'), 'An error occurred (AccessDenied) when calling the PutObject operation: Access Denied')
        const { exitCode, output } = publish({ races: 0 })
        expect(exitCode).toBe(1)
        expect(output).toContain('AccessDenied')
        expect(puts()).toHaveLength(1)
        expect(existsSync(join(s3Dir, 'object.json'))).toBe(false)
    })

    it('refuses an AWS CLI without conditional writes', () => {
        const { exitCode, output } = publish({ races: 0, awsVersion: '2.17.40' })
        expect(exitCode).toBe(1)
        expect(output).toContain('needs AWS CLI 2.22.5 or newer')
        expect(existsSync(join(s3Dir, 'calls.log')) && puts().length > 0).toBe(false)
    })
})
