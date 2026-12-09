import { describe, expect, it } from 'bun:test'
import { SendRequest } from './crowdin-http-client'
import { crowdinProjectApi } from './crowdin-project-api'
import { Clock, renameAfterSync } from './rename-after-sync'
import { JournalEntry, PreTranslationEntry, RenameEntry } from './rename-journal'

describe('renameAfterSync.finishRenames for a string the Crowdin sync re-created', () => {
    it('puts the kept human translation back without its approval after a rewording, drops the new machine translation and opens the review issue again', async () => {
        const fake = createFakeCrowdin({ oldStringExists: false })

        const { totals, journalEntries } = await finishRenames({ fake, renameJournalEntries: [renamedEntry({ updateOption: 'keep_translations' }), openedReviewIssueEntry()] })

        expect(fake.writes).toEqual([
            'DELETE /translations/71',
            'POST /translations 7 ja 会社名',
            'POST /comments 7 ja',
        ])
        expect(totals).toMatchObject({ restored: 1, failed: 0 })
        expect(journalEntries.find(({ kind }) => kind === 'restore')).toMatchObject({ status: 'restored', stringId: 1, recreatedStringId: 7, languages: ['ja'] })
    })

    it('puts the kept translation back with its approval after a same-words edit, in place of the machine translation', async () => {
        const fake = createFakeCrowdin({ oldStringExists: false })

        const { totals } = await finishRenames({ fake, renameJournalEntries: [renamedEntry({ updateOption: 'keep_translations_and_approvals' })] })

        expect(fake.writes).toEqual([
            'DELETE /translations/71',
            'POST /translations 7 ja 会社名',
            'POST /approvals 500',
        ])
        expect(totals).toMatchObject({ restored: 1, failed: 0 })
    })

    it('does not add a translation the string already has', async () => {
        const fake = createFakeCrowdin({ oldStringExists: false, translationsOfRecreatedString: [{ id: 72, text: '会社名', user: { username: 'translator' } }] })

        await finishRenames({ fake, renameJournalEntries: [renamedEntry({ updateOption: 'keep_translations_and_approvals' })] })

        expect(fake.writes).toEqual(['POST /approvals 72'])
    })

    it('restores nothing when the file holds the new English twice', async () => {
        const fake = createFakeCrowdin({ oldStringExists: false, duplicateNewEnglish: true })

        const { totals, journalEntries } = await finishRenames({ fake, renameJournalEntries: [renamedEntry({ updateOption: 'keep_translations' })] })

        expect(fake.writes).toEqual([])
        expect(totals).toMatchObject({ restored: 0, failed: 1 })
        expect(journalEntries.find(({ kind }) => kind === 'restore')).toMatchObject({ status: 'error' })
    })
})

describe('renameAfterSync.finishRenames when the re-created string changed during the wait', () => {
    it('leaves a language alone when a person already approved a translation on the re-created string', async () => {
        const fake = createFakeCrowdin({ oldStringExists: false, approvalsOfRecreatedString: [{ id: 950, translationId: 71, user: { username: 'translator' } }] })

        const { totals, journalEntries } = await finishRenames({ fake, renameJournalEntries: [renamedEntry({ updateOption: 'keep_translations' }), openedReviewIssueEntry()] })

        expect(fake.writes).toEqual([])
        expect(totals).toMatchObject({ restored: 1, failed: 0 })
        expect(journalEntries.find(({ kind }) => kind === 'restore')).toMatchObject({ languages: [], message: 'left ja as it is: a person already approved a translation on the new string' })
    })

    it('still puts the translation back when only Crowdin approved its own translation', async () => {
        const fake = createFakeCrowdin({ oldStringExists: false, approvalsOfRecreatedString: [{ id: 950, translationId: 71, user: { username: 'abuaboud' } }] })

        await finishRenames({ fake, renameJournalEntries: [renamedEntry({ updateOption: 'keep_translations' })] })

        expect(fake.writes).toEqual(['DELETE /translations/71', 'POST /translations 7 ja 会社名'])
    })

    it('opens the review issue again for a language that was already waiting for review before this rename', async () => {
        const fake = createFakeCrowdin({ oldStringExists: false })

        await finishRenames({ fake, renameJournalEntries: [{ ...renamedEntry({ updateOption: 'keep_translations' }), languagesWaitingForReview: ['ja'] }] })

        expect(fake.writes).toEqual(['DELETE /translations/71', 'POST /translations 7 ja 会社名', 'POST /comments 7 ja'])
    })
})

