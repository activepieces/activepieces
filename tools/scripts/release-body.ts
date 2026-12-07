import { basename } from 'path'
import { tryCatchSync } from '../../packages/core/utils/src/lib/try-catch'
import { ReleaseTag } from '../../packages/core/shared/src/lib/core/release-feed'

function applyWrittenNotes({ body, notes }: { body: string, notes: string | undefined }): string {
    const eol = body.includes('\r\n') ? '\r\n' : '\n'
    const trimmed = notes?.trim() ?? ''
    const written = trimmed.replace(/\r?\n/g, eol)
    if (written.includes(START_MARKER) || written.includes(END_MARKER)) {
        throw new Error(`the written notes contain ${START_MARKER} or ${END_MARKER}; remove it from the release note file`)
    }
    const block = findBlock({ body })
    if (block === undefined) {
        if (written.length === 0) {
            return body
        }
        const markerBlock = `${START_MARKER}${eol}${written}${eol}${END_MARKER}`
        return body.length === 0 ? markerBlock : `${markerBlock}${eol}${eol}${body}`
    }
    if (written.length === 0) {
        const after = body.slice(block.end).replace(/^(\r?\n){1,2}/, '')
        return `${body.slice(0, block.start)}${after}`
    }
    return `${body.slice(0, block.start)}${START_MARKER}${eol}${written}${eol}${body.slice(block.end - END_MARKER.length)}`
}

function findBlock({ body }: { body: string }): { start: number, end: number } | undefined {
    const start = body.indexOf(START_MARKER)
    const end = body.indexOf(END_MARKER)
    if (start === -1 && end === -1) {
        return undefined
    }
    if (start === -1 || end === -1 || end < start) {
        throw new Error(`the release body has ${START_MARKER} or ${END_MARKER} without the other, or in the wrong order; fix the markers on the release page`)
    }
    return { start, end: end + END_MARKER.length }
}

function versionsFromChangedPaths({ paths, notesDir }: { paths: string[], notesDir: string }): string[] {
    const prefix = `${notesDir.replace(/\/+$/, '')}/`
    const versions = paths
        .filter((path) => path.startsWith(prefix) && path.endsWith('.md') && !path.slice(prefix.length).includes('/'))
        .map((path) => basename(path, '.md'))
    return [...new Set(versions)].sort()
}

async function sync({ versions, readNotes, ops, dryRun }: SyncParams): Promise<SyncResult> {
    const result: SyncResult = { updated: [], unchanged: [], skipped: [], failed: [] }
    for (const version of versions) {
        if (!ReleaseTag.safeParse(version).success) {
            ops.log(`::warning::${version}: not a release version (X.Y.Z, X.Y.Z-rc.N or X.Y.Z-hotfix.N), skipped.`)
            result.skipped.push(version)
            continue
        }
        const outcome = await syncOne({ version, readNotes, ops, dryRun })
        result[outcome].push(version)
    }
    return result
}

async function syncOne({ version, readNotes, ops, dryRun }: { version: string } & Omit<SyncParams, 'versions'>): Promise<keyof SyncResult> {
    const release = await ops.viewRelease({ tag: version })
    if (release.status === 'missing') {
        ops.log(`::warning::${version}: no GitHub Release with this tag, so there is no body to update.`)
        return 'skipped'
    }
    if (release.status === 'error') {
        ops.log(`::error::${version}: could not read the GitHub Release: ${release.message}`)
        return 'failed'
    }
    if (release.isDraft) {
        ops.log(`${version}: the GitHub Release is a draft, skipped.`)
        return 'skipped'
    }
    const { data: notes, error: readError } = tryCatchSync(() => readNotes({ version }))
    if (readError !== null) {
        ops.log(`::error::${version}: could not read the release note file: ${readError.message}`)
        return 'failed'
    }
    const { data: next, error } = tryCatchSync(() => applyWrittenNotes({ body: release.body, notes }))
    if (next === null) {
        ops.log(`::error::${version}: ${error.message}`)
        return 'failed'
    }
    if (next === release.body) {
        ops.log(`${version}: the GitHub Release body already ${notes === undefined ? 'has no written notes' : 'starts with the written notes'}.`)
        return 'unchanged'
    }
    if (dryRun) {
        ops.log(`${version}: would set the GitHub Release body to:\n${next}`)
        return 'updated'
    }
    const edited = await ops.editRelease({ tag: version, body: next })
    if (edited !== undefined) {
        ops.log(`::error::${version}: could not edit the GitHub Release: ${edited}`)
        return 'failed'
    }
    ops.log(`${version}: ${notes === undefined ? 'removed the written notes from' : 'put the written notes at the top of'} the GitHub Release body.`)
    return 'updated'
}

const START_MARKER = '<!-- written-notes:start -->'
const END_MARKER = '<!-- written-notes:end -->'

export const releaseBody = { applyWrittenNotes, versionsFromChangedPaths, sync, START_MARKER, END_MARKER }

export type ReleaseView =
    | { status: 'found', body: string, isDraft: boolean }
    | { status: 'missing' }
    | { status: 'error', message: string }

export type ReleaseBodyOps = {
    viewRelease: (params: { tag: string }) => Promise<ReleaseView>
    editRelease: (params: { tag: string, body: string }) => Promise<string | undefined>
    log: (message: string) => void
}

export type SyncResult = {
    updated: string[]
    unchanged: string[]
    skipped: string[]
    failed: string[]
}

type SyncParams = {
    versions: string[]
    readNotes: (params: { version: string }) => string | undefined
    ops: ReleaseBodyOps
    dryRun: boolean
}
