import { apId } from '@activepieces/core-utils'
import { ActionBase, Property } from '@activepieces/pieces-framework'
import { DefaultProjectRole, Flow, FlowActionType, FlowOperationType, FlowStatus, FlowTrigger, FlowTriggerType, FlowVersion, FlowVersionState, PackageType, PieceType, PieceUpgradeFlowOutcome, PieceUpgradeFlowVerdict, PieceUpgradeIssueKind, PieceUpgradePreview, PieceUpgradeRun, PieceUpgradeRunStatus, PieceUpgradeRunSummary, PieceUpgradeRunType, SeekPage } from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyBaseLogger, FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { pieceUpgradeRunService } from '../../../../src/app/ee/pieces/piece-upgrade-run/piece-upgrade-run.service'
import * as flowServiceModule from '../../../../src/app/flows/flow/flow.service'
import * as systemJobModule from '../../../../src/app/helper/system-jobs/system-job'
import { pieceCache } from '../../../../src/app/pieces/metadata/piece-cache'
import { db } from '../../../helpers/db'
import { createMockFlow, createMockFlowVersion, createMockPieceMetadata } from '../../../helpers/mocks'
import { createMemberContext, createServiceContext, createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

const PIECE_NAME = '@custom/upgrade-piece'
const MANAGE_PIECES = { plan: { managePiecesEnabled: true } }
const originalSystemJobsSchedule = systemJobModule.systemJobsSchedule
const originalFlowService = flowServiceModule.flowService

let app: FastifyInstance | null = null
let mockLog: FastifyBaseLogger

beforeAll(async () => {
    app = await setupTestEnvironment()
    mockLog = app!.log!
})

afterAll(async () => {
    await teardownTestEnvironment()
})

beforeEach(async () => {
    await databaseConnection().getRepository('piece_metadata').createQueryBuilder().delete().execute()
})

afterEach(() => {
    vi.restoreAllMocks()
})

describe('POST /v1/piece-upgrade-runs/preview', () => {
    it('requires the manage pieces feature', async () => {
        const ctx = await createTestContext(app!, { plan: { managePiecesEnabled: false } })

        const response = await ctx.post('/v1/piece-upgrade-runs/preview', { pieceName: PIECE_NAME, targetVersion: '1.0.0' })

        expect(response.statusCode).toBe(StatusCodes.PAYMENT_REQUIRED)
    })

    it('lists only flows pinned below the target and counts the rest as up to date', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        await savePieceVersions({ ctx, versions: ['1.0.0', '1.1.0', '1.2.0', '2.0.0'] })
        const below = await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.0', name: 'Below' })
        const minorBelow = await saveFlowUsingPiece({ ctx, pieceVersion: '~1.1.0', name: 'Range below' })
        await saveFlowUsingPiece({ ctx, pieceVersion: '1.2.0', name: 'At target' })
        await saveFlowUsingPiece({ ctx, pieceVersion: '2.0.0', name: 'Above' })

        const response = await ctx.post('/v1/piece-upgrade-runs/preview', { pieceName: PIECE_NAME, targetVersion: '1.2.0' })

        expect(response.statusCode).toBe(StatusCodes.OK)
        const preview = PieceUpgradePreview.parse(response.json())
        expect(preview.alreadyUpToDate).toBe(2)
        expect(preview.flows.map((flow) => flow.flowId).sort()).toEqual([below, minorBelow].sort())
        const belowPlan = preview.flows.find((flow) => flow.flowId === below)
        expect(belowPlan).toMatchObject({
            flowName: 'Below',
            projectId: ctx.project.id,
            projectName: ctx.project.displayName,
            verdict: PieceUpgradeFlowVerdict.UPGRADE,
            crossesMinorOrMajor: true,
            steps: [{ stepName: 'step_1', fromVersion: '1.0.0' }],
            reasons: [],
        })
        expect(preview.flows.find((flow) => flow.flowId === minorBelow)?.steps).toEqual([{ stepName: 'step_1', fromVersion: '1.1.0' }])
    })

    it('marks a patch upgrade as not crossing a minor or major boundary', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        await savePieceVersions({ ctx, versions: ['1.0.0', '1.0.1'] })
        await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.0', name: 'Patch' })

        const response = await ctx.post('/v1/piece-upgrade-runs/preview', { pieceName: PIECE_NAME, targetVersion: '1.0.1' })

        const preview = PieceUpgradePreview.parse(response.json())
        expect(preview.flows).toHaveLength(1)
        expect(preview.flows[0].crossesMinorOrMajor).toBe(false)
    })

    it('skips a flow whose action does not exist in the target version', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        await savePieceVersions({ ctx, versions: ['1.0.0'] })
        await savePieceVersions({ ctx, versions: ['1.1.0'], actions: { other: buildAction({ name: 'other' }) } })
        await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.0', name: 'Missing action' })

        const response = await ctx.post('/v1/piece-upgrade-runs/preview', { pieceName: PIECE_NAME, targetVersion: '1.1.0' })

        const preview = PieceUpgradePreview.parse(response.json())
        expect(preview.flows[0]).toMatchObject({
            verdict: PieceUpgradeFlowVerdict.SKIP,
            reasons: [{ stepName: 'step_1', stepDisplayName: 'Create', kind: PieceUpgradeIssueKind.ACTION_REMOVED, fields: [] }],
        })
    })

    it('skips a flow whose valid step would become invalid in the target version', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        await savePieceVersions({ ctx, versions: ['1.0.0'] })
        await savePieceVersions({
            ctx,
            versions: ['1.1.0'],
            actions: { create: buildAction({ name: 'create', props: { priority: Property.ShortText({ displayName: 'Priority', required: true }) } }) },
        })
        await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.0', name: 'New required prop' })

        const response = await ctx.post('/v1/piece-upgrade-runs/preview', { pieceName: PIECE_NAME, targetVersion: '1.1.0' })

        const preview = PieceUpgradePreview.parse(response.json())
        expect(preview.flows[0]).toMatchObject({
            verdict: PieceUpgradeFlowVerdict.SKIP,
            reasons: [{ stepName: 'step_1', stepDisplayName: 'Create', kind: PieceUpgradeIssueKind.REQUIRED_FIELDS_EMPTY, fields: ['Priority'] }],
        })
    })

    it('does not let a step that was already invalid block the upgrade', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        await savePieceVersions({ ctx, versions: ['1.0.0'] })
        await savePieceVersions({
            ctx,
            versions: ['1.1.0'],
            actions: { create: buildAction({ name: 'create', props: { priority: Property.ShortText({ displayName: 'Priority', required: true }) } }) },
        })
        await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.0', name: 'Half built', valid: false })

        const response = await ctx.post('/v1/piece-upgrade-runs/preview', { pieceName: PIECE_NAME, targetVersion: '1.1.0' })

        const preview = PieceUpgradePreview.parse(response.json())
        expect(preview.flows[0].verdict).toBe(PieceUpgradeFlowVerdict.UPGRADE)
    })

    it('checks both the published version and the pending draft', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        await savePieceVersions({ ctx, versions: ['1.0.0'] })
        await savePieceVersions({ ctx, versions: ['1.1.0'], actions: { create: buildAction({ name: 'create' }) } })
        const flowId = await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.0', name: 'Published', published: true })
        await saveVersion({ flowId, pieceVersion: '1.0.0', actionName: 'removed_in_draft', name: 'Draft', valid: true, state: FlowVersionState.DRAFT, created: dayjs().subtract(1, 'minute').toISOString() })

        const response = await ctx.post('/v1/piece-upgrade-runs/preview', { pieceName: PIECE_NAME, targetVersion: '1.1.0' })

        const preview = PieceUpgradePreview.parse(response.json())
        expect(preview.flows).toHaveLength(1)
        expect(preview.flows[0]).toMatchObject({
            flowName: 'Draft',
            published: true,
            verdict: PieceUpgradeFlowVerdict.SKIP,
            reasons: [{ stepName: 'step_1', stepDisplayName: 'Create', kind: PieceUpgradeIssueKind.ACTION_REMOVED, fields: [] }],
        })
    })

    it('does not list flows from another platform', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        const otherCtx = await createTestContext(app!, MANAGE_PIECES)
        await savePieceVersions({ ctx, versions: ['1.0.0', '1.1.0'] })
        await savePieceVersions({ ctx: otherCtx, versions: ['1.0.0', '1.1.0'] })
        const ownFlow = await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.0', name: 'Mine' })
        await saveFlowUsingPiece({ ctx: otherCtx, pieceVersion: '1.0.0', name: 'Theirs' })

        const response = await ctx.post('/v1/piece-upgrade-runs/preview', { pieceName: PIECE_NAME, targetVersion: '1.1.0' })

        const preview = PieceUpgradePreview.parse(response.json())
        expect(preview.flows.map((flow) => flow.flowId)).toEqual([ownFlow])
    })

    it('returns 404 for a target version that does not exist', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        await savePieceVersions({ ctx, versions: ['1.0.0'] })

        const response = await ctx.post('/v1/piece-upgrade-runs/preview', { pieceName: PIECE_NAME, targetVersion: '9.9.9' })

        expect(response.statusCode).toBe(StatusCodes.NOT_FOUND)
    })

    it('rejects a platform member who is not an admin', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        const memberCtx = await createMemberContext(app!, ctx, { projectRole: DefaultProjectRole.ADMIN })
        await savePieceVersions({ ctx, versions: ['1.0.0'] })

        const response = await memberCtx.post('/v1/piece-upgrade-runs/preview', { pieceName: PIECE_NAME, targetVersion: '1.0.0' })

        expect(response.statusCode).toBe(StatusCodes.FORBIDDEN)
    })

    it('accepts a platform API key', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        const serviceCtx = await createServiceContext(app!, ctx)
        await savePieceVersions({ ctx, versions: ['1.0.0', '1.1.0'] })
        await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.0', name: 'Via API key' })

        const response = await serviceCtx.post('/v1/piece-upgrade-runs/preview', { pieceName: PIECE_NAME, targetVersion: '1.1.0' })

        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(PieceUpgradePreview.parse(response.json()).flows).toHaveLength(1)
    })
})

