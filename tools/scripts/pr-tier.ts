import { appendFileSync } from 'fs'

// Sorts every PR into one review tier and labels it:
//   tier-high:   touches the database (migrations, entities) or changes existing behaviour in
//                core code (server, engine, worker, shared, web, ee) or CI config. Never auto-approved.
//   tier-medium: new code that leaves old paths alone (new files, plus tiny additive edits such as
//                registering a route or exporting a module). Never auto-approved.
//   tier-low:    docs, tests, translations, and small fixes inside a single community piece.
//                Can be auto-approved by pr-tier-auto-approve.ts once checks and Greptile are green.
// The tier is computed from the GitHub file list, so this never runs code from the PR head.

const TIER_LABELS = ['tier-low', 'tier-medium', 'tier-high'] as const

const DATABASE_PATTERNS: RegExp[] = [
    /\/database\/migrations?\//,
    /\/flows\/flow-version\/migrations\//,
    /\/workers\/migrations\//,
    /\.entity\.ts$/,
    /\/database\/[^/]+\.ts$/,
]

// Areas where editing an existing file means an old path changes behaviour.
const CORE_PATTERNS: RegExp[] = [
    /^packages\/server\//,
    /^packages\/core\//,
    /^packages\/web\//,
    /^packages\/ee\//,
    /^packages\/pieces\/framework\//,
    /^packages\/pieces\/common\//,
    /^\.github\//,
    /^Dockerfile/,
    /^docker-compose/,
    /^deploy\//,
]

const TEST_PATTERNS: RegExp[] = [
    /\.(test|spec)\.[cm]?[jt]sx?$/,
    /(^|\/)(test|tests|__tests__|__mocks__|__snapshots__)\//,
    /^packages\/tests-e2e\//,
    /\.snap$/,
]

const DOC_PATTERNS: RegExp[] = [
    /\.mdx?$/,
    /^docs\//,
    /\/i18n\/[^/]+\.json$/,
    /^packages\/web\/public\/locales\//,
]

const PIECE_PATTERN = /^packages\/pieces\/(community|custom)\/([^/]+)\//

// A modified core file counts as "additive only" (medium, not high) when it only adds a few lines.
const ADDITIVE_EDIT_MAX_LINES = 5
// A single-piece fix stays low up to this many changed lines.
const LOW_PIECE_MAX_LINES = 200

function matchesAny({ path, patterns }: { path: string, patterns: RegExp[] }): boolean {
    return patterns.some((pattern) => pattern.test(path))
}

// Only the `"version": ...` line changes, which is the normal piece version bump.
function isVersionOnlyPatch({ patch }: { patch: string | undefined }): boolean {
    if (patch === undefined) {
        return false
    }
    const changed = patch.split('\n').filter((line) => /^[+-]/.test(line) && !/^(\+\+\+|---)/.test(line))
    return changed.length > 0 && changed.every((line) => /^[+-]\s*"version":\s*"[^"]*",?\s*$/.test(line))
}

function classify({ files }: { files: PrFile[] }): TierResult {
    const high: string[] = []
    const medium: string[] = []
    const pieces = new Set<string>()
    let pieceLines = 0

    for (const file of files) {
        const path = file.filename
        const previous = file.previous_filename
        const lines = file.additions + file.deletions

        if (matchesAny({ path, patterns: DATABASE_PATTERNS }) || (previous !== undefined && matchesAny({ path: previous, patterns: DATABASE_PATTERNS }))) {
            high.push(`${path}: touches the database`)
            continue
        }
        if (matchesAny({ path, patterns: TEST_PATTERNS }) || matchesAny({ path, patterns: DOC_PATTERNS })) {
            continue
        }
        if (/(^|\/)bun\.lock$/.test(path) || /(^|\/)package-lock\.json$/.test(path)) {
            if (isVersionOnlyPatch({ patch: file.patch })) {
                continue // a piece version bump mirrored into the lockfile
            }
            medium.push(`${path}: dependency lockfile changed`)
            continue
        }

        const piece = PIECE_PATTERN.exec(path)
        if (piece) {
            pieces.add(piece[2])
            pieceLines += lines
            if (file.status === 'removed') {
                medium.push(`${path}: removes existing piece code`)
            }
            if (/\/package\.json$/.test(path) && !isVersionOnlyPatch({ patch: file.patch })) {
                medium.push(`${path}: piece dependencies changed`)
            }
            continue
        }

        if (matchesAny({ path, patterns: CORE_PATTERNS })) {
            if (file.status === 'added') {
                medium.push(`${path}: new file in core code`)
            }
            else if (file.status === 'modified' && file.deletions === 0 && file.additions <= ADDITIVE_EDIT_MAX_LINES) {
                medium.push(`${path}: small additive edit to existing core code`)
            }
            else {
                high.push(`${path}: ${file.status} existing core code`)
            }
            continue
        }

        medium.push(`${path}: outside the low-risk areas`)
    }

    if (pieces.size > 1) {
        medium.push(`changes ${pieces.size} pieces (${[...pieces].sort().join(', ')})`)
    }
    if (pieceLines > LOW_PIECE_MAX_LINES) {
        medium.push(`${pieceLines} changed lines in pieces (low allows ${LOW_PIECE_MAX_LINES})`)
    }

    if (high.length > 0) {
        return { tier: 'tier-high', reasons: high }
    }
    if (medium.length > 0) {
        return { tier: 'tier-medium', reasons: medium }
    }
    return { tier: 'tier-low', reasons: ['only docs, tests, translations or a small single-piece change'] }
}

