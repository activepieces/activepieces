import { ActivepiecesError, apId, ErrorCode, isNil } from '@activepieces/core-utils'
import { BuiltInUpgradeCheckId, ReleaseFeedEntry, releaseVersion, upgradeBuiltInItemId, UpgradeFindingLevel, UpgradeItemStatus, UpgradeItemStatusRecord, UpgradeReportItem } from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { EntityManager, In } from 'typeorm'
import { repoFactory } from '../../core/db/repo-factory'
import { UpgradeCheckRunEntity, UpgradeCheckRunResults } from './upgrade-check-run.entity'
import { upgradeItemStatusSideEffects } from './upgrade-item-status-side-effects'
import { UpgradeItemStatusEntity, UpgradeItemStatusSchema } from './upgrade-item-status.entity'
import { upgradeStoreLock } from './upgrade-store-lock'

const statusRepo = repoFactory(UpgradeItemStatusEntity)
const runRepo = repoFactory(UpgradeCheckRunEntity)

export const upgradeItemStatusService = (log: FastifyBaseLogger) => ({
    async listForItems({ platformId, itemIds }: { platformId: string, itemIds: string[] }): Promise<UpgradeItemStatusRecord[]> {
        if (itemIds.length === 0) {
            return []
        }
        const rows = await statusRepo().findBy({ platformId, itemId: In(itemIds) })
        return rows.map((row) => toRecord({ row }))
    },

    async set(params: SetParams): Promise<UpgradeItemStatusRecord | null> {
        return upgradeStoreLock.run({ log, platformId: params.platformId, fn: () => setLocked({ ...params, log }) })
    },

    async reconcile({ platformId, runningTag, entries, results, entityManager }: ReconcileParams): Promise<void> {
        const counts = matchCountsOf({ results })
        const passedWithoutResult = [...passedItemIds({ runningTag, entries })].filter((itemId) => !counts.has(itemId))
        if (passedWithoutResult.length > 0) {
            await statusRepo(entityManager).delete({ platformId, itemId: In(passedWithoutResult) })
        }
        const counted = counts.size === 0 ? [] : await statusRepo(entityManager).findBy({ platformId, itemId: In([...counts.keys()]) })
        const reopened = counted.filter((row) => (counts.get(row.itemId) ?? 0) > row.matchCountAtChange).map((row) => row.id)
        if (reopened.length > 0) {
            await statusRepo(entityManager).delete({ platformId, id: In(reopened) })
        }
    },
})

async function setLocked({ platformId, itemId, status, note, userId, ip, log }: SetParams & { log: FastifyBaseLogger }): Promise<UpgradeItemStatusRecord | null> {
    const previous = await statusRepo().findOneBy({ platformId, itemId })
    if (isNil(status)) {
        if (!isNil(previous)) {
            await statusRepo().delete({ id: previous.id })
            upgradeItemStatusSideEffects(log).onUpdated({ platformId, userId, ip, itemId, previousStatus: previous.status, status: null, note: null })
        }
        return null
    }
    const run = await runRepo().findOneBy({ platformId })
    const matchCount = isNil(run) ? undefined : matchCountsOf({ results: run.results }).get(itemId)
    if (isNil(matchCount)) {
        throw new ActivepiecesError({
            code: ErrorCode.ENTITY_NOT_FOUND,
            params: { entityType: 'upgrade_item', entityId: itemId, message: 'The last upgrade check run has no result for this item' },
        })
    }
    const record: UpgradeItemStatusRecord = { itemId, status, note: note ?? null, matchCountAtChange: matchCount, statusChangedBy: userId, statusChangedAt: dayjs().toISOString() }
    await statusRepo().upsert({ id: previous?.id ?? apId(), platformId, ...record }, ['platformId', 'itemId'])
    upgradeItemStatusSideEffects(log).onUpdated({ platformId, userId, ip, itemId, previousStatus: previous?.status ?? null, status, note: record.note })
    return record
}

function matchCountsOf({ results }: { results: UpgradeCheckRunResults }): Map<string, number> {
    const items = [...results.breakingChanges, ...results.builtIns.flatMap((builtIn) => builtIn.items)]
    const counts = items.reduce((all, item) => all.set(item.itemId, Math.max(all.get(item.itemId) ?? 0, matchesOf({ item }))), new Map<string, number>())
    return results.builtIns.reduce((all, builtIn) => {
        const migrations = builtIn.items.filter((item) => upgradeBuiltInItemId.isMigrations({ itemId: item.itemId }))
        return migrations.length === 0 ? all : all.set(upgradeBuiltInItemId.databaseChanges({ target: builtIn.target }), migrations.reduce((total, item) => total + matchesOf({ item }), 0))
    }, counts)
}

function matchesOf({ item }: { item: UpgradeReportItem }): number {
    return item.findings.filter((finding) => finding.level === UpgradeFindingLevel.AFFECTED).length
}

function passedItemIds({ runningTag, entries }: { runningTag: string, entries: ReleaseFeedEntry[] }): Set<string> {
    const passed = entries.filter((entry) => releaseVersion.compare({ a: entry.tag, b: runningTag }) <= 0)
    return new Set(passed.flatMap((entry) => [...entry.breakingChanges.map((breakingChange) => breakingChange.id), `${BuiltInUpgradeCheckId.MIGRATIONS}/${entry.tag}`, upgradeBuiltInItemId.databaseChanges({ target: entry.tag })]))
}

function toRecord({ row }: { row: UpgradeItemStatusSchema }): UpgradeItemStatusRecord {
    return {
        itemId: row.itemId,
        status: row.status,
        note: row.note,
        matchCountAtChange: row.matchCountAtChange,
        statusChangedBy: row.statusChangedBy,
        statusChangedAt: dayjs(row.statusChangedAt).toISOString(),
    }
}

type SetParams = {
    platformId: string
    itemId: string
    status: UpgradeItemStatus | null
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
