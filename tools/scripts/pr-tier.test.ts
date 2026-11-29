import { describe, expect, it } from 'bun:test'
import { PrFile, prTier } from './pr-tier'
import { prTierAutoApprove } from './pr-tier-auto-approve'

const file = (filename: string, overrides: Partial<PrFile> = {}): PrFile => ({
    filename,
    status: 'modified',
    additions: 10,
    deletions: 2,
    ...overrides,
})

const tierOf = (files: PrFile[]): string => prTier.classify({ files }).tier

describe('classify', () => {
    it('puts migrations in tier-high', () => {
        expect(tierOf([file('packages/server/api/src/app/database/migration/postgres/1764000000000-AddThing.ts', { status: 'added' })])).toBe('tier-high')
        expect(tierOf([file('packages/server/api/src/app/ee/database/migrations/postgres/1764-x.ts', { status: 'added' })])).toBe('tier-high')
        expect(tierOf([file('packages/server/api/src/app/flows/flow-version/migrations/migrate-v20.ts', { status: 'added' })])).toBe('tier-high')
    })

    it('puts entity changes in tier-high', () => {
        expect(tierOf([file('packages/server/api/src/app/flows/flow/flow.entity.ts')])).toBe('tier-high')
    })

    it('puts edits to existing core code in tier-high', () => {
        expect(tierOf([file('packages/server/engine/src/lib/handler/flow-executor.ts')])).toBe('tier-high')
        expect(tierOf([file('packages/web/src/app/builder/index.tsx', { status: 'removed', additions: 0, deletions: 40 })])).toBe('tier-high')
        expect(tierOf([file('.github/workflows/ci.yml')])).toBe('tier-high')
    })

    it('puts new core files and tiny additive edits in tier-medium', () => {
        expect(tierOf([
            file('packages/server/api/src/app/new-thing/new-thing.module.ts', { status: 'added', additions: 120, deletions: 0 }),
            file('packages/server/api/src/app/app.ts', { additions: 2, deletions: 0 }),
        ])).toBe('tier-medium')
    })

    it('does not treat a larger edit as additive', () => {
        expect(tierOf([file('packages/server/api/src/app/app.ts', { additions: 6, deletions: 0 })])).toBe('tier-high')
        expect(tierOf([file('packages/server/api/src/app/app.ts', { additions: 1, deletions: 1 })])).toBe('tier-high')
    })

    it('puts docs, tests and translations in tier-low', () => {
        expect(tierOf([
            file('docs/install/overview.mdx'),
            file('README.md'),
            file('packages/server/api/test/integration/flows.test.ts', { additions: 300 }),
            file('packages/web/public/locales/fr/translation.json', { additions: 900 }),
        ])).toBe('tier-low')
    })

    it('puts a small single-piece fix with a version bump in tier-low', () => {
        expect(tierOf([
            file('packages/pieces/community/slack/src/lib/actions/send-message.ts', { additions: 12, deletions: 4 }),
            file('packages/pieces/community/slack/package.json', {
                additions: 1,
                deletions: 1,
                patch: '@@ -1,4 +1,4 @@\n {\n   "name": "@activepieces/piece-slack",\n-  "version": "0.9.1",\n+  "version": "0.9.2",',
            }),
        ])).toBe('tier-low')
    })

    it('moves piece dependency changes, several pieces, removals or big piece diffs to tier-medium', () => {
        expect(tierOf([file('packages/pieces/community/slack/package.json', { patch: '-    "axios": "1.6.0"\n+    "axios": "1.7.0"' })])).toBe('tier-medium')
        expect(tierOf([file('packages/pieces/community/slack/src/a.ts'), file('packages/pieces/community/gmail/src/a.ts')])).toBe('tier-medium')
        expect(tierOf([file('packages/pieces/community/slack/src/a.ts', { status: 'removed' })])).toBe('tier-medium')
        expect(tierOf([file('packages/pieces/community/slack/src/a.ts', { additions: 250 })])).toBe('tier-medium')
    })

    it('keeps the pieces framework out of the low bucket', () => {
        expect(tierOf([file('packages/pieces/framework/src/lib/property/index.ts')])).toBe('tier-high')
    })

    it('ignores a lockfile change that only mirrors a piece version bump', () => {
        expect(tierOf([file('bun.lock', { patch: '@@ -1,3 +1,3 @@\n     "packages/pieces/community/slack": {\n-      "version": "0.9.0",\n+      "version": "0.10.0",' })])).toBe('tier-low')
    })

    it('treats lockfile changes and unknown areas as tier-medium', () => {
        expect(tierOf([file('bun.lock')])).toBe('tier-medium')
        expect(tierOf([file('tools/scripts/something.ts')])).toBe('tier-medium')
    })

    it('lets the highest tier win', () => {
        expect(tierOf([file('docs/a.md'), file('packages/server/api/src/app/database/migration/x.ts', { status: 'added' })])).toBe('tier-high')
    })
})