describe('renameAfterSync.finishRenames while waiting for the sync', () => {
    it('waits for Crowdin to finish its own pre-translation of the re-created string before putting the translation back', async () => {
        const fake = createFakeCrowdin({ oldStringExists: false, recreatedAt: '2026-11-29T20:12:50Z' })
        const clock = fakeClock()

        await finishRenames({ fake, renameJournalEntries: [renamedEntry({ updateOption: 'keep_translations' })], clock })

        expect(clock.waitedMinutes()).toBeCloseTo(4 + 50 / 60)
        expect(fake.writes[0]).toBe('DELETE /translations/71')
    })

    it('keeps waiting while the sync has removed the old string but not yet added the new one', async () => {
        const fake = createFakeCrowdin({ oldStringExists: false, listingsBeforeNewStringAppears: 1 })
        const clock = fakeClock()

        const { totals } = await finishRenames({ fake, renameJournalEntries: [renamedEntry({ updateOption: 'keep_translations' })], clock })

        expect(totals).toMatchObject({ restored: 1, failed: 0 })
        expect(clock.waitedMinutes()).toBe(0.5)
    })

    it('writes nothing when the sync kept the renamed string', async () => {
        const fake = createFakeCrowdin({ oldStringExists: true, revisionDates: ['2026-11-29T20:12:00+00:00', '2026-11-29T20:23:33+00:00'] })

        const { totals, journalEntries } = await finishRenames({ fake, renameJournalEntries: [renamedEntry({ updateOption: 'keep_translations' })] })

        expect(fake.writes).toEqual([])
        expect(totals).toMatchObject({ keptBySync: 1, restored: 0, failed: 0 })
        expect(journalEntries.find(({ kind }) => kind === 'restore')).toMatchObject({ status: 'kept-by-sync' })
    })

    it('ignores the file revisions of the renames themselves', async () => {
        const fake = createFakeCrowdin({ oldStringExists: true, revisionDates: ['2026-11-29T20:12:30+00:00'] })

        const { totals } = await finishRenames({ fake, renameJournalEntries: [renamedEntry({ updateOption: 'keep_translations' }), { ...openedReviewIssueEntry(), at: '2026-11-29T20:12:40.000Z' }] })

        expect(totals).toMatchObject({ keptBySync: 0, notSynced: 1 })
    })

    it('gives up after 30 minutes without a sync and writes nothing', async () => {
        const fake = createFakeCrowdin({ oldStringExists: true, revisionDates: [] })
        const clock = fakeClock()

        const { totals, journalEntries } = await finishRenames({ fake, renameJournalEntries: [renamedEntry({ updateOption: 'keep_translations' })], clock })

        expect(fake.writes).toEqual([])
        expect(totals).toMatchObject({ notSynced: 1, restored: 0, failed: 0 })
        expect(clock.waitedMinutes()).toBe(30)
        expect(journalEntries.find(({ kind }) => kind === 'restore')).toMatchObject({ status: 'not-synced' })
    })

    it('does not wait when no renamed string may be re-created', async () => {
        const fake = createFakeCrowdin({ oldStringExists: true, revisionDates: [] })
        const clock = fakeClock()

        const { totals } = await finishRenames({ fake, renameJournalEntries: [renamedEntry({ updateOption: 'keep_translations', translationsToRestore: [] })], clock })

        expect(fake.reads).toEqual([])
        expect(clock.waitedMinutes()).toBe(0)
        expect(totals).toMatchObject({ restored: 0, notSynced: 0, preTranslated: 0, failed: 0 })
    })
})

