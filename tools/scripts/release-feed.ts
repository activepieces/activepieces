import { createHash, createPrivateKey, createPublicKey, sign as signBytes, verify as verifyBytes } from 'crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { parseArgs } from 'util'
import { tryCatchSync } from '../../packages/core/utils/src/lib/try-catch'
import { RELEASE_FEED_PUBLIC_KEYS, ReleaseFeedPublicKey } from '../../packages/server/api/src/app/release-feed/release-feed-keys'
import { BreakingChange, ReleaseFeed, ReleaseFeedEntry, ReleaseFeedSignature, ReleaseKind, ReleaseMigrations, ReleaseNoteFile, ReleasePieceMigration, ReleaseTag, releaseVersion } from '../../packages/core/shared/src/lib/core/release-feed'
import { breakingChangesRender, Entry, ENTRIES_DIR } from './breaking-changes-render'
import { breakingChangesRollover } from './breaking-changes-rollover'
import { releaseBody, ReleaseBodyOps } from './release-body'
import { FeedOps, releaseFeedPublish, SignatureCheck } from './release-feed-publish'

function kindOf({ tag }: { tag: string }): ReleaseKind {
    const [core, prerelease] = tag.split('-', 2)
    if (prerelease === undefined) {
        return core.split('.')[2] === '0' ? ReleaseKind.MINOR : ReleaseKind.PATCH
    }
    if (/^rc\.\d+$/.test(prerelease)) {
        return ReleaseKind.RC
    }
    if (/^hotfix\.\d+$/.test(prerelease)) {
        return ReleaseKind.HOTFIX
    }
    throw new Error(`${tag}: a release tag is X.Y.Z, X.Y.Z-rc.N or X.Y.Z-hotfix.N`)
}

function lineOf({ tag }: { tag: string }): string {
    return tag.split('.').slice(0, 2).join('.')
}

function breakingChangesFor({ entries, tag, idsAtTag }: { entries: Entry[], tag: string, idsAtTag?: Set<string> }): BreakingChange[] {
    if (kindOf({ tag }) === ReleaseKind.RC && idsAtTag === undefined) {
        throw new Error(`${tag}: a release candidate takes its breaking changes from the entries contained in the tag, so pass idsAtTag`)
    }
    return breakingChangesRender.sortEntries({ entries: entries.filter((entry) => isInRelease({ entry, tag, idsAtTag })) }).map((entry) => ({
        id: entry.meta.id,
        title: entry.meta.title,
        impact: entry.meta.impact,
        affects: entry.meta.affects,
        check: entry.meta.check,
        body: entry.body,
    }))
}

function isInRelease({ entry, tag, idsAtTag }: { entry: Entry, tag: string, idsAtTag?: Set<string> }): boolean {
    if (kindOf({ tag }) !== ReleaseKind.RC) {
        return entry.meta.release === tag
    }
    return (entry.meta.release === undefined || entry.meta.release === tag) && idsAtTag?.has(entry.meta.id) === true
}

function buildEntry({ tag, releasedAt, imageDigest, migrations, pieceMigrations = [], entries, idsAtTag }: BuildEntryParams): ReleaseFeedEntry {
    return ReleaseFeedEntry.parse({
        tag: ReleaseTag.parse(tag),
        releasedAt,
        line: lineOf({ tag }),
        kind: kindOf({ tag }),
        imageDigest,
        migrations,
        breakingChanges: breakingChangesFor({ entries, tag, idsAtTag }),
        pieceMigrations,
        supportedUntil: null,
    })
}

function append({ feed, entry, releaseNotes }: { feed: ReleaseFeed, entry: ReleaseFeedEntry, releaseNotes: WrittenReleaseNote[] }): ReleaseFeed {
    return rebuild({ feed: [...feed.filter((candidate) => candidate.tag !== entry.tag), entry], releaseNotes })
}

function merge({ repo, cdn, releaseNotes }: { repo: ReleaseFeed, cdn: ReleaseFeed, releaseNotes: WrittenReleaseNote[] }): ReleaseFeed {
    const repoTags = new Set(repo.map((entry) => entry.tag))
    return rebuild({ feed: [...repo, ...cdn.filter((entry) => !repoTags.has(entry.tag))], releaseNotes })
}

