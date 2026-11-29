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

const version = (path: string) => file(path, { patch: '-  "version": "0.9.1",\n+  "version": "0.9.2",' })

const REAL_PRS: { pr: string, files: PrFile[], tier: string }[] = [
    { pr: '#15972 default projects with a migration', tier: 'tier-high', files: [file('packages/server/api/src/app/database/migration/postgres/1877000000000-AddIsDefaultToProject.ts', { status: 'added' }), file('packages/web/src/app/routes/platform/security/project-role/index.tsx')] },
    { pr: '#16893 jobs stuck after a worker reconnects', tier: 'tier-high', files: [file('packages/server/api/src/app/workers/job-queue/job-broker.ts'), file('packages/server/api/src/app/workers/job-queue/queue-dispatcher.ts')] },
    { pr: '#17232 sandbox disk-pressure threshold', tier: 'tier-high', files: [file('packages/server/sandbox/src/lib/cache/code-cache-eviction.ts')] },
    { pr: '#16518 flow edits lost when two people save', tier: 'tier-high', files: [file('packages/server/api/src/app/flows/flow/flow.service.ts')] },
    { pr: '#16543 polling trigger kept on republish', tier: 'tier-high', files: [file('packages/server/api/src/app/flows/flow/flow-publish-utils.ts'), version('packages/core/execution/package.json')] },
    { pr: 'project-role scoped to the caller platform', tier: 'tier-high', files: [file('packages/server/api/src/app/ee/projects/project-role/project-role.service.ts'), file('packages/server/api/test/integration/cloud/project-role/project-role.test.ts')] },
    { pr: '#17528 several email domains', tier: 'tier-high', files: [file('packages/server/api/src/app/authentication/authentication.service.ts'), file('packages/web/src/app/routes/platform/security/sso/index.tsx')] },
    { pr: '#15704 managed AI credit keys leaking', tier: 'tier-high', files: [file('packages/server/api/src/app/ai/ai-provider-service.ts')] },
    { pr: '#16620 piece i18n in the framework', tier: 'tier-high', files: [file('packages/pieces/framework/src/lib/i18n.ts')] },
    { pr: '#17630 warm deno cache', tier: 'tier-high', files: [file('packages/core/utils/src/lib/deno.ts'), file('packages/server/engine/src/lib/core/code/code-sandbox-common.ts')] },
    { pr: 'tables trigger keeps listening after a flow is off', tier: 'tier-high', files: [file('packages/pieces/core/tables/src/lib/triggers/new-record.ts'), version('packages/pieces/core/tables/package.json')] },
    { pr: '#16643 piece upgrade register', tier: 'tier-high', files: [file('packages/server/api/src/assets/piece-upgrade-register.json')] },
    { pr: '#14879 oauth2 connection save', tier: 'tier-high', files: [file('packages/web/src/features/connections/utils/oauth2-utils.ts')] },
    { pr: '#15958 web feature gating', tier: 'tier-high', files: [file('packages/web/src/features/billing/utils/feature-tier.ts')] },
    { pr: 'node upgrade in the image', tier: 'tier-high', files: [file('Dockerfile'), file('Dockerfile.worker')] },
    { pr: '#16996 cloud deploy gate', tier: 'tier-high', files: [file('.github/workflows/continuous-delivery-cloud.yml')] },
    { pr: '#16822 workflow moves to pull_request_target', tier: 'tier-high', files: [file('.github/workflows/linear-ticket-check.yml', { patch: '-  pull_request:\n+  pull_request_target:' })] },
    { pr: '#17160 workflow gains pull-requests: write', tier: 'tier-high', files: [file('.github/workflows/request-reviewer.yml', { patch: '+permissions:\n+  pull-requests: write' })] },
    { pr: '#16170 chat task agents panel', tier: 'tier-medium', files: [file('packages/core/execution/src/lib/workers/agent-events.ts'), file('packages/web/src/app/components/chat-panel/agent-panel.tsx')] },
    { pr: '#17447 slow web search in chat', tier: 'tier-medium', files: [file('packages/server/worker/src/lib/execute/jobs/ee/agent/tools/web-search.ts')] },
    { pr: '#16571 trigger icon tooltip', tier: 'tier-medium', files: [file('packages/core/execution/src/lib/flows/dto/list-flows-request.ts'), version('packages/core/execution/package.json'), file('packages/web/src/app/routes/flows/flows-table.tsx')] },
    { pr: '#17903 trial card in the collapsed sidebar', tier: 'tier-medium', files: [file('packages/web/src/features/billing/components/self-serve-trial-sidebar.tsx')] },
    { pr: '#15005 builder notes', tier: 'tier-medium', files: [file('packages/web/src/app/components/builder-layout/index.tsx')] },
    { pr: '#17766 cloud gate schedule on staging', tier: 'tier-medium', files: [file('.github/workflows/continuous-delivery-stg.yml', { patch: "-    - cron: '0 8 * * 0-4'\n+    - cron: '0 8 * * 0-3'" })] },
    { pr: '#17872 stop posting to Discord', tier: 'tier-medium', files: [file('.github/workflows/release-pieces.yml', { patch: '-            ${{ secrets.DISCORD_ON_CALL_WEBHOOK }}' })] },
    { pr: '#16358 http piece UI improvement', tier: 'tier-medium', files: [file('packages/pieces/core/http/src/lib/actions/send-http-request.ts'), version('packages/pieces/core/http/package.json')] },
    { pr: 'PIE-892 RabbitMQ trigger fix', tier: 'tier-medium', files: [file('packages/pieces/community/rabbitmq/src/lib/triggers/message-received.ts'), versionBump('rabbitmq')] },
    { pr: '#14668 new RingCentral piece', tier: 'tier-medium', files: [file('packages/pieces/community/ringcentral/package.json', { status: 'added' }), file('packages/pieces/community/ringcentral/src/index.ts', { status: 'added', patch: '+  auth: ringcentralAuth,' })] },
    { pr: 'chat system prompt edit', tier: 'tier-medium', files: [file('packages/server/api/src/assets/prompts/chat-system-prompt.md')] },
    { pr: 'tools/i18n crowdin script', tier: 'tier-medium', files: [file('tools/i18n/crowdin-rename.ts')] },
    { pr: '#17867 teams piece UI improvement', tier: 'tier-low', files: [file('packages/pieces/community/microsoft-teams/src/lib/actions/send-chat-message.ts'), versionBump('microsoft-teams')] },
    { pr: '#17880 translation files', tier: 'tier-low', files: [file('packages/web/public/locales/fr/translation.json'), file('packages/pieces/community/slack/src/i18n/fr.json'), file('packages/pieces/core/http/src/i18n/fr.json')] },
    { pr: '#17911 test only', tier: 'tier-low', files: [file('packages/server/api/test/integration/ce/pieces/piece-metadata.test.ts')] },
    { pr: '#17881 worker vitest setup', tier: 'tier-low', files: [file('packages/server/worker/vitest.setup.ts')] },
    { pr: '#17897 brain page', tier: 'tier-low', files: [file('brain/knowledge/engineering/staging.md')] },
]

