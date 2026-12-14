import { FastifyBaseLogger } from 'fastify'
import { SystemJobName } from '../helper/system-jobs/common'
import { systemJobHandlers } from '../helper/system-jobs/job-handlers'
import { systemJobsSchedule } from '../helper/system-jobs/system-job'
import { knowledgeBaseVectorIndex } from './knowledge-base-vector-index'

export const knowledgeBaseVectorOutboxJob = {
    async register(log: FastifyBaseLogger): Promise<void> {
        systemJobHandlers.registerJobHandler(SystemJobName.KNOWLEDGE_BASE_VECTOR_OUTBOX, () => knowledgeBaseVectorIndex().refreshStaleFiles(log))
        await systemJobsSchedule(log).upsertJob({
            job: { name: SystemJobName.KNOWLEDGE_BASE_VECTOR_OUTBOX, data: {}, jobId: SystemJobName.KNOWLEDGE_BASE_VECTOR_OUTBOX },
            schedule: { type: 'repeated', cron: EVERY_MINUTE },
            customConfig: ONE_ATTEMPT,
        })
    },
}

const EVERY_MINUTE = '* * * * *'
const ONE_ATTEMPT = { attempts: 1, removeOnComplete: true, removeOnFail: true }