describe('piece upgrade runs', () => {
    it('republishes a published flow on the target version and keeps it disabled', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        stubJobScheduling({ jobState: 'waiting' })
        await savePieceVersions({ ctx, versions: ['1.0.0', '1.0.1'] })
        const flowId = await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.0', name: 'Published', published: true })
        const publishedBefore = (await getFlow(flowId)).publishedVersionId

        const run = await startRun({ ctx, targetVersion: '1.0.1' })
        await runJob(run)

        const flow = await getFlow(flowId)
        expect(flow.status).toBe(FlowStatus.DISABLED)
        expect(flow.publishedVersionId).not.toBe(publishedBefore)
        const published = await getVersion(flow.publishedVersionId!)
        expect(published.state).toBe(FlowVersionState.LOCKED)
        expect(stepVersion(published.trigger)).toBe('1.0.1')
        const finished = await getRun({ ctx, id: run.id })
        expect(finished).toMatchObject({ status: PieceUpgradeRunStatus.COMPLETED, total: 1, upgraded: 1, skipped: 0, failed: 0 })
        expect(finished.results[0]).toMatchObject({ outcome: PieceUpgradeFlowOutcome.UPGRADED, projectName: ctx.project.displayName, steps: [{ stepName: 'step_1', fromVersion: '1.0.0' }] })
    })

    it('keeps the pending draft edits and upgrades them too', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        stubJobScheduling({ jobState: 'waiting' })
        await savePieceVersions({ ctx, versions: ['1.0.0', '1.0.1'] })
        const flowId = await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.0', name: 'Published', published: true })
        await saveVersion({ flowId, pieceVersion: '1.0.0', actionName: 'create', name: 'Draft edits', valid: true, state: FlowVersionState.DRAFT, created: dayjs().subtract(1, 'minute').toISOString() })

        await runJob(await startRun({ ctx, targetVersion: '1.0.1' }))

        const flow = await getFlow(flowId)
        const latest = await getLatestVersion(flowId)
        expect(latest.id).not.toBe(flow.publishedVersionId)
        expect(latest.state).toBe(FlowVersionState.DRAFT)
        expect(latest.displayName).toBe('Draft edits')
        expect(stepVersion(latest.trigger)).toBe('1.0.1')
        const published = await getVersion(flow.publishedVersionId!)
        expect(published.displayName).toBe('Published')
        expect(stepVersion(published.trigger)).toBe('1.0.1')
    })

    it('only changes the draft of a flow that was never published', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        stubJobScheduling({ jobState: 'waiting' })
        await savePieceVersions({ ctx, versions: ['1.0.0', '1.0.1'] })
        const flowId = await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.0', name: 'Draft only' })

        await runJob(await startRun({ ctx, targetVersion: '1.0.1' }))

        const flow = await getFlow(flowId)
        expect(flow.publishedVersionId).toBeNull()
        expect(stepVersion((await getLatestVersion(flowId)).trigger)).toBe('1.0.1')
    })

    it('records a skipped flow and leaves it untouched', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        stubJobScheduling({ jobState: 'waiting' })
        await savePieceVersions({ ctx, versions: ['1.0.0'] })
        await savePieceVersions({ ctx, versions: ['1.1.0'], actions: { other: buildAction({ name: 'other' }) } })
        const flowId = await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.0', name: 'Breaks' })

        const run = await startRun({ ctx, targetVersion: '1.1.0' })

        expect(run).toMatchObject({ status: PieceUpgradeRunStatus.COMPLETED, total: 1, skipped: 1 })
        expect(run.results[0]).toMatchObject({ outcome: PieceUpgradeFlowOutcome.SKIPPED, reasons: [{ stepName: 'step_1', stepDisplayName: 'Create', kind: PieceUpgradeIssueKind.ACTION_REMOVED, fields: [] }] })
        expect(stepVersion((await getLatestVersion(flowId)).trigger)).toBe('1.0.0')
    })

    it('reports a failed publish, restores the published version and keeps the bump on the draft', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        stubJobScheduling({ jobState: 'waiting' })
        await savePieceVersions({ ctx, versions: ['1.0.0', '1.0.1'] })
        const flowId = await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.0', name: 'Cannot enable', published: true, status: FlowStatus.ENABLED })
        const publishedBefore = (await getFlow(flowId)).publishedVersionId

        const run = await startRun({ ctx, targetVersion: '1.0.1' })
        await runJob(run)

        const finished = await getRun({ ctx, id: run.id })
        expect(finished.results[0].outcome).toBe(PieceUpgradeFlowOutcome.FAILED)
        expect(finished.results[0].error).toBeTruthy()
        expect(finished).toMatchObject({ status: PieceUpgradeRunStatus.COMPLETED, failed: 1 })
        const flow = await getFlow(flowId)
        expect(flow.publishedVersionId).toBe(publishedBefore)
        expect(stepVersion((await getVersion(publishedBefore!)).trigger)).toBe('1.0.0')
        expect(stepVersion((await getLatestVersion(flowId)).trigger)).toBe('1.0.1')
    })

    it('fills in the default of a new field and keeps values already set', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        stubJobScheduling({ jobState: 'waiting' })
        await savePieceVersions({ ctx, versions: ['1.0.0'] })
        await savePieceVersions({
            ctx,
            versions: ['1.1.0'],
            actions: { create: buildAction({ name: 'create', props: {
                greeting: Property.ShortText({ displayName: 'Greeting', required: true, defaultValue: 'Hello' }),
                tone: Property.ShortText({ displayName: 'Tone', required: false, defaultValue: 'calm' }),
            } }) },
        })
        const empty = await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.0', name: 'Empty' })
        const filled = await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.0', name: 'Filled', input: { greeting: 'Hey' } })

        const preview = PieceUpgradePreview.parse((await ctx.post('/v1/piece-upgrade-runs/preview', { pieceName: PIECE_NAME, targetVersion: '1.1.0' })).json())
        expect(preview.flows.map((flow) => flow.verdict)).toEqual([PieceUpgradeFlowVerdict.UPGRADE, PieceUpgradeFlowVerdict.UPGRADE])
        await runJob(await startRun({ ctx, targetVersion: '1.1.0' }))

        expect(stepInput((await getLatestVersion(empty)).trigger)).toEqual({ greeting: 'Hello', tone: 'calm' })
        expect(stepInput((await getLatestVersion(filled)).trigger)).toEqual({ greeting: 'Hey', tone: 'calm' })
    })

    it('rejects an upgrade that would change no flow', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        stubJobScheduling({ jobState: 'waiting' })
        await savePieceVersions({ ctx, versions: ['1.0.0', '1.0.1'] })
        await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.0', name: 'Not selected' })

        const response = await ctx.post('/v1/piece-upgrade-runs', { pieceName: PIECE_NAME, targetVersion: '1.0.1', flowIds: ['unknownFlowId'] })

        expect(response.statusCode).toBe(StatusCodes.CONFLICT)
        const list = await ctx.get(`/v1/piece-upgrade-runs?pieceName=${encodeURIComponent(PIECE_NAME)}`)
        expect((list.json() as SeekPage<PieceUpgradeRunSummary>).data).toHaveLength(0)
    })

    it('turns a flow back on when a restart stopped the upgrade between publishing and enabling', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        stubJobScheduling({ jobState: 'waiting' })
        const update = vi.fn().mockResolvedValue(undefined)
        vi.spyOn(flowServiceModule, 'flowService').mockImplementation((log) => ({ ...originalFlowService(log), update }))
        await savePieceVersions({ ctx, versions: ['1.0.0', '1.0.1'] })
        const flowId = await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.0', name: 'Interrupted', published: true, status: FlowStatus.ENABLED })
        const run = await startRun({ ctx, targetVersion: '1.0.1' })
        await databaseConnection().getRepository('flow').delete(flowId)
        await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.1', name: 'Interrupted', published: true, status: FlowStatus.DISABLED, id: flowId })

        await runJob(run)

        expect(update).toHaveBeenCalledWith(expect.objectContaining({ id: flowId, operation: { type: FlowOperationType.CHANGE_STATUS, request: { status: FlowStatus.ENABLED } } }))
        const finished = await getRun({ ctx, id: run.id })
        expect(finished.results[0]).toMatchObject({ outcome: PieceUpgradeFlowOutcome.UPGRADED, flowStatus: FlowStatus.ENABLED, steps: [{ stepName: 'step_1', fromVersion: '1.0.0' }] })
    })

    it('only includes the selected flows', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        stubJobScheduling({ jobState: 'waiting' })
        await savePieceVersions({ ctx, versions: ['1.0.0', '1.0.1'] })
        const selected = await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.0', name: 'Selected' })
        const unselected = await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.0', name: 'Unselected' })

        const run = await startRun({ ctx, targetVersion: '1.0.1', flowIds: [selected] })
        await runJob(run)

        expect(run.results.map((result) => result.flowId)).toEqual([selected])
        expect(stepVersion((await getLatestVersion(unselected)).trigger)).toBe('1.0.0')
    })

    it('does not apply the upgrade twice when the job runs again', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        stubJobScheduling({ jobState: 'waiting' })
        await savePieceVersions({ ctx, versions: ['1.0.0', '1.0.1'] })
        const flowId = await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.0', name: 'Once', published: true })

        const run = await startRun({ ctx, targetVersion: '1.0.1' })
        await runJob(run)
        const publishedAfterFirstRun = (await getFlow(flowId)).publishedVersionId
        await runJob(run)

        expect((await getFlow(flowId)).publishedVersionId).toBe(publishedAfterFirstRun)
    })

    it('rejects a second run of the same piece while one is in progress', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        stubJobScheduling({ jobState: 'active' })
        await savePieceVersions({ ctx, versions: ['1.0.0', '1.0.1'] })
        await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.0', name: 'Busy' })
        await startRun({ ctx, targetVersion: '1.0.1' })

        const response = await ctx.post('/v1/piece-upgrade-runs', { pieceName: PIECE_NAME, targetVersion: '1.0.1' })

        expect(response.statusCode).toBe(StatusCodes.CONFLICT)
    })

    it('fails a run whose job is gone and lets a new run start', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        stubJobScheduling({ jobState: 'unknown' })
        await savePieceVersions({ ctx, versions: ['1.0.0', '1.0.1'] })
        await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.0', name: 'Stuck' })
        const stuck = await startRun({ ctx, targetVersion: '1.0.1' })

        const next = await startRun({ ctx, targetVersion: '1.0.1' })

        expect(next.status).toBe(PieceUpgradeRunStatus.RUNNING)
        const failed = await getRun({ ctx, id: stuck.id })
        expect(failed.status).toBe(PieceUpgradeRunStatus.FAILED)
        expect(failed.results[0]).toMatchObject({ outcome: PieceUpgradeFlowOutcome.FAILED, error: 'The upgrade stopped before reaching this flow' })
    })

    it('attributes the run to the admin, or to nobody for an API key', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        const serviceCtx = await createServiceContext(app!, ctx)
        stubJobScheduling({ jobState: 'unknown' })
        await savePieceVersions({ ctx, versions: ['1.0.0', '1.0.1'] })
        await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.0', name: 'Who' })

        const byAdmin = await startRun({ ctx, targetVersion: '1.0.1' })
        const byKey = await startRun({ ctx: serviceCtx, targetVersion: '1.0.1' })

        expect(byAdmin.createdBy).toBe(ctx.user.id)
        expect(byKey.createdBy).toBeNull()
    })

    it('lists and gets runs of the caller\'s platform only', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        const otherCtx = await createTestContext(app!, MANAGE_PIECES)
        stubJobScheduling({ jobState: 'waiting' })
        await savePieceVersions({ ctx, versions: ['1.0.0', '1.0.1'] })
        await savePieceVersions({ ctx: otherCtx, versions: ['1.0.0', '1.0.1'] })
        await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.0', name: 'Mine' })
        await saveFlowUsingPiece({ ctx: otherCtx, pieceVersion: '1.0.0', name: 'Theirs' })
        const mine = await startRun({ ctx, targetVersion: '1.0.1' })
        const theirs = await startRun({ ctx: otherCtx, targetVersion: '1.0.1' })

        const list = await ctx.get('/v1/piece-upgrade-runs', { pieceName: PIECE_NAME })
        const foreign = await ctx.get(`/v1/piece-upgrade-runs/${theirs.id}`)

        expect(list.statusCode).toBe(StatusCodes.OK)
        const page: SeekPage<PieceUpgradeRunSummary> = list.json()
        expect(page.data.map((run) => run.id)).toEqual([mine.id])
        expect(page.data[0]).not.toHaveProperty('results')
        expect(foreign.statusCode).toBe(StatusCodes.NOT_FOUND)
    })
})

