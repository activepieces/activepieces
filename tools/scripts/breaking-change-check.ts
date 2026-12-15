import assert from 'assert'
import { execFileSync } from 'child_process'
import { existsSync, readFileSync } from 'fs'
import { basename } from 'path'
import { isDeepStrictEqual } from 'util'
import { BreakingChangeEdition, BreakingChangeEntry, BreakingChangeImpact, BreakingChangeInstallMethod } from '../../packages/core/shared/src/lib/core/breaking-change'
import { ReleaseFeed } from '../../packages/core/shared/src/lib/core/release-feed'
import { UpgradeCheckKind, UpgradeCheckNode, UpgradeRowsCheck } from '../../packages/core/shared/src/lib/core/upgrade-check/upgrade-check'
import { upgradeCheckValidation } from '../../packages/core/shared/src/lib/core/upgrade-check/upgrade-check-validation'
import { breakingChangesRender, ENTRIES_DIR, PUBLISHED_DOC, UNRELEASED_DOC } from './breaking-changes-render'
import { RELEASE_NOTES_DIR, RELEASES_FILE, releaseFeed } from './release-feed'

const BREAKING_LABEL = '⛓️‍💥 breaking-change'
const ENTRIES_REQUIRING_IMPACT_FROM = '2026-11-25'
const MAX_ADDED_AGE_DAYS = 14
const DAY_MS = 24 * 60 * 60 * 1000
const LOCKFILE = 'bun.lock'
const RELEASE_BOT_LOGIN = 'automated-commits-ap'
const ROWS_CHECK_SCRIPT = 'tools/scripts/upgrade-rows-check.ts'
const PUBLISHED_CHECKS_FIXTURE = 'packages/server/api/test/fixtures/upgrade-checks/published-checks.json'
const SKILL = '.agents/skills/upgrade-check-author/SKILL.md'

type TemplateChoice = 'yes' | 'no' | 'unset' | 'multiple'

