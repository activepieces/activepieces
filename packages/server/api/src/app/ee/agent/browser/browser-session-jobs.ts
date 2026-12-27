import { tryCatch } from '@activepieces/core-utils'
import { FastifyBaseLogger } from 'fastify'
import { distributedLock } from '../../../database/redis-connections'
import { SystemJobName } from '../../../helper/system-jobs/common'
import { systemJobHandlers } from '../../../helper/system-jobs/job-handlers'
import { systemJobsSchedule } from '../../../helper/system-jobs/system-job'
import { browserSessionService } from './browser-session-service'

export const browserSessionJobs = {
    async register(log: FastifyBaseLogger): Promise<void> {
        systemJobHandlers.registerJobHandler(SystemJobName.BROWSER_SESSION_CLEANUP, () => runCleanup(log))
        await systemJobsSchedule(log).upsertJob({
            job: { name: SystemJobName.BROWSER_SESSION_CLEANUP, data: {}, jobId: SystemJobName.BROWSER_SESSION_CLEANUP },
            schedule: { type: 'repeated', cron: EVERY_MINUTE },
            customConfig: ONE_ATTEMPT,
        })
    },
}

async function runCleanup(log: FastifyBaseLogger): Promise<void> {
    const { error } = await tryCatch(() => distributedLock(log).runExclusive({
        key: CLEANUP_LOCK_KEY,
        timeoutInSeconds: LOCK_TIMEOUT_SECONDS,
        fn: async () => {
            await browserSessionService(log).sweep()
            await browserSessionService(log).closeOrphans()
        },
    }))
    if (error) {
        log.warn({ error: { message: error.message } }, '[browserSessionJobs#runCleanup] Browser session cleanup did not finish')
    }
}

const EVERY_MINUTE = '* * * * *'
const ONE_ATTEMPT = { attempts: 1, removeOnComplete: true, removeOnFail: true }
const CLEANUP_LOCK_KEY = 'browser-session:v1:cleanup-lock'
const LOCK_TIMEOUT_SECONDS = 50