function renderSummary({ result }: { result: TierResult }): string {
    const lines = ['## PR tier', '', `**${result.tier}**`, '']
    const shown = result.reasons.slice(0, 20)
    for (const reason of shown) {
        lines.push(`- ${reason}`)
    }
    if (result.reasons.length > shown.length) {
        lines.push(`- …and ${result.reasons.length - shown.length} more`)
    }
    return lines.join('\n')
}

async function github<T>({ token, path, method = 'GET', body }: { token: string, path: string, method?: string, body?: unknown }): Promise<T> {
    const response = await fetch(`https://api.github.com${path}`, {
        method,
        headers: {
            ...(token === '' ? {} : { 'Authorization': `Bearer ${token}` }),
            'Accept': 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
    })
    if (!response.ok && response.status !== 404) {
        throw new Error(`${method} ${path} failed: ${response.status} ${await response.text()}`)
    }
    if (response.status === 204 || response.status === 404) {
        return undefined as T
    }
    return await response.json() as T
}

async function listFiles({ token, repo, prNumber }: { token: string, repo: string, prNumber: number }): Promise<PrFile[]> {
    const files: PrFile[] = []
    for (let page = 1; page <= 30; page++) {
        const batch = await github<PrFile[]>({ token, path: `/repos/${repo}/pulls/${prNumber}/files?per_page=100&page=${page}` })
        files.push(...batch)
        if (batch.length < 100) {
            break
        }
    }
    return files
}

const LABEL_COLORS: Record<Tier, string> = { 'tier-low': '0e8a16', 'tier-medium': 'fbca04', 'tier-high': 'b60205' }

async function applyLabel({ token, repo, prNumber, tier, current }: { token: string, repo: string, prNumber: number, tier: Tier, current: string[] }): Promise<void> {
    for (const label of TIER_LABELS) {
        if (label !== tier && current.includes(label)) {
            await github({ token, path: `/repos/${repo}/issues/${prNumber}/labels/${label}`, method: 'DELETE' })
        }
    }
    if (current.includes(tier)) {
        return
    }
    const existing = await github<unknown>({ token, path: `/repos/${repo}/labels/${tier}` })
    if (existing === undefined) {
        await github({ token, path: `/repos/${repo}/labels`, method: 'POST', body: { name: tier, color: LABEL_COLORS[tier], description: 'Review tier set by the PR tier check' } })
    }
    await github({ token, path: `/repos/${repo}/issues/${prNumber}/labels`, method: 'POST', body: { labels: [tier] } })
}

async function main(): Promise<void> {
    const token = process.env.GITHUB_TOKEN ?? ''
    const repo = process.env.GITHUB_REPOSITORY ?? 'activepieces/activepieces'
    const prNumber = Number(process.env.PR_NUMBER)
    const current: string[] = JSON.parse(process.env.PR_LABELS ?? '[]')

    const files = await listFiles({ token, repo, prNumber })
    const result = classify({ files })
    const summary = renderSummary({ result })
    console.log(summary)
    if (process.env.GITHUB_STEP_SUMMARY) {
        appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`)
    }
    await applyLabel({ token, repo, prNumber, tier: result.tier, current })
}

if (import.meta.main) {
    main().catch((error) => {
        console.error(error)
        process.exitCode = 1
    })
}

type Tier = typeof TIER_LABELS[number]

type PrFile = {
    filename: string
    previous_filename?: string
    status: 'added' | 'removed' | 'modified' | 'renamed' | 'copied' | 'changed' | 'unchanged'
    additions: number
    deletions: number
    patch?: string
}

type TierResult = {
    tier: Tier
    reasons: string[]
}

export type { PrFile, Tier, TierResult }
export const prTier = { classify, renderSummary, isVersionOnlyPatch, listFiles, github, TIER_LABELS }
