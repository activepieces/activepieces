import { AfterSyncTotals } from './rename-after-sync'
import { JournalEntry, PendingEntry, PreTranslationEntry, RestoreEntry, SkipEntry } from './rename-journal'
import { RenameTotals } from './rename-run'
import { UndoTotals } from './rename-undo'

function renameSummary({ journalEntries, totals }: RenameSummaryParams): string {
    const renameEntries = journalEntries.filter((entry) => entry.kind === 'rename')
    const keptForReview = renameEntries.filter((entry) => entry.needsReview === true && entry.status === 'renamed')
    const onlyNewInCrowdin = journalEntries.filter((entry): entry is SkipEntry => entry.kind === 'skip' && entry.status === 'only-new-in-crowdin')
    const notRenamed = journalEntries.filter((entry): entry is Exclude<JournalEntry, PendingEntry> => (entry.kind === 'skip' && entry.status !== 'only-new-in-crowdin') || entry.status === 'error' || entry.status === 'precondition-failed')
    const totalsSentence = `${totals.renamed} renamed, ${totals.skipped} skipped, ${totals.failed} failed.`
    const keptForReviewTable = keptForReview.length === 0 ? [] : [
        '',
        '### Translations kept after a rewording (a Crowdin issue asks a translator to review each)',
        '',
        '| Piece | Old English | New English | Languages |',
        '|---|---|---|---|',
        ...keptForReview.map((entry) => `| ${entry.pieceName} | ${tableCell(entry.textBefore.text)} | ${tableCell(entry.textAfter.text)} | ${entry.keptLanguages.join(', ')} |`),
    ]
    const notRenamedTable = notRenamed.length === 0 ? [] : [
        '',
        '### Not renamed',
        '',
        '| Piece | Old English | Reason |',
        '|---|---|---|',
        ...notRenamed.map((entry) => `| ${entry.pieceName} | ${tableCell('textBefore' in entry ? entry.textBefore.text : undefined)} | ${entry.kind === 'skip' ? entry.status : `${entry.kind} ${entry.status}: ${tableCell(entry.message)}`} |`),
    ]
    const onlyNewInCrowdinTable = onlyNewInCrowdin.length === 0 ? [] : [
        '',
        '### Crowdin holds only the new English',
        '',
        'Nothing was written for these. Either an earlier run already renamed the string, or a Crowdin sync replaced the string and its translations are gone. If an earlier run stopped part-way through a rewording, translations of the old English may still be on the string: check that run\'s journal.',
        '',
        '| Piece | Old English | New English |',
        '|---|---|---|',
        ...onlyNewInCrowdin.map((entry) => `| ${entry.pieceName} | ${tableCell(entry.textBefore.text)} | ${tableCell(entry.textAfter.text)} |`),
    ]
    return [RENAME_HEADING, '', totalsSentence, ...keptForReviewTable, ...notRenamedTable, ...onlyNewInCrowdinTable, ''].join('\n')
}

function afterSyncSummary({ journalEntries, totals }: { journalEntries: JournalEntry[], totals: AfterSyncTotals }): string {
    const restoreEntries = journalEntries.filter((entry): entry is RestoreEntry => entry.kind === 'restore' && entry.status !== 'kept-by-sync')
    const preTranslationEntries = journalEntries.filter((entry) => entry.kind === 'pre-translation')
    const totalsSentence = `Translations put back on re-created strings: ${totals.restored}. Kept by the sync: ${totals.keptBySync}. Not synced yet: ${totals.notSynced}. Pre-translation runs finished: ${totals.preTranslated}. Still running in Crowdin: ${totals.stillRunning}. Failed: ${totals.failed}.`
    const restoreTable = restoreEntries.length === 0 ? [] : [
        '',
        '### Strings the Crowdin sync re-created',
        '',
        '| Piece | New English | Result |',
        '|---|---|---|',
        ...restoreEntries.map((entry) => `| ${entry.pieceName} | ${tableCell(entry.textAfter.text)} | ${entry.status}${entry.message === undefined ? '' : `: ${tableCell(entry.message)}`} |`),
    ]
    const preTranslationTable = preTranslationEntries.length === 0 ? [] : [
        '',
        '### Pre-translation of the languages the renames left untranslated',
        '',
        '| Method | Languages | Files | Result |',
        '|---|---|---|---|',
        ...preTranslationEntries.map((entry) => `| ${entry.preTranslationMethod} | ${entry.languages.join(', ')} | ${entry.fileIds.length} | ${entry.status}${entry.message === undefined ? '' : `: ${tableCell(entry.message)}`} |`),
    ]
    return [`${RENAME_HEADING} after the sync`, '', totalsSentence, ...restoreTable, ...preTranslationTable, ''].join('\n')
}

function afterSyncWarning({ journalEntries }: { journalEntries: JournalEntry[] }): string | undefined {
    const stillRunning = journalEntries.filter((entry): entry is PreTranslationEntry => entry.kind === 'pre-translation' && entry.status === 'still-running')
    if (stillRunning.length === 0) {
        return undefined
    }
    const runs = stillRunning.map((entry) => `${entry.preTranslationMethod} ${entry.preTranslationId}`).join(', ')
    return stillRunning.length === 1
        ? `1 pre-translation run (${runs}) was still working in Crowdin when this step stopped waiting. Crowdin finishes it on its own, so nothing needs doing.`
        : `${stillRunning.length} pre-translation runs (${runs}) were still working in Crowdin when this step stopped waiting. Crowdin finishes them on their own, so nothing needs doing.`
}

function undoSummary({ totals }: { totals: UndoTotals }): string {
    return `${RENAME_HEADING} undo\n\n${totals.undone} renamed back, ${totals.failed} failed.\n`
}

function noticeSummary({ notice }: { notice: string }): string {
    return `${RENAME_HEADING}\n\n${notice}\n`
}

function tableCell(text: string | undefined): string {
    const oneLineText = (text ?? '').replace(/\s+/g, ' ').replace(/\|/g, '\\|')
    return oneLineText.length > MAX_TABLE_CELL_LENGTH ? `${oneLineText.slice(0, MAX_TABLE_CELL_LENGTH)}…` : oneLineText
}

const RENAME_HEADING = '## Crowdin rename'
const MAX_TABLE_CELL_LENGTH = 120

export const jobSummary = { renameSummary, afterSyncSummary, afterSyncWarning, undoSummary, noticeSummary }

type RenameSummaryParams = {
    journalEntries: JournalEntry[]
    totals: RenameTotals
}
