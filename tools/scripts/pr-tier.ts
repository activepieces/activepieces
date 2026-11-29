import { appendFileSync } from 'fs'

const TIER_LABELS = ['tier-low', 'tier-medium', 'tier-high'] as const

const RISK_ZONES: { zone: string, prefixes: string[], patterns?: RegExp[] }[] = [
    {
        zone: 'database',
        prefixes: ['packages/server/api/src/app/database/', 'packages/server/api/src/app/ee/database/'],
        patterns: [/\/migrations?\//, /\.entity\.ts$/],
    },
    {
        zone: 'run path',
        prefixes: [
            'packages/server/engine/',
            'packages/server/worker/',
            'packages/server/sandbox/',
            'packages/core/execution/',
            'packages/server/api/src/app/workers/',
            'packages/server/api/src/app/helper/system-jobs/',
            'packages/server/api/src/app/flows/flow-run/',
        ],
    },
    {
        zone: 'money and access',
        prefixes: [
            'packages/server/api/src/app/authentication/',
            'packages/server/api/src/app/app-connection/',
            'packages/server/api/src/app/ee/authentication/',
            'packages/server/api/src/app/ee/managed-authn/',
            'packages/server/api/src/app/ee/api-keys/',
            'packages/server/api/src/app/ee/signing-key/',
            'packages/server/api/src/app/ee/secret-managers/',
            'packages/server/api/src/app/ee/appsumo/',
            'packages/server/api/src/app/ee/oauth-apps/',
            'packages/server/api/src/app/ee/projects/project-role/',
            'packages/server/api/src/app/ee/platform/platform-plan/',
            'packages/server/api/src/app/mcp/oauth/',
            'packages/web/src/features/billing/',
            'packages/web/src/features/authentication/',
            'packages/web/src/features/connections/',
            'packages/web/src/app/routes/platform/billing/',
        ],
    },
    {
        zone: 'code pieces share',
        prefixes: [
            'packages/pieces/framework/',
            'packages/pieces/common/',
            'packages/core/utils/',
            'packages/core/piece-types/',
            'packages/core/formula/',
        ],
    },
    {
        zone: 'CI and deploy',
        prefixes: ['.github/', 'tools/scripts/', 'deploy/', 'Dockerfile', 'docker-compose'],
    },
]

const APP_CODE_PREFIXES = ['packages/server/', 'packages/core/', 'packages/web/', 'packages/ee/', 'packages/cli/']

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

const AGENT_INSTRUCTION_PATTERNS: RegExp[] = [
    /^\.claude\//,
    /^\.agents\//,
    /(^|\/)(CLAUDE|AGENTS)\.md$/,
]

const PIECE_PATTERN = /^packages\/pieces\/(community|core|custom)\/([^/]+)\//

const UNDO_HEADING = '### If this goes wrong'

const APPROVAL_MARKER = '<!-- pr-tier-auto-approve -->'

const VERSION_LINE = /^[+-]\s*"version":\s*"[^"]*",?\s*$/

function matchesAny({ path, patterns }: { path: string, patterns: RegExp[] }): boolean {
    return patterns.some((pattern) => pattern.test(path))
}

function riskZoneOf({ path }: { path: string }): string | undefined {
    return RISK_ZONES.find(({ prefixes, patterns = [] }) => prefixes.some((prefix) => path.startsWith(prefix)) || matchesAny({ path, patterns }))?.zone
}

function changedLines({ patch }: { patch: string | undefined }): string[] {
    if (patch === undefined) {
        return []
    }
    return patch.split('\n').filter((line) => /^[+-]/.test(line) && !/^(\+\+\+|---)/.test(line))
}

function isVersionOnlyPatch({ patch }: { patch: string | undefined }): boolean {
    const changed = changedLines({ patch })
    return changed.length > 0 && changed.every((line) => VERSION_LINE.test(line))
}

