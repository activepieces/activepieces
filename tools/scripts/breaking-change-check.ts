import assert from 'assert'
import { execFileSync } from 'child_process'
import { existsSync, readFileSync } from 'fs'
import { basename } from 'path'
import { BreakingChangeEdition, BreakingChangeEntry, BreakingChangeImpact, BreakingChangeInstallMethod } from '../../packages/core/shared/src/lib/core/breaking-change'
import { breakingChangesRender, ENTRIES_DIR, PUBLISHED_DOC, UNRELEASED_DOC } from './breaking-changes-render'

const BREAKING_LABEL = '⛓️‍💥 breaking-change'
const ENTRIES_REQUIRING_IMPACT_FROM = '2026-11-25'
const LOCKFILE = 'bun.lock'

type TemplateChoice = 'yes' | 'no' | 'unset' | 'multiple'

const PIECE_GROUPS = ['packages/pieces/community/', 'packages/pieces/core/', 'packages/pieces/custom/']
const PLATFORM_CARRIED_PIECES = [
    'packages/pieces/community/slack/',
    'packages/pieces/community/square/',
    'packages/pieces/community/facebook-leads/',
    'packages/pieces/community/intercom/',
    'packages/pieces/community/microsoft-teams-bot/',
    'packages/pieces/community/mcp/',
    'packages/pieces/core/forms/',
    'packages/pieces/core/webhook/',
    'packages/pieces/core/subflows/',
    'packages/pieces/core/http/',
    'packages/pieces/core/delay/',
    'packages/pieces/core/approval/',
    'packages/pieces/core/data-mapper/',
]
const NOT_CLASSIFIED = ['docs/', 'brain/']
const PIECES_ONLY_BOX = /^\s*-\s*\[[xX]\]\s*no\b.*pieces only/im
const BREAKING_HEADING = /^#{2,3}\s*Breaking change\?/im

function sectionText({ body, heading }: { body: string, heading: RegExp }): string | undefined {
    const match = heading.exec(body)
    if (!match) {
        return undefined
    }
    const rest = body.slice(match.index + match[0].length)
    const nextHeading = rest.search(/^\s{0,3}#{2,3}\s/m)
    return nextHeading === -1 ? rest : rest.slice(0, nextHeading)
}

function sectionChoice({ body, heading }: { body: string, heading: RegExp }): TemplateChoice {
    const section = sectionText({ body, heading })
    if (section === undefined) {
        return 'unset'
    }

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
    return touchesOnlyPieces({ files }) && !files.some((file) => PLATFORM_CARRIED_PIECES.some((piece) => file.startsWith(piece)))
}

function touchesOnlyPieces({ files }: { files: string[] }): boolean {
    return files.some((file) => isPieceFile({ file })) && files.every((file) => isPieceFile({ file }) || isNotClassified({ file }))
}

function isPieceFile({ file }: { file: string }): boolean {
    return PIECE_GROUPS.some((group) => file.startsWith(group))
}

function isNotClassified({ file }: { file: string }): boolean {
    return file === LOCKFILE || NOT_CLASSIFIED.some((prefix) => file.startsWith(prefix))
}

function isPiecesOnlyBoxTicked({ body }: { body: string }): boolean {
    return PIECES_ONLY_BOX.test(sectionText({ body, heading: BREAKING_HEADING }) ?? '')
}

function changedPieceDirs({ files }: { files: string[] }): string[] {
    return [...new Set(files.filter((file) => isPieceFile({ file })).map((file) => file.split('/').slice(0, 4).join('/')))]
}

function versionAt({ ref, dir }: { ref: string, dir: string }): string | undefined {
    try {
        const manifest: { version?: string } = JSON.parse(execFileSync('git', ['show', `${ref}:${dir}/package.json`], { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] }))
        return manifest.version
    }
    catch {
        return undefined
    }
}

