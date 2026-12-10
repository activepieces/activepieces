import { randomUUID } from 'crypto'
import { ProjectsGroupsModel, SourceStringsModel, TranslationsModel } from '@crowdin/crowdin-api-client'
import { CrowdinProjectApi, crowdinProjectApi } from './crowdin-project-api'
import { AppendJournalEntry, JournalEntry, PreTranslationEntry, RenameEntry, renameJournal, RestoreEntry, ReviewIssueEntry } from './rename-journal'
import { renamePlan, TranslationToRestore } from './rename-plan'
import { reviewIssues } from './review-issues'

async function finishRenames({ crowdin, renameJournalEntries, appendJournalEntry, clock = REAL_CLOCK }: FinishRenamesParams): Promise<AfterSyncTotals> {
    const renamedEntries = renameJournalEntries.filter((entry): entry is RenameEntry => entry.kind === 'rename' && entry.status === 'renamed' && entry.stringId !== undefined && entry.fileId !== undefined)
    const restoreTotals = await restoreRecreatedStrings({ crowdin, renamedEntries, renameJournalEntries, appendJournalEntry, clock })
    const preTranslationTotals = await preTranslateLanguagesLeftUntranslated({ crowdin, renamedEntries, appendJournalEntry, clock })
    return {
        ...restoreTotals,
        ...preTranslationTotals,
        failed: restoreTotals.failed + preTranslationTotals.failed,
    }
}

async function restoreRecreatedStrings({ crowdin, renamedEntries, renameJournalEntries, appendJournalEntry, clock }: RestoreRecreatedStringsParams): Promise<RestoreTotals> {
    const entriesToWatch = renamedEntries.filter(({ translationsToRestore }) => (translationsToRestore ?? []).length > 0)
    const totals: RestoreTotals = { restored: 0, keptBySync: 0, notSynced: 0, failed: 0 }
    if (entriesToWatch.length === 0) {
        return totals
    }
    const renameStepEndedAt = Math.max(...renameJournalEntries.map(({ at }) => Date.parse(at ?? '')).filter((time) => !Number.isNaN(time)))
    const syncOutcomes = await waitForSync({ crowdin, entriesToWatch, renameStepEndedAt, clock })
    for (const entry of entriesToWatch) {
        const syncOutcome = syncOutcomes.get(entry) ?? 'not-synced'
        const restoreEntry: Omit<RestoreEntry, 'status'> = { kind: 'restore', pieceName: entry.pieceName, fileId: entry.fileId, stringId: entry.stringId, textBefore: entry.textBefore, textAfter: entry.textAfter }
        switch (syncOutcome) {
            case 'kept-by-sync':
                appendJournalEntry({ ...restoreEntry, status: syncOutcome })
                totals.keptBySync++
                break
            case 'not-synced':
                appendJournalEntry({ ...restoreEntry, status: syncOutcome, message: `Crowdin did not sync this file within ${SYNC_WAIT_MINUTES} minutes. Run --after-sync again with this rename journal once it has.` })
                totals.notSynced++
                break
            case 'recreated': {
                const restored = await restoreRecreatedString({ crowdin, entry, renameJournalEntries, appendJournalEntry, clock })
                appendJournalEntry({ ...restoreEntry, ...restored })
                countRestoredString({ totals, restored })
                break
            }
            default: {
                const exhaustiveCheck: never = syncOutcome
                throw new Error(`Unknown sync outcome: ${exhaustiveCheck}`)
            }
        }
    }
    return totals
}

function countRestoredString({ totals, restored }: { totals: RestoreTotals, restored: RestoredString }): void {
    switch (restored.status) {
        case 'restored':
            totals.restored++
            break
        case 'error':
            totals.failed++
            break
        default: {
            const exhaustiveCheck: never = restored
            throw new Error(`Unknown restore status: ${JSON.stringify(exhaustiveCheck)}`)
        }
    }
}

