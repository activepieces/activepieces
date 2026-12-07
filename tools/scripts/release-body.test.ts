import { describe, expect, it } from 'bun:test'
import { releaseBody, ReleaseBodyOps, ReleaseView } from './release-body'

const START = releaseBody.START_MARKER
const END = releaseBody.END_MARKER
const PR_LIST = '## What\'s Changed\n* feat: something by @someone in #1\n\n**Full Changelog**: https://github.com/activepieces/activepieces/compare/0.96.0...0.97.0'
const NOTES = '## Highlights\n\nUpgrade from 0.96.x directly.'
const NOTES_V2 = '## Highlights\n\nUpgrade from 0.95.x directly.\n\nReview the queue settings.'

const fakeOps = ({ releases }: { releases: Record<string, ReleaseView> }): FakeOps => {
    const edits: { tag: string, body: string }[] = []
    const logs: string[] = []
    const ops: ReleaseBodyOps = {
        viewRelease: async ({ tag }) => releases[tag] ?? { status: 'missing' },
        editRelease: async ({ tag, body }) => {
            edits.push({ tag, body })
            return undefined
        },
        log: (message) => logs.push(message),
    }
    return { ops, edits, logs }
}

describe('releaseBody.applyWrittenNotes', () => {
    it('inserts the notes between markers above the PR list', () => {
        expect(releaseBody.applyWrittenNotes({ body: PR_LIST, notes: NOTES })).toBe(`${START}\n${NOTES}\n${END}\n\n${PR_LIST}`)
    })

    it('replaces only what is between the markers', () => {
        const once = releaseBody.applyWrittenNotes({ body: PR_LIST, notes: NOTES })
        expect(releaseBody.applyWrittenNotes({ body: once, notes: NOTES_V2 })).toBe(`${START}\n${NOTES_V2}\n${END}\n\n${PR_LIST}`)
    })

    it('keeps text before and after the markers when they are not at the top', () => {
        const body = `Intro by hand.\n\n${START}\nold notes\n${END}\n\nOutro by hand.\n${PR_LIST}`
        expect(releaseBody.applyWrittenNotes({ body, notes: NOTES })).toBe(`Intro by hand.\n\n${START}\n${NOTES}\n${END}\n\nOutro by hand.\n${PR_LIST}`)
    })

    it('is idempotent', () => {
        const once = releaseBody.applyWrittenNotes({ body: PR_LIST, notes: NOTES })
        expect(releaseBody.applyWrittenNotes({ body: once, notes: NOTES })).toBe(once)
        const removed = releaseBody.applyWrittenNotes({ body: once, notes: undefined })
        expect(releaseBody.applyWrittenNotes({ body: removed, notes: undefined })).toBe(removed)
    })

    it('removes the marker block when the notes are gone, restoring the original body', () => {
        const once = releaseBody.applyWrittenNotes({ body: PR_LIST, notes: NOTES })
        expect(releaseBody.applyWrittenNotes({ body: once, notes: undefined })).toBe(PR_LIST)
        expect(releaseBody.applyWrittenNotes({ body: once, notes: '  \n ' })).toBe(PR_LIST)
    })

    it('leaves a body without markers unchanged when there are no notes', () => {
        expect(releaseBody.applyWrittenNotes({ body: PR_LIST, notes: undefined })).toBe(PR_LIST)
        expect(releaseBody.applyWrittenNotes({ body: PR_LIST, notes: '' })).toBe(PR_LIST)
    })

    it('writes only the marker block into an empty body', () => {
        const once = releaseBody.applyWrittenNotes({ body: '', notes: NOTES })
        expect(once).toBe(`${START}\n${NOTES}\n${END}`)
        expect(releaseBody.applyWrittenNotes({ body: once, notes: NOTES })).toBe(once)
        expect(releaseBody.applyWrittenNotes({ body: once, notes: undefined })).toBe('')
    })

    it('trims the notes', () => {
        expect(releaseBody.applyWrittenNotes({ body: PR_LIST, notes: `\n\n${NOTES}\n\n` })).toBe(`${START}\n${NOTES}\n${END}\n\n${PR_LIST}`)
    })

    it('keeps CRLF line endings in a CRLF body', () => {
        const crlf = PR_LIST.replace(/\n/g, '\r\n')
        const once = releaseBody.applyWrittenNotes({ body: crlf, notes: NOTES })
        expect(once).toBe(`${START}\r\n${NOTES.replace(/\n/g, '\r\n')}\r\n${END}\r\n\r\n${crlf}`)
        expect(once.replace(/\r\n/g, '').includes('\n')).toBe(false)
        expect(releaseBody.applyWrittenNotes({ body: once, notes: NOTES })).toBe(once)
        expect(releaseBody.applyWrittenNotes({ body: once, notes: NOTES_V2 })).toBe(`${START}\r\n${NOTES_V2.replace(/\n/g, '\r\n')}\r\n${END}\r\n\r\n${crlf}`)
        expect(releaseBody.applyWrittenNotes({ body: once, notes: undefined })).toBe(crlf)
    })

    it('replaces a marker block GitHub stored with CRLF', () => {
        const body = `${START}\r\nold\r\n${END}\r\n\r\n${PR_LIST.replace(/\n/g, '\r\n')}`
        expect(releaseBody.applyWrittenNotes({ body, notes: 'new' })).toBe(`${START}\r\nnew\r\n${END}\r\n\r\n${PR_LIST.replace(/\n/g, '\r\n')}`)
    })

    it('refuses an end marker without a start marker, or markers in the wrong order', () => {
        expect(() => releaseBody.applyWrittenNotes({ body: `${END}\n${PR_LIST}`, notes: NOTES })).toThrow()
        expect(() => releaseBody.applyWrittenNotes({ body: `${START}\n${PR_LIST}`, notes: NOTES })).toThrow()
        expect(() => releaseBody.applyWrittenNotes({ body: `${END}\nx\n${START}\n${PR_LIST}`, notes: undefined })).toThrow()
    })

    it('refuses notes that contain a marker', () => {
        expect(() => releaseBody.applyWrittenNotes({ body: PR_LIST, notes: `a\n${END}\nb` })).toThrow()
    })
})

