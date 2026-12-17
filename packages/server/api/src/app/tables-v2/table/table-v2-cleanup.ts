import { setTimeout as sleep } from 'node:timers/promises'
import { tryCatch } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { LessThan, MoreThan } from 'typeorm'
import { repoFactory } from '../../core/db/repo-factory'
import { transaction } from '../../core/db/transaction'
import { databaseConnection } from '../../database/database-connection'
import { SystemJobName } from '../../helper/system-jobs/common'
import { systemJobHandlers } from '../../helper/system-jobs/job-handlers'
import { systemJobsSchedule } from '../../helper/system-jobs/system-job'
import { TableV2FieldOptionEntity } from '../field/table-v2-field-option.entity'
import { TableV2FieldEntity } from '../field/table-v2-field.entity'
import { dataTableDdl } from '../store/data-table-ddl'
import { dataTableDml } from '../store/data-table-dml'
import { TABLES_V2_LOCK_TIMEOUT } from '../store/tables-v2-transactions-helper'
import { tableV2Errors } from '../table-v2-errors'
import { TableV2Entity } from './table-v2.entity'

const tableRepo = repoFactory(TableV2Entity)
const fieldRepo = repoFactory(TableV2FieldEntity)
const optionRepo = repoFactory(TableV2FieldOptionEntity)

async function run({ log }: { log: FastifyBaseLogger }): Promise<void> {
    const startedAt = Date.now()
    log.info('[tableV2Cleanup#run] started')
    const drops = await dropOrphanDataTables({ log })
    const recounts = await recountTableRecords({ log })
    const fieldPurges = await purgeTrashedFields({ log })
    const optionPurges = await purgeTrashedOptions({ log })
    const failedCount = drops.failedCount + recounts.failedCount + fieldPurges.failedCount + optionPurges.failedCount
    const summary = {
        droppedCount: drops.doneCount,
        dropBusyCount: drops.busyCount,
        dropFailedCount: drops.failedCount,
        recountedCount: recounts.doneCount,
        repairedCount: recounts.repairedCount,
        recountBusyCount: recounts.busyCount,
        recountFailedCount: recounts.failedCount,
        purgedFieldCount: fieldPurges.doneCount,
        fieldPurgeBusyCount: fieldPurges.busyCount,
        fieldPurgeFailedCount: fieldPurges.failedCount,
        purgedOptionCount: optionPurges.doneCount,
        optionPurgeFailedCount: optionPurges.failedCount,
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
    let afterTableId: string | null = ''
    while (afterTableId !== null) {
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
        afterTableId = tableIds.length < BATCH_SIZE ? null : tableIds[tableIds.length - 1]
        if (afterTableId !== null) {
            await sleep(PAUSE_BETWEEN_BATCHES_MS)
        }
    }
    return counts
}

async function recountTableRecords({ log }: { log: FastifyBaseLogger }): Promise<StepCounts> {
    let counts: StepCounts = { doneCount: 0, busyCount: 0, failedCount: 0, repairedCount: 0 }
    let afterTableId: string | null = ''
    while (afterTableId !== null) {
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
        afterTableId = tables.length < RECOUNT_BATCH_SIZE ? null : tables[tables.length - 1].id
        if (afterTableId !== null) {
            await sleep(PAUSE_BETWEEN_BATCHES_MS)
        }
    }
    return counts
}

async function purgeTrashedFields({ log }: { log: FastifyBaseLogger }): Promise<StepCounts> {
    const cutoff = trashCutoff()
    let counts: StepCounts = { doneCount: 0, busyCount: 0, failedCount: 0, repairedCount: 0 }
    let afterFieldId: string | null = ''
    while (afterFieldId !== null) {
        const fields = await fieldRepo().find({
            select: { id: true, tableId: true },
            where: { id: MoreThan(afterFieldId), deleted: LessThan(cutoff) },
            order: { id: 'ASC' },
            take: BATCH_SIZE,
        })
        for (const { id, tableId } of fields) {
            const { error } = await tryCatch(() => transaction(async (manager) => {
                await manager.query(`SET LOCAL lock_timeout = '${TABLES_V2_LOCK_TIMEOUT}'`)
                const locked = await fieldRepo(manager).findOne({ where: { id, deleted: LessThan(cutoff) }, lock: { mode: 'pessimistic_write' } })
                if (locked === null) {
                    return
                }
                await dataTableDdl.dropField({ manager, tableId, fieldId: id })
                await fieldRepo(manager).delete({ id, tableId })
            }))
            if (error === null) {
                log.info({ table: { id: tableId }, field: { id } }, '[tableV2Cleanup#purgeTrashedFields] dropped the column of a deleted Field')
                counts = { ...counts, doneCount: counts.doneCount + 1 }
            }
            else if (tableV2Errors.isLockNotAvailable(error)) {
                log.warn({ table: { id: tableId }, field: { id } }, '[tableV2Cleanup#purgeTrashedFields] Table is busy, the next run drops the column')
                counts = { ...counts, busyCount: counts.busyCount + 1 }
            }
            else {
                log.error({ table: { id: tableId }, field: { id }, error }, '[tableV2Cleanup#purgeTrashedFields] could not drop the column of a deleted Field')
                counts = { ...counts, failedCount: counts.failedCount + 1 }
            }
        }
        afterFieldId = fields.length < BATCH_SIZE ? null : fields[fields.length - 1].id
        if (afterFieldId !== null) {
            await sleep(PAUSE_BETWEEN_BATCHES_MS)
        }
    }
    return counts
}

async function purgeTrashedOptions({ log }: { log: FastifyBaseLogger }): Promise<StepCounts> {
    const cutoff = trashCutoff()
    let counts: StepCounts = { doneCount: 0, busyCount: 0, failedCount: 0, repairedCount: 0 }
    let hasMoreOptions = true
    while (hasMoreOptions) {
        const { data: deletedCount, error } = await tryCatch(() => deleteTrashedOptions({ cutoff, limit: OPTION_PURGE_BATCH_SIZE }))
        if (error !== null) {
            log.error({ error }, '[tableV2Cleanup#purgeTrashedOptions] could not remove deleted options')
            return { ...counts, failedCount: counts.failedCount + 1 }
        }
        counts = { ...counts, doneCount: counts.doneCount + deletedCount }
        hasMoreOptions = deletedCount === OPTION_PURGE_BATCH_SIZE
        if (hasMoreOptions) {
            await sleep(PAUSE_BETWEEN_BATCHES_MS)
        }
    }
    return counts
}

async function deleteTrashedOptions({ cutoff, limit }: { cutoff: Date, limit: number }): Promise<number> {
    const { affected } = await optionRepo().createQueryBuilder()
        .delete()
        .where('"id" IN (SELECT "id" FROM "table_v2_field_option" WHERE "deleted" < :cutoff LIMIT :limit FOR UPDATE SKIP LOCKED)', { cutoff, limit })
        .execute()
    return affected ?? 0
}

function trashCutoff(): Date {
    return new Date(Date.now() - TRASH_RETENTION_MS)
}

const BATCH_SIZE = 10
const RECOUNT_BATCH_SIZE = 100
const OPTION_PURGE_BATCH_SIZE = 1000
const PAUSE_BETWEEN_BATCHES_MS = 500
const TRASH_RETENTION_MS = 24 * 60 * 60 * 1000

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