describe('POST /v1/piece-upgrade-runs/:id/revert', () => {
    it('moves the upgraded steps back and republishes', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        stubJobScheduling({ jobState: 'waiting' })
        await savePieceVersions({ ctx, versions: ['1.0.0', '1.0.1'] })
        const flowId = await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.0', name: 'Published', published: true })
        const upgrade = await startRun({ ctx, targetVersion: '1.0.1' })
        await runJob(upgrade)

        const revert = await revertRun({ ctx, id: upgrade.id })
        await runJob(revert)

        expect(revert).toMatchObject({ type: PieceUpgradeRunType.REVERT, revertOf: upgrade.id, targetVersion: '1.0.1', total: 1 })
        const finished = await getRun({ ctx, id: revert.id })
        expect(finished).toMatchObject({ status: PieceUpgradeRunStatus.COMPLETED, upgraded: 1 })
        expect(finished.results[0].steps).toEqual([{ stepName: 'step_1', fromVersion: '1.0.1' }])
        expect(await getRun({ ctx, id: upgrade.id })).toMatchObject({ revertedBy: revert.id })
        const history = await ctx.get('/v1/piece-upgrade-runs', { pieceName: PIECE_NAME })
        expect(history.json().data.map((run: { id: string, revertedBy: string | null }) => [run.id, run.revertedBy])).toEqual([[revert.id, null], [upgrade.id, revert.id]])
        const flow = await getFlow(flowId)
        expect(stepVersion((await getVersion(flow.publishedVersionId!)).trigger)).toBe('1.0.0')
        expect(stepVersion((await getLatestVersion(flowId)).trigger)).toBe('1.0.0')
    })

    it('leaves a step alone once it moved off the upgraded version', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        stubJobScheduling({ jobState: 'waiting' })
        await savePieceVersions({ ctx, versions: ['1.0.0', '1.0.1', '1.0.2'] })
        const flowId = await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.0', name: 'Moved on' })
        const upgrade = await startRun({ ctx, targetVersion: '1.0.1' })
        await runJob(upgrade)
        await saveVersion({ flowId, pieceVersion: '1.0.2', actionName: 'create', name: 'Moved on', valid: true, state: FlowVersionState.DRAFT, created: dayjs().add(1, 'minute').toISOString() })

        const revert = await revertRun({ ctx, id: upgrade.id })
        await runJob(revert)

        const finished = await getRun({ ctx, id: revert.id })
        expect(finished.results[0].outcome).toBe(PieceUpgradeFlowOutcome.SKIPPED)
        expect(stepVersion((await getLatestVersion(flowId)).trigger)).toBe('1.0.2')
    })

    it('reverts a run only once, and never a revert', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        stubJobScheduling({ jobState: 'waiting' })
        await savePieceVersions({ ctx, versions: ['1.0.0', '1.0.1'] })
        await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.0', name: 'Once' })
        const upgrade = await startRun({ ctx, targetVersion: '1.0.1' })
        await runJob(upgrade)
        const revert = await revertRun({ ctx, id: upgrade.id })
        await runJob(revert)

        const again = await ctx.post(`/v1/piece-upgrade-runs/${upgrade.id}/revert`, {})
        const ofRevert = await ctx.post(`/v1/piece-upgrade-runs/${revert.id}/revert`, {})

        expect(again.statusCode).toBe(StatusCodes.CONFLICT)
        expect(ofRevert.statusCode).toBe(StatusCodes.CONFLICT)
    })

    it('rejects reverting a run that is still running', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        stubJobScheduling({ jobState: 'active' })
        await savePieceVersions({ ctx, versions: ['1.0.0', '1.0.1'] })
        await saveFlowUsingPiece({ ctx, pieceVersion: '1.0.0', name: 'Running' })
        const upgrade = await startRun({ ctx, targetVersion: '1.0.1' })

        const response = await ctx.post(`/v1/piece-upgrade-runs/${upgrade.id}/revert`, {})

        expect(response.statusCode).toBe(StatusCodes.CONFLICT)
    })

    it('does not find a run of another platform', async () => {
        const ctx = await createTestContext(app!, MANAGE_PIECES)
        const otherCtx = await createTestContext(app!, MANAGE_PIECES)
        stubJobScheduling({ jobState: 'waiting' })
        await savePieceVersions({ ctx: otherCtx, versions: ['1.0.0', '1.0.1'] })
        await saveFlowUsingPiece({ ctx: otherCtx, pieceVersion: '1.0.0', name: 'Theirs' })
        const theirs = await startRun({ ctx: otherCtx, targetVersion: '1.0.1' })
        await runJob(theirs)

        const response = await ctx.post(`/v1/piece-upgrade-runs/${theirs.id}/revert`, {})

        expect(response.statusCode).toBe(StatusCodes.NOT_FOUND)
    })
})