function rebuild({ feed, releaseNotes }: { feed: ReleaseFeed, releaseNotes: WrittenReleaseNote[] }): ReleaseFeed {
    const byVersion = new Map(releaseNotes.map((note) => [note.version, note]))
    return sortFeed({
        feed: feed.map(({ avoid: _avoid, releaseNotes: _releaseNotes, ...entry }) => {
            const note = byVersion.get(entry.tag)
            return ReleaseFeedEntry.parse({
                ...entry,
                ...(note?.avoid === undefined ? {} : { avoid: { reason: note.avoid } }),
                ...(note?.body === undefined ? {} : { releaseNotes: note.body }),
            })
        }),
    })
}

function parseReleaseNoteFile({ fileName, text }: { fileName: string, text: string }): WrittenReleaseNote {
    const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text)
    if (!match) {
        throw new Error(`${fileName}: missing YAML front-matter between --- lines`)
    }
    const parsed = ReleaseNoteFile.safeParse(Bun.YAML.parse(match[1]))
    if (!parsed.success) {
        throw new Error(`${fileName}: ${parsed.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`).join('; ')}`)
    }
    if (`${parsed.data.version}.md` !== fileName) {
        throw new Error(`${fileName}: version "${parsed.data.version}" must match the file name`)
    }
    kindOf({ tag: parsed.data.version })
    const body = match[2].trim()
    return { version: parsed.data.version, avoid: parsed.data.avoid, body: body.length === 0 ? undefined : body }
}

function readReleaseNoteFiles({ dir }: { dir: string }): WrittenReleaseNote[] {
    if (!existsSync(dir)) {
        return []
    }
    return readdirSync(dir)
        .filter((fileName) => fileName.endsWith('.md'))
        .sort()
        .map((fileName) => parseReleaseNoteFile({ fileName, text: readFileSync(join(dir, fileName), 'utf-8') }))
}

function sortFeed({ feed }: { feed: ReleaseFeed }): ReleaseFeed {
    return [...feed].sort((a, b) => releaseVersion.compare({ a: b.tag, b: a.tag }))
}

function parseFeed({ text, source }: { text: string, source: string }): ReleaseFeed {
    const parsed = ReleaseFeed.safeParse(JSON.parse(text))
    if (!parsed.success) {
        throw new Error(`${source}: ${parsed.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`).join('; ')}`)
    }
    const tags = parsed.data.map((entry) => entry.tag)
    const duplicate = tags.find((tag, index) => tags.indexOf(tag) !== index)
    if (duplicate !== undefined) {
        throw new Error(`${source}: ${duplicate} appears more than once`)
    }
    return parsed.data
}

function serialize({ feed }: { feed: ReleaseFeed }): string {
    return JSON.stringify(feed, null, 2) + '\n'
}

function sign({ bytes, privateKeyPem, keyId }: { bytes: Buffer, privateKeyPem: string, keyId: string }): ReleaseFeedSignature {
    const { data: privateKey } = tryCatchSync(() => createPrivateKey(privateKeyPem))
    if (privateKey === null || privateKey.asymmetricKeyType !== 'ed25519') {
        throw new Error(`${SIGNING_KEY_ENV} is not an Ed25519 private key in PEM (PKCS8)`)
    }
    return ReleaseFeedSignature.parse({
        sha256: createHash('sha256').update(bytes).digest('hex'),
        keyId,
        signature: signBytes(null, bytes, privateKey).toString('base64'),
    })
}

function verify({ bytes, signatureText, keys }: { bytes: Buffer, signatureText: string | undefined, keys: ReleaseFeedPublicKey[] }): SignatureCheck {
    if (signatureText === undefined) {
        return 'mismatch'
    }
    const { data: json } = tryCatchSync<unknown>(() => JSON.parse(signatureText))
    const signature = ReleaseFeedSignature.safeParse(json)
    if (!signature.success || signature.data.sha256 !== createHash('sha256').update(bytes).digest('hex')) {
        return 'mismatch'
    }
    const key = keys.find((candidate) => candidate.keyId === signature.data.keyId)
    if (key === undefined) {
        return 'invalid'
    }
    const { data: valid } = tryCatchSync(() => verifyBytes(null, bytes, createPublicKey(key.publicKeyPem), Buffer.from(signature.data.signature, 'base64')))
    return valid === true ? 'verified' : 'invalid'
}

