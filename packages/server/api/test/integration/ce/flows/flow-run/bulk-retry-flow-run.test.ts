import { FlowRetryStrategy, FlowRunStatus, FlowVersionState, RunEnvironment } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { databaseConnection } from '../../../../../src/app/database/database-connection'
import { db } from '../../../../helpers/db'
import { createMockFlow, createMockFlowRun, createMockFlowVersion, mockAndSaveBasicSetup } from '../../../../helpers/mocks'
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

describe('Bulk retry flow runs (POST /v1/flow-runs/retry)', () => {
    it('scopes retry to the createdAfter window when Select All is used', async () => {
        const projectId = ctx.project.id
        const tenDaysAgo = new Date(Date.now() - 10 * DAY_MS).toISOString()
        const threeDaysAgo = new Date(Date.now() - 3 * DAY_MS).toISOString()
        const now = new Date().toISOString()

        const { run: oldRun } = await createFailedRun({ projectId, createdAt: tenDaysAgo })
        const { run: midRun } = await createFailedRun({ projectId, createdAt: threeDaysAgo })
        const { run: newRun } = await createFailedRun({ projectId, createdAt: now })

        const cutoff = new Date(Date.now() - 5 * DAY_MS).toISOString()
        const response = await ctx.post('/v1/flow-runs/retry', {
            projectId,
            strategy: FlowRetryStrategy.ON_LATEST_VERSION,
            createdAfter: cutoff,
        })

        expect(response.statusCode).toBe(200)

        await waitForRunCountForProject({ projectId, expected: 5 })

        const oldStatus = await readStatus(oldRun.id)
        expect(oldStatus).toBe(FlowRunStatus.FAILED)

        const midStatus = await readStatus(midRun.id)
        expect(midStatus).toBe(FlowRunStatus.FAILED)
        const newStatus = await readStatus(newRun.id)
        expect(newStatus).toBe(FlowRunStatus.FAILED)
    })

    it('retries every matching run when createdAfter is omitted', async () => {
        const projectId = ctx.project.id
        await createFailedRun({ projectId, createdAt: new Date(Date.now() - 10 * DAY_MS).toISOString() })
        await createFailedRun({ projectId, createdAt: new Date(Date.now() - 3 * DAY_MS).toISOString() })
        await createFailedRun({ projectId, createdAt: new Date().toISOString() })

        const response = await ctx.post('/v1/flow-runs/retry', {
            projectId,
            strategy: FlowRetryStrategy.ON_LATEST_VERSION,
        })

        expect(response.statusCode).toBe(200)
        await waitForRunCountForProject({ projectId, expected: 6 })
    })

    it('scopes retry to the status filter', async () => {
        const projectId = ctx.project.id
        const { run: failed } = await createFailedRun({ projectId })
        const { run: succeeded } = await createFailedRun({
            projectId,
            status: FlowRunStatus.SUCCEEDED,
        })

        const response = await ctx.post('/v1/flow-runs/retry', {
            projectId,
            strategy: FlowRetryStrategy.ON_LATEST_VERSION,
            status: [FlowRunStatus.FAILED],
        })

        expect(response.statusCode).toBe(200)
        await waitForRunCountForProject({ projectId, expected: 3 })
        expect(await readStatus(failed.id)).toBe(FlowRunStatus.FAILED)
        expect(await readStatus(succeeded.id)).toBe(FlowRunStatus.SUCCEEDED)
    })

    it('scopes retry to the flowId filter', async () => {
        const projectId = ctx.project.id
        const { run: runA, flow: flowA } = await createFailedRun({ projectId })
        const { run: runB } = await createFailedRun({ projectId })

        const response = await ctx.post('/v1/flow-runs/retry', {
            projectId,
            strategy: FlowRetryStrategy.ON_LATEST_VERSION,
            flowId: [flowA.id],
        })

        expect(response.statusCode).toBe(200)
        await waitForRunCountForFlow({ flowId: flowA.id, expected: 2 })
        expect(await readStatus(runA.id)).toBe(FlowRunStatus.FAILED)
        expect(await readStatus(runB.id)).toBe(FlowRunStatus.FAILED)
    })

    it('skips runs listed in excludeFlowRunIds', async () => {
        const projectId = ctx.project.id
        const { run: run1 } = await createFailedRun({ projectId })
        const { run: run2 } = await createFailedRun({ projectId })
        const { run: run3 } = await createFailedRun({ projectId })

        const response = await ctx.post('/v1/flow-runs/retry', {
            projectId,
            strategy: FlowRetryStrategy.ON_LATEST_VERSION,
            excludeFlowRunIds: [run2.id],
        })

        expect(response.statusCode).toBe(200)
        await waitForRunCountForProject({ projectId, expected: 5 })
        expect(await readStatus(run1.id)).toBe(FlowRunStatus.FAILED)
        expect(await readStatus(run2.id)).toBe(FlowRunStatus.FAILED)
        expect(await readStatus(run3.id)).toBe(FlowRunStatus.FAILED)
    })

    it('never touches runs in other projects', async () => {
        const projectId = ctx.project.id
        await createFailedRun({ projectId })

        const { mockProject: otherProject } = await mockAndSaveBasicSetup()
        const { run: otherRun } = await createFailedRun({ projectId: otherProject.id })

        const response = await ctx.post('/v1/flow-runs/retry', {
            projectId,
            strategy: FlowRetryStrategy.ON_LATEST_VERSION,
        })

        expect(response.statusCode).toBe(200)
        await waitForRunCountForProject({ projectId, expected: 2 })
        expect(await countRunsForProject(otherProject.id)).toBe(1)
        expect(await readStatus(otherRun.id)).toBe(FlowRunStatus.FAILED)
    })

    it('scopes retry to the failedStepName filter', async () => {
        const projectId = ctx.project.id
        const { flow: matching } = await createFailedRun({ projectId, failedStepName: 'step_1' })
        const { flow: other } = await createFailedRun({ projectId, failedStepName: 'step_2' })

        const response = await ctx.post('/v1/flow-runs/retry', {
            projectId,
            strategy: FlowRetryStrategy.ON_LATEST_VERSION,
            failedStepName: 'step_1',
        })

        expect(response.statusCode).toBe(200)
        await waitForRunCountForFlow({ flowId: matching.id, expected: 2 })
        expect(await countRunsForFlow(other.id)).toBe(1)
    })

    it('skips archived runs when includeArchived is false', async () => {
        const projectId = ctx.project.id
        const { flow: live } = await createFailedRun({ projectId })
        const { flow: archived, run: archivedRun } = await createFailedRun({ projectId })
        await databaseConnection().query(
            'UPDATE flow_run SET "archivedAt" = NOW() WHERE id = $1',
            [archivedRun.id],
        )

        const response = await ctx.post('/v1/flow-runs/retry', {
            projectId,
            strategy: FlowRetryStrategy.ON_LATEST_VERSION,
            includeArchived: false,
        })

        expect(response.statusCode).toBe(200)
        await waitForRunCountForFlow({ flowId: live.id, expected: 2 })
        expect(await countRunsForFlow(archived.id)).toBe(1)
    })
})

