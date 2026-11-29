import { appendFileSync } from 'fs'
import { prSizeCheck } from './pr-size-check'

const TIER_LABELS = ['tier-low', 'tier-medium', 'tier-high'] as const

const DATABASE_PATTERNS: RegExp[] = [/\/migrations?\//, /\.entity\.ts$/]

const RISK_ZONES: { zone: string, prefixes: string[] }[] = [
    {
        zone: 'database and stored flows',
        prefixes: [
            'packages/server/api/src/app/database/',
            'packages/server/api/src/app/ee/database/',
            'packages/server/api/src/assets/piece-upgrade-register',
        ],
    },
    {
        zone: 'run path and shared runtime',
        prefixes: [
            'packages/server/engine/',
            'packages/server/worker/',
            'packages/server/sandbox/',
            'packages/core/execution/src/lib/engine/',
            'packages/core/execution/src/lib/flow-run/execution/',
            'packages/core/execution/src/lib/flow-run/waitpoint/',
            'packages/core/execution/src/lib/flows/operations/',
            'packages/core/execution/src/lib/flows/actions/',
            'packages/core/execution/src/lib/flows/triggers/',
            'packages/core/execution/src/lib/flows/properties/',
            'packages/core/execution/src/lib/workers/job-data.ts',
            'packages/core/execution/src/lib/workers/worker-contract.ts',
            'packages/server/api/src/app/workers/',
            'packages/server/api/src/app/helper/system-jobs/',
            'packages/server/api/src/app/flows/',
            'packages/server/api/src/app/pieces/',
            'packages/server/api/src/app/ai/',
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
            'packages/web/src/features/connections/utils/oauth2',
            'packages/web/src/features/billing/utils/',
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
        zone: 'release, deploy and review rules',
        prefixes: [
            '.github/CODEOWNERS',
            '.github/workflows/continuous-delivery-cloud',
            '.github/workflows/continuous-delivery-release',
            '.github/workflows/continuous-delivery-rollback',
            '.github/workflows/emergency-cloud-deploy',
            '.github/workflows/build-cloud-image',
            '.github/workflows/release-self-hosted',
            '.github/workflows/helm-chart',
            '.github/workflows/pr-tier',
            'tools/scripts/pr-tier',
            'deploy/',
            'Dockerfile',
            'docker-compose',
        ],
    },
]

const ZONE_EXCEPTIONS: RegExp[] = [
    /^packages\/server\/worker\/src\/lib\/execute\/jobs\/(ee\/agent|ai)\//,
]

const APP_CODE_PREFIXES = ['packages/server/', 'packages/core/', 'packages/web/', 'packages/ee/', 'packages/cli/']

const TEST_PATTERNS: RegExp[] = [...prSizeCheck.TEST_PATTERNS, /\.snap$/, /(^|\/)vitest\.setup\.[cm]?[jt]s$/]

const TEST_SUFFIX = /\.(test|spec)\.[cm]?[jt]sx?$/

const DOC_PATTERNS: RegExp[] = [/\.mdx?$/, /^docs\//, /\/i18n\/[^/]+\.json$/, /^packages\/web\/public\/locales\//]

const TRANSLATION_FILE = /\/i18n\/[^/]+\.json$/

const AGENT_INSTRUCTION_PATTERNS: RegExp[] = [/^\.claude\//, /^\.agents\//, /(^|\/)(CLAUDE|AGENTS)\.md$/]

const PIECE_PATTERN = /^packages\/pieces\/(community|core|custom)\/([^/]+)\//

const LOCKFILE_PATTERN = /(^|\/)(bun\.lock|package-lock\.json)$/

const SKIPPED_TEST = /\bx(it|describe|test)\(|\.(skip|only|todo|skipIf|runIf)\b/

const WORKFLOW_FILE = /^\.github\/workflows\//

const WORKFLOW_PRIVILEGE = /^\+(?!\s*#).*(pull_request_target|workflow_run|:\s*write\b)/

const PIECE_AUTH = /\bauth\b|PieceAuth/i

const VERSION_LINE = /^[+-]\s*"version":\s*"[^"]*",?\s*$/

const FILE_LIST_CAP = 3000

const UNDO_HEADING = '### If this goes wrong'

const APPROVAL_MARKER = '<!-- pr-tier-auto-approve -->'

function matchesAny({ path, patterns }: { path: string, patterns: RegExp[] }): boolean {
    return patterns.some((pattern) => pattern.test(path))
}

function riskZoneOf({ path }: { path: string }): string | undefined {
    if (matchesAny({ path, patterns: ZONE_EXCEPTIONS })) {
        return undefined
    }
    if (matchesAny({ path, patterns: DATABASE_PATTERNS })) {
        return 'database and stored flows'
    }
    return RISK_ZONES.find(({ prefixes }) => prefixes.some((prefix) => path.startsWith(prefix)))?.zone
}

function isShippedSource({ path }: { path: string }): boolean {
    return path.includes('/src/')
}

function isTest({ path }: { path: string }): boolean {
    return matchesAny({ path, patterns: TEST_PATTERNS }) && (!isShippedSource({ path }) || TEST_SUFFIX.test(path))
}

function isDoc({ path }: { path: string }): boolean {
    return matchesAny({ path, patterns: DOC_PATTERNS }) && (!isShippedSource({ path }) || TRANSLATION_FILE.test(path))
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

function medium({ text }: { text: string }): Reason {
    return { tier: 'tier-medium', text }
}

function testFileReason({ file }: { file: PrFile }): Reason | undefined {
    if (file.status === 'removed') {
        return medium({ text: `${file.filename}: deletes a test file` })
    }
    if (file.patch === undefined) {
        return medium({ text: `${file.filename}: test diff too large to check for skipped tests` })
    }
    if (changedLines({ patch: file.patch }).some((line) => line.startsWith('+') && SKIPPED_TEST.test(line))) {
        return medium({ text: `${file.filename}: skips or narrows tests` })
    }
    return undefined
}

function pieceFileReason({ file }: { file: PrFile }): Reason | undefined {
    const path = file.filename
    const isPackageJson = path.endsWith('/package.json')
    const touchesAuthInIndex = path.endsWith('/src/index.ts') && (file.patch === undefined || changedLines({ patch: file.patch }).some((line) => PIECE_AUTH.test(line)))
    if (file.status === 'removed') {
        return medium({ text: `${path}: removes existing piece code` })
    }
    if (/\/triggers?\//.test(path) && path.startsWith('packages/pieces/core/')) {
        return { tier: 'tier-high', text: `${path}: changes a core piece trigger most flows can use` }
    }
    if (/\/triggers?\//.test(path)) {
        return medium({ text: `${path}: changes a trigger (check for lost, duplicate or silently stopped events)` })
    }
    if (/\/auth\/|(^|\/)auth[^/]*\.ts$/.test(path) || touchesAuthInIndex) {
        return medium({ text: `${path}: changes piece auth` })
    }
    if (path.startsWith('packages/pieces/core/') && !isPackageJson) {
        return medium({ text: `${path}: changes a core piece many flows use` })
    }
    if (isPackageJson && file.status === 'added') {
        return medium({ text: `${path}: adds a new piece` })
    }
    if (isPackageJson && !isVersionOnlyPatch({ patch: file.patch })) {
        return medium({ text: `${path}: piece dependencies changed` })
    }
    return undefined
}

function fileReason({ file }: { file: PrFile }): Reason | undefined {
    const path = file.filename
    const zone = riskZoneOf({ path })
    const previousZone = file.previous_filename === undefined ? undefined : riskZoneOf({ path: file.previous_filename })
    if (previousZone !== undefined && previousZone !== zone) {
        return { tier: 'tier-high', text: `${path}: moved out of ${previousZone}` }
    }
    if (isTest({ path })) {
        return testFileReason({ file })
    }
    if (matchesAny({ path, patterns: AGENT_INSTRUCTION_PATTERNS })) {
        return medium({ text: `${path}: instructions AI agents follow` })
    }
    if (isDoc({ path })) {
        return undefined
    }
    const touchesWorkflowPrivilege = WORKFLOW_FILE.test(path) && (file.patch === undefined || changedLines({ patch: file.patch }).some((line) => WORKFLOW_PRIVILEGE.test(line)))
    if (touchesWorkflowPrivilege) {
        return { tier: 'tier-high', text: `${path}: changes workflow triggers, secrets or permissions` }
    }
    if (path.endsWith('package.json') && isVersionOnlyPatch({ patch: file.patch })) {
        return undefined
    }
    if (zone !== undefined) {
        return { tier: 'tier-high', text: `${path}: ${zone}` }
    }
    if (LOCKFILE_PATTERN.test(path)) {
        return isVersionOnlyPatch({ patch: file.patch }) ? undefined : medium({ text: `${path}: dependency lockfile changed` })
    }
    if (PIECE_PATTERN.test(path)) {
        return pieceFileReason({ file })
    }
    if (APP_CODE_PREFIXES.some((prefix) => path.startsWith(prefix))) {
        return medium({ text: `${path}: app code outside the risk zones` })
    }
    return medium({ text: `${path}: outside the known areas` })
}

function classify({ files }: { files: PrFile[] }): TierResult {
    if (files.length >= FILE_LIST_CAP) {
        return { tier: 'tier-high', reasons: [`${files.length} files, more than the file list can show`] }
    }
    const reasons = files.map((file) => fileReason({ file })).filter((reason) => reason !== undefined)
    const textsFor = ({ tier }: { tier: Tier }): string[] => reasons.filter((reason) => reason.tier === tier).map((reason) => reason.text)
    const codeFiles = files.filter((file) => !isTest({ path: file.filename }) && !isDoc({ path: file.filename }))
    const pieces = [...new Set(codeFiles.map((file) => PIECE_PATTERN.exec(file.filename)?.[2]).filter((piece) => piece !== undefined))].sort()
    const high = textsFor({ tier: 'tier-high' })
    const mediums = [...textsFor({ tier: 'tier-medium' }), ...(pieces.length > 1 ? [`changes ${pieces.length} pieces (${pieces.join(', ')})`] : [])]
    if (high.length > 0) {
        return { tier: 'tier-high', reasons: high }
    }
    if (mediums.length > 0) {
        return { tier: 'tier-medium', reasons: mediums }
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

function writeSummary({ summary }: { summary: string }): void {
    console.log(summary)
    if (process.env.GITHUB_STEP_SUMMARY) {
        appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`)
    }
}

async function request({ token, path, method = 'GET', body }: RequestInput): Promise<Response> {
    return fetch(`https://api.github.com${path}`, {
        method,
        headers: {
            ...(token === '' ? {} : { 'Authorization': `Bearer ${token}` }),
            'Accept': 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
    })
}

async function github<T>(input: RequestInput): Promise<T> {
    const response = await request(input)
    if (!response.ok) {
        throw new Error(`${input.method ?? 'GET'} ${input.path} failed: ${response.status} ${await response.text()}`)
    }
    const data: T = await response.json()
    return data
}

async function send(input: RequestInput): Promise<void> {
    const response = await request(input)
    if (!response.ok && response.status !== 404) {
        throw new Error(`${input.method ?? 'GET'} ${input.path} failed: ${response.status} ${await response.text()}`)
    }
}

async function paginate<Page, Item>({ token, path, items }: { token: string, path: string, items: (page: Page) => Item[] }): Promise<Item[]> {
    const all: Item[] = []
    for (let page = 1; page <= 30; page++) {
        const batch = items(await github<Page>({ token, path: `${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}` }))
        all.push(...batch)
        if (batch.length < 100) {
            break
        }
    }
    return all
}

async function listFiles({ token, repo, prNumber }: { token: string, repo: string, prNumber: number }): Promise<PrFile[]> {
    return paginate<PrFile[], PrFile>({ token, path: `/repos/${repo}/pulls/${prNumber}/files`, items: (page) => page })
}

async function applyLabel({ token, repo, prNumber, tier, current }: { token: string, repo: string, prNumber: number, tier: Tier, current: string[] }): Promise<void> {
    for (const label of TIER_LABELS.filter((label) => label !== tier && current.includes(label))) {
        await send({ token, path: `/repos/${repo}/issues/${prNumber}/labels/${label}`, method: 'DELETE' })
    }
    if (!current.includes(tier)) {
        await send({ token, path: `/repos/${repo}/issues/${prNumber}/labels`, method: 'POST', body: { labels: [tier] } })
    }
}

async function dismissStaleAutoApprovals({ token, repo, prNumber, headSha }: { token: string, repo: string, prNumber: number, headSha: string }): Promise<void> {
    const reviews = await github<{ id: number, state: string, body: string | null, commit_id: string }[]>({ token, path: `/repos/${repo}/pulls/${prNumber}/reviews?per_page=100` })
    const stale = reviews.filter((review) => review.state === 'APPROVED' && review.body?.includes(APPROVAL_MARKER) && review.commit_id !== headSha)
    for (const review of stale) {
        await send({
            token,
            path: `/repos/${repo}/pulls/${prNumber}/reviews/${review.id}/dismissals`,
            method: 'PUT',
            body: { message: 'New commits since the auto-approval, so it needs a fresh review.', event: 'DISMISS' },
        })
    }
}

async function main(): Promise<void> {
    const token = process.env.GITHUB_TOKEN ?? ''
    const repo = process.env.GITHUB_REPOSITORY ?? 'activepieces/activepieces'
    const prNumber = Number(process.env.PR_NUMBER)
    const current: string[] = JSON.parse(process.env.PR_LABELS ?? '[]')

    const files = await listFiles({ token, repo, prNumber })
    const result = classify({ files })
    const tier = finalTier({ computed: result.tier, labels: current })
    const undoMissing = tier === 'tier-high' && !hasUndoPlan({ body: process.env.PR_BODY ?? '' })
    writeSummary({ summary: renderSummary({ result, tier, undoMissing }) })
    await dismissStaleAutoApprovals({ token, repo, prNumber, headSha: process.env.PR_HEAD_SHA ?? '' })
    await applyLabel({ token, repo, prNumber, tier, current })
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

type Tier = typeof TIER_LABELS[number]

type Reason = { tier: Tier, text: string }

type RequestInput = { token: string, path: string, method?: string, body?: unknown }

type PrFile = {
    filename: string
    previous_filename?: string
    status: 'added' | 'removed' | 'modified' | 'renamed' | 'copied' | 'changed' | 'unchanged'
    patch?: string
}

type TierResult = {
    tier: Tier
    reasons: string[]
}

export type { PrFile, Tier, TierResult }
export const prTier = { classify, finalTier, hasUndoPlan, isVersionOnlyPatch, listFiles, paginate, github, send, writeSummary, RISK_ZONES, APPROVAL_MARKER }