async function waitForSync({ crowdin, entriesToWatch, renameStepEndedAt, clock }: WaitForSyncParams): Promise<Map<RenameEntry, SyncOutcome>> {
    const syncOutcomes = new Map<RenameEntry, SyncOutcome>()
    const deadline = clock.now() + SYNC_WAIT_MINUTES * MILLISECONDS_PER_MINUTE
    let waitingEntries = entriesToWatch
    while (waitingEntries.length > 0) {
        const stillWaiting: RenameEntry[] = []
        for (const entry of waitingEntries) {
            const syncOutcome = await syncOutcomeOf({ crowdin, entry, renameStepEndedAt })
            if (syncOutcome === null) {
                stillWaiting.push(entry)
            }
            else {
                syncOutcomes.set(entry, syncOutcome)
            }
        }
        waitingEntries = stillWaiting
        if (waitingEntries.length === 0 || clock.now() >= deadline) {
            break
        }
        await clock.sleep(SYNC_POLL_SECONDS * MILLISECONDS_PER_SECOND)
    }
    waitingEntries.forEach((entry) => syncOutcomes.set(entry, 'not-synced'))
    return syncOutcomes
}

async function syncOutcomeOf({ crowdin, entry, renameStepEndedAt }: { crowdin: CrowdinProjectApi, entry: RenameEntry, renameStepEndedAt: number }): Promise<SyncOutcome | null> {
    try {
        await crowdin.sourceStringsApi.getString(crowdin.projectId, Number(entry.stringId))
    }
    catch (error) {
        if (!crowdinProjectApi.isNotFoundError({ error })) {
            return null
        }
        const recreatedStrings = await stringsWithNewEnglish({ crowdin, entry }).catch(() => [])
        return recreatedStrings.length > 0 ? 'recreated' : null
    }
    try {
        const revisions = crowdinProjectApi.resourcesOf({ responseList: await crowdin.sourceFilesApi.withFetchAll().listFileRevisions(crowdin.projectId, Number(entry.fileId)) })
        return revisions.some(({ date }) => Date.parse(date) > renameStepEndedAt) ? 'kept-by-sync' : null
    }
    catch {
        return null
    }
}

async function stringsWithNewEnglish({ crowdin, entry }: { crowdin: CrowdinProjectApi, entry: RenameEntry }): Promise<SourceStringWithTime[]> {
    const stringsInFile = crowdinProjectApi.resourcesOf({ responseList: await crowdin.sourceStringsApi.withFetchAll().listProjectStrings(crowdin.projectId, { fileId: entry.fileId }) })
    return stringsInFile.filter(({ text }) => text === entry.textAfter.text)
}

async function restoreRecreatedString({ crowdin, entry, renameJournalEntries, appendJournalEntry, clock }: RestoreRecreatedStringParams): Promise<RestoredString> {
    const translationsToRestore = entry.translationsToRestore ?? []
    try {
        const recreatedStrings = await stringsWithNewEnglish({ crowdin, entry })
        if (recreatedStrings.length !== 1) {
            return { status: 'error', message: `found ${recreatedStrings.length} strings with the new English in the file, so nothing was restored` }
        }
        const recreatedStringId = recreatedStrings[0].id
        const crowdinPreTranslationDoneAt = Date.parse(recreatedStrings[0].createdAt) + CROWDIN_PRE_TRANSLATION_MINUTES * MILLISECONDS_PER_MINUTE
        if (clock.now() < crowdinPreTranslationDoneAt) {
            await clock.sleep(crowdinPreTranslationDoneAt - clock.now())
        }
        const languages: string[] = []
        const languagesAlreadyReviewed: string[] = []
        for (const language of [...new Set(translationsToRestore.map((translation) => translation.language))]) {
            const outcome = await restoreLanguage({
                crowdin,
                stringId: recreatedStringId,
                language,
                translationsToRestore: translationsToRestore.filter((translation) => translation.language === language),
                restoresApprovals: entry.updateOption === 'keep_translations_and_approvals',
            })
            switch (outcome) {
                case 'restored':
                    languages.push(language)
                    break
                case 'already-reviewed':
                    languagesAlreadyReviewed.push(language)
                    break
                default: {
                    const exhaustiveCheck: never = outcome
                    throw new Error(`Unknown restore outcome: ${exhaustiveCheck}`)
                }
            }
        }
        await reopenReviewIssues({ crowdin, entry, recreatedStringId, restoredLanguages: languages, renameJournalEntries, appendJournalEntry })
        const message = languagesAlreadyReviewed.length > 0 ? `left ${languagesAlreadyReviewed.join(', ')} as it is: a person already approved a translation on the new string` : undefined
        return { status: 'restored', recreatedStringId, languages, message }
    }
    catch (error) {
        return { status: 'error', message: crowdinProjectApi.shortErrorMessageOf({ error }) }
    }
}