function sectionChoice({ body, heading }: { body: string, heading: RegExp }): TemplateChoice {
    const match = heading.exec(body)
    if (!match) {
        return 'unset'
    }
    const rest = body.slice(match.index + match[0].length)
    const nextHeading = rest.search(/^\s{0,3}#{2,3}\s/m)
    const section = nextHeading === -1 ? rest : rest.slice(0, nextHeading)

    const checked = [...section.matchAll(/^\s*-\s*\[([ xX])\]\s*(no|yes)\b/gim)]
        .filter((box) => box[1].toLowerCase() === 'x')
        .map((box) => box[2].toLowerCase())
    if (checked.length === 0) {
        return 'unset'
    }
    if (checked.length > 1) {
        return 'multiple'
    }
    return checked[0] === 'yes' ? 'yes' : 'no'
}

function changedFiles({ baseRef, filter, path }: { baseRef: string, filter: string, path?: string }): string[] {
    const args = ['diff', '--name-only', `--diff-filter=${filter}`, `origin/${baseRef}...HEAD`, ...(path ? ['--', path] : [])]
    return execFileSync('git', args, { encoding: 'utf-8' }).split('\n').filter((line) => line.length > 0)
}

function isPieceOnly({ files }: { files: string[] }): boolean {
    return files.some((file) => isPieceFile({ file })) && files.every((file) => isPieceFile({ file }) || file === LOCKFILE)
}

function isPieceFile({ file }: { file: string }): boolean {
    return file.startsWith('packages/pieces/')
}

function missingFields({ meta }: { meta: BreakingChangeEntry }): string[] {
    return [
        ...(meta.impact === undefined ? ['impact'] : []),
        ...(meta.affects?.editions === undefined ? ['affects.editions'] : []),
    ]
}

function readEntry({ file }: { file: string }): CheckedEntry {
    try {
        const entry = breakingChangesRender.parseEntryFile({ fileName: basename(file), text: readFileSync(file, 'utf-8') })
        const checkProblems = entryCheckProblems({ fileName: basename(file), entry: entry.meta })
        return {
            file,
            meta: entry.meta,
            isCurrent: !entry.meta.legacy && entry.meta.added >= ENTRIES_REQUIRING_IMPACT_FROM,
            missing: missingFields({ meta: entry.meta }),
            error: checkProblems.length === 0 ? undefined : checkProblems.join('; '),
            rows: entry.meta.check === undefined ? [] : rowsChecksOf({ fileName: basename(file), node: entry.meta.check, path: 'check' }),
        }
    }
    catch (error) {
        return { file, meta: undefined, isCurrent: true, missing: [], error: error instanceof Error ? error.message : String(error), rows: [] }
    }
}

function baseHasEntries({ baseRef }: { baseRef: string }): boolean {
    try {
        return execFileSync('git', ['ls-tree', '--name-only', `origin/${baseRef}`, `${ENTRIES_DIR}/`], { encoding: 'utf-8' }).trim().length > 0
    }
    catch {
        return false
    }
}

function basePagesAt({ baseRef }: { baseRef: string }): string {
    return [UNRELEASED_DOC, PUBLISHED_DOC].map((doc) => {
        try {
            return execFileSync('git', ['show', `origin/${baseRef}:${doc}`], { encoding: 'utf-8' })
        }
        catch {
            return ''
        }
    }).join('\n')
}

function isConvertedFromPage({ meta, basePage, baseHasEntryFiles }: { meta: BreakingChangeEntry | undefined, basePage: string, baseHasEntryFiles: boolean }): boolean {
    if (meta === undefined || baseHasEntryFiles) {
        return false
    }
    return meta.legacy === true || meta.release !== undefined || basePage.split('\n').includes(`#### ${meta.title}`)
}

function isAddedTooLongAgo({ added, today }: { added: string, today: string }): boolean {
    return Date.parse(today) - Date.parse(added) > MAX_ADDED_AGE_DAYS * DAY_MS
}

function entryCheckProblems({ fileName, entry }: { fileName: string, entry: BreakingChangeEntry }): string[] {
    if (entry.check === undefined) {
        return []
    }
    return upgradeCheckValidation.problems({ check: entry.check }).map((problem) => `${fileName}: ${problem}`)
}

function rowsChecksOf({ fileName, node, path }: { fileName: string, node: UpgradeCheckNode, path: string }): RowsCheckInput[] {
    if (node.kind === UpgradeCheckKind.ALL_OF || node.kind === UpgradeCheckKind.ANY_OF) {
        return node.checks.flatMap((child, index) => rowsChecksOf({ fileName, node: child, path: `${path}.checks.${index}` }))
    }
    return node.kind === UpgradeCheckKind.ROWS ? [{ label: `${fileName}: ${path}`, check: node }] : []
}

function rowsCheckProblems({ checks }: { checks: RowsCheckInput[] }): string[] {
    if (checks.length === 0) {
        return []
    }
    try {
        const output = execFileSync('bun', [ROWS_CHECK_SCRIPT], { input: JSON.stringify(checks), encoding: 'utf-8' })
        const problems: string[] = JSON.parse(output.trim().split('\n').pop() ?? '[]')
        return problems
    }
    catch (error) {
        return [`Could not check the rows checks against the entity metadata (${ROWS_CHECK_SCRIPT}): ${error instanceof Error ? error.message : String(error)}`]
    }
}

function releaseFeedViolations({ baseHasFile, head, author }: { baseHasFile: boolean, head: ReleaseFeed, author: string }): string[] {
    if (author === RELEASE_BOT_LOGIN) {
        return []
    }
    if (!baseHasFile && head.length === 0) {
        return []
    }
    return [`${RELEASES_FILE} is written only by the release workflow (${RELEASE_BOT_LOGIN}). Change avoid or the written notes in ${RELEASE_NOTES_DIR}/<version>.md instead.`]
}

function baseHasReleasesFile({ baseRef }: { baseRef: string }): boolean {
    return execFileSync('git', ['ls-tree', '--name-only', `origin/${baseRef}`, RELEASES_FILE], { encoding: 'utf-8' }).trim().length > 0
}

function checkReleaseFeed({ baseRef, author }: { baseRef: string, author: string }): string[] {
    if (changedFiles({ baseRef, filter: 'ACDMR', path: RELEASES_FILE }).length === 0) {
        return []
    }
    if (!existsSync(RELEASES_FILE)) {
        return [`${RELEASES_FILE} is deleted. The release feed is published from it.`]
    }
    try {
        const head = releaseFeed.parseFeed({ text: readFileSync(RELEASES_FILE, 'utf-8'), source: RELEASES_FILE })
        return releaseFeedViolations({ baseHasFile: baseHasReleasesFile({ baseRef }), head, author })
    }
    catch (error) {
        return [error instanceof Error ? error.message : String(error)]
    }
}

function checkReleaseNoteFiles({ baseRef }: { baseRef: string }): string[] {
    return changedFiles({ baseRef, filter: 'AM', path: `${RELEASE_NOTES_DIR}/` })
        .filter((file) => file.endsWith('.md') && existsSync(file))
        .flatMap((file) => {
            try {
                releaseFeed.parseReleaseNoteFile({ fileName: basename(file), text: readFileSync(file, 'utf-8') })
                return []
            }
            catch (error) {
                return [error instanceof Error ? error.message : String(error)]
            }
        })
}

function stalePages(): string[] {
    const pages = breakingChangesRender.renderPages({ entries: breakingChangesRender.readEntries({ dir: ENTRIES_DIR }) })
    return [
        { file: PUBLISHED_DOC, text: pages.published },
        { file: UNRELEASED_DOC, text: pages.unreleased },
    ].filter((page) => readFileSync(page.file, 'utf-8') !== page.text).map((page) => page.file)
}

function main(): void {
    const baseRef = process.env.BASE_REF ?? process.env.GITHUB_BASE_REF ?? 'main'
    const body = process.env.PR_BODY ?? ''
    const labels: string[] = JSON.parse(process.env.PR_LABELS ?? '[]')
    const author = process.env.PR_AUTHOR ?? ''

    const hasBreakingLabel = labels.includes(BREAKING_LABEL)
    const templateChoice = sectionChoice({ body, heading: /^#{2,3}\s*Breaking change\?/im })
    const securityChoice = sectionChoice({ body, heading: /^#{2,3}\s*Security impact\?/im })
    const addedFiles = changedFiles({ baseRef, filter: 'A', path: `${ENTRIES_DIR}/` }).filter((file) => file.endsWith('.md'))
    const touchedEntries = changedFiles({ baseRef, filter: 'AM', path: `${ENTRIES_DIR}/` }).filter((file) => file.endsWith('.md') && existsSync(file)).map((file) => readEntry({ file }))
    const basePage = basePagesAt({ baseRef })
    const baseHasEntryFiles = baseHasEntries({ baseRef })
    const today = new Date().toISOString().slice(0, 10)
    const addedEntries = touchedEntries.filter((entry) => addedFiles.includes(entry.file) && !isConvertedFromPage({ meta: entry.meta, basePage, baseHasEntryFiles }))
    const pieceOnly = isPieceOnly({ files: changedFiles({ baseRef, filter: 'ACDMR' }) })

    const errors: string[] = []

    if (templateChoice === 'unset') {
        errors.push('The "Breaking change?" section in the PR description is not filled in — tick exactly one box (no / yes-technical / yes-functional).')
    }
    else if (templateChoice === 'multiple') {
        errors.push('The "Breaking change?" section has more than one box ticked — tick exactly one.')
    }

    if (securityChoice === 'unset') {
        errors.push('The "Security impact?" section in the PR description is not filled in — tick exactly one box (no / yes-security-sensitive).')
    }
    else if (securityChoice === 'multiple') {
        errors.push('The "Security impact?" section has more than one box ticked — tick exactly one.')
    }

    if (hasBreakingLabel && addedEntries.length === 0 && !pieceOnly) {
        errors.push(`PR carries the "${BREAKING_LABEL}" label but adds no entry file to ${ENTRIES_DIR}/. Add one (what changed + What you need to do), then run: bun tools/scripts/breaking-changes-render.ts`)
    }
    if (addedEntries.length > 0 && !hasBreakingLabel) {
        errors.push(`PR adds an entry to ${ENTRIES_DIR}/ but is missing the "${BREAKING_LABEL}" label. Apply the label so it lands in the release notes.`)
    }
    if (templateChoice === 'yes' && !hasBreakingLabel) {
        errors.push(`The PR template declares a breaking change but the "${BREAKING_LABEL}" label is missing. Apply it.`)
    }
    if (templateChoice === 'no' && hasBreakingLabel) {
        errors.push(`The PR template declares "not breaking" but carries the "${BREAKING_LABEL}" label — reconcile the two.`)
    }
    for (const entry of touchedEntries) {
        if (entry.error) {
            errors.push(entry.error)
        }
    }
    errors.push(...rowsCheckProblems({ checks: touchedEntries.flatMap((entry) => entry.rows) }))
    errors.push(...touchedEntriesPublishedProblems({ entries: touchedEntries, published: readPublishedChecks() }))
    for (const entry of touchedEntries) {
        const isNew = addedEntries.includes(entry)
        if ((entry.isCurrent || isNew) && !entry.error && entry.missing.length > 0) {
            errors.push(`${entry.file}: a new entry needs ${entry.missing.join(' and ')}. affects.installMethods is optional: set it only when the change affects specific install methods.`)
        }
    }
    for (const entry of addedEntries) {
        if (entry.meta !== undefined && isAddedTooLongAgo({ added: entry.meta.added, today })) {
            errors.push(`${entry.file}: added: is ${entry.meta.added}, more than ${MAX_ADDED_AGE_DAYS} days ago. A new entry is dated the day it is written: set added: to today (${today}).`)
        }
    }
    errors.push(...checkReleaseFeed({ baseRef, author }))
    errors.push(...checkReleaseNoteFiles({ baseRef }))
    if (errors.length === 0) {
        const stale = stalePages()
        if (stale.length > 0) {
            errors.push(`${stale.join(' and ')} no longer match the entry files. Run: bun tools/scripts/breaking-changes-render.ts`)
        }
    }

    if (errors.length > 0) {
        console.error('❌ Breaking-change check failed:\n')
        for (const error of errors) {
            console.error(`   - ${error}`)
        }
        console.error(`\nSee ${ENTRIES_DIR}/ and the PR template for guidance. The upgrade-check-author skill (${SKILL}) writes the entry and its upgrade check, and bun tools/scripts/breaking-change-check.ts --entry <file> checks one entry the way this check does.`)
        process.exit(1)
    }

    console.log('✅ Breaking-change check passed.')
}

function entryFileProblems({ file }: { file: string }): string[] {
    if (!existsSync(file)) {
        return [`${file} does not exist`]
    }
    const entry = readEntry({ file })
    if (entry.error !== undefined || entry.meta === undefined) {
        return [entry.error ?? `${file} could not be read`]
    }
    const meta = entry.meta
    const isNew = meta.legacy !== true && meta.release === undefined
    const today = new Date().toISOString().slice(0, 10)
    return [
        ...((entry.isCurrent || isNew) && entry.missing.length > 0 ? [`${file}: a new entry needs ${entry.missing.join(' and ')}. affects.installMethods is optional: set it only when the change affects specific install methods.`] : []),
        ...(isNew && isAddedTooLongAgo({ added: meta.added, today }) ? [`${file}: added: is ${meta.added}, more than ${MAX_ADDED_AGE_DAYS} days ago. A new entry is dated the day it is written: set added: to today (${today}).`] : []),
        ...rowsCheckProblems({ checks: entry.rows }),
        ...publishedCheckProblems({ fileName: basename(file), id: meta.id, check: meta.check, published: readPublishedChecks() }),
    ]
}

function publishedCheckProblems({ fileName, id, check, published }: { fileName: string, id: string, check: unknown, published: PublishedCheck[] }): string[] {
    if (check === undefined) {
        return []
    }
    const found = published.find((item) => item.id === id)
    const line = JSON.stringify({ id, check })
    if (found === undefined) {
        return [`${fileName}: its check is not in ${PUBLISHED_CHECKS_FIXTURE}. Append this line to the list so a later change to the check format cannot break it: ${line}`]
    }
    return isDeepStrictEqual(found.check, check) ? [] : [`${fileName}: the check under "${id}" in ${PUBLISHED_CHECKS_FIXTURE} differs from the entry's check. Make it: ${line}`]
}

function touchedEntriesPublishedProblems({ entries, published }: { entries: CheckedEntry[], published: PublishedCheck[] }): string[] {
    return entries.flatMap((entry) => entry.meta === undefined || entry.error !== undefined ? [] : publishedCheckProblems({ fileName: basename(entry.file), id: entry.meta.id, check: entry.meta.check, published }))
}

function readPublishedChecks(): PublishedCheck[] {
    const parsed: unknown = JSON.parse(readFileSync(PUBLISHED_CHECKS_FIXTURE, 'utf-8'))
    return Array.isArray(parsed) ? parsed.flatMap((item: unknown) => isPublishedCheck(item) ? [item] : []) : []
}

function isPublishedCheck(item: unknown): item is PublishedCheck {
    return typeof item === 'object' && item !== null && 'id' in item && typeof item.id === 'string' && 'check' in item
}

function runEntryCheck({ file }: { file: string | undefined }): void {
    if (file === undefined || file.startsWith('--')) {
        console.error('Usage: bun tools/scripts/breaking-change-check.ts --entry <path to the entry file>')
        process.exit(2)
    }
    const problems = entryFileProblems({ file })
    if (problems.length > 0) {
        console.error(`❌ ${file} has problems:\n`)
        for (const problem of problems) {
            console.error(`   - ${problem}`)
        }
        console.error(`\nThe upgrade-check-author skill (${SKILL}) says how to fix each one.`)
        process.exit(1)
    }
    const { meta } = breakingChangesRender.parseEntryFile({ fileName: basename(file), text: readFileSync(file, 'utf-8') })
    console.log(`✅ ${file} passes the same schema, check and rows rules as CI.`)
    if (meta.check === undefined) {
        console.log('   It has no check: say in the PR description why no check kind fits.')
    }
}

function runSelfCheck(): void {
    assert(isPieceOnly({ files: ['packages/pieces/community/github/src/index.ts', 'packages/pieces/community/github/package.json'] }) === true, 'a PR that only touches pieces is piece-only')
    assert(isPieceOnly({ files: ['packages/pieces/community/github/src/index.ts', 'packages/server/api/src/app/app.ts'] }) === false, 'a PR that also touches the server is not piece-only')
    assert(isPieceOnly({ files: [] }) === false, 'an empty diff is not piece-only')
    assert(isPieceOnly({ files: ['packages/pieces/community/github/package.json', 'bun.lock'] }) === true, 'a piece version bump that also updates bun.lock is piece-only')
    assert(isPieceOnly({ files: ['bun.lock'] }) === false, 'a lockfile-only diff is not piece-only')
    assert(sectionChoice({ body: '### Breaking change?\n- [x] no — reviewed\n- [ ] yes — technical', heading: /^#{2,3}\s*Breaking change\?/im }) === 'no', 'a single ticked box is read')
    assert(sectionChoice({ body: '### Breaking change?\n- [x] no\n- [x] yes — technical', heading: /^#{2,3}\s*Breaking change\?/im }) === 'multiple', 'two ticked boxes are rejected')
    assert(ENTRIES_REQUIRING_IMPACT_FROM > '2026-11-09', 'converted entries stay exempt from impact and affects.editions')
    assert(missingFields({ meta: { id: 'a', title: 'A', added: '2026-12-06', impact: BreakingChangeImpact.FLOWS_FAIL, affects: { editions: [BreakingChangeEdition.CE] } } }).length === 0, 'an entry without installMethods is complete, since leaving it out means every install method')
    assert(missingFields({ meta: { id: 'a', title: 'A', added: '2026-12-06' } }).join(',') === 'impact,affects.editions', 'a current entry needs impact and affects.editions')
    assert(missingFields({ meta: { id: 'a', title: 'A', added: '2026-12-06', affects: { editions: [BreakingChangeEdition.EE], installMethods: [BreakingChangeInstallMethod.HELM] } } }).join(',') === 'impact', 'installMethods never stands in for impact')
    const basePage = '## What has changed?\n\n#### `AP_X` is removed\n\nBody.'
    assert(isConvertedFromPage({ meta: { id: 'a', title: '`AP_X` is removed', added: '2026-11-30' }, basePage, baseHasEntryFiles: false }) === true, 'while the base has no entry files, an entry whose heading the base page already had is a conversion, not a new breaking change')
    assert(isConvertedFromPage({ meta: { id: 'a', title: '`AP_X` is removed', added: '2026-11-30' }, basePage, baseHasEntryFiles: true }) === false, 'once the base has entry files, an entry titled like one on the page still needs the label')
    assert(isConvertedFromPage({ meta: { id: 'a', title: 'New change', added: '2026-12-10' }, basePage, baseHasEntryFiles: false }) === false, 'a new entry still needs the label')
    assert(isConvertedFromPage({ meta: { id: 'a', title: '0.70.0', added: '2026-09-07', release: '0.70.0', legacy: true }, basePage, baseHasEntryFiles: false }) === true, 'a released entry split from the published page is a conversion')
    assert(isConvertedFromPage({ meta: { id: 'a', title: 'Copied', added: '2026-09-07', release: '0.70.0' }, basePage, baseHasEntryFiles: true }) === false, 'a released entry copied after the split is a new entry')
    assert(isConvertedFromPage({ meta: undefined, basePage: '#### x', baseHasEntryFiles: false }) === false, 'an entry that does not parse is never a conversion')
    assert(isAddedTooLongAgo({ added: '2026-09-07', today: '2026-12-13' }) === true, 'a new entry dated months ago was copied from another entry')
    assert(isAddedTooLongAgo({ added: '2026-11-29', today: '2026-12-13' }) === false, 'a new entry written two weeks ago is fine')
    assert(isAddedTooLongAgo({ added: '2026-12-13', today: '2026-12-13' }) === false, 'a new entry dated today is fine')
    const released = releaseFeed.buildEntry({ tag: '0.94.0', releasedAt: '2026-11-24T14:00:00Z', imageDigest: `sha256:${'a'.repeat(64)}`, migrations: { blocking: 1, background: 0, breaking: [] }, entries: [] })
    assert(releaseFeedViolations({ baseHasFile: true, head: [released], author: 'a-human' }).length === 1, 'a human may not change releases.json')
    assert(releaseFeedViolations({ baseHasFile: true, head: [{ ...released, avoid: { reason: 'Skip it.' } }], author: 'a-human' }).length === 1, 'a human may not set avoid in releases.json')
    assert(releaseFeedViolations({ baseHasFile: false, head: [released], author: 'a-human' }).length === 1, 'a human may not create releases.json with entries')
    assert.deepStrictEqual(releaseFeedViolations({ baseHasFile: false, head: [], author: 'a-human' }), [], 'the PR that introduces releases.json adds it empty')
    assert.deepStrictEqual(releaseFeedViolations({ baseHasFile: true, head: [released], author: RELEASE_BOT_LOGIN }), [], 'the release bot writes releases.json')
    assert.doesNotThrow(() => releaseFeed.parseReleaseNoteFile({ fileName: '0.94.0.md', text: '---\nversion: 0.94.0\navoid: Wait for 0.94.1.\n---\nNotes.\n' }), 'a valid release note file parses')
    assert.throws(() => releaseFeed.parseReleaseNoteFile({ fileName: '0.94.1.md', text: '---\nversion: 0.94.0\n---\nNotes.\n' }), 'a release note file must be named after its version')
    const withCheck = (check: string) => breakingChangesRender.parseEntryFile({ fileName: 'alpha.md', text: `---\nid: alpha\ntitle: "x"\nadded: '2026-12-03'\ncheck: ${check}\n---\nBody.\n` }).meta
    const envEntry = withCheck('{ schemaVersion: 1, kind: env, name: AP_FLOW_WORKER_CONCURRENCY, op: present }')
    assert.deepStrictEqual(entryCheckProblems({ fileName: 'alpha.md', entry: envEntry }), [], 'an entry with a valid env check passes')
    assert.throws(() => withCheck('{ kind: env, name: AP_X, op: present }'), 'a check needs a schemaVersion')
    assert.throws(() => withCheck('{ schemaVersion: 1, kind: egress, host: example.com }'), 'an unknown kind is rejected')
    assert.throws(() => withCheck('{ schemaVersion: 1, kind: rows, entity: flow, where: [{ op: like, column: status, value: x }], min: 1, subject: { field: flowId, column: id } }'), 'rows takes only eq, in, isNull and notNull')
    const rowsEntry = withCheck('{ schemaVersion: 1, kind: allOf, checks: [{ kind: rows, entity: app_connection, where: [{ op: eq, column: pieceName, value: "@activepieces/piece-slack" }], min: 1, subject: { field: connectionId, column: id } }] }')
    assert.deepStrictEqual(entryCheckProblems({ fileName: 'alpha.md', entry: rowsEntry }), [], 'a well-formed rows check passes, even nested')
    assert.deepStrictEqual(rowsEntry.check === undefined ? [] : rowsChecksOf({ fileName: 'alpha.md', node: rowsEntry.check, path: 'check' }).map((rows) => rows.label), ['alpha.md: check.checks.0'], 'nested rows checks are sent to the entity metadata check')
    assert.deepStrictEqual(rowsCheckProblems({ checks: [] }), [], 'entries without rows checks never load the server code')
    assert.throws(() => withCheck('{ schemaVersion: 1, kind: rows, entity: "flow; drop table flow", where: [], min: 1, subject: { field: flowId, column: id } }'), 'a rows entity must be an identifier')
    const withBreakingChange = releaseFeed.buildEntry({ tag: '0.95.0', releasedAt: '2026-12-03T14:00:00Z', imageDigest: `sha256:${'b'.repeat(64)}`, migrations: { blocking: 0, background: 0, breaking: [] }, entries: [{ meta: { ...envEntry, release: '0.95.0' }, body: 'Body.' }] })
    assert.deepStrictEqual(withBreakingChange.breakingChanges[0].check, envEntry.check, 'the check reaches the feed breaking change')
    const published = [{ id: 'alpha', check: envEntry.check }]
    assert.deepStrictEqual(publishedCheckProblems({ fileName: 'alpha.md', id: 'alpha', check: envEntry.check, published }), [], 'a check already in the published-checks fixture passes')
    assert.deepStrictEqual(publishedCheckProblems({ fileName: 'alpha.md', id: 'alpha', check: undefined, published: [] }), [], 'an entry with no check needs no fixture line')
    assert(publishedCheckProblems({ fileName: 'alpha.md', id: 'alpha', check: envEntry.check, published: [] })[0].includes('Append'), 'a check missing from the fixture says what line to append')
    assert(publishedCheckProblems({ fileName: 'alpha.md', id: 'alpha', check: envEntry.check, published: [{ id: 'alpha', check: { ...envEntry.check, op: 'absent' } }] })[0].includes('differs'), 'a fixture line that differs from the entry fails')
    const touched = (meta: BreakingChangeEntry | undefined): CheckedEntry => ({ file: `${ENTRIES_DIR}/alpha.md`, meta, isCurrent: true, missing: [], error: undefined, rows: [] })
    assert.deepStrictEqual(touchedEntriesPublishedProblems({ entries: [touched(envEntry)], published }), [], 'CI passes a touched entry whose check is in the fixture')
    assert(touchedEntriesPublishedProblems({ entries: [touched(envEntry)], published: [] })[0].startsWith('alpha.md: its check is not in'), 'CI fails a touched entry whose check is missing from the fixture, without --entry')
    assert.deepStrictEqual(touchedEntriesPublishedProblems({ entries: [touched({ ...envEntry, check: undefined }), touched(undefined)], published: [] }), [], 'CI needs no fixture line for an entry without a check or one that did not parse')
    console.log('breaking-change-check self-check passed')
}

type CheckedEntry = {
    file: string
    meta: BreakingChangeEntry | undefined
    isCurrent: boolean
    missing: string[]
    error: string | undefined
    rows: RowsCheckInput[]
}

type RowsCheckInput = {
    label: string
    check: UpgradeRowsCheck
}

type PublishedCheck = {
    id: string
    check: unknown
}

if (process.argv.includes('--self-check')) {
    runSelfCheck()
}
else if (process.argv.includes('--entry')) {
    runEntryCheck({ file: process.argv[process.argv.indexOf('--entry') + 1] })
}
else {
    main()
}