function testFileReason({ file }: { file: PrFile }): string | undefined {
    if (file.status === 'removed') {
        return `${file.filename}: deletes a test file`
    }
    if (changedLines({ patch: file.patch }).some((line) => line.startsWith('+') && /\.(skip|only)\(/.test(line))) {
        return `${file.filename}: skips or narrows tests`
    }
    return undefined
}

function pieceFileReason({ file }: { file: PrFile }): string | undefined {
    const path = file.filename
    const isPackageJson = /\/package\.json$/.test(path)
    const touchesAuthInIndex = /\/src\/index\.ts$/.test(path) && (file.patch === undefined || changedLines({ patch: file.patch }).some((line) => /auth/i.test(line)))
    if (file.status === 'removed') {
        return `${path}: removes existing piece code`
    }
    if (/\/triggers?\//.test(path)) {
        return `${path}: changes a trigger (check for lost, duplicate or silently stopped events)`
    }
    if (/\/auth\/|(^|\/)auth[^/]*\.ts$/.test(path) || touchesAuthInIndex) {
        return `${path}: changes piece auth`
    }
    if (isPackageJson && file.status === 'added') {
        return `${path}: adds a new piece`
    }
    if (isPackageJson && !isVersionOnlyPatch({ patch: file.patch })) {
        return `${path}: piece dependencies changed`
    }
    return undefined
}

function fileReason({ file }: { file: PrFile }): Reason | undefined {
    const path = file.filename
    if (matchesAny({ path, patterns: TEST_PATTERNS })) {
        const text = testFileReason({ file })
        return text === undefined ? undefined : { tier: 'tier-medium', text }
    }
    if (matchesAny({ path, patterns: AGENT_INSTRUCTION_PATTERNS })) {
        return { tier: 'tier-medium', text: `${path}: instructions AI agents follow` }
    }
    if (matchesAny({ path, patterns: DOC_PATTERNS })) {
        return undefined
    }
    const zone = riskZoneOf({ path }) ?? (file.previous_filename === undefined ? undefined : riskZoneOf({ path: file.previous_filename }))
    if (zone !== undefined) {
        return { tier: 'tier-high', text: `${path}: ${zone}` }
    }
    if (/(^|\/)bun\.lock$/.test(path) || /(^|\/)package-lock\.json$/.test(path)) {
        return isVersionOnlyPatch({ patch: file.patch }) ? undefined : { tier: 'tier-medium', text: `${path}: dependency lockfile changed` }
    }
    if (PIECE_PATTERN.test(path)) {
        const text = pieceFileReason({ file })
        return text === undefined ? undefined : { tier: 'tier-medium', text }
    }
    if (APP_CODE_PREFIXES.some((prefix) => path.startsWith(prefix))) {
        return { tier: 'tier-medium', text: `${path}: app code outside the risk zones` }
    }
    return { tier: 'tier-medium', text: `${path}: outside the known areas` }
}

function classify({ files }: { files: PrFile[] }): TierResult {
    const reasons = files.map((file) => fileReason({ file })).filter((reason) => reason !== undefined)
    const textsFor = (tier: Tier): string[] => reasons.filter((reason) => reason.tier === tier).map((reason) => reason.text)
    const codeFiles = files.filter((file) => !matchesAny({ path: file.filename, patterns: [...TEST_PATTERNS, ...DOC_PATTERNS] }))
    const pieces = [...new Set(codeFiles.map((file) => PIECE_PATTERN.exec(file.filename)?.[2]).filter((piece) => piece !== undefined))].sort()
    const high = textsFor('tier-high')
    const medium = [...textsFor('tier-medium'), ...(pieces.length > 1 ? [`changes ${pieces.length} pieces (${pieces.join(', ')})`] : [])]
    if (high.length > 0) {
        return { tier: 'tier-high', reasons: high }
    }
    if (medium.length > 0) {
        return { tier: 'tier-medium', reasons: medium }
    }
    return { tier: 'tier-low', reasons: ['only docs, tests, translations or an action fix in one piece'] }
}

function finalTier({ computed, labels }: { computed: Tier, labels: string[] }): Tier {
    return TIER_LABELS.filter((tier) => tier === computed || labels.includes(tier)).at(-1) ?? computed
}

function hasUndoPlan({ body }: { body: string }): boolean {
    const start = body.indexOf(UNDO_HEADING)
    if (start === -1) {
        return false
    }
    const rest = body.slice(start + UNDO_HEADING.length)
    const nextHeading = rest.search(/^#{1,6}\s/m)
    const section = (nextHeading === -1 ? rest : rest.slice(0, nextHeading)).replace(/<!--[\s\S]*?-->/g, '')
    return section.trim().length > 0
}

function renderSummary({ result, tier, undoMissing }: { result: TierResult, tier: Tier, undoMissing: boolean }): string {
    const raised = tier === result.tier ? [] : [`Raised by hand from ${result.tier}.`, '']
    const shown = result.reasons.slice(0, 20).map((reason) => `- ${reason}`)
    const more = result.reasons.length > shown.length ? [`- …and ${result.reasons.length - shown.length} more`] : []
    const undo = undoMissing ? ['', `❌ tier-high PRs must fill the \`${UNDO_HEADING}\` section: how to undo it, or "irreversible:" and why it is safe.`] : []
    return ['## PR tier', '', `**${tier}**`, '', ...raised, ...shown, ...more, ...undo].join('\n')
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

async function dismissStaleAutoApprovals({ token, repo, prNumber, headSha }: { token: string, repo: string, prNumber: number, headSha: string }): Promise<void> {
    const reviews = await github<{ id: number, state: string, body: string | null, commit_id: string }[]>({ token, path: `/repos/${repo}/pulls/${prNumber}/reviews?per_page=100` })
    const stale = reviews.filter((review) => review.state === 'APPROVED' && review.body?.includes(APPROVAL_MARKER) && review.commit_id !== headSha)
    for (const review of stale) {
        await github({
            token,
            path: `/repos/${repo}/pulls/${prNumber}/reviews/${review.id}/dismissals`,
            method: 'PUT',
            body: { message: 'New commits since the tier-low auto-approval, so it needs a fresh review.', event: 'DISMISS' },
        })
    }
}

async function main(): Promise<void> {
    const token = process.env.GITHUB_TOKEN ?? ''
    const repo = process.env.GITHUB_REPOSITORY ?? 'activepieces/activepieces'
    const prNumber = Number(process.env.PR_NUMBER)
    const current: string[] = JSON.parse(process.env.PR_LABELS ?? '[]')
    const headSha = process.env.PR_HEAD_SHA ?? ''

    const files = await listFiles({ token, repo, prNumber })
    const result = classify({ files })
    const tier = finalTier({ computed: result.tier, labels: current })
    const undoMissing = tier === 'tier-high' && !hasUndoPlan({ body: process.env.PR_BODY ?? '' })
    const summary = renderSummary({ result, tier, undoMissing })
    console.log(summary)
    if (process.env.GITHUB_STEP_SUMMARY) {
        appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`)
    }
    await applyLabel({ token, repo, prNumber, tier, current })
    if (headSha !== '') {
        await dismissStaleAutoApprovals({ token, repo, prNumber, headSha })
    }
    if (undoMissing) {
        process.exitCode = 1
    }
}

if (import.meta.main) {
    main().catch((error) => {
        console.error(error)
        process.exitCode = 1
    })
}

const LABEL_COLORS: Record<Tier, string> = { 'tier-low': '0e8a16', 'tier-medium': 'fbca04', 'tier-high': 'b60205' }

type Tier = typeof TIER_LABELS[number]

type Reason = { tier: Tier, text: string }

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
export const prTier = { classify, finalTier, hasUndoPlan, renderSummary, isVersionOnlyPatch, listFiles, github, TIER_LABELS, PIECE_PATTERN, APPROVAL_MARKER, UNDO_HEADING }
