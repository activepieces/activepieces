import { readFileSync } from 'fs'
import { describe, expect, it } from 'bun:test'
import { PrFile, prTier } from './pr-tier'
import { prTierAutoApprove } from './pr-tier-auto-approve'

const file = (filename: string, overrides: Partial<PrFile> = {}): PrFile => ({
    filename,
    status: 'modified',
    patch: '+const value = 1',
    ...overrides,
})

const tierOf = (files: PrFile[]): string => prTier.classify({ files }).tier

const versionBump = (piece: string) => file(`packages/pieces/community/${piece}/package.json`, {
    patch: `@@ -1,4 +1,4 @@\n {\n   "name": "@activepieces/piece-${piece}",\n-  "version": "0.9.1",\n+  "version": "0.9.2",`,
})

describe('classify', () => {
    it('puts every risk zone in tier-high, new files included', () => {
        expect(tierOf([file('packages/server/api/src/app/database/migration/postgres/1764000000000-AddThing.ts', { status: 'added' })])).toBe('tier-high')
        expect(tierOf([file('packages/server/api/src/app/flows/flow-version/migrations/migrate-v20.ts', { status: 'added' })])).toBe('tier-high')
        expect(tierOf([file('packages/server/api/src/app/flows/flow/flow.entity.ts')])).toBe('tier-high')
        expect(tierOf([file('packages/server/api/src/app/flows/flow/flow.service.ts')])).toBe('tier-high')
        expect(tierOf([file('packages/server/api/src/app/pieces/metadata/piece-metadata-service.ts')])).toBe('tier-high')
        expect(tierOf([file('packages/server/engine/src/lib/handler/flow-executor.ts')])).toBe('tier-high')
        expect(tierOf([file('packages/server/api/src/app/workers/job-queue/new-broker.ts', { status: 'added' })])).toBe('tier-high')
        expect(tierOf([file('packages/server/api/src/app/ee/appsumo/appsumo.service.ts')])).toBe('tier-high')
        expect(tierOf([file('packages/web/src/features/connections/utils/oauth2-utils.ts')])).toBe('tier-high')
        expect(tierOf([file('packages/pieces/common/src/lib/http/axios-client.ts')])).toBe('tier-high')
        expect(tierOf([file('packages/pieces/core/http/src/lib/actions/send-http-request.ts')])).toBe('tier-high')
        expect(tierOf([file('.github/workflows/ci.yml')])).toBe('tier-high')
        expect(tierOf([file('tools/i18n/crowdin-rename.ts')])).toBe('tier-high')
    })

    it('leaves e2e workflow edits out of the CI zone', () => {
        expect(tierOf([file('.github/workflows/e2e-matrix.yml')])).toBe('tier-medium')
    })

    it('treats a move out of a risk zone as tier-high', () => {
        expect(tierOf([file('docs/moved.ts', { status: 'renamed', previous_filename: 'packages/server/api/src/app/authentication/authn.ts' })])).toBe('tier-high')
        expect(tierOf([file('packages/server/api/src/app/tables/x.ts', { status: 'renamed', previous_filename: 'packages/server/engine/src/x.ts' })])).toBe('tier-high')
    })

    it('does not treat shipped source as docs or tests', () => {
        expect(tierOf([file('packages/server/api/src/assets/prompts/chat-system-prompt.md')])).toBe('tier-medium')
        expect(tierOf([file('packages/server/engine/src/lib/README.md')])).toBe('tier-high')
        expect(tierOf([file('packages/server/api/src/app/authentication/test/helper.ts', { status: 'added' })])).toBe('tier-high')
    })

    it('fails closed when the file list is truncated', () => {
        expect(tierOf(Array.from({ length: 3000 }, (_, index) => file(`docs/page-${index}.md`)))).toBe('tier-high')
    })

    it('puts other app code in tier-medium', () => {
        expect(tierOf([file('packages/web/src/app/builder/index.tsx', { status: 'removed' })])).toBe('tier-medium')
        expect(tierOf([file('packages/server/api/src/app/tables/table.service.ts')])).toBe('tier-medium')
    })

    it('puts docs, brain, translations and added or changed tests in tier-low', () => {
        expect(tierOf([
            file('docs/install/overview.mdx'),
            file('brain/knowledge/engineering/pr-tiers.md'),
            file('packages/server/api/test/integration/flows.test.ts'),
            file('packages/server/engine/test/handler/flow-executor.test.ts'),
            file('packages/web/public/locales/fr/translation.json'),
            file('packages/pieces/community/slack/src/i18n/fr.json'),
            file('packages/pieces/community/gmail/src/i18n/fr.json'),
        ])).toBe('tier-low')
    })

    it('puts deleted, skipped or unreadable test changes in tier-medium', () => {
        expect(tierOf([file('packages/server/worker/test/lib/agent-eval/eval-gate-triggers.test.ts', { status: 'removed' })])).toBe('tier-medium')
        expect(tierOf([file('packages/server/api/test/a.test.ts', { patch: "+    it.skip('works', () => {" })])).toBe('tier-medium')
        expect(tierOf([file('packages/server/api/test/a.test.ts', { patch: "+    describe.only('x', () => {" })])).toBe('tier-medium')
        expect(tierOf([file('packages/server/api/test/a.test.ts', { patch: "+    xit('works', () => {" })])).toBe('tier-medium')
        expect(tierOf([file('packages/server/api/test/a.test.ts', { patch: "+    it.todo('works')" })])).toBe('tier-medium')
        expect(tierOf([file('packages/server/api/test/a.test.ts', { patch: undefined })])).toBe('tier-medium')
    })

    it('puts instructions AI agents follow in tier-medium', () => {
        expect(tierOf([file('.claude/rules/safe-http.md')])).toBe('tier-medium')
        expect(tierOf([file('.agents/skills/piece-builder/SKILL.md')])).toBe('tier-medium')
        expect(tierOf([file('packages/core/execution/CLAUDE.md')])).toBe('tier-medium')
        expect(tierOf([file('docs/CLAUDE.md')])).toBe('tier-medium')
    })

    it('puts an action fix in one community piece with a version bump in tier-low', () => {
        expect(tierOf([file('packages/pieces/community/slack/src/lib/actions/send-message.ts'), versionBump('slack')])).toBe('tier-low')
        expect(tierOf([file('packages/pieces/community/slack/src/index.ts', { patch: '+    sendMessage,' })])).toBe('tier-low')
        expect(tierOf([file('packages/pieces/community/slack/src/index.ts', { patch: "+  authors: ['someone']," })])).toBe('tier-low')
    })

    it('puts piece triggers, auth, dependencies, new pieces, removals and several pieces in tier-medium', () => {
        expect(tierOf([file('packages/pieces/community/rabbitmq/src/lib/triggers/message-received.ts')])).toBe('tier-medium')
        expect(tierOf([file('packages/pieces/community/slack/src/lib/auth.ts')])).toBe('tier-medium')
        expect(tierOf([file('packages/pieces/community/slack/src/index.ts', { patch: '+  auth: PieceAuth.OAuth2({' })])).toBe('tier-medium')
        expect(tierOf([file('packages/pieces/community/slack/package.json', { patch: '-    "axios": "1.6.0"\n+    "axios": "1.7.0"' })])).toBe('tier-medium')
        expect(tierOf([file('packages/pieces/community/salla/package.json', { status: 'added' })])).toBe('tier-medium')
        expect(tierOf([file('packages/pieces/community/slack/src/a.ts', { status: 'removed' })])).toBe('tier-medium')
        expect(tierOf([file('packages/pieces/community/slack/src/a.ts'), file('packages/pieces/community/gmail/src/a.ts')])).toBe('tier-medium')
    })

    it('ignores a lockfile change that only mirrors a piece version bump', () => {
        expect(tierOf([file('bun.lock', { patch: '@@ -1,3 +1,3 @@\n     "packages/pieces/community/slack": {\n-      "version": "0.9.0",\n+      "version": "0.10.0",' })])).toBe('tier-low')
    })

    it('treats other lockfile changes and unknown areas as tier-medium', () => {
        expect(tierOf([file('bun.lock')])).toBe('tier-medium')
        expect(tierOf([file('scripts/something.ts')])).toBe('tier-medium')
    })

    it('lets the highest tier win', () => {
        expect(tierOf([file('docs/a.md'), file('packages/server/api/src/app/database/migration/x.ts', { status: 'added' })])).toBe('tier-high')
    })

    it('covers every path CODEOWNERS gives to the platform team', () => {
        const platformPaths = readFileSync(`${import.meta.dir}/../../.github/CODEOWNERS`, 'utf8')
            .split('\n')
            .filter((line) => line.includes('@activepieces/platform'))
            .map((line) => line.split(/\s+/)[0].replace(/^\//, ''))
        expect(platformPaths.length).toBeGreaterThan(0)
        for (const path of platformPaths) {
            expect(tierOf([file(`${path}some-file.ts`)])).toBe('tier-high')
        }
    })
})

describe('finalTier', () => {
    it('lets a person raise the tier but never lower it', () => {
        expect(prTier.finalTier({ computed: 'tier-low', labels: ['tier-high'] })).toBe('tier-high')
        expect(prTier.finalTier({ computed: 'tier-high', labels: ['tier-low'] })).toBe('tier-high')
        expect(prTier.finalTier({ computed: 'tier-medium', labels: ['bug'] })).toBe('tier-medium')
    })
})

describe('hasUndoPlan', () => {
    const template = '### If this goes wrong\n\n<!-- How do we undo it -->\n\n### Linear ticket\n\nFixes ENG-1'
    it('rejects a missing or untouched section', () => {
        expect(prTier.hasUndoPlan({ body: '## Description\nstuff' })).toBe(false)
        expect(prTier.hasUndoPlan({ body: template })).toBe(false)
    })
    it('accepts a filled section', () => {
        expect(prTier.hasUndoPlan({ body: template.replace('<!-- How do we undo it -->', 'Revert the PR; the migration is additive.') })).toBe(true)
        expect(prTier.hasUndoPlan({ body: '### If this goes wrong\nirreversible: only adds a nullable column' })).toBe(true)
    })
})

describe('isVersionOnlyPatch', () => {
    it('rejects missing patches', () => {
        expect(prTier.isVersionOnlyPatch({ patch: undefined })).toBe(false)
    })
})

const SHA = 'a'.repeat(40)
const REPO = 'activepieces/activepieces'
const greptile = (score: number, sha = SHA) => ({
    user: { login: 'greptile-apps[bot]' },
    body: `<!-- greptile_summary -->\n<!-- greptile_confidence_score:${score} -->\nLast reviewed commit: ["fix"](https://github.com/activepieces/activepieces/commit/${sha}) · Reviewed by Greptile`,
})
const run = (overrides = {}) => ({ name: 'build', status: 'completed', conclusion: 'success', started_at: '2026-11-29T10:00:00Z', ...overrides })
const pr = { number: 1, draft: false, labels: [{ name: 'tier-low' }], head: { sha: SHA, repo: { full_name: REPO } } }
const base = {
    pr,
    files: [file('docs/a.md'), file('packages/web/public/locales/fr/translation.json')],
    reviews: [{ user: { login: 'greptile-apps[bot]' }, body: '', commit_id: SHA, state: 'COMMENTED' }],
    checkRuns: [run()],
    statuses: [],
    comments: [greptile(5)],
    now: new Date('2026-11-29T10:20:00Z'),
}

describe('auto-approve', () => {
    it('approves a ready docs or translations PR', () => {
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

    it('only approves docs and web translations, never tests, brain, prompts or pieces', () => {
        for (const path of ['packages/server/api/test/a.test.ts', 'brain/knowledge/a.md', 'packages/server/api/src/assets/prompts/chat-system-prompt.md', 'packages/pieces/community/slack/src/lib/actions/send-message.ts', '.claude/rules/a.md']) {
            const verdict = prTierAutoApprove.evaluate({ ...base, files: [...base.files, file(path)] })
            expect(verdict.ok).toBe(false)
            expect(verdict.reason).toContain('only docs and translations')
        }
    })

    it('skips PRs it already approved at this commit', () => {
        expect(prTierAutoApprove.evaluate({ ...base, reviews: [{ user: { login: 'ap-release[bot]' }, body: prTier.APPROVAL_MARKER, commit_id: SHA, state: 'APPROVED' }] }).ok).toBe(false)
    })

    it('only considers open tier-low PRs from this repo', () => {
        expect(prTierAutoApprove.isCandidate({ pr, repo: REPO })).toBe(true)
        expect(prTierAutoApprove.isCandidate({ pr: { ...pr, draft: true }, repo: REPO })).toBe(false)
        expect(prTierAutoApprove.isCandidate({ pr: { ...pr, head: { sha: SHA, repo: { full_name: 'someone/activepieces' } } }, repo: REPO })).toBe(false)
        expect(prTierAutoApprove.isCandidate({ pr: { ...pr, labels: [{ name: 'tier-medium' }] }, repo: REPO })).toBe(false)
    })
})
