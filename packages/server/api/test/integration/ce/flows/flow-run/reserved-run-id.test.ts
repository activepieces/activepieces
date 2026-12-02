import { apId } from '@activepieces/core-utils'
import { Flow, FlowRunStatus, FlowStatus, FlowVersion, FlowVersionState, PARENT_RUN_ID_HEADER, RunEnvironment, StreamStepProgress, SubmitPayloadsRequest } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { distributedLock } from '../../../../../src/app/database/redis-connections'
import { flowRunService } from '../../../../../src/app/flows/flow-run/flow-run-service'
import { runsMetadataQueue } from '../../../../../src/app/flows/flow-run/flow-runs-queue'
import { QueueName } from '../../../../../src/app/workers/job'
import { jobQueue } from '../../../../../src/app/workers/job-queue/job-queue'
import { createHandlers } from '../../../../../src/app/workers/rpc/worker-rpc-service'
import { db } from '../../../../helpers/db'
import { createMockFlow, createMockFlowVersion } from '../../../../helpers/mocks'
import { createTestContext, TestContext } from '../../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../../helpers/test-setup'

let app: FastifyInstance
let ctx: TestContext

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

beforeEach(async () => {
    ctx = await createTestContext(app)
})

describe('Reserved run id for a subflow call', () => {
    it('replies with a reserved run id when the parent run header is present', async () => {
        const { flow } = await createPublishedFlow({ projectId: ctx.project.id })

        const response = await app.inject({
            method: 'POST',
            url: `/api/v1/webhooks/${flow.id}`,
            headers: { [PARENT_RUN_ID_HEADER]: apId() },
            body: { data: {} },
        })

        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(response.json().runId).toMatch(/^[0-9a-zA-Z]{21}$/)
    })

    it('replies with an empty body when the parent run header is absent', async () => {
        const { flow } = await createPublishedFlow({ projectId: ctx.project.id })

        const response = await app.inject({
            method: 'POST',
            url: `/api/v1/webhooks/${flow.id}`,
            body: { data: {} },
        })

        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(response.json()).toEqual({})
    })

    it('does not start the reserved run again after a worker took its job', async () => {
        const { flowVersion } = await createPublishedFlow({ projectId: ctx.project.id })
        const reservedRunId = apId()
        const handlers = createHandlers(app.log)
        const request = productionRequest({ flowVersionId: flowVersion.id, projectId: ctx.project.id, reservedRunId })
        const metadataQueue = runsMetadataQueue(app.log).get()

        await metadataQueue.pause()
        try {
            const firstRuns = await handlers.submitPayloads(request)
            await runsMetadataQueue(app.log).add({ id: reservedRunId, projectId: ctx.project.id, status: FlowRunStatus.RUNNING })
            const retriedRuns = await handlers.submitPayloads(request)

            expect(firstRuns.map((run) => run.id)).toEqual([reservedRunId])
            expect(retriedRuns).toEqual([])
            expect(await flowRunService(app.log).getLatestStatus({ id: reservedRunId, projectId: ctx.project.id })).toBe(FlowRunStatus.RUNNING)
        }
        finally {
            await metadataQueue.resume()
        }
    })

    it('queues the job again when a retry finds the reserved run still queued without a job', async () => {
        const { flowVersion } = await createPublishedFlow({ projectId: ctx.project.id })
        const reservedRunId = apId()
        const handlers = createHandlers(app.log)
        const request = productionRequest({ flowVersionId: flowVersion.id, projectId: ctx.project.id, reservedRunId })
        const queue = await jobQueue(app.log).getOrCreateQueue({ queueName: QueueName.WORKER_JOBS })

        await handlers.submitPayloads(request)
        expect(await queue.getJob(reservedRunId)).toBeDefined()
        await queue.remove(reservedRunId)
        const retriedRuns = await handlers.submitPayloads(request)

        expect(retriedRuns.map((run) => run.id)).toEqual([reservedRunId])
        expect(await queue.getJob(reservedRunId)).toBeDefined()
    })

    it('waits for a cancellation in progress and then does not start the reserved run again', async () => {
        const { flowVersion } = await createPublishedFlow({ projectId: ctx.project.id })
        const reservedRunId = apId()
        const handlers = createHandlers(app.log)
        const request = productionRequest({ flowVersionId: flowVersion.id, projectId: ctx.project.id, reservedRunId })
        const queue = await jobQueue(app.log).getOrCreateQueue({ queueName: QueueName.WORKER_JOBS })
        await handlers.submitPayloads(request)

        const { retry } = await distributedLock(app.log).runExclusive({
            key: `runs_metadata_${reservedRunId}`,
            timeoutInSeconds: 30,
            fn: async () => {
                const retryDuringCancel = handlers.submitPayloads(request)
                await new Promise((resolve) => setTimeout(resolve, 300))
                await queue.remove(reservedRunId)
                await runsMetadataQueue(app.log).add({ id: reservedRunId, projectId: ctx.project.id, status: FlowRunStatus.CANCELED })
                return { retry: retryDuringCancel }
            },
        })

        expect(await retry).toEqual([])
        expect(await queue.getJob(reservedRunId)).toBeUndefined()
    })

    it('gives the reserved id to the first payload only', async () => {
        const { flowVersion } = await createPublishedFlow({ projectId: ctx.project.id })
        const reservedRunId = apId()
        const handlers = createHandlers(app.log)

        const runs = await handlers.submitPayloads({
            flowVersionId: flowVersion.id,
            projectId: ctx.project.id,
            payloads: [{ data: { item: 1 } }, { data: { item: 2 } }],
            environment: RunEnvironment.TESTING,
            streamStepProgress: StreamStepProgress.NONE,
            reservedRunId,
        })

        expect(runs).toHaveLength(2)
        expect(runs[0].id).toBe(reservedRunId)
        expect(runs[1].id).not.toBe(reservedRunId)
    })
})

function productionRequest({ flowVersionId, projectId, reservedRunId }: ProductionRequestParams): SubmitPayloadsRequest {
    return {
        flowVersionId,
        projectId,
        payloads: [{ data: { item: 1 } }],
        environment: RunEnvironment.PRODUCTION,
        streamStepProgress: StreamStepProgress.NONE,
        parentRunId: apId(),
        failParentOnFailure: false,
        reservedRunId,
    }
}

async function createPublishedFlow({ projectId }: { projectId: string }): Promise<{ flow: Flow, flowVersion: FlowVersion }> {
    const flow = createMockFlow({ projectId, status: FlowStatus.ENABLED })
    await db.save('flow', flow)
    const flowVersion = createMockFlowVersion({ flowId: flow.id, state: FlowVersionState.LOCKED })
    await db.save('flow_version', flowVersion)
    await db.update('flow', flow.id, { publishedVersionId: flowVersion.id })
    return { flow, flowVersion }
}

type ProductionRequestParams = {
    flowVersionId: string
    projectId: string
    reservedRunId: string
}