async function savePieceVersions({ ctx, versions, actions }: SavePieceVersionsParams): Promise<void> {
    await db.save('piece_metadata', versions.map((version) => createMockPieceMetadata({
        name: PIECE_NAME,
        version,
        platformId: ctx.platform.id,
        pieceType: PieceType.CUSTOM,
        packageType: PackageType.REGISTRY,
        actions: actions ?? { create: buildAction({ name: 'create' }) },
    })))
    await pieceCache(mockLog).setup()
}

async function saveFlowUsingPiece({ ctx, pieceVersion, name, valid = true, published = false, status = FlowStatus.DISABLED, id, input }: SaveFlowUsingPieceParams): Promise<string> {
    const flow = createMockFlow({ projectId: ctx.project.id, status, ...(id ? { id } : {}) })
    await db.save('flow', flow)
    const versionId = await saveVersion({
        flowId: flow.id,
        pieceVersion,
        actionName: 'create',
        name,
        valid,
        input,
        state: published ? FlowVersionState.LOCKED : FlowVersionState.DRAFT,
        created: dayjs().subtract(2, 'minute').toISOString(),
    })
    if (published) {
        await databaseConnection().getRepository('flow').update(flow.id, { publishedVersionId: versionId })
    }
    return flow.id
}

async function saveVersion({ flowId, pieceVersion, actionName, name, valid, state, created, input = {} }: SaveVersionParams): Promise<string> {
    const flowVersion = createMockFlowVersion({
        id: apId(),
        flowId,
        displayName: name,
        state,
        created,
        trigger: {
            type: FlowTriggerType.EMPTY,
            name: 'trigger',
            displayName: 'Trigger',
            valid: false,
            lastUpdatedDate: dayjs().toISOString(),
            settings: {},
            nextAction: {
                type: FlowActionType.PIECE,
                name: 'step_1',
                displayName: 'Create',
                valid,
                lastUpdatedDate: dayjs().toISOString(),
                settings: {
                    pieceName: PIECE_NAME,
                    pieceVersion,
                    actionName,
                    input,
                    propertySettings: {},
                },
            },
        },
    })
    await db.save('flow_version', flowVersion)
    return flowVersion.id
}

