import { appendFileSync } from 'fs'
import { PrFile, prTier } from './pr-tier'

// Auto-approves tier-low PRs that nobody picked up. A PR is approved only when all of these hold:
//   - it is open, not a draft, from a branch in this repo, and labelled tier-low
//   - the tier, recomputed now from the file list, is still tier-low (a hand-added label isn't trusted)
//   - no human has reviewed it yet, and its head commit has waited at least HOLD_MINUTES
//   - every check run and commit status on the head commit passed
//   - Greptile reviewed the head commit and gave it 5/5
// tier-medium and tier-high are never auto-approved.

const HOLD_MINUTES = 15
const GREPTILE_LOGIN = 'greptile-apps[bot]'
const PASSING = new Set(['success', 'skipped', 'neutral'])
const APPROVAL_MARKER = '<!-- pr-tier-auto-approve -->'

function isBot({ login }: { login: string }): boolean {
    return login.endsWith('[bot]')
}

function checksVerdict({ checkRuns, statuses }: { checkRuns: CheckRun[], statuses: CommitStatus[] }): Verdict {
    if (checkRuns.length === 0) {
        return { ok: false, reason: 'no checks have run yet' }
    }
    const pending = checkRuns.filter((run) => run.status !== 'completed')
    if (pending.length > 0) {
        return { ok: false, reason: `checks still running: ${pending.map((run) => run.name).join(', ')}` }
    }
    const failed = checkRuns.filter((run) => !PASSING.has(run.conclusion ?? ''))
    if (failed.length > 0) {
        return { ok: false, reason: `checks not green: ${failed.map((run) => run.name).join(', ')}` }
    }
    // The statuses API lists newest first; only the latest status per context counts.
    const latest = new Map<string, CommitStatus>()
    for (const status of statuses) {
        if (!latest.has(status.context)) {
            latest.set(status.context, status)
        }
    }
    const badStatuses = [...latest.values()].filter((status) => status.state !== 'success')
    if (badStatuses.length > 0) {
        return { ok: false, reason: `statuses not green: ${badStatuses.map((status) => status.context).join(', ')}` }
    }
    return { ok: true, reason: 'all checks passed' }
}

function greptileVerdict({ comments, headSha }: { comments: IssueComment[], headSha: string }): Verdict {
    const summary = [...comments].reverse().find((comment) => comment.user.login === GREPTILE_LOGIN && comment.body.includes('greptile_summary'))
    if (summary === undefined) {
        return { ok: false, reason: 'no Greptile review yet' }
    }
    const score = /greptile_confidence_score:(\d)/.exec(summary.body)?.[1]
    if (score !== '5') {
        return { ok: false, reason: `Greptile confidence is ${score ?? 'unknown'}/5, needs 5/5` }
    }
    const reviewed = /Last reviewed commit:.*?\/commit\/([0-9a-f]{40})/s.exec(summary.body)?.[1]
    if (reviewed !== headSha) {
        return { ok: false, reason: 'Greptile has not reviewed the latest commit' }
    }
    return { ok: true, reason: 'Greptile 5/5 on the latest commit' }
}

function holdVerdict({ checkRuns, now, holdMinutes = HOLD_MINUTES }: { checkRuns: CheckRun[], now: Date, holdMinutes?: number }): Verdict {
    // The earliest check on the head commit starts right after the push, so it stands in for push time.
    const started = checkRuns.map((run) => Date.parse(run.started_at ?? '')).filter((time) => Number.isFinite(time))
    if (started.length === 0) {
        return { ok: false, reason: 'cannot tell when the head commit was pushed' }
    }
    const waited = (now.getTime() - Math.min(...started)) / 60000
    if (waited < holdMinutes) {
        return { ok: false, reason: `on hold, ${Math.ceil(holdMinutes - waited)} min left` }
    }
    return { ok: true, reason: `waited ${Math.floor(waited)} min with no human review` }
}