function readKeys({ file }: { file: string | undefined }): ReleaseFeedPublicKey[] {
    if (file === undefined) {
        return RELEASE_FEED_PUBLIC_KEYS
    }
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf-8'))
    if (!Array.isArray(parsed) || !parsed.every(isPublicKey)) {
        throw new Error(`${file}: expected a JSON list of { keyId, publicKeyPem }`)
    }
    return parsed
}

function isPublicKey(value: unknown): value is ReleaseFeedPublicKey {
    return typeof value === 'object' && value !== null && 'keyId' in value && 'publicKeyPem' in value && typeof value.keyId === 'string' && typeof value.publicKeyPem === 'string'
}

function feedOps({ env, keysFile }: { env: Record<string, string | undefined>, keysFile: string | undefined }): FeedOps {
    return {
        merge: ({ repoFile, cdnText, notesDir }) => serialize({
            feed: merge({ repo: readFeed({ file: repoFile }), cdn: parseFeed({ text: cdnText, source: 'the published feed' }), releaseNotes: readReleaseNoteFiles({ dir: notesDir }) }),
        }),
        sign: ({ bytes }) => JSON.stringify(sign({ bytes, privateKeyPem: env[SIGNING_KEY_ENV] ?? '', keyId: (env[SIGNING_KEY_ID_ENV] ?? '').trim() })) + '\n',
        verify: ({ bytes, signatureText }) => verify({ bytes, signatureText, keys: readKeys({ file: keysFile }) }),
    }
}

function releaseBodyOps({ repo }: { repo: string | undefined }): ReleaseBodyOps {
    const repoArgs = repo === undefined || repo.length === 0 ? [] : ['--repo', repo]
    return {
        viewRelease: async ({ tag }) => {
            const result = Bun.spawnSync(['gh', 'release', 'view', tag, ...repoArgs, '--json', 'body,isDraft'], { stdout: 'pipe', stderr: 'pipe' })
            const stderr = result.stderr.toString().trim()
            if (result.exitCode !== 0) {
                return /release not found/i.test(stderr) ? { status: 'missing' } : { status: 'error', message: stderr || `gh exited with ${result.exitCode}` }
            }
            const { data: parsed } = tryCatchSync<unknown>(() => JSON.parse(result.stdout.toString()))
            if (typeof parsed !== 'object' || parsed === null || !('body' in parsed) || typeof parsed.body !== 'string' || !('isDraft' in parsed) || typeof parsed.isDraft !== 'boolean') {
                return { status: 'error', message: 'gh release view did not return { body, isDraft }' }
            }
            return { status: 'found', body: parsed.body, isDraft: parsed.isDraft }
        },
        editRelease: async ({ tag, body }) => {
            const dir = mkdtempSync(join(tmpdir(), 'release-body-'))
            const notesFile = join(dir, `${tag}.md`)
            writeFileSync(notesFile, body)
            const result = Bun.spawnSync(['gh', 'release', 'edit', tag, ...repoArgs, '--notes-file', notesFile], { stdout: 'pipe', stderr: 'pipe' })
            rmSync(dir, { recursive: true, force: true })
            return result.exitCode === 0 ? undefined : (result.stderr.toString().trim() || `gh exited with ${result.exitCode}`)
        },
        log: (message) => console.log(message),
    }
}

function changedNoteVersions({ from, to, notesDir }: { from: string, to: string, notesDir: string }): string[] | undefined {
    if (/^0+$/.test(from)) {
        return undefined
    }
    const fetched = Bun.spawnSync(['git', 'fetch', '--no-tags', '--depth=1', 'origin', from, to], { stdout: 'inherit', stderr: 'inherit' })
    if (fetched.exitCode !== 0) {
        return undefined
    }
    const diff = Bun.spawnSync(['git', 'diff', '--name-only', '--no-renames', from, to, '--', notesDir], { stdout: 'pipe', stderr: 'inherit' })
    if (diff.exitCode !== 0) {
        return undefined
    }
    return releaseBody.versionsFromChangedPaths({ paths: diff.stdout.toString().split('\n').filter((path) => path.length > 0), notesDir })
}