function isBreakingBump({ from, to }: { from: string | undefined, to: string | undefined }): boolean {
    if (from === undefined || to === undefined) {
        return false
    }
    const [fromMajor, fromMinor] = from.split('.').map(Number)
    const [toMajor, toMinor] = to.split('.').map(Number)
    return toMajor > fromMajor || (fromMajor === 0 && toMinor > fromMinor)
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
        return { file, title: entry.meta.title, isCurrent: !entry.meta.legacy && entry.meta.added >= ENTRIES_REQUIRING_IMPACT_FROM, missing: missingFields({ meta: entry.meta }), error: undefined }
    }
    catch (error) {
        return { file, title: undefined, isCurrent: true, missing: [], error: error instanceof Error ? error.message : String(error) }
    }
}

function basePageAt({ baseRef }: { baseRef: string }): string {
    try {
        return execFileSync('git', ['show', `origin/${baseRef}:${UNRELEASED_DOC}`], { encoding: 'utf-8' })
    }
    catch {
        return ''
    }
}

function isConvertedFromPage({ title, basePage }: { title: string | undefined, basePage: string }): boolean {
    return title !== undefined && basePage.split('\n').includes(`#### ${title}`)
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

    const hasBreakingLabel = labels.includes(BREAKING_LABEL)
    const templateChoice = sectionChoice({ body, heading: /^#{2,3}\s*Breaking change\?/im })
    const securityChoice = sectionChoice({ body, heading: /^#{2,3}\s*Security impact\?/im })
    const addedFiles = changedFiles({ baseRef, filter: 'A', path: `${ENTRIES_DIR}/` }).filter((file) => file.endsWith('.md'))
    const touchedEntries = changedFiles({ baseRef, filter: 'AM', path: `${ENTRIES_DIR}/` }).filter((file) => file.endsWith('.md') && existsSync(file)).map((file) => readEntry({ file }))
    const basePage = basePageAt({ baseRef })
    const addedEntries = touchedEntries.filter((entry) => addedFiles.includes(entry.file) && entry.isCurrent && !isConvertedFromPage({ title: entry.title, basePage }))
    const files = changedFiles({ baseRef, filter: 'ACDMR' })
    const pieceOnly = isPieceOnly({ files })
    const piecesOnlyBox = isPiecesOnlyBoxTicked({ body })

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

    if (pieceOnly && (hasBreakingLabel || templateChoice === 'yes' || addedEntries.length > 0)) {
        errors.push(`This PR only changes pieces, and a piece change is never a platform breaking change: flows stay on their pinned piece version until someone upgrades the step. Remove the "${BREAKING_LABEL}" label and any entry file in ${ENTRIES_DIR}/, tick "no (pieces only)" and bump the piece's minor version.`)
    }
    else {
        if (hasBreakingLabel && addedEntries.length === 0) {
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
    }
    if (piecesOnlyBox && !touchesOnlyPieces({ files })) {
        errors.push('The "no (pieces only)" box is ticked, but this PR also changes files outside packages/pieces/community, core and custom. Tick the plain "no" or a "yes" box for the platform part.')
    }
    else if (piecesOnlyBox && !changedPieceDirs({ files }).some((dir) => isBreakingBump({ from: versionAt({ ref: `origin/${baseRef}`, dir }), to: versionAt({ ref: 'HEAD', dir }) }))) {
        errors.push('The "no (pieces only)" box says an existing action or trigger changes behaviour, but no changed piece has a breaking version bump. A patch bump is for fixes and additions: bump the minor (below 1.0) or the major (from 1.0).')
    }
    for (const entry of touchedEntries) {
        if (entry.error) {
            errors.push(entry.error)
        }
    }
    for (const entry of touchedEntries) {
        if (entry.isCurrent && !entry.error && entry.missing.length > 0) {
            errors.push(`${entry.file}: an entry added on or after ${ENTRIES_REQUIRING_IMPACT_FROM} needs ${entry.missing.join(' and ')}. affects.installMethods is optional: set it only when the change affects specific install methods.`)
        }
    }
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
        console.error(`\nSee ${ENTRIES_DIR}/ and the PR template for guidance.`)
        process.exit(1)
    }

    console.log('✅ Breaking-change check passed.')
}

function runSelfCheck(): void {
    assert(isPieceOnly({ files: ['packages/pieces/community/github/src/index.ts', 'packages/pieces/community/github/package.json'] }) === true, 'a PR that only touches pieces is piece-only')
    assert(isPieceOnly({ files: ['packages/pieces/community/github/src/index.ts', 'packages/server/api/src/app/app.ts'] }) === false, 'a PR that also touches the server is not piece-only')
    assert(isPieceOnly({ files: [] }) === false, 'an empty diff is not piece-only')
    assert(isPieceOnly({ files: ['packages/pieces/community/github/package.json', 'bun.lock'] }) === true, 'a piece version bump that also updates bun.lock is piece-only')
    assert(isPieceOnly({ files: ['bun.lock'] }) === false, 'a lockfile-only diff is not piece-only')
    assert(isPieceOnly({ files: ['packages/pieces/community/github/src/index.ts', 'docs/build-pieces/x.mdx', 'brain/knowledge/pieces-engine/pieces.md'] }) === true, 'docs and brain files do not change what a piece PR is')
    assert(isPieceOnly({ files: ['packages/pieces/framework/src/index.ts'] }) === false, 'the framework ships with the platform, so it is not piece-only')
    assert(isPieceOnly({ files: ['packages/pieces/community/github/src/index.ts', 'packages/pieces/common/src/index.ts'] }) === false, 'pieces-common ships with the platform, so it is not piece-only')
    assert(isPieceOnly({ files: ['packages/pieces/community/slack/src/index.ts'] }) === false, 'a piece whose event code ships in the API image is not piece-only')
    assert(isPieceOnly({ files: ['packages/pieces/core/forms/src/index.ts'] }) === false, 'a trigger the platform reads is not piece-only')
    assert(isPieceOnly({ files: ['packages/pieces/core/http/src/index.ts'] }) === false, 'a piece the engine depends on is not piece-only')
    assert(isPieceOnly({ files: ['packages/pieces/core/data-mapper/package.json', 'bun.lock'] }) === false, 'a version bump of a piece the engine depends on is not piece-only')
    assert(isPieceOnly({ files: ['packages/pieces/community/slack-extras/src/index.ts'] }) === true, 'a piece that only shares a name prefix with a platform-carried piece is piece-only')
    assert(touchesOnlyPieces({ files: ['packages/pieces/community/slack/src/index.ts', 'bun.lock'] }) === true, 'a platform-carried piece may still tick the pieces-only box')
    assert(touchesOnlyPieces({ files: ['packages/pieces/community/github/src/index.ts', 'packages/server/api/src/app/app.ts'] }) === false, 'the pieces-only box is not for a PR that also changes the server')
    assert(isPiecesOnlyBoxTicked({ body: '### Breaking change?\n- [ ] no — reviewed, not breaking\n- [x] no (pieces only): changes how an existing action or trigger behaves' }) === true, 'the ticked pieces-only box is read')
    assert(isPiecesOnlyBoxTicked({ body: '### Breaking change?\n- [x] no — reviewed, not breaking\n- [ ] no (pieces only): changes how an existing action or trigger behaves' }) === false, 'an unticked pieces-only box is not read as ticked')
    assert(isPiecesOnlyBoxTicked({ body: '## How was this tested?\n- [x] no (pieces only): an example\n\n### Breaking change?\n- [x] no — reviewed, not breaking\n\n### Security impact?\n- [x] no (pieces only): another example' }) === false, 'a ticked example outside the Breaking change section is not the answer')
    assert(sectionChoice({ body: '### Breaking change?\n- [x] no (pieces only): changes how an existing action or trigger behaves', heading: BREAKING_HEADING }) === 'no', 'the pieces-only box counts as no')
    assert.deepStrictEqual(changedPieceDirs({ files: ['packages/pieces/community/github/src/index.ts', 'packages/pieces/community/github/package.json', 'bun.lock'] }), ['packages/pieces/community/github'], 'changed files collapse to their piece folder')
    assert(isBreakingBump({ from: '0.5.3', to: '0.6.0' }) === true, 'a minor bump is the breaking level below 1.0')
    assert(isBreakingBump({ from: '0.9.0', to: '0.10.0' }) === true, 'versions compare as numbers')
    assert(isBreakingBump({ from: '1.2.0', to: '2.0.0' }) === true, 'a major bump counts')
    assert(isBreakingBump({ from: '1.2.0', to: '1.3.0' }) === false, 'from 1.0 a minor bump is not the breaking level')
    assert(isBreakingBump({ from: '0.9.0', to: '1.0.0' }) === true, 'going to 1.0 is a major bump')
    assert(isBreakingBump({ from: '0.5.3', to: '0.5.4' }) === false, 'a patch-only bump does not declare a behaviour change')
    assert(isBreakingBump({ from: undefined, to: '0.0.1' }) === false, 'a new piece changes no existing behaviour')
    const bundledPieces = ['api', 'engine', 'worker'].flatMap((name) => {
        const manifest: { dependencies?: Record<string, string>, devDependencies?: Record<string, string> } = JSON.parse(readFileSync(`packages/server/${name}/package.json`, 'utf-8'))
        return Object.keys({ ...manifest.dependencies, ...manifest.devDependencies }).filter((dependency) => dependency.startsWith('@activepieces/piece-'))
    })
    assert(bundledPieces.length > 0, 'the server manifests are read')
    assert.deepStrictEqual(bundledPieces.filter((name) => !PLATFORM_CARRIED_PIECES.some((piece) => piece.endsWith(`/${name.replace('@activepieces/piece-', '')}/`))), [], 'every piece the api, engine or worker depends on is on the platform-carried list')
    assert(sectionChoice({ body: '### Breaking change?\n- [x] no — reviewed\n- [ ] yes — technical', heading: /^#{2,3}\s*Breaking change\?/im }) === 'no', 'a single ticked box is read')
    assert(sectionChoice({ body: '### Breaking change?\n- [x] no\n- [x] yes — technical', heading: /^#{2,3}\s*Breaking change\?/im }) === 'multiple', 'two ticked boxes are rejected')
    assert(ENTRIES_REQUIRING_IMPACT_FROM > '2026-11-09', 'converted entries stay exempt from impact and affects.editions')
    assert(missingFields({ meta: { id: 'a', title: 'A', added: '2026-12-06', impact: BreakingChangeImpact.FLOWS_FAIL, affects: { editions: [BreakingChangeEdition.CE] } } }).length === 0, 'an entry without installMethods is complete, since leaving it out means every install method')
    assert(missingFields({ meta: { id: 'a', title: 'A', added: '2026-12-06' } }).join(',') === 'impact,affects.editions', 'a current entry needs impact and affects.editions')
    assert(missingFields({ meta: { id: 'a', title: 'A', added: '2026-12-06', affects: { editions: [BreakingChangeEdition.EE], installMethods: [BreakingChangeInstallMethod.HELM] } } }).join(',') === 'impact', 'installMethods never stands in for impact')
    assert(isConvertedFromPage({ title: '`AP_X` is removed', basePage: '## What has changed?\n\n#### `AP_X` is removed\n\nBody.' }) === true, 'an entry whose heading the base page already had is a conversion, not a new breaking change')
    assert(isConvertedFromPage({ title: 'New change', basePage: '## What has changed?\n\n#### Old change\n' }) === false, 'a new entry still needs the label')
    assert(isConvertedFromPage({ title: undefined, basePage: '#### x' }) === false, 'an entry that does not parse is never a conversion')
    console.log('breaking-change-check self-check passed')
}

type CheckedEntry = {
    file: string
    title: string | undefined
    isCurrent: boolean
    missing: string[]
    error: string | undefined
}

if (process.argv.includes('--self-check')) {
    runSelfCheck()
}
else {
    main()
}