function evaluate({ pr, files, reviews, checkRuns, statuses, comments, now, repo }: EvaluateInput): Verdict {
    if (pr.draft) {
        return { ok: false, reason: 'draft' }
    }
    if (pr.head.repo?.full_name !== repo) {
        return { ok: false, reason: 'PR comes from a fork' }
    }
    const tier = prTier.classify({ files }).tier
    if (tier !== 'tier-low') {
        return { ok: false, reason: `recomputed tier is ${tier}` }
    }
    if (reviews.some((review) => review.body?.includes(APPROVAL_MARKER) && review.commit_id === pr.head.sha)) {
        return { ok: false, reason: 'already auto-approved at this commit' }
    }
    if (reviews.some((review) => !isBot({ login: review.user.login }))) {
        return { ok: false, reason: 'a person already reviewed it' }
    }
    for (const verdict of [
        checksVerdict({ checkRuns, statuses }),
        greptileVerdict({ comments, headSha: pr.head.sha }),
        holdVerdict({ checkRuns, now }),
    ]) {
        if (!verdict.ok) {
            return verdict
        }
    }
    return { ok: true, reason: 'tier-low, checks green, Greptile 5/5, no human review after the hold' }
}

async function listCheckRuns({ token, repo, sha }: { token: string, repo: string, sha: string }): Promise<CheckRun[]> {
    const runs: CheckRun[] = []
    for (let page = 1; page <= 10; page++) {
        const batch = await prTier.github<{ check_runs: CheckRun[] }>({ token, path: `/repos/${repo}/commits/${sha}/check-runs?per_page=100&page=${page}` })
        runs.push(...batch.check_runs)
        if (batch.check_runs.length < 100) {
            break
        }
    }
    return runs
}

async function main(): Promise<void> {
    const token = process.env.GITHUB_TOKEN ?? ''
    const repo = process.env.GITHUB_REPOSITORY ?? 'activepieces/activepieces'
    const dryRun = process.env.DRY_RUN === 'true'
    const github = prTier.github

    const open = await github<PullRequest[]>({ token, path: `/repos/${repo}/pulls?state=open&base=main&per_page=100` })
    const candidates = open.filter((pr) => pr.labels.some((label) => label.name === 'tier-low'))
    const lines = ['## Tier-low auto-approve', '']
    if (candidates.length === 0) {
        lines.push('No open tier-low PRs.')
    }

    for (const pr of candidates) {
        const sha = pr.head.sha
        const [files, reviews, checkRuns, statuses, comments] = await Promise.all([
            prTier.listFiles({ token, repo, prNumber: pr.number }),
            github<Review[]>({ token, path: `/repos/${repo}/pulls/${pr.number}/reviews?per_page=100` }),
            listCheckRuns({ token, repo, sha }),
            github<CommitStatus[]>({ token, path: `/repos/${repo}/commits/${sha}/statuses?per_page=100` }),
            github<IssueComment[]>({ token, path: `/repos/${repo}/issues/${pr.number}/comments?per_page=100` }),
        ])
        const verdict = evaluate({ pr, files, reviews, checkRuns, statuses, comments, now: new Date(), repo })
        lines.push(`- #${pr.number} ${verdict.ok ? '✅ approve' : '⏸ skip'}: ${verdict.reason}`)
        if (verdict.ok && !dryRun) {
            await github({
                token,
                path: `/repos/${repo}/pulls/${pr.number}/reviews`,
                method: 'POST',
                body: {
                    commit_id: sha,
                    event: 'APPROVE',
                    body: `${APPROVAL_MARKER}\nAuto-approved as **tier-low**: all checks passed, Greptile gave it 5/5 on this commit, and nobody reviewed it within ${HOLD_MINUTES} minutes.`,
                },
            })
        }
    }

    const summary = lines.join('\n')
    console.log(summary)
    if (process.env.GITHUB_STEP_SUMMARY) {
        appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`)
    }
}

if (import.meta.main) {
    main().catch((error) => {
        console.error(error)
        process.exitCode = 1
    })
}

type Verdict = { ok: boolean, reason: string }

type PullRequest = {
    number: number
    draft: boolean
    labels: { name: string }[]
    head: { sha: string, repo: { full_name: string } | null }
}

type Review = { user: { login: string }, body: string | null, commit_id: string, state: string }

type CheckRun = { name: string, status: string, conclusion: string | null, started_at: string | null }

type CommitStatus = { context: string, state: string }

type IssueComment = { user: { login: string }, body: string }

type EvaluateInput = {
    pr: PullRequest
    files: PrFile[]
    reviews: Review[]
    checkRuns: CheckRun[]
    statuses: CommitStatus[]
    comments: IssueComment[]
    now: Date
    repo: string
}

export const prTierAutoApprove = { evaluate, checksVerdict, greptileVerdict, holdVerdict, APPROVAL_MARKER }
