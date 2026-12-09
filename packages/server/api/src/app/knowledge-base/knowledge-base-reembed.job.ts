import { apDayjs } from '@activepieces/server-utils'
import { FastifyBaseLogger } from 'fastify'
import { databaseConnection } from '../database/database-connection'
import { distributedLock } from '../database/redis-connections'
import { SystemJobName } from '../helper/system-jobs/common'
import { systemJobHandlers } from '../helper/system-jobs/job-handlers'
import { systemJobsSchedule } from '../helper/system-jobs/system-job'
import { knowledgeBaseSchema } from './knowledge-base-schema'
import { knowledgeBaseService } from './knowledge-base.service'

export const knowledgeBaseReembedJob = (log: FastifyBaseLogger) => ({
    register(): void {
        systemJobHandlers.registerJobHandler(SystemJobName.KNOWLEDGE_BASE_REEMBED, async ({ platformId }) => {
            if (!await knowledgeBaseSchema.isVectorExtensionInstalled()) {
                return
            }
            await distributedLock(log).runExclusive({
                key: `knowledge_base_reembed_${platformId}`,
                timeoutInSeconds: REEMBED_LOCK_TIMEOUT_SECONDS,
                fn: () => reembedUntilCurrent({ platformId, log }),
            })
        })
    },

    async enqueue({ platformId }: { platformId: string }): Promise<void> {
        await systemJobsSchedule(log).upsertJob({
            job: {
                name: SystemJobName.KNOWLEDGE_BASE_REEMBED,
                data: { platformId },
                jobId: `knowledge-base-reembed-${platformId}`,
            },
            schedule: { type: 'one-time', date: apDayjs() },
        })
    },

    async adoptUnstampedChunks(): Promise<void> {
        if (!await knowledgeBaseSchema.isVectorExtensionInstalled()) {
            return
        }
        const platforms: { platformId: string }[] = await databaseConnection().query(
            `SELECT DISTINCT p."platformId" FROM knowledge_base_chunk kbc
             JOIN project p ON p.id = kbc."projectId"
             WHERE kbc."embeddedWith" IS NULL AND kbc.embedding IS NOT NULL`,
        )
        for (const { platformId } of platforms) {
            await this.enqueue({ platformId })
        }
    },
})

async function reembedUntilCurrent({ platformId, log }: { platformId: string, log: FastifyBaseLogger }): Promise<void> {
    for (let pass = 0; pass < MAX_PASSES; pass++) {
        const { reembedded, failed } = await knowledgeBaseService(log).reembedStaleChunks({ platformId })
        if (failed > 0) {
            throw new Error(`Could not re-embed ${failed} knowledge base files, retrying`)
        }
        if (reembedded === 0) {
            return
        }
    }
}

const REEMBED_LOCK_TIMEOUT_SECONDS = 240
const MAX_PASSES = 5
