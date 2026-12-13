import { describe, expect, it } from 'bun:test'
import { breakingChangesRollover } from './breaking-changes-rollover'

const entryFile = ({ id, release }: { id: string, release?: string }) => ({
    fileName: `${id}.md`,
    text: `---\nid: ${id}\ntitle: "${id} changed"\nadded: '2026-11-20'\n${release ? `release: ${release}\n` : ''}---\n\nBody of ${id}.\n`,
})

describe('rollover', () => {
    it('sets the release on unreleased entries that exist at the tag', () => {
        const result = breakingChangesRollover.rollover({
            files: [entryFile({ id: 'alpha' }), entryFile({ id: 'gamma' })],
            atTag: { ids: new Set(['alpha']), titles: new Set() },
            tag: '0.94.0',
        })
        expect(result.moved).toEqual(['alpha changed'])
        expect(result.updated).toHaveLength(1)
        expect(result.updated[0].fileName).toBe('alpha.md')
        expect(result.updated[0].text).toContain('\nrelease: 0.94.0\n---\n\nBody of alpha.\n')
    })

    it('leaves entries merged after the tag untouched', () => {
        const result = breakingChangesRollover.rollover({
            files: [entryFile({ id: 'gamma' })],
            atTag: { ids: new Set(['alpha']), titles: new Set() },
            tag: '0.94.0',
        })
        expect(result.moved).toEqual([])
        expect(result.updated).toEqual([])
    })

    it('never moves an entry that already shipped in an earlier release', () => {
        const result = breakingChangesRollover.rollover({
            files: [entryFile({ id: 'alpha', release: '0.93.0' })],
            atTag: { ids: new Set(['alpha']), titles: new Set() },
            tag: '0.94.0',
        })
        expect(result.moved).toEqual([])
    })

    it('files a hotfix entry under the hotfix tag', () => {
        const result = breakingChangesRollover.rollover({
            files: [entryFile({ id: 'beta' })],
            atTag: { ids: new Set(['beta']), titles: new Set() },
            tag: '0.93.0-hotfix.1',
        })
        expect(result.updated[0].text).toContain('release: 0.93.0-hotfix.1\n')
    })

    it('matches entries by title when the tag predates the entry files', () => {
        const result = breakingChangesRollover.rollover({
            files: [entryFile({ id: 'alpha' }), entryFile({ id: 'gamma' })],
            atTag: breakingChangesRollover.entriesAtTag({
                listing: '',
                unreleasedPage: '---\ntitle: Unreleased\n---\n\n## What has changed?\n\n#### alpha changed\n\nBody.\n\n#### What you need to do\n\nNothing.\n',
            }),
            tag: '0.94.0',
        })
        expect(result.moved).toEqual(['alpha changed'])
        expect(result.updated[0].fileName).toBe('alpha.md')
    })
})

describe('entriesAtTag', () => {
    it('uses the entry ids when the tag has entry files and ignores the page', () => {
        const atTag = breakingChangesRollover.entriesAtTag({
            listing: 'docs/install/reference/breaking-changes/entries/alpha.md\n',
            unreleasedPage: '#### gamma changed\n',
        })
        expect([...atTag.ids]).toEqual(['alpha'])
        expect(atTag.titles.size).toBe(0)
    })

    it('reads the entry headings of the unreleased page when the tag has no entry files', () => {
        const atTag = breakingChangesRollover.entriesAtTag({
            listing: '',
            unreleasedPage: '#### alpha changed\n\n#### What you need to do\n\n#### `AP_X` is removed\n',
        })
        expect(atTag.ids.size).toBe(0)
        expect([...atTag.titles]).toEqual(['alpha changed', '`AP_X` is removed'])
    })
})
