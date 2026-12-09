import { ActivepiecesError, apId, ErrorCode } from '@activepieces/core-utils'
import { WebhookRenewStrategy } from '@activepieces/pieces-framework'
import {
    FlowOperationType,
    FlowStatus,
    FlowTrigger,
    FlowTriggerType,
    FlowVersionState,
    PackageType,
    PieceType,
    TriggerStrategy,
    TriggerTestStrategy,
    WebhookHandshakeStrategy,
} from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../../../../helpers/db'
import { createMockFlow, createMockFlowVersion, createMockPieceMetadata } from '../../../../helpers/mocks'
import { createTestContext } from '../../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../../helpers/test-setup'

const { failingFlowVersionIds, enabledFlowVersionIds } = vi.hoisted(() => ({
    failingFlowVersionIds: new Set<string>(),
    enabledFlowVersionIds: [] as string[],
}))

vi.mock('../../../../../src/app/trigger/trigger-source/flow-trigger-side-effect', () => ({
    flowTriggerSideEffect: () => ({
        enable: async ({ flowId, flowVersionId }: { flowId: string, flowVersionId: string }) => {
            if (failingFlowVersionIds.has(flowVersionId)) {
                throw new ActivepiecesError({
                    code: ErrorCode.TRIGGER_UPDATE_STATUS,
                    params: { flowId, flowVersionId, standardOutput: '', standardError: 'Invalid cron expression: abc' },
                })
            }
            enabledFlowVersionIds.push(flowVersionId)
            return { scheduleOptions: undefined }
        },
        disable: async () => undefined,
    }),
}))

let app: FastifyInstance | null = null

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

beforeEach(() => {
    failingFlowVersionIds.clear()
    enabledFlowVersionIds.length = 0
})

describe('Publish when the new trigger fails to enable', () => {
    it('keeps the previous version live and the new version a draft', async () => {
        const ctx = await createTestContext(app!)
        await savePieceMetadata()
        const mockFlow = createMockFlow({ projectId: ctx.project.id, status: FlowStatus.ENABLED })
        await db.save('flow', mockFlow)
        const publishedVersion = createMockFlowVersion({
            flowId: mockFlow.id,
            updatedBy: ctx.user.id,
            state: FlowVersionState.LOCKED,
            created: dayjs().subtract(1, 'hour').toISOString(),
            trigger: scheduleTrigger({ cron: '* * * * *' }),
        })
        const draftVersion = createMockFlowVersion({
            flowId: mockFlow.id,
            updatedBy: ctx.user.id,
            state: FlowVersionState.DRAFT,
            created: dayjs().toISOString(),
            trigger: scheduleTrigger({ cron: 'abc' }),
        })
        await db.save('flow_version', [publishedVersion, draftVersion])
        await db.update('flow', mockFlow.id, { publishedVersionId: publishedVersion.id })
        await db.save('trigger_source', {
            id: apId(),
            created: new Date().toISOString(),
            updated: new Date().toISOString(),
            flowId: mockFlow.id,
            flowVersionId: publishedVersion.id,
            projectId: ctx.project.id,
            pieceName: SCHEDULE_PIECE,
            pieceVersion: SCHEDULE_PIECE_VERSION,
            triggerName: CRON_TRIGGER,
            type: TriggerStrategy.WEBHOOK,
            simulate: false,
            schedule: null,
            deleted: null,
        })
        failingFlowVersionIds.add(draftVersion.id)

        const response = await ctx.post(`/v1/flows/${mockFlow.id}`, {
            type: FlowOperationType.LOCK_AND_PUBLISH,
            request: { status: FlowStatus.ENABLED },
        })

        expect(response?.statusCode).toBe(StatusCodes.BAD_REQUEST)
        expect(response?.json().code).toBe(ErrorCode.TRIGGER_UPDATE_STATUS)
        const flowRow = await db.findOneByOrFail<{ status: string, publishedVersionId: string | null }>('flow', { id: mockFlow.id })
        expect(flowRow.status).toBe(FlowStatus.ENABLED)
        expect(flowRow.publishedVersionId).toBe(publishedVersion.id)
        const draftRow = await db.findOneByOrFail<{ state: string }>('flow_version', { id: draftVersion.id })
        expect(draftRow.state).toBe(FlowVersionState.DRAFT)
        const liveSource = await db.findOneBy<{ flowVersionId: string }>('trigger_source', { flowId: mockFlow.id, deleted: null })
        expect(liveSource?.flowVersionId).toBe(publishedVersion.id)
        expect(enabledFlowVersionIds).toEqual([publishedVersion.id])
    })

    it('leaves a never-published flow unpublished with its draft unlocked', async () => {
        const ctx = await createTestContext(app!)
        await savePieceMetadata()
        const mockFlow = createMockFlow({ projectId: ctx.project.id, status: FlowStatus.DISABLED })
        await db.save('flow', mockFlow)
        const draftVersion = createMockFlowVersion({
            flowId: mockFlow.id,
            updatedBy: ctx.user.id,
            state: FlowVersionState.DRAFT,
            trigger: scheduleTrigger({ cron: 'abc' }),
        })
        await db.save('flow_version', draftVersion)
        failingFlowVersionIds.add(draftVersion.id)

        const response = await ctx.post(`/v1/flows/${mockFlow.id}`, {
            type: FlowOperationType.LOCK_AND_PUBLISH,
            request: { status: FlowStatus.ENABLED },
        })

        expect(response?.statusCode).toBe(StatusCodes.BAD_REQUEST)
        const flowRow = await db.findOneByOrFail<{ status: string, publishedVersionId: string | null }>('flow', { id: mockFlow.id })
        expect(flowRow.status).toBe(FlowStatus.DISABLED)
        expect(flowRow.publishedVersionId).toBeNull()
        const draftRow = await db.findOneByOrFail<{ state: string }>('flow_version', { id: draftVersion.id })
        expect(draftRow.state).toBe(FlowVersionState.DRAFT)
        expect(enabledFlowVersionIds).toEqual([])
    })
})

