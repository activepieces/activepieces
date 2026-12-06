import { createHash } from 'crypto'
import { apId, isNil } from '@activepieces/core-utils'
import { ReleaseFeedEntry } from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../../core/db/repo-factory'
import { transaction } from '../../core/db/transaction'
import { BUILT_IN_UPGRADE_CHECKS } from '../built-in-checks'
import { UpgradeCheckRun, UpgradeCheckRunEntity, UpgradeCheckRunResults } from './upgrade-check-run.entity'
import { upgradeNoteStatusService } from './upgrade-note-status.service'
import { upgradeStoreLock } from './upgrade-store-lock'

const runRepo = repoFactory(UpgradeCheckRunEntity)

export const upgradeCheckRunService = (log: FastifyBaseLogger) => ({
    async current({ platformId, runningTag, entries, refresh, runChecks }: CurrentParams): Promise<UpgradeCheckRun> {
        const fingerprint = fingerprintOf({ runningTag, entries })
        const existing = refresh ? null : reusable({ run: await runRepo().findOneBy({ platformId }), fingerprint, maxAgeMs: MAX_RUN_AGE_MS })
        if (!isNil(existing)) {
            return existing
        }
        return upgradeStoreLock.run({
            log,
            platformId,
            fn: async () => {
                const latest = await runRepo().findOneBy({ platformId })
                const fresh = reusable({ run: latest, fingerprint, maxAgeMs: refresh ? REFRESH_INTERVAL_MS : MAX_RUN_AGE_MS })
                if (!isNil(fresh)) {
                    return fresh
                }
                const results = await runChecks({ previous: latest?.results ?? null })
                const run: UpgradeCheckRun = { id: latest?.id ?? apId(), created: latest?.created ?? dayjs().toISOString(), updated: dayjs().toISOString(), platformId, checkedAt: dayjs().toISOString(), fingerprint, results }
                await transaction(async (entityManager) => {
                    await runRepo(entityManager).upsert(run, ['platformId'])
                    await upgradeNoteStatusService(log).reconcile({ platformId, runningTag, entries, results, entityManager })
                })
                return run
            },
        })
    },
})

function reusable({ run, fingerprint, maxAgeMs }: { run: UpgradeCheckRun | null, fingerprint: string, maxAgeMs: number }): UpgradeCheckRun | null {
    return !isNil(run) && run.fingerprint === fingerprint && dayjs().diff(dayjs(run.checkedAt)) < maxAgeMs ? run : null
}

function fingerprintOf({ runningTag, entries }: { runningTag: string, entries: ReleaseFeedEntry[] }): string {
    const feedSha256 = createHash('sha256').update(JSON.stringify(entries)).digest('hex')
    return [runningTag, feedSha256, ...BUILT_IN_UPGRADE_CHECKS.map((check) => check.id)].join(' ')
}

const MAX_RUN_AGE_MS = 24 * 60 * 60 * 1000
const REFRESH_INTERVAL_MS = 60 * 1000

type CurrentParams = {
    platformId: string
    runningTag: string
    entries: ReleaseFeedEntry[]
    refresh: boolean
    runChecks: (params: { previous: UpgradeCheckRunResults | null }) => Promise<UpgradeCheckRunResults>
}