describe('classify', () => {
    it.each(REAL_PRS)('$pr is $tier', ({ files, tier }) => {
        expect(tierOf(files)).toBe(tier)
    })

    it('treats a move out of a risk zone as tier-high', () => {
        expect(tierOf([file('docs/moved.ts', { status: 'renamed', previous_filename: 'packages/server/api/src/app/authentication/authn.ts' })])).toBe('tier-high')
        expect(tierOf([file('packages/server/api/src/app/tables/x.ts', { status: 'renamed', previous_filename: 'packages/server/engine/src/x.ts' })])).toBe('tier-high')
    })

    it('does not treat shipped source as docs or tests', () => {
        expect(tierOf([file('packages/server/engine/src/lib/README.md')])).toBe('tier-high')
        expect(tierOf([file('packages/server/api/src/app/authentication/test/helper.ts', { status: 'added' })])).toBe('tier-high')
    })

    it('ignores a version-only package.json bump in a zone', () => {
        expect(tierOf([version('packages/core/execution/package.json')])).toBe('tier-low')
        expect(tierOf([file('packages/core/execution/package.json', { patch: '+    "zod": "4.1.0",' })])).toBe('tier-medium')
    })

    it('only flags added workflow lines that widen triggers or permissions', () => {
        expect(tierOf([file('.github/workflows/ci.yml', { patch: '-  pull_request_target:\n+  pull_request:' })])).toBe('tier-medium')
        expect(tierOf([file('.github/workflows/ci.yml', { patch: '+  # pull_request_target is not used here' })])).toBe('tier-medium')
        expect(tierOf([file('.github/workflows/ci.yml', { patch: undefined })])).toBe('tier-high')
    })

    it('fails closed when the file list is truncated', () => {
        expect(tierOf(Array.from({ length: 3000 }, (_, index) => file(`docs/page-${index}.md`)))).toBe('tier-high')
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
    })

    it('reads piece auth from the index file only when the change mentions auth', () => {
        expect(tierOf([file('packages/pieces/community/slack/src/index.ts', { patch: '+  auth: PieceAuth.OAuth2({' })])).toBe('tier-medium')
        expect(tierOf([file('packages/pieces/community/slack/src/index.ts', { patch: '+    sendMessage,' })])).toBe('tier-low')
        expect(tierOf([file('packages/pieces/community/slack/src/index.ts', { patch: "+  authors: ['someone']," })])).toBe('tier-low')
    })

    it('puts piece dependencies, removals and several pieces in tier-medium', () => {
        expect(tierOf([file('packages/pieces/community/slack/package.json', { patch: '-    "axios": "1.6.0"\n+    "axios": "1.7.0"' })])).toBe('tier-medium')
        expect(tierOf([file('packages/pieces/community/slack/src/a.ts', { status: 'removed' })])).toBe('tier-medium')
        expect(tierOf([file('packages/pieces/community/slack/src/a.ts'), file('packages/pieces/community/gmail/src/a.ts')])).toBe('tier-medium')
    })

    it('ignores a lockfile change that only mirrors a piece version bump', () => {
        expect(tierOf([file('bun.lock', { patch: '@@ -1,3 +1,3 @@\n     "packages/pieces/community/slack": {\n-      "version": "0.9.0",\n+      "version": "0.10.0",' })])).toBe('tier-low')
        expect(tierOf([file('bun.lock')])).toBe('tier-medium')
    })

    it('covers every path CODEOWNERS gives to the platform team', () => {
        const platformPaths = readFileSync(`${import.meta.dir}/../../.github/CODEOWNERS`, 'utf8')
            .split('\n')
            .filter((line) => line.includes('@activepieces/platform'))
            .map((line) => line.split(/\s+/)[0].replace(/^\//, ''))
        const zonePrefixes = prTier.RISK_ZONES.flatMap((zone) => zone.prefixes)
        expect(platformPaths.length).toBeGreaterThan(0)
        for (const path of platformPaths) {
            expect(zonePrefixes.some((prefix) => prefix.startsWith(path) || path.startsWith(prefix))).toBe(true)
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
