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
    ScheduleOptions,
    TriggerSourceScheduleType,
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

const triggerHooks = vi.hoisted(() => ({
    cronByFlowVersionId: new Map<string, string>(),
    failEnableFor: new Set<string>(),
    failCacheInvalidateAfterEnableOf: new Set<string>(),
    failNextCacheInvalidate: false,
    failReferencesResolve: false,
    enabled: [] as string[],
    disabled: [] as string[],
}))

vi.mock('../../../../../src/app/trigger/trigger-source/flow-trigger-side-effect', () => ({
    flowTriggerSideEffect: () => ({
        enable: async ({ flowId, flowVersionId }: { flowId: string, flowVersionId: string }) => {
            const cronExpression = triggerHooks.cronByFlowVersionId.get(flowVersionId) ?? ''
            if (triggerHooks.failEnableFor.has(flowVersionId)) {
                throw new ActivepiecesError({
                    code: ErrorCode.TRIGGER_UPDATE_STATUS,
                    params: { flowId, flowVersionId, standardOutput: '', standardError: `Invalid cron expression: ${cronExpression}` },
                })
            }
            triggerHooks.enabled.push(flowVersionId)
            if (triggerHooks.failCacheInvalidateAfterEnableOf.has(flowVersionId)) {
                triggerHooks.failNextCacheInvalidate = true
            }
            const scheduleOptions: ScheduleOptions = { type: TriggerSourceScheduleType.CRON_EXPRESSION, cronExpression, timezone: 'UTC' }
            return { scheduleOptions }
        },
        disable: async ({ flowVersionId }: { flowVersionId: string }) => {
            triggerHooks.disabled.push(flowVersionId)
        },
    }),
}))

vi.mock('../../../../../src/app/flows/flow/flow-execution-cache', async (importOriginal) => {
    const original = await importOriginal<typeof import('../../../../../src/app/flows/flow/flow-execution-cache')>()
    return {
        ...original,
        flowExecutionCache: (...args: Parameters<typeof original.flowExecutionCache>) => {
            const cache = original.flowExecutionCache(...args)
            return {
                ...cache,
                invalidate: async (...flowIds: string[]) => {
                    if (triggerHooks.failNextCacheInvalidate) {
                        triggerHooks.failNextCacheInvalidate = false
                        throw new Error('cache unavailable')
                    }
                    return cache.invalidate(...flowIds)
                },
            }
        },
    }
})

vi.mock('../../../../../src/app/flows/flow/flow-publish-hooks', async (importOriginal) => {
    const original = await importOriginal<typeof import('../../../../../src/app/flows/flow/flow-publish-hooks')>()
    return {
        ...original,
        flowPublishHooks: {
            ...original.flowPublishHooks,
            get: (...args: Parameters<typeof original.flowPublishHooks.get>) => {
                const hooks = original.flowPublishHooks.get(...args)
                return {
                    ...hooks,
                    assertReferencesResolve: async (...params: Parameters<typeof hooks.assertReferencesResolve>) => {
                        if (triggerHooks.failReferencesResolve) {
                            throw new ActivepiecesError({
                                code: ErrorCode.VALIDATION,
                                params: { message: 'agent is not published' },
                            })
                        }
                        return hooks.assertReferencesResolve(...params)
                    },
                }
            },
        },
    }
})

let app: FastifyInstance | null = null

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

beforeEach(() => {
    triggerHooks.cronByFlowVersionId.clear()
    triggerHooks.failEnableFor.clear()
    triggerHooks.failCacheInvalidateAfterEnableOf.clear()
    triggerHooks.failNextCacheInvalidate = false
    triggerHooks.failReferencesResolve = false
    triggerHooks.enabled.length = 0
    triggerHooks.disabled.length = 0
})

describe('Publish when the new trigger fails to enable', () => {
    it('keeps the previous version live on its schedule and the new version a draft', async () => {
        const { ctx, flowId, publishedVersionId, draftVersionId } = await setupLiveFlowWithDraft({ draftCron: 'abc' })
        triggerHooks.failEnableFor.add(draftVersionId)

        const response = await ctx.post(`/v1/flows/${flowId}`, {
            type: FlowOperationType.LOCK_AND_PUBLISH,
            request: { status: FlowStatus.ENABLED },
        })

        expect(response?.statusCode).toBe(StatusCodes.BAD_REQUEST)
        expect(response?.json().code).toBe(ErrorCode.TRIGGER_UPDATE_STATUS)
        await expectPreviousVersionLive({ flowId, publishedVersionId, draftVersionId })
        expect(triggerHooks.enabled).toEqual([publishedVersionId])
    })

    it('disables the new trigger when it enabled but the publish failed after it', async () => {
        const { ctx, flowId, publishedVersionId, draftVersionId } = await setupLiveFlowWithDraft({ draftCron: '*/5 * * * *' })
        triggerHooks.failCacheInvalidateAfterEnableOf.add(draftVersionId)

        const response = await ctx.post(`/v1/flows/${flowId}`, {
            type: FlowOperationType.LOCK_AND_PUBLISH,
            request: { status: FlowStatus.ENABLED },
        })

        expect(response?.statusCode).not.toBe(StatusCodes.OK)
        await expectPreviousVersionLive({ flowId, publishedVersionId, draftVersionId })
        expect(triggerHooks.enabled).toEqual([draftVersionId, publishedVersionId])
        expect(triggerHooks.disabled).toEqual([publishedVersionId, draftVersionId])
    })

    it('leaves a never-published flow unpublished with no trigger and its draft unlocked', async () => {
        const ctx = await createTestContext(app!)
        await savePieceMetadata()
        const mockFlow = createMockFlow({ projectId: ctx.project.id, status: FlowStatus.DISABLED })
        await db.save('flow', mockFlow)
        const draftVersion = createMockFlowVersion({
            flowId: mockFlow.id,
            updatedBy: ctx.user.id,
            state: FlowVersionState.DRAFT,
            trigger: cronTrigger({ cron: '*/5 * * * *' }),
        })
        await db.save('flow_version', draftVersion)
        triggerHooks.cronByFlowVersionId.set(draftVersion.id, '*/5 * * * *')
        triggerHooks.failCacheInvalidateAfterEnableOf.add(draftVersion.id)

        const response = await ctx.post(`/v1/flows/${mockFlow.id}`, {
            type: FlowOperationType.LOCK_AND_PUBLISH,
            request: { status: FlowStatus.ENABLED },
        })

        expect(response?.statusCode).not.toBe(StatusCodes.OK)
        const flowRow = await db.findOneByOrFail<{ status: string, publishedVersionId: string | null }>('flow', { id: mockFlow.id })
        expect(flowRow.status).toBe(FlowStatus.DISABLED)
        expect(flowRow.publishedVersionId).toBeNull()
        const draftRow = await db.findOneByOrFail<{ state: string }>('flow_version', { id: draftVersion.id })
        expect(draftRow.state).toBe(FlowVersionState.DRAFT)
        const liveSource = await db.findOneBy('trigger_source', { flowId: mockFlow.id, deleted: null })
        expect(liveSource).toBeNull()
        expect(triggerHooks.disabled).toEqual([draftVersion.id])
    })
})