describe('renameAfterSync.finishRenames pre-translation', () => {
    it('runs the project TM step and then its AI step on the files and languages the renames left untranslated', async () => {
        const fake = createFakeCrowdin({ oldStringExists: true })

        const { totals, journalEntries } = await finishRenames({
            fake,
            renameJournalEntries: [
                renamedEntry({ updateOption: 'clear_translations_and_approvals', translationsToRestore: [], languagesLeftUntranslated: ['ja', 'de'] }),
                { ...renamedEntry({ updateOption: 'keep_translations', translationsToRestore: [], languagesLeftUntranslated: ['fr'] }), stringId: 2, fileId: 6 },
            ],
        })

        expect(fake.writes).toEqual([
            'POST /pre-translations {"fileIds":[5,6],"scope":"untranslated","method":"tm","languageIds":["ja","de","fr"],"autoApproveOption":"none","translateWithPerfectMatchOnly":false}',
            'POST /pre-translations {"fileIds":[5,6],"scope":"untranslated","method":"ai","aiPromptId":489345,"languageIds":["ja","fr"],"autoApproveOption":"none"}',
        ])
        expect(totals).toMatchObject({ preTranslated: 2, stillRunning: 0, failed: 0 })
        expect(journalEntries.filter(({ kind }) => kind === 'pre-translation').map(({ status }) => status)).toEqual(['finished', 'finished'])
    })

    it.each(['failed', 'canceled'])('counts a %s pre-translation as failed', async (preTranslationStatus) => {
        const fake = createFakeCrowdin({ oldStringExists: true, preTranslationStatus })

        const { totals, journalEntries } = await finishRenames({ fake, renameJournalEntries: [renamedEntry({ updateOption: 'clear_translations_and_approvals', translationsToRestore: [], languagesLeftUntranslated: ['ja'] })] })

        expect(totals).toMatchObject({ preTranslated: 0, stillRunning: 0, failed: 2 })
        expect(journalEntries.filter((entry): entry is PreTranslationEntry => entry.kind === 'pre-translation').map(({ message }) => message)).toEqual([`pre-translation ${preTranslationStatus}`, `pre-translation ${preTranslationStatus}`])
    })

    it('counts a pre-translation Crowdin never started within 60 minutes as failed, not still running', async () => {
        const fake = createFakeCrowdin({ oldStringExists: true, preTranslationStatus: 'created' })
        const clock = fakeClock()

        const { totals, journalEntries } = await finishRenames({ fake, renameJournalEntries: [renamedEntry({ updateOption: 'clear_translations_and_approvals', translationsToRestore: [], languagesLeftUntranslated: ['ja'] })], clock })

        expect(clock.waitedMinutes()).toBe(120)
        expect(totals).toMatchObject({ preTranslated: 0, stillRunning: 0, failed: 2 })
        expect(journalEntries.filter((entry): entry is PreTranslationEntry => entry.kind === 'pre-translation').map(({ message }) => message)).toEqual(['pre-translation still created after 60 minutes', 'pre-translation still created after 60 minutes'])
    })

    it('waits 60 minutes for each pre-translation, then counts one Crowdin is still working on as still running, not failed', async () => {
        const fake = createFakeCrowdin({ oldStringExists: true, preTranslationStatus: 'in_progress' })
        const clock = fakeClock()

        const { totals, journalEntries } = await finishRenames({ fake, renameJournalEntries: [renamedEntry({ updateOption: 'clear_translations_and_approvals', translationsToRestore: [], languagesLeftUntranslated: ['ja'] })], clock })

        expect(clock.waitedMinutes()).toBe(120)
        expect(totals).toMatchObject({ preTranslated: 0, stillRunning: 2, failed: 0 })
        expect(journalEntries.filter(({ kind }) => kind === 'pre-translation').map(({ status }) => status)).toEqual(['still-running', 'still-running'])
    })

    it('does nothing when no rename left a language untranslated', async () => {
        const fake = createFakeCrowdin({ oldStringExists: true })

        await finishRenames({ fake, renameJournalEntries: [renamedEntry({ updateOption: 'keep_translations_and_approvals', translationsToRestore: [], languagesLeftUntranslated: [] })] })

        expect(fake.reads).toEqual([])
    })
})

describe('renameAfterSync.preTranslationRequestsOf', () => {
    it('skips the steps the project turned off and the AI prompts with none of the languages', () => {
        const requests = renameAfterSync.preTranslationRequestsOf({
            projectSettings: {
                tmPreTranslate: { enabled: false, autoApproveOption: 'all', minimumMatchRatio: 'perfect' },
                aiPreTranslate: { enabled: true, aiPrompts: [{ aiPromptId: 1, languageIds: ['fr'] }, { aiPromptId: 2, languageIds: ['ja', 'de'] }] },
            },
            fileIds: [5],
            languages: ['ja'],
        })

        expect(requests).toEqual([{ fileIds: [5], scope: 'untranslated', method: 'ai', aiPromptId: 2, languageIds: ['ja'], autoApproveOption: 'none' }])
    })

    it('asks for perfect TM matches only when the project does', () => {
        const requests = renameAfterSync.preTranslationRequestsOf({
            projectSettings: { tmPreTranslate: { enabled: true, autoApproveOption: 'none', minimumMatchRatio: 'perfect' } },
            fileIds: [5],
            languages: ['ja'],
        })

        expect(requests.map(({ translateWithPerfectMatchOnly }) => translateWithPerfectMatchOnly)).toEqual([true])
    })
})

