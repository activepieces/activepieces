import { setTimeout as sleep } from 'node:timers/promises'
import { tryCatch } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { MoreThan } from 'typeorm'
import { repoFactory } from '../../core/db/repo-factory'
import { transaction } from '../../core/db/transaction'
import { databaseConnection } from '../../database/database-connection'
import { SystemJobName } from '../../helper/system-jobs/common'
import { systemJobHandlers } from '../../helper/system-jobs/job-handlers'
import { systemJobsSchedule } from '../../helper/system-jobs/system-job'
import { dataTableDdl } from '../store/data-table-ddl'
import { dataTableDml } from '../store/data-table-dml'
import { tableV2Errors } from '../table-v2-errors'
import { TableV2Entity } from './table-v2.entity'

const tableRepo = repoFactory(TableV2Entity)

async function run({ log }: { log: FastifyBaseLogger }): Promise<void> {
    const startedAt = Date.now()
    log.info('[tableV2Cleanup#run] started')
    const drops = await dropOrphanDataTables({ log })
    const recounts = await recountTableRecords({ log })
    const failedCount = drops.failedCount + recounts.failedCount
    const summary = {
        droppedCount: drops.doneCount,
        dropBusyCount: drops.busyCount,
        dropFailedCount: drops.failedCount,
        recountedCount: recounts.doneCount,
        repairedCount: recounts.repairedCount,
        recountBusyCount: recounts.busyCount,
        recountFailedCount: recounts.failedCount,
        durationMs: Date.now() - startedAt,
    }
    if (failedCount > 0) {
        log.error(summary, '[tableV2Cleanup#run] finished with failures')
        return
    }
    log.info(summary, '[tableV2Cleanup#run] finished')
}

async function dropOrphanDataTables({ log }: { log: FastifyBaseLogger }): Promise<StepCounts> {
    let counts: StepCounts = { doneCount: 0, busyCount: 0, failedCount: 0, repairedCount: 0 }
    let afterTableId = ''
    while (true) {
        const tableIds = await dataTableDdl.listOrphanDataTableIds({ manager: databaseConnection().manager, afterTableId, limit: BATCH_SIZE })
        for (const tableId of tableIds) {
            const { error } = await tryCatch(() => transaction((manager) => dataTableDdl.dropDataTable({ manager, tableId })))
            if (error === null) {
                log.info({ table: { id: tableId } }, '[tableV2Cleanup#dropOrphanDataTables] dropped a data table that has no Table entry')
                counts = { ...counts, doneCount: counts.doneCount + 1 }
            }
            else if (tableV2Errors.isLockNotAvailable(error)) {
                log.warn({ table: { id: tableId } }, '[tableV2Cleanup#dropOrphanDataTables] data table is busy, the next run drops it')
                counts = { ...counts, busyCount: counts.busyCount + 1 }
            }
            else {
                log.error({ table: { id: tableId }, error }, '[tableV2Cleanup#dropOrphanDataTables] could not drop a data table that has no Table entry')
                counts = { ...counts, failedCount: counts.failedCount + 1 }
            }
        }
        if (tableIds.length < BATCH_SIZE) {
            return counts
        }
        afterTableId = tableIds[tableIds.length - 1]
        await sleep(PAUSE_BETWEEN_BATCHES_MS)
    }
}

async function recountTableRecords({ log }: { log: FastifyBaseLogger }): Promise<StepCounts> {
    let counts: StepCounts = { doneCount: 0, busyCount: 0, failedCount: 0, repairedCount: 0 }
    let afterTableId = ''
    while (true) {
        const tables = await tableRepo().find({
            select: { id: true, projectId: true },
            where: { id: MoreThan(afterTableId) },
            order: { id: 'ASC' },
            take: RECOUNT_BATCH_SIZE,
        })
        for (const { id, projectId } of tables) {
            const { data: recount, error } = await tryCatch(() => transaction((manager) => dataTableDml.recountRecords({ manager, tableId: id })))
            if (error !== null) {
                if (tableV2Errors.isLockNotAvailable(error)) {
                    log.warn({ table: { id }, project: { id: projectId } }, '[tableV2Cleanup#recountTableRecords] Table is busy, the next run recounts it')
                    counts = { ...counts, busyCount: counts.busyCount + 1 }
                    continue
                }
                log.error({ table: { id }, project: { id: projectId }, error }, '[tableV2Cleanup#recountTableRecords] could not recount the records of a Table')
                counts = { ...counts, failedCount: counts.failedCount + 1 }
                continue
            }
            if (recount === null) {
                continue
            }
            const repaired = recount.before !== recount.after
            if (repaired) {
                log.warn({ table: { id }, project: { id: projectId }, recordCountBefore: recount.before, recordCountAfter: recount.after }, '[tableV2Cleanup#recountTableRecords] record counter was wrong and is repaired')
            }
            counts = { ...counts, doneCount: counts.doneCount + 1, repairedCount: counts.repairedCount + (repaired ? 1 : 0) }
        }
        if (tables.length < RECOUNT_BATCH_SIZE) {
            return counts
        }
        afterTableId = tables[tables.length - 1].id
        await sleep(PAUSE_BETWEEN_BATCHES_MS)
    }
}

const BATCH_SIZE = 10
const RECOUNT_BATCH_SIZE = 100
const PAUSE_BETWEEN_BATCHES_MS = 500

export const tableV2Cleanup = (log: FastifyBaseLogger) => ({
    async init(): Promise<void> {
        systemJobHandlers.registerJobHandler(SystemJobName.TABLES_V2_CLEANUP, () => run({ log }))
        await systemJobsSchedule(log).upsertJob({
            job: {
                name: SystemJobName.TABLES_V2_CLEANUP,
                data: {},
                jobId: SystemJobName.TABLES_V2_CLEANUP,
            },
            schedule: {
                type: 'repeated',
                cron: '30 3 * * *',
            },
        })
    },
    run: () => run({ log }),
})

type StepCounts = {
    doneCount: number
    busyCount: number
    failedCount: number
    repairedCount: number
}
