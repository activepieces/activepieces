import { spreadIfDefined, tryCatch } from '@activepieces/core-utils'
import { FileCompression, FileType, FlowVersion } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { fileRepo, fileService } from '../../file/file.service'
import { sleep } from '../../helper/sleep'

export const flowVersionBackupService = (log: FastifyBaseLogger) => ({
    async store(flowVersion: FlowVersion): Promise<string> {
        const data = Buffer.from(JSON.stringify(flowVersion))
        const file = await fileService(log).save({
            type: FileType.FLOW_VERSION_BACKUP,
            data,
            size: data.length,
            metadata: {
                flowVersionId: flowVersion.id,
                ...spreadIfDefined('schemaVersion', flowVersion.schemaVersion),
            },
            compression: FileCompression.NONE,
        })

        log.info({
            flowVersion: { id: flowVersion.id },
            schemaVersion: flowVersion.schemaVersion,
        }, 'Stored backup version for flow version')

        return file.id
    },
    
    async get(params: GetBackupVersionParams): Promise<FlowVersion | null> {
        const { flowVersion, schemaVersion } = params
        const backupFileId = flowVersion.backupFiles?.[schemaVersion]
        if (!backupFileId) {
            return null
        }
        
        const fileData = await fileService(log).getDataOrThrow({
            fileId: backupFileId,
            type: FileType.FLOW_VERSION_BACKUP,
        })
        
        const backupFlowVersion: FlowVersion = JSON.parse(fileData.data.toString('utf-8'))

        log.info({
            flowVersion: { id: flowVersion.id },
            schemaVersion,
        }, 'Backup version retrieved for flow version')
        return backupFlowVersion
    },

    async sweep({
        batchSize = BATCH_SIZE,
        maxFilesPerRun = MAX_FILES_PER_RUN,
        runBudgetMs = RUN_BUDGET_MS,
    }: SweepParams = {}): Promise<SweepSummary> {
        const startedAt = Date.now()
        const deadline = startedAt + runBudgetMs
        let deletedCount = 0
        let cursor: DeleteCursor | null = null
        let stoppedBy: StopReason = 'timeBudget'
        while (Date.now() < deadline) {
            if (deletedCount >= maxFilesPerRun) {
                stoppedBy = 'fileLimit'
                break
            }
            const limit = Math.min(batchSize, maxFilesPerRun - deletedCount)
            const batchStartedAt = Date.now()
            const { data: batch, error } = await tryCatch(() => deleteOneBatch({ cursor, limit }))
            if (error) {
                log.warn({ error, deletedCount }, '[flowVersionBackup#sweep] Failed to delete flow version backups')
                stoppedBy = 'failed'
                break
            }
            deletedCount += batch.deletedCount
            cursor = batch.lastDeleted ?? cursor
            if (batch.deletedCount < limit) {
                stoppedBy = 'done'
                break
            }
            await sleep(Date.now() - batchStartedAt)
        }
        const summary: SweepSummary = { deletedCount, durationMs: Date.now() - startedAt, stoppedBy }
        log.info(summary, '[flowVersionBackup#sweep] Completed')
        return summary
    },
})

async function deleteOneBatch({ cursor, limit }: DeleteOneBatchParams): Promise<BatchResult> {
    return fileRepo().manager.transaction(async (entityManager) => {
        await entityManager.query(`SET LOCAL statement_timeout = ${BATCH_STATEMENT_TIMEOUT_MS}`)
        const rows: unknown = await entityManager.query(`
            WITH deleted AS (
                DELETE FROM "file"
                WHERE id IN (
                    SELECT id FROM "file"
                    WHERE type = $1
                      AND created < now() - make_interval(months => ${BACKUP_RETENTION_MONTHS})
                      ${cursor === null ? '' : 'AND created >= $3 AND (created, id) > ($3, $4)'}
                    ORDER BY created, id
                    LIMIT $2
                    FOR UPDATE SKIP LOCKED
                )
                RETURNING id, created
            )
            SELECT
                id,
                to_char(created AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created,
                count(*) OVER ()::int AS "deletedCount"
            FROM deleted
            ORDER BY deleted.created DESC, id DESC
            LIMIT 1
        `, cursor === null ? [FileType.FLOW_VERSION_BACKUP, limit] : [FileType.FLOW_VERSION_BACKUP, limit, cursor.created, cursor.id])
        const last = LastDeletedRows.parse(rows)[0]
        return {
            deletedCount: last?.deletedCount ?? 0,
            lastDeleted: last === undefined ? null : { id: last.id, created: last.created },
        }
    })
}

const BACKUP_RETENTION_MONTHS = 3
const BATCH_SIZE = 5_000
const MAX_FILES_PER_RUN = 1_000_000
const RUN_BUDGET_MS = 10 * 60 * 1000
const BATCH_STATEMENT_TIMEOUT_MS = 60 * 1000

const LastDeletedRows = z.array(z.object({
    id: z.string(),
    created: z.string(),
    deletedCount: z.number().int(),
}))

type GetBackupVersionParams = {
    flowVersion: FlowVersion
    schemaVersion: string
}

type DeleteCursor = {
    id: string
    created: string
}

type StopReason = 'done' | 'failed' | 'fileLimit' | 'timeBudget'

type BatchResult = {
    deletedCount: number
    lastDeleted: DeleteCursor | null
}

type DeleteOneBatchParams = {
    cursor: DeleteCursor | null
    limit: number
}

type SweepParams = {
    batchSize?: number
    maxFilesPerRun?: number
    runBudgetMs?: number
}

type SweepSummary = {
    deletedCount: number
    durationMs: number
    stoppedBy: StopReason
}