import { apId } from '@activepieces/core-utils'
import { Flow, FlowStatus, FlowVersion, FlowVersionState, PARENT_RUN_ID_HEADER, RunEnvironment, StreamStepProgress } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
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

    it('starts the first payload under the reserved id, and only once', async () => {
        const { flowVersion } = await createPublishedFlow({ projectId: ctx.project.id })
        const parentRunId = apId()
        const reservedRunId = apId()
        const handlers = createHandlers(app.log)
        const request = {
            flowVersionId: flowVersion.id,
            projectId: ctx.project.id,
            payloads: [{ data: { item: 1 } }],
            environment: RunEnvironment.TESTING,
            streamStepProgress: StreamStepProgress.NONE,
            parentRunId,
            failParentOnFailure: false,
            reservedRunId,
        }

        const firstRuns = await handlers.submitPayloads(request)
        const secondRuns = await handlers.submitPayloads(request)

        expect(firstRuns.map((run) => run.id)).toEqual([reservedRunId])
        expect(secondRuns).toEqual([])
        const children = await db.findBy<{ id: string }>('flow_run', { parentRunId, projectId: ctx.project.id })
        expect(children.map((run) => run.id)).toEqual([reservedRunId])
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

async function createPublishedFlow({ projectId }: { projectId: string }): Promise<{ flow: Flow, flowVersion: FlowVersion }> {
    const flow = createMockFlow({ projectId, status: FlowStatus.ENABLED })
    await db.save('flow', flow)
    const flowVersion = createMockFlowVersion({ flowId: flow.id, state: FlowVersionState.LOCKED })
    await db.save('flow_version', flowVersion)
    await db.update('flow', flow.id, { publishedVersionId: flowVersion.id })
    return { flow, flowVersion }
}