describe('Bulk archive flow runs (POST /v1/flow-runs/archive)', () => {
    it('scopes archive to the failedStepName filter', async () => {
        const projectId = ctx.project.id
        const { run: matching } = await createFailedRun({ projectId, failedStepName: 'step_1' })
        const { run: other } = await createFailedRun({ projectId, failedStepName: 'step_2' })

        const response = await ctx.post('/v1/flow-runs/archive', {
            projectId,
            failedStepName: 'step_1',
        })

        expect(response.statusCode).toBe(200)
        expect(await readArchivedAt(matching.id)).not.toBeNull()
        expect(await readArchivedAt(other.id)).toBeNull()
    })

    it('leaves archived runs alone when includeArchived is false', async () => {
        const projectId = ctx.project.id
        const { run: live } = await createFailedRun({ projectId })
        const { run: archived } = await createFailedRun({ projectId })
        const archivedAt = '2024-01-01T00:00:00.000Z'
        await databaseConnection().query(
            'UPDATE flow_run SET "archivedAt" = $1 WHERE id = $2',
            [archivedAt, archived.id],
        )

        const response = await ctx.post('/v1/flow-runs/archive', { projectId, includeArchived: false })

        expect(response.statusCode).toBe(200)
        expect(await readArchivedAt(live.id)).not.toBeNull()
        expect(new Date(String(await readArchivedAt(archived.id))).toISOString()).toBe(archivedAt)
    })
})