describe('Publish when the new version fails validation', () => {
    it('keeps the previous version live and its trigger untouched', async () => {
        const { ctx, flowId, publishedVersionId, draftVersionId } = await setupLiveFlowWithDraft({ draftCron: '*/5 * * * *' })
        triggerHooks.failReferencesResolve = true

        const response = await ctx.post(`/v1/flows/${flowId}`, {
            type: FlowOperationType.LOCK_AND_PUBLISH,
            request: { status: FlowStatus.ENABLED },
        })

        expect(response?.statusCode).toBe(StatusCodes.CONFLICT)
        expect(response?.json().code).toBe(ErrorCode.VALIDATION)
        await expectPreviousVersionLive({ flowId, publishedVersionId, draftVersionId })
        expect(triggerHooks.disabled).toEqual([])
    })
})

async function setupLiveFlowWithDraft({ draftCron }: { draftCron: string }): Promise<LiveFlowWithDraft> {
    const ctx = await createTestContext(app!)
    await savePieceMetadata()
    const mockFlow = createMockFlow({ projectId: ctx.project.id, status: FlowStatus.ENABLED })
    await db.save('flow', mockFlow)
    const publishedVersion = createMockFlowVersion({
        flowId: mockFlow.id,
        updatedBy: ctx.user.id,
        state: FlowVersionState.LOCKED,
        created: dayjs().subtract(1, 'hour').toISOString(),
        trigger: cronTrigger({ cron: PUBLISHED_CRON }),
    })
    const draftVersion = createMockFlowVersion({
        flowId: mockFlow.id,
        updatedBy: ctx.user.id,
        state: FlowVersionState.DRAFT,
        created: dayjs().toISOString(),
        trigger: cronTrigger({ cron: draftCron }),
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
        type: TriggerStrategy.POLLING,
        simulate: false,
        schedule: { type: TriggerSourceScheduleType.CRON_EXPRESSION, cronExpression: PUBLISHED_CRON, timezone: 'UTC' },
        deleted: null,
    })
    triggerHooks.cronByFlowVersionId.set(publishedVersion.id, PUBLISHED_CRON)
    triggerHooks.cronByFlowVersionId.set(draftVersion.id, draftCron)
    return { ctx, flowId: mockFlow.id, publishedVersionId: publishedVersion.id, draftVersionId: draftVersion.id }
}

async function expectPreviousVersionLive({ flowId, publishedVersionId, draftVersionId }: { flowId: string, publishedVersionId: string, draftVersionId: string }): Promise<void> {
    const flowRow = await db.findOneByOrFail<{ status: string, publishedVersionId: string | null }>('flow', { id: flowId })
    expect(flowRow.status).toBe(FlowStatus.ENABLED)
    expect(flowRow.publishedVersionId).toBe(publishedVersionId)
    const draftRow = await db.findOneByOrFail<{ state: string }>('flow_version', { id: draftVersionId })
    expect(draftRow.state).toBe(FlowVersionState.DRAFT)
    const liveSources = await db.findBy<{ flowVersionId: string, schedule: ScheduleOptions | null }>('trigger_source', { flowId, deleted: null })
    expect(liveSources).toHaveLength(1)
    expect(liveSources[0].flowVersionId).toBe(publishedVersionId)
    expect(liveSources[0].schedule).toEqual({ type: TriggerSourceScheduleType.CRON_EXPRESSION, cronExpression: PUBLISHED_CRON, timezone: 'UTC' })
}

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
                type: TriggerStrategy.POLLING,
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

function cronTrigger({ cron }: { cron: string }): FlowTrigger {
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
const PUBLISHED_CRON = '* * * * *'

type LiveFlowWithDraft = {
    ctx: Awaited<ReturnType<typeof createTestContext>>
    flowId: string
    publishedVersionId: string
    draftVersionId: string
}
