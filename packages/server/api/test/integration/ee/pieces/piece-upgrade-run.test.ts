import { apId } from '@activepieces/core-utils'
import { ActionBase, Property } from '@activepieces/pieces-framework'
import { DefaultProjectRole, FlowActionType, FlowStatus, FlowTriggerType, FlowVersionState, PackageType, PieceType, PieceUpgradeFlowVerdict, PieceUpgradeIssueKind, PieceUpgradePreview } from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyBaseLogger, FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { pieceCache } from '../../../../src/app/pieces/metadata/piece-cache'
import { db } from '../../../helpers/db'
import { createMockFlow, createMockFlowVersion, createMockPieceMetadata } from '../../../helpers/mocks'
import { createMemberContext, createServiceContext, createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

const PIECE_NAME = '@custom/upgrade-piece'
const MANAGE_PIECES = { plan: { managePiecesEnabled: true } }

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
        await saveVersion({ flowId, pieceVersion: '1.0.0', actionName: 'removed_in_draft', name: 'Draft', valid: true, state: FlowVersionState.DRAFT, created: dayjs().add(1, 'minute').toISOString() })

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

async function saveFlowUsingPiece({ ctx, pieceVersion, name, valid = true, published = false }: SaveFlowUsingPieceParams): Promise<string> {
    const flow = createMockFlow({ projectId: ctx.project.id, status: FlowStatus.DISABLED })
    await db.save('flow', flow)
    const versionId = await saveVersion({
        flowId: flow.id,
        pieceVersion,
        actionName: 'create',
        name,
        valid,
        state: published ? FlowVersionState.LOCKED : FlowVersionState.DRAFT,
        created: dayjs().toISOString(),
    })
    if (published) {
        await databaseConnection().getRepository('flow').update(flow.id, { publishedVersionId: versionId })
    }
    return flow.id
}

async function saveVersion({ flowId, pieceVersion, actionName, name, valid, state, created }: SaveVersionParams): Promise<string> {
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
                    input: {},
                    propertySettings: {},
                },
            },
        },
    })
    await db.save('flow_version', flowVersion)
    return flowVersion.id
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
}

type SaveVersionParams = {
    flowId: string
    pieceVersion: string
    actionName: string
    name: string
    valid: boolean
    state: FlowVersionState
    created: string
}
