import { appendFileSync, existsSync, readFileSync } from 'fs'
import { SourceStringsModel } from '@crowdin/crowdin-api-client'
import { EditKind, SkipReason, TranslationToRestore } from './rename-plan'

function appenderTo({ journalFile }: { journalFile: string }): AppendJournalEntry {
    return (entry) => appendFileSync(journalFile, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`)
}

function readEntries({ journalFile }: { journalFile: string }): JournalEntry[] {
    if (!existsSync(journalFile)) {
        return []
    }
    return readFileSync(journalFile, 'utf8').split('\n').filter((jsonLine) => jsonLine.length > 0).map((jsonLine) => {
        const entry: JournalEntry = JSON.parse(jsonLine)
        return entry
    })
}

function renameIdentityOf({ entry }: { entry: RenameEntry | PendingEntry | ReviewIssueEntry }): string {
    return `${entry.stringId}\u0000${entry.textBefore.text}\u0000${entry.textAfter.text}`
}

export const renameJournal = { appenderTo, readEntries, renameIdentityOf }

export type JournalEntry = RenameEntry | PendingEntry | SkipEntry | CleanupEntry | ReviewIssueEntry | UndoEntry | PieceErrorEntry | RestoreEntry | PreTranslationEntry

export type RenameEntry = {
    kind: 'rename'
    pieceName: string
    status: 'renamed' | 'error' | 'precondition-failed'
    at?: string
    fileId: number
    stringId: number
    textBefore: IdentifierAndText
    textAfter: IdentifierAndText
    updateOption: SourceStringsModel.UpdateOption
    editKind: EditKind
    keptLanguages: string[]
    languagesLeftUntranslated?: string[]
    translationsToRestore?: TranslationToRestore[]
    languagesWaitingForReview?: string[]
    translationIdsToReapproveOnUndo: number[]
    needsReview: boolean
    message?: string
}

export type PendingEntry = Omit<RenameEntry, 'kind' | 'status' | 'message'> & {
    kind: 'pending'
    status: 'patching'
}

export type SkipEntry = {
    kind: 'skip'
    pieceName: string
    status: SkipReason | 'file-not-in-crowdin' | 'file-ambiguous'
    at?: string
    textBefore: IdentifierAndText
    textAfter: IdentifierAndText
}

export type CleanupEntry = {
    kind: 'cleanup'
    pieceName: string
    status: 'deleted' | 'error'
    at?: string
    fileId: number
    stringId: number
    language?: string
    message: string
}

export type ReviewIssueEntry = {
    kind: 'review-issue'
    pieceName: string
    status: 'opening' | 'opened' | 'error'
    at?: string
    fileId: number
    stringId: number
    language: string
    textBefore: IdentifierAndText
    textAfter: IdentifierAndText
    reviewIssueReference: string
    reviewIssueId?: number
    message?: string
}

export type UndoEntry = {
    kind: 'undo'
    pieceName: string
    status: 'undone' | 'already-undone' | 'precondition-failed' | 'error'
    at?: string
    fileId: number
    stringId: number
    textBefore: IdentifierAndText
    textAfter: IdentifierAndText
    message?: string
}

export type PieceErrorEntry = {
    kind: 'piece-error'
    pieceName: string
    status: 'error'
    at?: string
    fileId: number
    message: string
}

export type RestoreEntry = {
    kind: 'restore'
    pieceName: string
    status: 'restored' | 'kept-by-sync' | 'not-synced' | 'error'
    at?: string
    fileId: number
    stringId: number
    textBefore: IdentifierAndText
    textAfter: IdentifierAndText
    recreatedStringId?: number
    languages?: string[]
    message?: string
}

export type PreTranslationEntry = {
    kind: 'pre-translation'
    pieceName: string
    status: 'finished' | 'still-running' | 'error'
    at?: string
    fileIds: number[]
    languages: string[]
    preTranslationMethod: string
    preTranslationId?: string
    message?: string
}

export type IdentifierAndText = {
    identifier: string
    text: string
}

export type AppendJournalEntry = (entry: JournalEntry) => void