async function finishRenames({ fake, renameJournalEntries, clock = fakeClock() }: { fake: FakeCrowdin, renameJournalEntries: JournalEntry[], clock?: Clock }) {
    const journalEntries: JournalEntry[] = []
    const totals = await renameAfterSync.finishRenames({ crowdin: fake.crowdin, renameJournalEntries, appendJournalEntry: (entry) => journalEntries.push(entry), clock })
    return { totals, journalEntries }
}

function renamedEntry({ updateOption, translationsToRestore = [{ language: 'ja', text: '会社名', approved: true }], languagesLeftUntranslated = [] }: RenamedEntryParams): RenameEntry {
    return {
        kind: 'rename',
        status: 'renamed',
        at: '2026-11-29T20:12:00.500Z',
        pieceName: 'community/clearbit',
        fileId: 5,
        stringId: 1,
        textBefore: { identifier: 'Company name', text: 'Company name' },
        textAfter: { identifier: `"${NEW_ENGLISH}"`, text: NEW_ENGLISH },
        updateOption,
        editKind: 'reworded',
        keptLanguages: [],
        languagesLeftUntranslated,
        translationsToRestore,
        translationIdsToReapproveOnUndo: [],
        needsReview: false,
    }
}

function openedReviewIssueEntry(): JournalEntry {
    return {
        kind: 'review-issue',
        status: 'opened',
        at: '2026-11-29T20:12:01.000Z',
        pieceName: 'community/clearbit',
        fileId: 5,
        stringId: 1,
        language: 'ja',
        textBefore: { identifier: 'Company name', text: 'Company name' },
        textAfter: { identifier: `"${NEW_ENGLISH}"`, text: NEW_ENGLISH },
        reviewIssueReference: 'ja-review-issue-reference',
        reviewIssueId: 300,
    }
}

function fakeClock(): Clock & { waitedMinutes: () => number } {
    let now = Date.parse('2026-11-29T20:13:00Z')
    let waited = 0
    return {
        now: () => now,
        sleep: async (milliseconds) => {
            now += milliseconds
            waited += milliseconds
        },
        waitedMinutes: () => waited / 60000,
    }
}