function stubJobScheduling({ jobState }: { jobState: 'waiting' | 'active' | 'unknown' }): void {
    vi.spyOn(systemJobModule, 'systemJobsSchedule').mockImplementation((log) => ({
        ...originalSystemJobsSchedule(log),
        upsertJob: vi.fn().mockResolvedValue({ status: 'added' }),
        getJobState: vi.fn().mockResolvedValue(jobState),
    }))
}

async function startRun({ ctx, targetVersion, flowIds }: { ctx: TestContext, targetVersion: string, flowIds?: string[] }): Promise<PieceUpgradeRun> {
    const response = await ctx.post('/v1/piece-upgrade-runs', { pieceName: PIECE_NAME, targetVersion, ...(flowIds ? { flowIds } : {}) })
    expect(response.statusCode).toBe(StatusCodes.CREATED)
    return PieceUpgradeRun.parse(response.json())
}

async function revertRun({ ctx, id }: { ctx: TestContext, id: string }): Promise<PieceUpgradeRun> {
    const response = await ctx.post(`/v1/piece-upgrade-runs/${id}/revert`, {})
    expect(response.statusCode).toBe(StatusCodes.CREATED)
    return PieceUpgradeRun.parse(response.json())
}

async function runJob(run: PieceUpgradeRun): Promise<void> {
    await pieceUpgradeRunService(mockLog).runHandler({ runId: run.id, platformId: run.platformId })
}

