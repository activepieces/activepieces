import { Store, TriggerStrategy } from '@activepieces/pieces-framework'
import { FlowTriggerType, FlowVersionState, TriggerHookType } from '@activepieces/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { mockGetPieceAndTriggerOrThrow } = vi.hoisted(() => ({
    mockGetPieceAndTriggerOrThrow: vi.fn(),
}))
vi.mock('../../src/lib/helper/piece-loader', () => ({
    pieceLoader: {
        getPieceAndTriggerOrThrow: mockGetPieceAndTriggerOrThrow,
    },
}))

import { EngineConstants, ResolvedExecuteTriggerOperation } from '../../src/lib/handler/context/engine-constants'
import { triggerHelper } from '../../src/lib/helper/trigger-helper'

const API_URL = 'http://127.0.0.1:3000/api/'
const CREATED_AT = '2026-01-01T00:00:00.000Z'
const WORKSHEETS = ['Orders', 'Customers']

const persistedStore = new Map<string, unknown>()

function fakeStoreApi(input: string | URL | Request, init?: RequestInit): Promise<Response> {
    const url = new URL(input instanceof Request ? input.url : input.toString())
    if (!url.pathname.endsWith('/v1/store-entries')) {
        throw new Error(`unexpected fetch ${url.toString()}`)
    }
    const method = init?.method ?? 'GET'
    if (method === 'POST') {
        const body = JSON.parse(String(init?.body))
        persistedStore.set(body.key, body.value)
        return Promise.resolve(Response.json(body))
    }
    const key = url.searchParams.get('key') ?? ''
    if (method === 'DELETE') {
        persistedStore.delete(key)
        return Promise.resolve(new Response(null, { status: 200 }))
    }
    if (!persistedStore.has(key)) {
        return Promise.resolve(new Response(null, { status: 404 }))
    }
    return Promise.resolve(Response.json({ key, value: persistedStore.get(key) }))
}

async function collectUnseenWorksheets({ store }: { store: Store }): Promise<string[]> {
    const seen = await store.get<string[]>('worksheet_names') ?? []
    await store.put('worksheet_names', WORKSHEETS)
    return WORKSHEETS.filter((name) => !seen.includes(name))
}

function mockSnapshotTrigger(): void {
    mockGetPieceAndTriggerOrThrow.mockResolvedValue({
        piece: { auth: undefined },
        pieceTrigger: {
            type: TriggerStrategy.POLLING,
            props: {},
            requireAuth: false,
            test: collectUnseenWorksheets,
            onEnable: async ({ store }: { store: Store }) => {
                await store.put('webhook_id', 'external-webhook-1')
            },
        },
    })
}

function makeOperation({ hookType, test }: { hookType: TriggerHookType, test: boolean }): ResolvedExecuteTriggerOperation<TriggerHookType> {
    return {
        hookType,
        test,
        webhookUrl: 'http://127.0.0.1:3000/api/v1/webhooks/flow-1',
        triggerPayload: undefined,
        flowVersion: {
            id: 'flow-version-1',
            created: CREATED_AT,
            updated: CREATED_AT,
            flowId: 'flow-1',
            displayName: 'Excel flow',
            updatedBy: null,
            valid: true,
            schemaVersion: null,
            agentIds: [],
            state: FlowVersionState.DRAFT,
            connectionIds: [],
            backupFiles: null,
            notes: [],
            trigger: {
                name: 'trigger',
                type: FlowTriggerType.PIECE,
                valid: true,
                displayName: 'New Worksheet',
                lastUpdatedDate: CREATED_AT,
                settings: {
                    pieceName: '@activepieces/piece-under-test',
                    pieceVersion: '1.0.0',
                    triggerName: 'new_worksheet',
                    input: {},
                    propertySettings: {},
                },
            },
        },
        projectId: 'project-1',
        platformId: 'platform-1',
        engineToken: 'engine-token',
        internalApiUrl: API_URL,
        publicApiUrl: 'http://127.0.0.1:4200/api/',
        timeoutInSeconds: 30,
    }
}

async function executeHook({ hookType, test }: { hookType: TriggerHookType, test: boolean }): Promise<unknown> {
    const params = makeOperation({ hookType, test })
    return triggerHelper.executeTrigger({ params, constants: EngineConstants.fromExecuteTriggerInput(params) })
}

describe('trigger TEST hook store', () => {
    beforeEach(() => {
        persistedStore.clear()
        mockGetPieceAndTriggerOrThrow.mockReset()
        mockSnapshotTrigger()
        vi.stubGlobal('fetch', vi.fn(fakeStoreApi))
    })

    afterEach(() => {
        vi.unstubAllGlobals()
    })

    it('returns the same sample data when Test runs twice', async () => {
        const first = await executeHook({ hookType: TriggerHookType.TEST, test: true })
        const second = await executeHook({ hookType: TriggerHookType.TEST, test: true })

        expect(first).toEqual({ output: WORKSHEETS })
        expect(second).toEqual({ output: WORKSHEETS })
    })

    it('ignores state that an earlier Test left in the persistent test store', async () => {
        persistedStore.set('testflow_flow-1/worksheet_names', WORKSHEETS)

        const response = await executeHook({ hookType: TriggerHookType.TEST, test: true })

        expect(response).toEqual({ output: WORKSHEETS })
        expect(fetch).not.toHaveBeenCalled()
    })

    it('keeps simulation state in the persistent test store', async () => {
        await executeHook({ hookType: TriggerHookType.ON_ENABLE, test: true })

        expect(persistedStore.get('testflow_flow-1/webhook_id')).toBe('external-webhook-1')
    })
})
