import { ActivepiecesError, apId, ErrorCode, isNil } from '@activepieces/core-utils'
import { BuiltInUpgradeCheckId, ReleaseFeedEntry, releaseVersion, upgradeBuiltInNoteId, UpgradeFindingLevel, UpgradeNoteStatus, UpgradeNoteStatusRecord, UpgradeReportItem } from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { EntityManager, In } from 'typeorm'
import { repoFactory } from '../../core/db/repo-factory'
import { UpgradeCheckRunEntity, UpgradeCheckRunResults } from './upgrade-check-run.entity'
import { upgradeNoteStatusSideEffects } from './upgrade-note-status-side-effects'
import { UpgradeNoteStatusEntity, UpgradeNoteStatusSchema } from './upgrade-note-status.entity'
import { upgradeStoreLock } from './upgrade-store-lock'

const statusRepo = repoFactory(UpgradeNoteStatusEntity)
const runRepo = repoFactory(UpgradeCheckRunEntity)

export const upgradeNoteStatusService = (log: FastifyBaseLogger) => ({
    async listForNotes({ platformId, noteIds }: { platformId: string, noteIds: string[] }): Promise<UpgradeNoteStatusRecord[]> {
        if (noteIds.length === 0) {
            return []
        }
        const rows = await statusRepo().findBy({ platformId, noteId: In(noteIds) })
        return rows.map((row) => toRecord({ row }))
    },

    async set(params: SetParams): Promise<UpgradeNoteStatusRecord | null> {
        return upgradeStoreLock.run({ log, platformId: params.platformId, fn: () => setLocked({ ...params, log }) })
    },

    async reconcile({ platformId, runningTag, entries, results, entityManager }: ReconcileParams): Promise<void> {
        const counts = matchCountsOf({ results })
        const passedWithoutResult = [...passedNoteIds({ runningTag, entries })].filter((noteId) => !counts.has(noteId))
        if (passedWithoutResult.length > 0) {
            await statusRepo(entityManager).delete({ platformId, noteId: In(passedWithoutResult) })
        }
        const counted = counts.size === 0 ? [] : await statusRepo(entityManager).findBy({ platformId, noteId: In([...counts.keys()]) })
        const reopened = counted.filter((row) => (counts.get(row.noteId) ?? 0) > row.matchCountAtChange).map((row) => row.id)
        if (reopened.length > 0) {
            await statusRepo(entityManager).delete({ platformId, id: In(reopened) })
        }
    },
})

async function setLocked({ platformId, noteId, status, note, userId, ip, log }: SetParams & { log: FastifyBaseLogger }): Promise<UpgradeNoteStatusRecord | null> {
    const previous = await statusRepo().findOneBy({ platformId, noteId })
    if (isNil(status)) {
        if (!isNil(previous)) {
            await statusRepo().delete({ id: previous.id })
            upgradeNoteStatusSideEffects(log).onUpdated({ platformId, userId, ip, noteId, previousStatus: previous.status, status: null, note: null })
        }
        return null
    }
    const run = await runRepo().findOneBy({ platformId })
    const matchCount = isNil(run) ? undefined : matchCountsOf({ results: run.results }).get(noteId)
    if (isNil(matchCount)) {
        throw new ActivepiecesError({
            code: ErrorCode.ENTITY_NOT_FOUND,
            params: { entityType: 'upgrade_note', entityId: noteId, message: 'The last upgrade check run has no result for this note' },
        })
    }
    const record: UpgradeNoteStatusRecord = { noteId, status, note: note ?? null, matchCountAtChange: matchCount, statusChangedBy: userId, statusChangedAt: dayjs().toISOString() }
    await statusRepo().upsert({ id: previous?.id ?? apId(), platformId, ...record }, ['platformId', 'noteId'])
    upgradeNoteStatusSideEffects(log).onUpdated({ platformId, userId, ip, noteId, previousStatus: previous?.status ?? null, status, note: record.note })
    return record
}

function matchCountsOf({ results }: { results: UpgradeCheckRunResults }): Map<string, number> {
    const items = [...results.notes, ...results.builtIns.flatMap((builtIn) => builtIn.items)]
    const counts = items.reduce((all, item) => all.set(item.noteId, Math.max(all.get(item.noteId) ?? 0, matchesOf({ item }))), new Map<string, number>())
    return results.builtIns.reduce((all, builtIn) => {
        const migrations = builtIn.items.filter((item) => upgradeBuiltInNoteId.isMigrations({ noteId: item.noteId }))
        return migrations.length === 0 ? all : all.set(upgradeBuiltInNoteId.databaseChanges({ target: builtIn.target }), migrations.reduce((total, item) => total + matchesOf({ item }), 0))
    }, counts)
}

function matchesOf({ item }: { item: UpgradeReportItem }): number {
    return item.findings.filter((finding) => finding.level === UpgradeFindingLevel.AFFECTED).length
}

function passedNoteIds({ runningTag, entries }: { runningTag: string, entries: ReleaseFeedEntry[] }): Set<string> {
    const passed = entries.filter((entry) => releaseVersion.compare({ a: entry.tag, b: runningTag }) <= 0)
    return new Set(passed.flatMap((entry) => [...entry.notes.map((note) => note.id), `${BuiltInUpgradeCheckId.MIGRATIONS}/${entry.tag}`, upgradeBuiltInNoteId.databaseChanges({ target: entry.tag })]))
}

function toRecord({ row }: { row: UpgradeNoteStatusSchema }): UpgradeNoteStatusRecord {
    return {
        noteId: row.noteId,
        status: row.status,
        note: row.note,
        matchCountAtChange: row.matchCountAtChange,
        statusChangedBy: row.statusChangedBy,
        statusChangedAt: dayjs(row.statusChangedAt).toISOString(),
    }
}

type SetParams = {
    platformId: string
    noteId: string
    status: UpgradeNoteStatus | null
    note?: string
    userId: string
    ip?: string
}

type ReconcileParams = {
    platformId: string
    runningTag: string
    entries: ReleaseFeedEntry[]
    results: UpgradeCheckRunResults
    entityManager: EntityManager
}