describe('isVersionOnlyPatch', () => {
    it('rejects missing patches', () => {
        expect(prTier.isVersionOnlyPatch({ patch: undefined })).toBe(false)
    })
})

const SHA = 'a'.repeat(40)
const greptile = (score: number, sha = SHA) => ({
    user: { login: 'greptile-apps[bot]' },
    body: `<!-- greptile_summary -->\n<!-- greptile_confidence_score:${score} -->\nLast reviewed commit: ["fix"](https://github.com/activepieces/activepieces/commit/${sha}) · Reviewed by Greptile`,
})
const run = (overrides = {}) => ({ name: 'build', status: 'completed', conclusion: 'success', started_at: '2026-11-29T10:00:00Z', ...overrides })
const pr = { number: 1, draft: false, labels: [{ name: 'tier-low' }], head: { sha: SHA, repo: { full_name: 'activepieces/activepieces' } } }
const base = {
    pr,
    files: [file('docs/a.md')],
    reviews: [{ user: { login: 'greptile-apps[bot]' }, body: '', commit_id: SHA, state: 'COMMENTED' }],
    checkRuns: [run()],
    statuses: [],
    comments: [greptile(5)],
    now: new Date('2026-11-29T10:20:00Z'),
    repo: 'activepieces/activepieces',
}

describe('auto-approve evaluate', () => {
    it('approves a ready tier-low PR', () => {
        expect(prTierAutoApprove.evaluate(base).ok).toBe(true)
    })

    it('waits for the 15 minute hold', () => {
        const verdict = prTierAutoApprove.evaluate({ ...base, now: new Date('2026-11-29T10:10:00Z') })
        expect(verdict.ok).toBe(false)
        expect(verdict.reason).toContain('on hold')
    })

    it('skips when a person reviewed it', () => {
        expect(prTierAutoApprove.evaluate({ ...base, reviews: [{ user: { login: 'hazemadelkhalel' }, body: '', commit_id: SHA, state: 'COMMENTED' }] }).ok).toBe(false)
    })

    it('skips when a check is red or still running', () => {
        expect(prTierAutoApprove.evaluate({ ...base, checkRuns: [run(), run({ name: 'e2e', conclusion: 'failure' })] }).ok).toBe(false)
        expect(prTierAutoApprove.evaluate({ ...base, checkRuns: [run({ status: 'in_progress', conclusion: null })] }).ok).toBe(false)
        expect(prTierAutoApprove.evaluate({ ...base, statuses: [{ context: 'GitGuardian', state: 'failure' }] }).ok).toBe(false)
    })

    it('skips unless Greptile gave 5/5 on the head commit', () => {
        expect(prTierAutoApprove.evaluate({ ...base, comments: [greptile(4)] }).ok).toBe(false)
        expect(prTierAutoApprove.evaluate({ ...base, comments: [greptile(5, 'b'.repeat(40))] }).ok).toBe(false)
        expect(prTierAutoApprove.evaluate({ ...base, comments: [] }).ok).toBe(false)
    })

    it('does not trust a hand-added tier-low label', () => {
        const verdict = prTierAutoApprove.evaluate({ ...base, files: [file('packages/server/api/src/app/app.ts')] })
        expect(verdict.ok).toBe(false)
        expect(verdict.reason).toContain('tier-high')
    })

    it('skips drafts, forks and PRs it already approved', () => {
        expect(prTierAutoApprove.evaluate({ ...base, pr: { ...pr, draft: true } }).ok).toBe(false)
        expect(prTierAutoApprove.evaluate({ ...base, pr: { ...pr, head: { sha: SHA, repo: { full_name: 'someone/activepieces' } } } }).ok).toBe(false)
        expect(prTierAutoApprove.evaluate({ ...base, reviews: [{ user: { login: 'ap-release[bot]' }, body: prTierAutoApprove.APPROVAL_MARKER, commit_id: SHA, state: 'APPROVED' }] }).ok).toBe(false)
    })
})
