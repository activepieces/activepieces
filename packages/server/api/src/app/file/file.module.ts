import { FileType } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { entitiesMustBeOwnedByCurrentProject } from '../authentication/authorization'
import { agentRetention } from '../ee/agent/agent-retention'
import { flowBackgroundJobs } from '../flows/flow/flow.jobs'
import { flowVersionBackupService } from '../flows/flow-version/flow-version-backup.service'
import { SystemJobName } from '../helper/system-jobs/common'
import { systemJobHandlers } from '../helper/system-jobs/job-handlers'
import { systemJobsSchedule } from '../helper/system-jobs/system-job'
import { mcpActivityService } from '../mcp/activity/mcp-activity-service'
import { fileService } from './file.service'
import { filesController, signedStepFileController } from './files-controller'

export const fileModule: FastifyPluginAsyncZod = async (app) => {
    app.addHook('preSerialization', entitiesMustBeOwnedByCurrentProject)
    systemJobHandlers.registerJobHandler(SystemJobName.FILE_CLEANUP_TRIGGER, async () => {
        await fileService(app.log).deleteStaleBulk([FileType.FLOW_RUN_LOG, FileType.FLOW_RUN_LOG_SLICE, FileType.FLOW_STEP_FILE, FileType.TRIGGER_EVENT_FILE, FileType.TRIGGER_PAYLOAD, FileType.WEBHOOK_PAYLOAD, FileType.MCP_CALL_PAYLOAD])
        await agentRetention(app.log).deleteStaleFlowStepConversations()
        await mcpActivityService(app.log).deleteStale()
        await flowBackgroundJobs(app.log).reapTombstonedFlows()
    })
    await systemJobsSchedule(app.log).upsertJob({
        job: {
            name: SystemJobName.FILE_CLEANUP_TRIGGER,
            data: {},
            jobId: SystemJobName.FILE_CLEANUP_TRIGGER,
        },
        schedule: {
            type: 'repeated',
            cron: '30 */1 * * *',
        },
    })
    systemJobHandlers.registerJobHandler(SystemJobName.FLOW_VERSION_BACKUP_SWEEP, async () => {
        await flowVersionBackupService(app.log).sweep()
    })
    await systemJobsSchedule(app.log).upsertJob({
        job: {
            name: SystemJobName.FLOW_VERSION_BACKUP_SWEEP,
            data: {},
            jobId: SystemJobName.FLOW_VERSION_BACKUP_SWEEP,
        },
        schedule: {
            type: 'repeated',
            cron: '45 * * * *',
        },
    })
    await app.register(filesController, { prefix: '/v1/files' })
    await app.register(signedStepFileController, { prefix: '/v1/step-files' })
}