function releaseBodyVersions({ tags, all, from, to, notesDir, repo }: { tags: string[], all: boolean, from: string | undefined, to: string | undefined, notesDir: string, repo: string | undefined }): { versions: string[], error?: string } {
    if (all) {
        return allReleaseBodyVersions({ notesDir, repo })
    }
    if (from !== undefined && to !== undefined) {
        const changed = changedNoteVersions({ from, to, notesDir })
        if (changed !== undefined) {
            console.log(`${notesDir}: ${changed.length} release note file(s) changed between ${from} and ${to}${changed.length === 0 ? '' : `: ${changed.join(', ')}`}.`)
            return { versions: changed }
        }
        console.log(`::warning::Could not diff ${from}..${to}, so every release note file and every release that already has written notes is synced instead (an unchanged body is left as it is).`)
        return allReleaseBodyVersions({ notesDir, repo })
    }
    if (tags.length === 0) {
        fail({ message: USAGE })
    }
    return { versions: tags }
}

function allReleaseBodyVersions({ notesDir, repo }: { notesDir: string, repo: string | undefined }): { versions: string[], error?: string } {
    const files = existsSync(notesDir) ? readdirSync(notesDir).filter((fileName) => fileName.endsWith('.md')).map((fileName) => fileName.slice(0, -'.md'.length)) : []
    const marked = Bun.spawnSync([
        'gh', 'api', '--paginate', `repos/${repo === undefined || repo.length === 0 ? '{owner}/{repo}' : repo}/releases`,
        '--jq', `.[] | select((.body // "") | contains("${releaseBody.START_MARKER}")) | .tag_name`,
    ], { stdout: 'pipe', stderr: 'pipe' })
    if (marked.exitCode !== 0) {
        return { versions: [...new Set(files)].sort(), error: `could not list the GitHub Releases that already have written notes, so a release whose file was deleted keeps them: ${marked.stderr.toString().trim()}` }
    }
    const withMarkers = marked.stdout.toString().split('\n').filter((tag) => tag.length > 0)
    console.log(`${notesDir}: ${files.length} release note file(s); ${withMarkers.length} GitHub Release(s) already have written notes.`)
    return { versions: [...new Set([...files, ...withMarkers])].sort() }
}

function readNotesBody({ notesDir, version }: { notesDir: string, version: string }): string | undefined {
    const fileName = `${version}.md`
    const path = join(notesDir, fileName)
    if (!existsSync(path)) {
        return undefined
    }
    return parseReleaseNoteFile({ fileName, text: readFileSync(path, 'utf-8') }).body
}

function readFeed({ file }: { file: string }): ReleaseFeed {
    return parseFeed({ text: readFileSync(file, 'utf-8'), source: file })
}