async function getRun({ ctx, id }: { ctx: TestContext, id: string }): Promise<PieceUpgradeRun> {
    const response = await ctx.get(`/v1/piece-upgrade-runs/${id}`)
    expect(response.statusCode).toBe(StatusCodes.OK)
    return PieceUpgradeRun.parse(response.json())
}

async function getFlow(flowId: string): Promise<Flow> {
    return databaseConnection().getRepository<Flow>('flow').findOneByOrFail({ id: flowId })
}

async function getVersion(id: string): Promise<FlowVersion> {
    return databaseConnection().getRepository<FlowVersion>('flow_version').findOneByOrFail({ id })
}

async function getLatestVersion(flowId: string): Promise<FlowVersion> {
    const [latest] = await databaseConnection().getRepository<FlowVersion>('flow_version').find({ where: { flowId }, order: { created: 'DESC' }, take: 1 })
    return latest
}

function stepInput(trigger: FlowTrigger): Record<string, unknown> | undefined {
    const step = trigger.nextAction
    return step?.type === FlowActionType.PIECE ? step.settings.input : undefined
}

function stepVersion(trigger: FlowTrigger): string | undefined {
    const step = trigger.nextAction
    return step?.type === FlowActionType.PIECE ? step.settings.pieceVersion : undefined
}

function buildAction({ name, props = {} }: { name: string, props?: ActionBase['props'] }): ActionBase {
    return {
        name,
        displayName: name,
        description: name,
        props,
        requireAuth: false,
    }
}

type SavePieceVersionsParams = {
    ctx: TestContext
    versions: string[]
    actions?: Record<string, ActionBase>
}

type SaveFlowUsingPieceParams = {
    ctx: TestContext
    pieceVersion: string
    name: string
    valid?: boolean
    published?: boolean
    status?: FlowStatus
    id?: string
    input?: Record<string, unknown>
}

type SaveVersionParams = {
    flowId: string
    pieceVersion: string
    actionName: string
    name: string
    valid: boolean
    state: FlowVersionState
    created: string
    input?: Record<string, unknown>
}