async function restoreLanguage({ crowdin, stringId, language, translationsToRestore, restoresApprovals }: RestoreLanguageParams): Promise<RestoreLanguageOutcome> {
    const approvalsOfString = crowdinProjectApi.resourcesOf({ responseList: await crowdin.stringTranslationsApi.withFetchAll().listTranslationApprovals(crowdin.projectId, { stringId, languageId: language }) })
    if (approvalsOfString.some((approval) => !renamePlan.isPreTranslationAccount({ userName: approval.user?.username }))) {
        return 'already-reviewed'
    }
    const currentTranslations = crowdinProjectApi.resourcesOf({ responseList: await crowdin.stringTranslationsApi.withFetchAll().listStringTranslations(crowdin.projectId, stringId, language) })
    const automaticTranslationIds = renamePlan.automaticTranslationIdsWithoutHumanApproval({ translations: currentTranslations, humanApprovedTranslationIds: [] })
    for (const translationId of automaticTranslationIds) {
        const deletion = await crowdinProjectApi.deleteUnlessAlreadyGone({ sendDelete: () => crowdin.stringTranslationsApi.deleteTranslation(crowdin.projectId, translationId) })
        if (!deletion.ok) {
            throw new Error(`could not delete the automatic ${language} translation ${translationId}: ${deletion.message}`)
        }
    }
    const remainingTranslations = currentTranslations.filter(({ id }) => !automaticTranslationIds.includes(id))
    for (const { text, approved } of translationsToRestore) {
        const sameText = remainingTranslations.find((translation) => translation.text === text)
        const translationId = sameText?.id ?? (await crowdin.stringTranslationsApi.addTranslation(crowdin.projectId, { stringId, languageId: language, text })).data.id
        if (approved && restoresApprovals) {
            const approvals = crowdinProjectApi.resourcesOf({ responseList: await crowdin.stringTranslationsApi.withFetchAll().listTranslationApprovals(crowdin.projectId, { translationId }) })
            if (approvals.length === 0) {
                await crowdin.stringTranslationsApi.addApproval(crowdin.projectId, { translationId })
            }
        }
    }
    return 'restored'
}

async function reopenReviewIssues({ crowdin, entry, recreatedStringId, restoredLanguages, renameJournalEntries, appendJournalEntry }: ReopenReviewIssuesParams): Promise<void> {
    const renameIdentity = renameJournal.renameIdentityOf({ entry })
    const languagesOpenedByRename = renameJournalEntries
        .filter((journalEntry): journalEntry is ReviewIssueEntry => journalEntry.kind === 'review-issue' && journalEntry.status === 'opened' && renameJournal.renameIdentityOf({ entry: journalEntry }) === renameIdentity)
        .flatMap(({ language }) => language === undefined ? [] : [language])
    const languages = [...new Set([...languagesOpenedByRename, ...(entry.languagesWaitingForReview ?? [])])]
        .filter((language) => restoredLanguages.includes(language))
    for (const language of languages) {
        const reference = randomUUID()
        const reviewIssueEntry: JournalEntry = { kind: 'review-issue', pieceName: entry.pieceName, fileId: entry.fileId, stringId: recreatedStringId, language, textBefore: entry.textBefore, textAfter: entry.textAfter, reviewIssueReference: reference, status: 'opening' }
        appendJournalEntry(reviewIssueEntry)
        const opened = await reviewIssues.open({ crowdin, stringId: recreatedStringId, language, reason: 'rewording', oldEnglish: entry.textBefore.text, newEnglish: entry.textAfter.text, reference })
        if (!opened.ok) {
            throw new Error(`could not open the ${language} review issue again: ${opened.message}`)
        }
        appendJournalEntry({ ...reviewIssueEntry, status: 'opened', reviewIssueId: opened.reviewIssueId })
    }
}

