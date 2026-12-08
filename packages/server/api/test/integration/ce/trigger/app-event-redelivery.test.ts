import { apId } from '@activepieces/core-utils'
import { FileType, FlowStatus, WorkerJobType } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { jobQueue } from '../../../../src/app/workers/job-queue/job-queue'
import { payloadOffloader } from '../../../../src/app/workers/payload-offloader'
import { workerGroupRouting } from '../../../../src/app/workers/worker-groups/worker-group-routing'
import { db } from '../../../helpers/db'
import { createMockFlow, createMockFlowVersion, mockAndSaveBasicSetup } from '../../../helpers/mocks'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

afterEach(() => {
    vi.restoreAllMocks()
})

describe('Slack redelivery of one app event', () => {
    it('queues one run when Slack retries the same event_id', async () => {
        const { flowId, teamId } = await createSlackListener()
        const envelope = slackEnvelope({ teamId, eventId: `Ev${apId()}` })

        const original = await deliver({ envelope })
        const retry = await deliver({ envelope, retryNum: '1' })

        expect(original).toBe(StatusCodes.OK)
        expect(retry).toBe(StatusCodes.OK)
        expect(await countWebhookJobs({ flowId, atLeast: 2 })).toBe(1)
    })

    it('queues the run from an overlapping retry when the first delivery fails to queue', async () => {
        const { flowId, teamId } = await createSlackListener()
        const envelope = slackEnvelope({ teamId, eventId: `Ev${apId()}` })
        vi.spyOn(payloadOffloader, 'offloadPayload').mockImplementationOnce(async () => {
            await new Promise((resolve) => setTimeout(resolve, 300))
            throw new Error('queue unavailable')
        })

        await deliver({ envelope })
        await deliver({ envelope, retryNum: '1' })

        expect(await countWebhookJobs({ flowId, atLeast: 1 })).toBe(1)
    })

    it('queues one run when the flow moves to another queue before Slack retries', async () => {
        const { flowId, teamId } = await createSlackListener()
        const envelope = slackEnvelope({ teamId, eventId: `Ev${apId()}` })

        await deliver({ envelope })
        await countWebhookJobs({ flowId, atLeast: 1 })
        vi.spyOn(workerGroupRouting, 'resolveQueueForJob').mockResolvedValue(`moved-${apId()}`)
        await deliver({ envelope, retryNum: '1' })

        expect(await countWebhookJobs({ flowId, atLeast: 2 })).toBe(1)
    })

    it('keeps one payload file when Slack retries the same event', async () => {
        const { flowId, teamId, projectId } = await createSlackListener()
        const envelope = slackEnvelope({ teamId, eventId: `Ev${apId()}` })

        await deliver({ envelope })
        await countWebhookJobs({ flowId, atLeast: 1 })
        await deliver({ envelope, retryNum: '1' })
        await countWebhookJobs({ flowId, atLeast: 2 })

        const files = await databaseConnection().getRepository('file').findBy({ projectId, type: FileType.WEBHOOK_PAYLOAD })
        expect(files).toHaveLength(1)
    })

    it('queues one run per distinct event_id', async () => {
        const { flowId, teamId } = await createSlackListener()

        await deliver({ envelope: slackEnvelope({ teamId, eventId: `Ev${apId()}` }) })
        await deliver({ envelope: slackEnvelope({ teamId, eventId: `Ev${apId()}` }) })

        expect(await countWebhookJobs({ flowId, atLeast: 2 })).toBe(2)
    })
})

async function createSlackListener(): Promise<{ flowId: string, teamId: string, projectId: string }> {
    const { mockProject } = await mockAndSaveBasicSetup()
    const flow = createMockFlow({ projectId: mockProject.id, status: FlowStatus.ENABLED })
    await db.save('flow', flow)
    const flowVersion = createMockFlowVersion({ flowId: flow.id })
    await db.save('flow_version', flowVersion)
    await db.update('flow', flow.id, { publishedVersionId: flowVersion.id })
    const teamId = `T${apId()}`
    await db.save('app_event_routing', {
        id: apId(),
        appName: '@activepieces/piece-slack',
        event: 'message',
        identifierValue: teamId,
        flowId: flow.id,
        projectId: mockProject.id,
    })
    return { flowId: flow.id, teamId, projectId: mockProject.id }
}

function slackEnvelope({ teamId, eventId }: { teamId: string, eventId: string }): Record<string, unknown> {
    return {
        token: 'verification-token',
        team_id: teamId,
        api_app_id: 'A0TEST',
        type: 'event_callback',
        event_id: eventId,
        event_time: Math.floor(Date.now() / 1000),
        event: { type: 'message', channel: 'C0TEST', user: 'U0TEST', text: 'hello', ts: '1760000000.000100' },
    }
}

async function deliver({ envelope, retryNum }: { envelope: Record<string, unknown>, retryNum?: string }): Promise<number> {
    const response = await app.inject({
        method: 'POST',
        url: '/api/v1/app-events/slack',
        headers: {
            'content-type': 'application/json',
            'x-slack-request-timestamp': String(Math.floor(Date.now() / 1000)),
            ...(retryNum ? { 'x-slack-retry-num': retryNum, 'x-slack-retry-reason': 'http_timeout' } : {}),
        },
        payload: envelope,
    })
    return response.statusCode
}

async function countWebhookJobs({ flowId, atLeast }: { flowId: string, atLeast: number }): Promise<number> {
    const deadline = Date.now() + 3000
    let count = await webhookJobCount({ flowId })
    while (count < atLeast && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 100))
        count = await webhookJobCount({ flowId })
    }
    return count
}

async function webhookJobCount({ flowId }: { flowId: string }): Promise<number> {
    const counts = await Promise.all(jobQueue(app.log).getAllQueues().map(async (queue) => {
        const jobs = await queue.getJobs(['waiting', 'prioritized', 'delayed', 'active', 'completed', 'failed'])
        return jobs.filter((job) => job?.data?.flowId === flowId && job.data.jobType === WorkerJobType.EXECUTE_WEBHOOK).length
    }))
    return counts.reduce((sum, count) => sum + count, 0)
}