function createFakeCrowdin({
    oldStringExists,
    revisionDates = [],
    translationsOfRecreatedString = [{ id: 71, text: '機械の訳', user: { username: 'abuaboud' } }],
    duplicateNewEnglish = false,
    preTranslationStatus = 'finished',
    recreatedAt = '2026-11-29T20:00:00Z',
    listingsBeforeNewStringAppears = 0,
    approvalsOfRecreatedString = [],
}: FakeCrowdinOptions): FakeCrowdin {
    const writes: string[] = []
    const reads: string[] = []
    let stringListings = 0
    const stringsInFile = () => [
        ...(stringListings > listingsBeforeNewStringAppears ? [{ id: 7, identifier: `"${NEW_ENGLISH}"`, text: NEW_ENGLISH, createdAt: recreatedAt }] : []),
        ...(duplicateNewEnglish ? [{ id: 8, identifier: `"${NEW_ENGLISH}"`, text: NEW_ENGLISH, createdAt: recreatedAt }] : []),
        ...(oldStringExists ? [{ id: 1, identifier: `"${NEW_ENGLISH}"`, text: NEW_ENGLISH, createdAt: '2026-01-01T00:00:00Z' }] : []),
    ]
    const respondTo = ({ method, resource, query, requestBody }: { method: string, resource: string, query: URLSearchParams, requestBody: unknown }): { status: number, responseBody: unknown } => {
        if (method === 'GET') {
            reads.push(`${resource}?${query.toString()}`)
        }
        if (method === 'GET' && resource === '/strings/1') {
            return oldStringExists ? found({ id: 1, text: NEW_ENGLISH }) : failed({ status: 404, message: 'String Not Found' })
        }
        if (method === 'GET' && resource === '/files/5/revisions') {
            return listed(revisionDates.map((date, index) => ({ id: index + 1, fileId: 5, date })))
        }
        if (method === 'GET' && resource === '/strings' && query.get('fileId') === '5') {
            stringListings++
            return listed(stringsInFile())
        }
        if (method === 'GET' && resource === '/translations' && query.get('stringId') === '7' && query.get('languageId') === 'ja') {
            return listed(translationsOfRecreatedString)
        }
        if (method === 'DELETE' && resource.startsWith('/translations/')) {
            writes.push(`DELETE ${resource}`)
            return { status: 204, responseBody: null }
        }
        if (method === 'POST' && resource === '/translations') {
            const { stringId, languageId, text } = requestBody as { stringId: number, languageId: string, text: string }
            writes.push(`POST /translations ${stringId} ${languageId} ${text}`)
            return found({ id: 500, stringId, text })
        }
        if (method === 'GET' && resource === '/approvals' && query.get('stringId') === '7' && query.get('languageId') === 'ja') {
            return listed(approvalsOfRecreatedString)
        }
        if (method === 'GET' && resource === '/approvals' && query.has('translationId')) {
            return listed([])
        }
        if (method === 'POST' && resource === '/approvals') {
            writes.push(`POST /approvals ${(requestBody as { translationId: number }).translationId}`)
            return found({ id: 900 })
        }
        if (method === 'POST' && resource === '/comments') {
            const { stringId, targetLanguageId } = requestBody as { stringId: number, targetLanguageId: string }
            writes.push(`POST /comments ${stringId} ${targetLanguageId}`)
            return found({ id: 301 })
        }
        if (method === 'GET' && resource === '') {
            return found({
                id: FAKE_PROJECT_ID,
                tmPreTranslate: { enabled: true, autoApproveOption: 'exceptAutoSubstituted', minimumMatchRatio: '100' },
                mtPreTranslate: { enabled: false, mts: [] },
                aiPreTranslate: { enabled: true, aiPrompts: [{ aiPromptId: 489345, languageIds: ['zh-CN', 'ja', 'fr'] }] },
            })
        }
        if (method === 'POST' && resource === '/pre-translations') {
            writes.push(`POST /pre-translations ${JSON.stringify(requestBody)}`)
            return found({ identifier: 'pre-translation-1', status: 'created' })
        }
        if (method === 'GET' && resource === '/pre-translations/pre-translation-1') {
            return found({ identifier: 'pre-translation-1', status: preTranslationStatus })
        }
        return failed({ status: 400, message: `fake Crowdin has no route for ${method} ${resource}?${query.toString()}` })
    }
    const sendRequest: SendRequest = async (url, init) => {
        const { pathname, searchParams } = new URL(url)
        const fakeResponse = respondTo({
            method: init.method ?? 'GET',
            resource: pathname.replace(`/api/v2/projects/${FAKE_PROJECT_ID}`, ''),
            query: new URLSearchParams([...searchParams].filter(([name]) => !['limit', 'offset'].includes(name))),
            requestBody: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
        })
        return new Response(fakeResponse.responseBody === null ? null : JSON.stringify(fakeResponse.responseBody), { status: fakeResponse.status })
    }
    const crowdin = crowdinProjectApi.create({ token: 'fake-crowdin-token', projectId: FAKE_PROJECT_ID, sendRequest, waitBeforeRetry: async () => undefined })
    return { crowdin, writes, reads }
}

function found(data: unknown): { status: number, responseBody: unknown } {
    return { status: 200, responseBody: { data } }
}

function failed({ status, message }: { status: number, message: string }): { status: number, responseBody: unknown } {
    return { status, responseBody: { error: { code: status, message } } }
}

function listed(rows: unknown[]): { status: number, responseBody: unknown } {
    return { status: 200, responseBody: { data: rows.map((row) => ({ data: row })), pagination: { offset: 0, limit: 500 } } }
}

const FAKE_PROJECT_ID = 42
const NEW_ENGLISH = 'Company name, e.g. "Stripe". Used only when no domain is given.'

type RenamedEntryParams = {
    updateOption: RenameEntry['updateOption']
    translationsToRestore?: RenameEntry['translationsToRestore']
    languagesLeftUntranslated?: string[]
}

type FakeCrowdinOptions = {
    oldStringExists: boolean
    revisionDates?: string[]
    translationsOfRecreatedString?: { id: number, text: string, user: { username: string } }[]
    duplicateNewEnglish?: boolean
    preTranslationStatus?: string
    recreatedAt?: string
    listingsBeforeNewStringAppears?: number
    approvalsOfRecreatedString?: { id: number, translationId: number, user: { username: string } }[]
}

type FakeCrowdin = {
    crowdin: ReturnType<typeof crowdinProjectApi.create>
    writes: string[]
    reads: string[]
}