async function preTranslateLanguagesLeftUntranslated({ crowdin, renamedEntries, appendJournalEntry, clock }: PreTranslateParams): Promise<PreTranslationTotals> {
    const totals: PreTranslationTotals = { preTranslated: 0, stillRunning: 0, failed: 0 }
    const entriesLeftUntranslated = renamedEntries.filter(({ languagesLeftUntranslated }) => (languagesLeftUntranslated ?? []).length > 0)
    if (entriesLeftUntranslated.length === 0) {
        return totals
    }
    const fileIds = [...new Set(entriesLeftUntranslated.map(({ fileId }) => Number(fileId)))]
    const languages = [...new Set(entriesLeftUntranslated.flatMap(({ languagesLeftUntranslated }) => languagesLeftUntranslated ?? []))]
    const project = await crowdin.projectsGroupsApi.getProject(crowdin.projectId)
    const preTranslationRequests = preTranslationRequestsOf({ projectSettings: project.data as ProjectPreTranslateSettings, fileIds, languages })
    for (const request of preTranslationRequests) {
        const journalEntry: Omit<PreTranslationEntry, 'status'> = { kind: 'pre-translation', pieceName: '', fileIds: request.fileIds, languages: request.languageIds, preTranslationMethod: request.method }
        const outcome = await runPreTranslation({ crowdin, request, clock })
        appendJournalEntry({ ...journalEntry, ...outcome })
        switch (outcome.status) {
            case 'finished':
                totals.preTranslated++
                break
            case 'still-running':
                totals.stillRunning++
                break
            case 'error':
                totals.failed++
                break
            default: {
                const exhaustiveCheck: never = outcome
                throw new Error(`Unknown pre-translation status: ${JSON.stringify(exhaustiveCheck)}`)
            }
        }
    }
    return totals
}

function preTranslationRequestsOf({ projectSettings, fileIds, languages }: PreTranslationRequestsOfParams): PreTranslationRequest[] {
    const forLanguages = (settingLanguages: string[]): string[] => languages.filter((language) => settingLanguages.includes(language))
    const common = { fileIds, scope: 'untranslated' as const }
    const tmRequests: PreTranslationRequest[] = projectSettings.tmPreTranslate?.enabled === true
        ? [{
            ...common,
            method: 'tm',
            languageIds: languages,
            autoApproveOption: 'none',
            translateWithPerfectMatchOnly: projectSettings.tmPreTranslate.minimumMatchRatio === 'perfect',
        }]
        : []
    const mtRequests: PreTranslationRequest[] = projectSettings.mtPreTranslate?.enabled === true
        ? projectSettings.mtPreTranslate.mts.map(({ mtId, languageIds }) => ({ ...common, method: 'mt', engineId: mtId, languageIds: forLanguages(languageIds), autoApproveOption: 'none' }))
        : []
    const aiRequests: PreTranslationRequest[] = projectSettings.aiPreTranslate?.enabled === true
        ? projectSettings.aiPreTranslate.aiPrompts.map(({ aiPromptId, languageIds }) => ({ ...common, method: 'ai', aiPromptId, languageIds: forLanguages(languageIds), autoApproveOption: 'none' }))
        : []
    return [...tmRequests, ...mtRequests, ...aiRequests].filter(({ languageIds }) => languageIds.length > 0)
}

async function runPreTranslation({ crowdin, request, clock }: { crowdin: CrowdinProjectApi, request: PreTranslationRequest, clock: Clock }): Promise<PreTranslationOutcome> {
    try {
        const started = await crowdin.translationsApi.applyPreTranslation(crowdin.projectId, request)
        const preTranslationId = started.data.identifier
        const deadline = clock.now() + PRE_TRANSLATION_WAIT_MINUTES * MILLISECONDS_PER_MINUTE
        let status = started.data.status
        while (!FINAL_PRE_TRANSLATION_STATUSES.includes(status) && clock.now() < deadline) {
            await clock.sleep(PRE_TRANSLATION_POLL_SECONDS * MILLISECONDS_PER_SECOND)
            status = (await crowdin.translationsApi.preTranslationStatus(crowdin.projectId, preTranslationId)).data.status
        }
        if (status === 'finished') {
            return { status: 'finished', preTranslationId }
        }
        if (status === RUNNING_PRE_TRANSLATION_STATUS) {
            return { status: 'still-running', preTranslationId, message: `still ${status} after ${PRE_TRANSLATION_WAIT_MINUTES} minutes, Crowdin finishes it on its own` }
        }
        return { status: 'error', preTranslationId, message: FINAL_PRE_TRANSLATION_STATUSES.includes(status) ? `pre-translation ${status}` : `pre-translation still ${status} after ${PRE_TRANSLATION_WAIT_MINUTES} minutes` }
    }
    catch (error) {
        return { status: 'error', message: crowdinProjectApi.shortErrorMessageOf({ error }) }
    }
}

