import { PrFile, prTier } from './pr-tier'

const HOLD_MINUTES = 15
const GREPTILE_LOGIN = 'greptile-apps[bot]'
const PASSING = new Set(['success', 'skipped', 'neutral'])
const AUTO_APPROVABLE_PATTERNS: RegExp[] = [/^docs\//, /^packages\/web\/public\/locales\//]

function isBot({ login }: { login: string }): boolean {
    return login.endsWith('[bot]')
}

function isCandidate({ pr, repo }: { pr: PullRequest, repo: string }): boolean {
    return !pr.draft && pr.head.repo?.full_name === repo && pr.labels.some((label) => label.name === 'tier-low')
}

function filesVerdict({ files }: { files: PrFile[] }): Verdict {
    const other = files.filter((file) => !AUTO_APPROVABLE_PATTERNS.some((pattern) => pattern.test(file.filename)))
    if (files.length === 0 || other.length > 0) {
        return { ok: false, reason: `only docs and translations can be auto-approved${other.length > 0 ? `: ${other[0].filename}` : ''}` }
    }
    return { ok: true, reason: 'docs and translations only' }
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

function holdVerdict({ checkRuns, now }: { checkRuns: CheckRun[], now: Date }): Verdict {
    const started = checkRuns.map((run) => Date.parse(run.started_at ?? '')).filter((time) => Number.isFinite(time))
    if (started.length === 0) {
        return { ok: false, reason: 'cannot tell when the head commit was pushed' }
    }
    const waited = (now.getTime() - Math.min(...started)) / 60000
    if (waited < HOLD_MINUTES) {
        return { ok: false, reason: `on hold, ${Math.ceil(HOLD_MINUTES - waited)} min left` }
    }
    return { ok: true, reason: `waited ${Math.floor(waited)} min with no human review` }
}

function evaluate({ pr, files, reviews, checkRuns, statuses, comments, now }: EvaluateInput): Verdict {
    if (reviews.some((review) => review.body?.includes(prTier.APPROVAL_MARKER) && review.commit_id === pr.head.sha)) {
        return { ok: false, reason: 'already auto-approved at this commit' }
    }
    if (reviews.some((review) => !isBot({ login: review.user.login }))) {
        return { ok: false, reason: 'a person already reviewed it' }
    }
    const verdicts = [
        filesVerdict({ files }),
        checksVerdict({ checkRuns, statuses }),
        greptileVerdict({ comments, headSha: pr.head.sha }),
        holdVerdict({ checkRuns, now }),
    ]
    return verdicts.find((verdict) => !verdict.ok) ?? { ok: true, reason: 'docs or translations only, checks green, Greptile 5/5, no human review after the hold' }
}

async function main(): Promise<void> {
    const token = process.env.GITHUB_TOKEN ?? ''
    const repo = process.env.GITHUB_REPOSITORY ?? 'activepieces/activepieces'
    const dryRun = process.env.DRY_RUN !== 'false'
    const { github, paginate } = prTier

    const open = await github<PullRequest[]>({ token, path: `/repos/${repo}/pulls?state=open&base=main&per_page=100` })
    const candidates = open.filter((pr) => isCandidate({ pr, repo }))
    const lines = [`## Auto-approve${dryRun ? ' (dry run)' : ''}`, '', ...(candidates.length === 0 ? ['No open tier-low PRs.'] : [])]

    for (const pr of candidates) {
        const sha = pr.head.sha
        const [files, reviews, checkRuns, statuses, comments] = await Promise.all([
            prTier.listFiles({ token, repo, prNumber: pr.number }),
            github<Review[]>({ token, path: `/repos/${repo}/pulls/${pr.number}/reviews?per_page=100` }),
            paginate<{ check_runs: CheckRun[] }, CheckRun>({ token, path: `/repos/${repo}/commits/${sha}/check-runs`, items: (page) => page.check_runs }),
            github<CommitStatus[]>({ token, path: `/repos/${repo}/commits/${sha}/statuses?per_page=100` }),
            github<IssueComment[]>({ token, path: `/repos/${repo}/issues/${pr.number}/comments?per_page=100` }),
        ])
        const verdict = evaluate({ pr, files, reviews, checkRuns, statuses, comments, now: new Date() })
        lines.push(`- #${pr.number} ${verdict.ok ? '✅ approve' : '⏸ skip'}: ${verdict.reason}`)
        if (!verdict.ok || dryRun) {
            continue
        }
        const latest = await github<PullRequest>({ token, path: `/repos/${repo}/pulls/${pr.number}` })
        if (latest.head.sha !== sha) {
            lines.push(`  - #${pr.number} got a new push while checking, skipped`)
            continue
        }
        await prTier.send({
            token,
            path: `/repos/${repo}/pulls/${pr.number}/reviews`,
            method: 'POST',
            body: {
                commit_id: sha,
                event: 'APPROVE',
                body: `${prTier.APPROVAL_MARKER}\nAuto-approved: docs or translations only, all checks passed, Greptile gave it 5/5 on this commit, and nobody reviewed it within ${HOLD_MINUTES} minutes.`,
            },
        })
    }

    prTier.writeSummary({ summary: lines.join('\n') })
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
}

export const prTierAutoApprove = { evaluate, isCandidate }
