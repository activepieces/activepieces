import { describe, expect, it } from 'bun:test'
import { fakeCrowdin, renameFixtures } from './fake-crowdin'
import { jobSummary } from './job-summary'
import { PreTranslationEntry } from './rename-journal'
import { renameRun } from './rename-run'

const { dropboxPiece, collectJournalEntries } = renameFixtures

describe('jobSummary.renameSummary', () => {
    it('lists what was renamed, what needs review and what was skipped', async () => {
        const { crowdin } = fakeCrowdin.create()
        const { journalEntries, appendJournalEntry } = collectJournalEntries()
        const pieces = [dropboxPiece(), { ...dropboxPiece(), pieceName: 'community/brand-new' }]
        const totals = await renameRun.renamePieces({ crowdin, pieces, appendJournalEntry })

        const summary = jobSummary.renameSummary({ journalEntries, totals })

        expect(summary).toContain('1 renamed')
        expect(summary).toContain('| community/dropbox | Upload a file | Send a file | ja |')
        expect(summary).toContain('| community/brand-new | Upload a file | file-not-in-crowdin |')
    })
})

describe('jobSummary.afterSyncSummary', () => {
    it('lists the re-created strings and the pre-translation runs', () => {
        const summary = jobSummary.afterSyncSummary({
            journalEntries: [
                { kind: 'restore', status: 'restored', pieceName: 'community/clearbit', fileId: 5, stringId: 1, textBefore: { identifier: 'Company', text: 'Company' }, textAfter: { identifier: 'Company, e.g. "Stripe".', text: 'Company, e.g. "Stripe".' } },
                { kind: 'restore', status: 'kept-by-sync', pieceName: 'community/clearbit', fileId: 5, stringId: 2, textBefore: { identifier: 'Set to Yes.', text: 'Set to Yes.' }, textAfter: { identifier: 'Set to "Yes".', text: 'Set to "Yes".' } },
                { kind: 'pre-translation', status: 'finished', pieceName: '', preTranslationMethod: 'ai', languages: ['ja', 'de'], fileIds: [5, 6] },
            ],
            totals: { restored: 1, keptBySync: 1, notSynced: 0, preTranslated: 1, stillRunning: 0, failed: 0 },
        })

        expect(summary).toContain('Translations put back on re-created strings: 1. Kept by the sync: 1. Not synced yet: 0. Pre-translation runs finished: 1. Still running in Crowdin: 0. Failed: 0.')
        expect(summary).toContain('| community/clearbit | Company, e.g. "Stripe". | restored |')
        expect(summary).not.toContain('Set to "Yes".')
        expect(summary).toContain('| ai | ja, de | 2 | finished |')
    })
})

describe('jobSummary.afterSyncWarning', () => {
    it('names the still-running pre-translation and says Crowdin finishes it on its own', () => {
        const journalEntries = [preTranslationEntry({ method: 'tm', status: 'finished', id: 'tm-run' }), preTranslationEntry({ method: 'ai', status: 'still-running', id: 'ai-run' })]

        expect(jobSummary.afterSyncWarning({ journalEntries })).toBe('1 pre-translation run (ai ai-run) was still working in Crowdin when this step stopped waiting. Crowdin finishes it on its own, so nothing needs doing.')
    })

    it('names every still-running pre-translation', () => {
        const journalEntries = [preTranslationEntry({ method: 'tm', status: 'still-running', id: 'tm-run' }), preTranslationEntry({ method: 'ai', status: 'still-running', id: 'ai-run' })]

        expect(jobSummary.afterSyncWarning({ journalEntries })).toBe('2 pre-translation runs (tm tm-run, ai ai-run) were still working in Crowdin when this step stopped waiting. Crowdin finishes them on their own, so nothing needs doing.')
    })

    it('has nothing to warn about when every pre-translation ended', () => {
        const journalEntries = [preTranslationEntry({ method: 'tm', status: 'finished', id: 'tm-run' }), preTranslationEntry({ method: 'ai', status: 'error', id: 'ai-run' })]

        expect(jobSummary.afterSyncWarning({ journalEntries })).toBeUndefined()
    })
})

describe('jobSummary.undoSummary', () => {
    it('says how many renames went back and how many failed', () => {
        expect(jobSummary.undoSummary({ totals: { undone: 2, failed: 1 } })).toBe('## Crowdin rename undo\n\n2 renamed back, 1 failed.\n')
    })
})

function preTranslationEntry({ method, status, id }: { method: string, status: PreTranslationEntry['status'], id: string }): PreTranslationEntry {
    return { kind: 'pre-translation', pieceName: '', status, fileIds: [5], languages: ['ja'], preTranslationMethod: method, preTranslationId: id }
}