describe('Bulk cancel flow runs (POST /v1/flow-runs/cancel)', () => {
    it('cancels only cancellable runs when the status list is empty', async () => {
        const projectId = ctx.project.id
        const { run: queued } = await createFailedRun({ projectId, status: FlowRunStatus.QUEUED })
        const { run: succeeded } = await createFailedRun({ projectId, status: FlowRunStatus.SUCCEEDED })

        const response = await ctx.post('/v1/flow-runs/cancel', { projectId, status: [] })

        expect(response.statusCode).toBe(200)
        await waitForStatus({ runId: queued.id, expected: FlowRunStatus.CANCELED })
        await expectStatusStays({ runId: succeeded.id, expected: FlowRunStatus.SUCCEEDED })
    })

    it('scopes cancel to the failedStepName filter', async () => {
        const projectId = ctx.project.id
        const { run: matching } = await createFailedRun({ projectId, status: FlowRunStatus.QUEUED, failedStepName: 'step_1' })
        const { run: other } = await createFailedRun({ projectId, status: FlowRunStatus.QUEUED, failedStepName: 'step_2' })

        const response = await ctx.post('/v1/flow-runs/cancel', { projectId, failedStepName: 'step_1' })

        expect(response.statusCode).toBe(200)
        await waitForStatus({ runId: matching.id, expected: FlowRunStatus.CANCELED })
        await expectStatusStays({ runId: other.id, expected: FlowRunStatus.QUEUED })
    })
})

const DAY_MS = 24 * 60 * 60 * 1000

async function createFailedRun({
    projectId,
    createdAt,
    status = FlowRunStatus.FAILED,
    failedStepName,
}: {
    projectId: string
    createdAt?: string
    status?: FlowRunStatus
    failedStepName?: string
}): Promise<{ flow: { id: string }, flowVersion: { id: string }, run: { id: string } }> {
    const flow = createMockFlow({ projectId })
    await db.save('flow', flow)

    const flowVersion = createMockFlowVersion({
        flowId: flow.id,
        state: FlowVersionState.LOCKED,
    })
    await db.save('flow_version', flowVersion)

    const run = createMockFlowRun({
        projectId,
        flowId: flow.id,
        flowVersionId: flowVersion.id,
        status,
        environment: RunEnvironment.PRODUCTION,
    })
    await db.save('flow_run', {
        ...run,
        failedStep: failedStepName ? { name: failedStepName, displayName: failedStepName } : undefined,
    })

    if (createdAt) {
        await databaseConnection().query(
            'UPDATE flow_run SET created = $1 WHERE id = $2',
            [createdAt, run.id],
        )
    }

    return { flow, flowVersion, run }
}

async function countRunsForProject(projectId: string): Promise<number> {
    return databaseConnection().getRepository('flow_run').count({ where: { projectId } })
}

async function countRunsForFlow(flowId: string): Promise<number> {
    return databaseConnection().getRepository('flow_run').count({ where: { flowId } })
}

async function readStatus(runId: string): Promise<FlowRunStatus> {
    const row = await db.findOneByOrFail<{ status: FlowRunStatus }>('flow_run', { id: runId })
    return row.status
}

async function readArchivedAt(runId: string): Promise<string | null> {
    const row = await db.findOneByOrFail<{ archivedAt: string | null }>('flow_run', { id: runId })
    return row.archivedAt
}

async function waitForCount({
    read,
    expected,
    timeoutMs = 10_000,
}: {
    read: () => Promise<number>
    expected: number
    timeoutMs?: number
}): Promise<void> {
    const start = Date.now()
    let last = await read()
    while (last !== expected && Date.now() - start < timeoutMs) {
        await new Promise((resolve) => setTimeout(resolve, 100))
        last = await read()
    }
    expect(last).toBe(expected)
}

async function waitForRunCountForProject({ projectId, expected }: { projectId: string, expected: number }): Promise<void> {
    await waitForCount({ read: async () => countRunsForProject(projectId), expected })
}

async function waitForRunCountForFlow({ flowId, expected }: { flowId: string, expected: number }): Promise<void> {
    await waitForCount({ read: async () => countRunsForFlow(flowId), expected })
}

async function waitForStatus({ runId, expected }: { runId: string, expected: FlowRunStatus }): Promise<void> {
    await waitForCount({ read: async () => (await readStatus(runId)) === expected ? 1 : 0, expected: 1 })
}

async function expectStatusStays({ runId, expected }: { runId: string, expected: FlowRunStatus }): Promise<void> {
    for (let i = 0; i < 10; i++) {
        expect(await readStatus(runId)).toBe(expected)
        await new Promise((resolve) => setTimeout(resolve, 100))
    }
}