const SYNC_WAIT_MINUTES = 30
const CROWDIN_PRE_TRANSLATION_MINUTES = 5
const SYNC_POLL_SECONDS = 30
const PRE_TRANSLATION_WAIT_MINUTES = 60
const PRE_TRANSLATION_POLL_SECONDS = 10
const MILLISECONDS_PER_SECOND = 1000
const MILLISECONDS_PER_MINUTE = 60 * MILLISECONDS_PER_SECOND
const FINAL_PRE_TRANSLATION_STATUSES = ['finished', 'failed', 'canceled']
const RUNNING_PRE_TRANSLATION_STATUS = 'in_progress'
const REAL_CLOCK: Clock = {
    now: () => Date.now(),
    sleep: (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
}

export const renameAfterSync = { finishRenames, preTranslationRequestsOf }

export type AfterSyncTotals = RestoreTotals & PreTranslationTotals

export type Clock = {
    now: () => number
    sleep: (milliseconds: number) => Promise<void>
}

type SyncOutcome = 'recreated' | 'kept-by-sync' | 'not-synced'

type RestoreLanguageOutcome = 'restored' | 'already-reviewed'

type RestoredString =
    | { status: 'restored', recreatedStringId: number, languages: string[], message?: string }
    | { status: 'error', message: string }

type PreTranslationOutcome =
    | { status: 'finished', preTranslationId: string }
    | { status: 'still-running', preTranslationId: string, message: string }
    | { status: 'error', preTranslationId?: string, message: string }

type SourceStringWithTime = Pick<SourceStringsModel.String, 'id' | 'text' | 'createdAt'>

type RestoreTotals = {
    restored: number
    keptBySync: number
    notSynced: number
    failed: number
}

type PreTranslationTotals = {
    preTranslated: number
    stillRunning: number
    failed: number
}

type PreTranslationRequest = TranslationsModel.PreTranslateRequest & {
    fileIds: number[]
    languageIds: string[]
    method: TranslationsModel.Method
}

type ProjectPreTranslateSettings = Partial<Pick<ProjectsGroupsModel.ProjectSettings, 'tmPreTranslate' | 'mtPreTranslate' | 'aiPreTranslate'>>

type FinishRenamesParams = {
    crowdin: CrowdinProjectApi
    renameJournalEntries: JournalEntry[]
    appendJournalEntry: AppendJournalEntry
    clock?: Clock
}

type RestoreRecreatedStringsParams = {
    crowdin: CrowdinProjectApi
    renamedEntries: RenameEntry[]
    renameJournalEntries: JournalEntry[]
    appendJournalEntry: AppendJournalEntry
    clock: Clock
}

type WaitForSyncParams = {
    crowdin: CrowdinProjectApi
    entriesToWatch: RenameEntry[]
    renameStepEndedAt: number
    clock: Clock
}

type RestoreRecreatedStringParams = {
    crowdin: CrowdinProjectApi
    entry: RenameEntry
    renameJournalEntries: JournalEntry[]
    appendJournalEntry: AppendJournalEntry
    clock: Clock
}

type RestoreLanguageParams = {
    crowdin: CrowdinProjectApi
    stringId: number
    language: string
    translationsToRestore: TranslationToRestore[]
    restoresApprovals: boolean
}

type ReopenReviewIssuesParams = {
    crowdin: CrowdinProjectApi
    entry: RenameEntry
    recreatedStringId: number
    restoredLanguages: string[]
    renameJournalEntries: JournalEntry[]
    appendJournalEntry: AppendJournalEntry
}

type PreTranslateParams = {
    crowdin: CrowdinProjectApi
    renamedEntries: RenameEntry[]
    appendJournalEntry: AppendJournalEntry
    clock: Clock
}

type PreTranslationRequestsOfParams = {
    projectSettings: ProjectPreTranslateSettings
    fileIds: number[]
    languages: string[]
}