async function main(): Promise<void> {
    const { positionals, values } = parseArgs({
        allowPositionals: true,
        options: {
            'file': { type: 'string', default: RELEASES_FILE },
            'tag': { type: 'string', multiple: true },
            'released-at': { type: 'string' },
            'digest': { type: 'string' },
            'migrations': { type: 'string' },
            'piece-migrations': { type: 'string', default: '[]' },
            'cdn': { type: 'string' },
            'out': { type: 'string' },
            'notes-dir': { type: 'string', default: RELEASE_NOTES_DIR },
            'sig': { type: 'string' },
            'keys': { type: 'string' },
            'all': { type: 'boolean', default: false },
            'changed-from': { type: 'string' },
            'changed-to': { type: 'string' },
            'dry-run': { type: 'boolean', default: false },
            'repo': { type: 'string' },
        },
    })
    const command = positionals[0]
    const file = values.file
    const notesDir = values['notes-dir']
    if (command === 'append') {
        const tag = values.tag?.[0]
        const { digest, migrations } = values
        const releasedAt = values['released-at']
        if (tag === undefined || digest === undefined || migrations === undefined || releasedAt === undefined) {
            fail({ message: USAGE })
        }
        const entry = buildEntry({
            tag,
            releasedAt,
            imageDigest: digest,
            migrations: ReleaseMigrations.parse(JSON.parse(migrations)),
            pieceMigrations: ReleasePieceMigration.array().parse(JSON.parse(values['piece-migrations'])),
            entries: breakingChangesRender.readEntries({ dir: ENTRIES_DIR }),
            idsAtTag: kindOf({ tag }) === ReleaseKind.RC ? breakingChangesRollover.readIdsAtTag({ tag }) : undefined,
        })
        const feed = append({ feed: readFeed({ file }), entry, releaseNotes: readReleaseNoteFiles({ dir: notesDir }) })
        writeFileSync(file, serialize({ feed }))
        const written = feed.find((candidate) => candidate.tag === entry.tag)
        console.log(`${file}: ${entry.tag} (${entry.kind}, line ${entry.line}) with ${entry.breakingChanges.length} breaking change(s), ${entry.migrations.blocking} blocking and ${entry.migrations.background} background migration(s), ${entry.pieceMigrations.length} piece migration(s), ${written?.releaseNotes === undefined ? 'no' : 'with'} written release notes${written?.avoid === undefined ? '' : ', marked avoid'}.`)
        return
    }
    if (command === 'merge') {
        const { cdn, out } = values
        if (cdn === undefined || out === undefined) {
            fail({ message: USAGE })
        }
        const releaseNotes = readReleaseNoteFiles({ dir: notesDir })
        const merged = merge({ repo: readFeed({ file }), cdn: readFeed({ file: cdn }), releaseNotes })
        writeFileSync(out, serialize({ feed: merged }))
        console.log(`${out}: ${merged.length} release(s) from ${file} merged with ${cdn}, releaseNotes and avoid rebuilt from ${releaseNotes.length} file(s) in ${notesDir}.`)
        return
    }
    if (command === 'sign') {
        const privateKeyPem = process.env[SIGNING_KEY_ENV]
        const keyId = process.env[SIGNING_KEY_ID_ENV]
        if (privateKeyPem === undefined || privateKeyPem.trim().length === 0 || keyId === undefined || keyId.trim().length === 0) {
            fail({ message: `${SIGNING_KEY_ENV} and ${SIGNING_KEY_ID_ENV} must both be set to sign the release feed.` })
        }
        const { data: signature, error } = tryCatchSync(() => sign({ bytes: readFileSync(file), privateKeyPem, keyId: keyId.trim() }))
        if (signature === null) {
            fail({ message: error.message })
        }
        process.stdout.write(JSON.stringify(signature) + '\n')
        return
    }
    if (command === 'publish') {
        const ops = feedOps({ env: process.env, keysFile: values.keys ?? process.env[PUBLIC_KEYS_FILE_ENV] })
        process.exit(await releaseFeedPublish.publish({ feedFile: file, env: process.env, ops }))
    }
    if (command === 'pull') {
        const out = values.out
        if (out === undefined) {
            fail({ message: USAGE })
        }
        const ops = feedOps({ env: process.env, keysFile: values.keys ?? process.env[PUBLIC_KEYS_FILE_ENV] })
        process.exit(await releaseFeedPublish.pull({ env: process.env, ops, out }))
    }
    if (command === 'verify') {
        const sig = values.sig
        if (sig === undefined) {
            fail({ message: USAGE })
        }
        const check = verify({ bytes: readFileSync(file), signatureText: existsSync(sig) ? readFileSync(sig, 'utf-8') : undefined, keys: readKeys({ file: values.keys }) })
        console.log(`${file}: signature ${check}.`)
        process.exit(VERIFY_EXIT_CODES[check])
    }
    if (command === 'release-body') {
        const repo = values.repo ?? process.env.GITHUB_REPOSITORY
        const { versions, error: listError } = releaseBodyVersions({ tags: values.tag ?? [], all: values.all, from: values['changed-from'], to: values['changed-to'], notesDir, repo })
        if (listError !== undefined) {
            console.log(`::error::${listError}`)
        }
        const result = await releaseBody.sync({
            versions,
            readNotes: ({ version }) => readNotesBody({ notesDir, version }),
            ops: releaseBodyOps({ repo }),
            dryRun: values['dry-run'],
        })
        console.log(`GitHub Release bodies${values['dry-run'] ? ' (dry run)' : ''}: ${result.updated.length} updated, ${result.unchanged.length} unchanged, ${result.skipped.length} skipped, ${result.failed.length} failed${result.failed.length === 0 ? '' : ` (${result.failed.join(', ')})`}.`)
        process.exit(result.failed.length === 0 && listError === undefined ? 0 : 1)
    }
    if (command === 'check-notes') {
        const releaseNotes = readReleaseNoteFiles({ dir: notesDir })
        console.log(`${notesDir}: ${releaseNotes.length} release note file(s) match the schema.`)
        return
    }
    if (command === 'check') {
        const feed = readFeed({ file })
        const text = readFileSync(file, 'utf-8')
        if (text !== serialize({ feed: sortFeed({ feed }) })) {
            fail({ message: `${file} is not sorted newest first with two-space indentation.` })
        }
        console.log(`${file}: ${feed.length} release(s) match the schema.`)
        return
    }
    fail({ message: USAGE })
}

