import { DefaultProjectRole, FlowActionType, FlowTrigger, FlowTriggerType, GetPieceUsageResponse } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { db } from '../../../helpers/db'
import { createMockFlow, createMockFlowVersion } from '../../../helpers/mocks'
import { createMemberContext, createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance | null = null

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

describe('GET /v1/pieces/:pieceName/usage', () => {
    it('lists the flows that use the piece, with the components they use', async () => {
        const ctx = await createTestContext(app!, { plan: { managePiecesEnabled: true } })
        const usingFlowId = await saveFlow({ ctx, displayName: 'Uses the piece', trigger: triggerWithAction({ pieceName: USED_PIECE, actionName: 'send_message' }) })
        await saveFlow({ ctx, displayName: 'Uses another piece', trigger: triggerWithAction({ pieceName: OTHER_PIECE, actionName: 'send_email' }) })

        const response = await ctx.get(usageUrl(USED_PIECE))

        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(response.json<GetPieceUsageResponse>()).toEqual({
            flows: [{
                id: usingFlowId,
                displayName: 'Uses the piece',
                projectId: ctx.project.id,
                projectName: ctx.project.displayName,
                published: false,
                actionNames: ['new_row', 'send_message'],
            }],
        })
    })

    it('marks a flow as published when its published version uses the piece', async () => {
        const ctx = await createTestContext(app!, { plan: { customPiecesEnabled: true, managePiecesEnabled: false } })
        await saveFlow({ ctx, displayName: 'Published flow', trigger: triggerWithAction({ pieceName: USED_PIECE, actionName: 'send_message' }), published: true })

        const response = await ctx.get(usageUrl(USED_PIECE))

        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(response.json<GetPieceUsageResponse>().flows.map((flow) => flow.published)).toEqual([true])
    })

    it('does not list flows of another platform', async () => {
        const ctx = await createTestContext(app!, { plan: { managePiecesEnabled: true } })
        const otherCtx = await createTestContext(app!, { plan: { managePiecesEnabled: true } })
        await saveFlow({ ctx: otherCtx, displayName: 'Other platform flow', trigger: triggerWithAction({ pieceName: USED_PIECE, actionName: 'send_message' }) })

        const response = await ctx.get(usageUrl(USED_PIECE))

        expect(response.json<GetPieceUsageResponse>()).toEqual({ flows: [] })
    })

    it('returns 402 when the plan has neither custom pieces nor piece sets', async () => {
        const ctx = await createTestContext(app!, { plan: { customPiecesEnabled: false, managePiecesEnabled: false } })

        const response = await ctx.get(usageUrl(USED_PIECE))

        expect(response.statusCode).toBe(StatusCodes.PAYMENT_REQUIRED)
    })

    it('returns 403 for a platform member', async () => {
        const ctx = await createTestContext(app!, { plan: { managePiecesEnabled: true } })
        const memberCtx = await createMemberContext(app!, ctx, { projectRole: DefaultProjectRole.EDITOR })

        const response = await memberCtx.get(usageUrl(USED_PIECE))

        expect(response.statusCode).toBe(StatusCodes.FORBIDDEN)
    })
})

async function saveFlow({ ctx, displayName, trigger, published = false }: SaveFlowParams): Promise<string> {
    const flow = createMockFlow({ projectId: ctx.project.id })
    await db.save('flow', flow)
    const flowVersion = createMockFlowVersion({ flowId: flow.id, updatedBy: ctx.user.id, displayName, trigger })
    await db.save('flow_version', flowVersion)
    if (published) {
        await db.update('flow', flow.id, { publishedVersionId: flowVersion.id })
    }
    return flow.id
}

function triggerWithAction({ pieceName, actionName }: { pieceName: string, actionName: string }): FlowTrigger {
    return {
        type: FlowTriggerType.PIECE,
        name: 'trigger',
        valid: true,
        displayName: 'Trigger',
        lastUpdatedDate: new Date().toISOString(),
        settings: {
            pieceName,
            pieceVersion: '0.1.0',
            triggerName: 'new_row',
            input: {},
            propertySettings: {},
        },
        nextAction: {
            type: FlowActionType.PIECE,
            name: 'step_1',
            valid: true,
            displayName: 'Step 1',
            skip: false,
            settings: {
                pieceName,
                pieceVersion: '0.1.0',
                actionName,
                input: {},
                propertySettings: {},
            },
        },
    }
}

function usageUrl(pieceName: string): string {
    return `/v1/pieces/${encodeURIComponent(pieceName)}/usage`
}

const USED_PIECE = '@activepieces/piece-usage-test'
const OTHER_PIECE = '@activepieces/piece-usage-other'

type SaveFlowParams = {
    ctx: TestContext
    displayName: string
    trigger: FlowTrigger
    published?: boolean
}