describe('releaseBody.versionsFromChangedPaths', () => {
    it('keeps release note files directly in the notes folder, deduplicated and sorted', () => {
        const versions = releaseBody.versionsFromChangedPaths({
            notesDir: 'docs/install/reference/releases',
            paths: [
                'docs/install/reference/releases/0.97.0.md',
                'docs/install/reference/releases/0.96.1-hotfix.1.md',
                'docs/install/reference/releases/0.97.0.md',
                'docs/install/reference/releases/assets/0.97.0.md',
                'docs/install/reference/releases/notes.txt',
                'docs/install/reference/releases-old/0.95.0.md',
                'releases.json',
            ],
        })
        expect(versions).toEqual(['0.96.1-hotfix.1', '0.97.0'])
    })

    it('accepts a notes folder with a trailing slash', () => {
        expect(releaseBody.versionsFromChangedPaths({ notesDir: 'notes/', paths: ['notes/0.97.0.md'] })).toEqual(['0.97.0'])
    })
})

describe('releaseBody.sync', () => {
    it('updates, leaves unchanged, skips missing and draft releases, and reports failures', async () => {
        const { ops, edits, logs } = fakeOps({
            releases: {
                '0.97.0': { status: 'found', body: PR_LIST, isDraft: false },
                '0.96.0': { status: 'found', body: `${START}\n${NOTES}\n${END}\n\n${PR_LIST}`, isDraft: false },
                '0.95.0': { status: 'found', body: PR_LIST, isDraft: true },
                '0.94.0': { status: 'error', message: 'HTTP 502' },
                '0.93.0': { status: 'found', body: `${START}\nold\n${END}\n\n${PR_LIST}`, isDraft: false },
            },
        })
        const notes: Record<string, string> = { '0.97.0': NOTES, '0.96.0': NOTES, '0.95.0': NOTES, '0.94.0': NOTES, '0.92.0': NOTES }
        const result = await releaseBody.sync({
            versions: ['0.97.0', '0.96.0', '0.95.0', '0.94.0', '0.93.0', '0.92.0', 'README'],
            readNotes: ({ version }) => notes[version],
            ops,
            dryRun: false,
        })
        expect(result).toEqual({ updated: ['0.97.0', '0.93.0'], unchanged: ['0.96.0'], skipped: ['0.95.0', '0.92.0', 'README'], failed: ['0.94.0'] })
        expect(edits).toEqual([
            { tag: '0.97.0', body: `${START}\n${NOTES}\n${END}\n\n${PR_LIST}` },
            { tag: '0.93.0', body: PR_LIST },
        ])
        expect(logs.some((line) => line.startsWith('::warning::0.92.0: no GitHub Release'))).toBe(true)
        expect(logs.some((line) => line.startsWith('::error::0.94.0'))).toBe(true)
    })

    it('fails a release whose markers are broken or whose edit is refused, and carries on with the rest', async () => {
        const { ops, edits } = fakeOps({
            releases: {
                'broken': { status: 'found', body: `${END}\n${PR_LIST}`, isDraft: false },
                '0.97.0': { status: 'found', body: PR_LIST, isDraft: false },
            },
        })
        const result = await releaseBody.sync({
            versions: ['0.97.0-rc.1', '0.97.0'],
            readNotes: () => NOTES,
            ops: {
                ...ops,
                viewRelease: async ({ tag }) => ops.viewRelease({ tag: tag === '0.97.0-rc.1' ? 'broken' : tag }),
            },
            dryRun: false,
        })
        expect(result.failed).toEqual(['0.97.0-rc.1'])
        expect(result.updated).toEqual(['0.97.0'])
        expect(edits.map((edit) => edit.tag)).toEqual(['0.97.0'])

        const refused = fakeOps({ releases: {} })
        const refusedResult = await releaseBody.sync({
            versions: ['0.97.0'],
            readNotes: () => NOTES,
            ops: { ...refused.ops, viewRelease: async () => ({ status: 'found', body: PR_LIST, isDraft: false }), editRelease: async () => 'HTTP 403' },
            dryRun: false,
        })
        expect(refusedResult.failed).toEqual(['0.97.0'])
    })

    it('fails only the release whose note file cannot be read', async () => {
        const { ops, edits } = fakeOps({ releases: { '0.97.0': { status: 'found', body: PR_LIST, isDraft: false }, '0.96.0': { status: 'found', body: PR_LIST, isDraft: false } } })
        const result = await releaseBody.sync({
            versions: ['0.96.0', '0.97.0'],
            readNotes: ({ version }) => {
                if (version === '0.96.0') {
                    throw new Error('0.96.0.md: missing YAML front-matter between --- lines')
                }
                return NOTES
            },
            ops,
            dryRun: false,
        })
        expect(result.failed).toEqual(['0.96.0'])
        expect(result.updated).toEqual(['0.97.0'])
        expect(edits.map((edit) => edit.tag)).toEqual(['0.97.0'])
    })

    it('edits nothing in a dry run', async () => {
        const { ops, edits, logs } = fakeOps({ releases: { '0.97.0': { status: 'found', body: PR_LIST, isDraft: false } } })
        const result = await releaseBody.sync({ versions: ['0.97.0'], readNotes: () => NOTES, ops, dryRun: true })
        expect(result.updated).toEqual(['0.97.0'])
        expect(edits).toEqual([])
        expect(logs.some((line) => line.includes(`would set the GitHub Release body to:\n${START}`))).toBe(true)
    })
})

type FakeOps = {
    ops: ReleaseBodyOps
    edits: { tag: string, body: string }[]
    logs: string[]
}