async function savePieceMetadata(): Promise<void> {
    const existing = await db.findOneBy('piece_metadata', { name: SCHEDULE_PIECE, version: SCHEDULE_PIECE_VERSION })
    if (existing) {
        return
    }
    await db.save('piece_metadata', createMockPieceMetadata({
        name: SCHEDULE_PIECE,
        version: SCHEDULE_PIECE_VERSION,
        triggers: {
            [CRON_TRIGGER]: {
                name: CRON_TRIGGER,
                displayName: 'Cron Expression',
                description: 'Triggers the flow on a cron expression',
                requireAuth: false,
                props: {},
                type: TriggerStrategy.WEBHOOK,
                handshakeConfiguration: { strategy: WebhookHandshakeStrategy.NONE },
                renewConfiguration: { strategy: WebhookRenewStrategy.NONE },
                sampleData: {},
                testStrategy: TriggerTestStrategy.TEST_FUNCTION,
            },
        },
        pieceType: PieceType.OFFICIAL,
        packageType: PackageType.REGISTRY,
    }))
}

function scheduleTrigger({ cron }: { cron: string }): FlowTrigger {
    return {
        type: FlowTriggerType.PIECE,
        settings: {
            pieceName: SCHEDULE_PIECE,
            pieceVersion: SCHEDULE_PIECE_VERSION,
            input: { cronExpression: cron },
            triggerName: CRON_TRIGGER,
            propertySettings: {},
        },
        valid: true,
        name: 'trigger',
        displayName: 'Schedule',
        lastUpdatedDate: new Date().toISOString(),
    }
}

const SCHEDULE_PIECE = '@activepieces/piece-schedule'
const SCHEDULE_PIECE_VERSION = '0.1.5'
const CRON_TRIGGER = 'cron_expression'