function fail({ message }: { message: string }): never {
    console.error(message)
    process.exit(1)
}

const SIGNING_KEY_ENV = 'RELEASE_FEED_SIGNING_KEY'
const SIGNING_KEY_ID_ENV = 'RELEASE_FEED_SIGNING_KEY_ID'
const PUBLIC_KEYS_FILE_ENV = 'RELEASE_FEED_PUBLIC_KEYS_FILE'

const USAGE = [
    'usage:',
    '  bun tools/scripts/release-feed.ts append --tag <tag> --released-at <iso> --digest <sha256:...> --migrations <json> [--piece-migrations <json from release-piece-migrations.ts>] [--file releases.json] [--notes-dir <dir>]',
    '  bun tools/scripts/release-feed.ts merge --cdn <cdn copy> --out <merged file> [--file releases.json] [--notes-dir <dir>]',
    '  bun tools/scripts/release-feed.ts check [--file releases.json]',
    '  bun tools/scripts/release-feed.ts check-notes [--notes-dir <dir>]',
    '  GH_TOKEN= bun tools/scripts/release-feed.ts release-body (--tag <tag> [--tag <tag> ...] | --all | --changed-from <sha> --changed-to <sha>) [--notes-dir <dir>] [--repo <owner/repo>] [--dry-run]   puts each release note file between the written-notes markers at the top of its GitHub Release body',
    '  bun tools/scripts/release-feed.ts verify --file <feed> --sig <feed>.sig [--keys <json list of { keyId, publicKeyPem }>]   exit 0 verified, 3 missing or mismatched, 4 invalid',
    `  RELEASE_FEED_R2_ENDPOINT= RELEASE_FEED_R2_BUCKET= RELEASE_FEED_R2_ACCESS_KEY_ID= RELEASE_FEED_R2_SECRET_ACCESS_KEY= ${SIGNING_KEY_ENV}= ${SIGNING_KEY_ID_ENV}= [FEED_KEY=releases.json] [NOTES_REF=main] bun tools/scripts/release-feed.ts publish [--file releases.json] [--keys <json>]`,
    '  RELEASE_FEED_R2_ENDPOINT= RELEASE_FEED_R2_BUCKET= RELEASE_FEED_R2_ACCESS_KEY_ID= RELEASE_FEED_R2_SECRET_ACCESS_KEY= [FEED_KEY=releases.json] bun tools/scripts/release-feed.ts pull --out <file> [--keys <json>]   exit 0 verified, 3 missing or mismatched .sig, 4 invalid',
    `  ${SIGNING_KEY_ENV}=<pem> ${SIGNING_KEY_ID_ENV}=<id> bun tools/scripts/release-feed.ts sign --file <feed> > <feed>.sig`,
].join('\n')

const VERIFY_EXIT_CODES: Record<SignatureCheck, number> = { verified: 0, mismatch: 3, invalid: 4 }

export const RELEASES_FILE = 'releases.json'
export const RELEASE_NOTES_DIR = 'docs/install/reference/releases'

export const releaseFeed = { kindOf, lineOf, breakingChangesFor, buildEntry, append, merge, rebuild, parseReleaseNoteFile, readReleaseNoteFiles, parseFeed, serialize, sign, verify }

export type WrittenReleaseNote = {
    version: string
    avoid: string | undefined
    body: string | undefined
}

type BuildEntryParams = {
    tag: string
    releasedAt: string
    imageDigest: string
    migrations: ReleaseMigrations
    pieceMigrations?: ReleasePieceMigration[]
    entries: Entry[]
    idsAtTag?: Set<string>
}

if (import.meta.main) {
    main().catch((error: unknown) => {
        fail({ message: `::error::${error instanceof Error ? error.message : String(error)}` })
    })
}
