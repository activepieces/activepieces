import { AIProviderName, apId } from '@activepieces/core-utils'
import { aiToolServices, modelTierCatalog } from '@activepieces/server-utils'
import { AiStepAction, AiToolCapability, AiToolProvider, PrincipalType } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { vi } from 'vitest'
import { generateMockToken } from '../../../helpers/auth'
import { mockAndSaveAIProvider } from '../../../helpers/mocks'
import { createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'
import { publishedTierReaders } from '../../../unit/app/ee/agent/model-tier-fixture'

const { enqueue } = vi.hoisted(() => ({ enqueue: vi.fn() }))

vi.mock('../../../../src/app/ai/ai-execution', () => ({
    aiExecution: () => ({ serverId: () => 'server-1', enqueue, waitForAnswer: vi.fn() }),
}))

let app: FastifyInstance | null = null
let ctx: TestContext

beforeAll(async () => {
    app = await setupTestEnvironment({ fresh: true })
})

afterAll(async () => {
    await teardownTestEnvironment()
})

beforeEach(async () => {
    ctx = await createTestContext(app!)
    enqueue.mockReset().mockResolvedValue(undefined)
    vi.spyOn(modelTierCatalog, 'current').mockImplementation((surface) => publishedTierReaders[surface])
    vi.spyOn(aiToolServices, 'testConnection').mockResolvedValue()
})

afterEach(() => {
    vi.restoreAllMocks()
})

async function engineToken(): Promise<string> {
    return generateMockToken({ type: PrincipalType.ENGINE, id: apId(), projectId: ctx.project.id, platform: { id: ctx.platform.id } })
}

async function askWithSearch(webSearch: Record<string, unknown>): Promise<Record<string, unknown> | undefined> {
    const response = await app!.inject({
        method: 'POST',
        url: '/api/v1/ai/execute',
        headers: { authorization: `Bearer ${await engineToken()}` },
        body: { action: AiStepAction.ASK_AI, flowId: apId(), flowRunId: apId(), waitpointId: apId(), provider: AIProviderName.ACTIVEPIECES, modelId: 'deep', prompt: 'hello', webSearch },
    })
    expect(response.statusCode).toBe(StatusCodes.OK)
    return enqueue.mock.calls[0][0].webSearch
}

async function saveSearxng(): Promise<void> {
    const response = await ctx.post('/v1/ai-tools', { capability: AiToolCapability.WEB_SEARCH, provider: AiToolProvider.SEARXNG, config: { baseUrl: 'http://10.0.0.5:8080' } })
    expect(response?.statusCode).toBe(StatusCodes.OK)
}

describe('Ask AI search source', () => {
    it('an old step keeps the model\'s own search', async () => {
        const webSearch = await askWithSearch({ enabled: true })

        expect(webSearch).toEqual({ enabled: true })
    })

    it('sends the chosen service to the worker without its key', async () => {
        await saveSearxng()

        const webSearch = await askWithSearch({ enabled: true, searchWith: `service:${AiToolProvider.SEARXNG}` })

        expect(webSearch).toEqual({ enabled: true, searchWith: `service:${AiToolProvider.SEARXNG}`, source: { kind: 'service', provider: AiToolProvider.SEARXNG } })
    })

    it('falls back to the default when the chosen service is gone', async () => {
        await saveSearxng()

        const webSearch = await askWithSearch({ enabled: true, searchWith: `service:${AiToolProvider.TAVILY}` })

        expect(webSearch).toMatchObject({ source: { kind: 'service', provider: AiToolProvider.SEARXNG }, note: expect.stringContaining('no longer set up') })
    })

    it('platform default on auto uses the chat key\'s own search', async () => {
        const chatKey = await mockAndSaveAIProvider({ platformId: ctx.platform.id, provider: AIProviderName.OPENAI, enabledForChat: true })

        const webSearch = await askWithSearch({ enabled: true, searchWith: 'default' })

        expect(webSearch?.source).toMatchObject({ kind: 'key', provider: AIProviderName.OPENAI, configId: chatKey.id })
    })

    it('platform default on auto falls back to the model when no chat key can search', async () => {
        await mockAndSaveAIProvider({ platformId: ctx.platform.id, provider: AIProviderName.MISTRAL, enabledForChat: true })

        const webSearch = await askWithSearch({ enabled: true, searchWith: 'default' })

        expect(webSearch?.source).toEqual({ kind: 'model' })
    })

    it('ignores a source the caller tries to set itself', async () => {
        const webSearch = await askWithSearch({ enabled: true, source: { kind: 'service', provider: AiToolProvider.TAVILY }, note: 'forged' })

        expect(webSearch).toEqual({ enabled: true })
    })

    it('runs a key option on that key\'s fast model', async () => {
        const key = await mockAndSaveAIProvider({ platformId: ctx.platform.id, provider: AIProviderName.OPENAI })

        const webSearch = await askWithSearch({ enabled: true, searchWith: `key:${key.id}` })

        expect(webSearch?.source).toMatchObject({ kind: 'key', provider: AIProviderName.OPENAI, configId: key.id, modelId: expect.any(String) })
    })

    it('falls back when the chosen key does not serve the project', async () => {
        const key = await mockAndSaveAIProvider({ platformId: ctx.platform.id, provider: AIProviderName.OPENAI, projectScope: 'selected', projectIds: [apId()] })

        const webSearch = await askWithSearch({ enabled: true, searchWith: `key:${key.id}` })

        expect(webSearch).toMatchObject({ source: { kind: 'model' }, note: expect.stringContaining('no longer set up') })
    })
})

describe('GET /v1/ai-tools/search-sources', () => {
    it('lists search sources without secrets', async () => {
        await saveSearxng()
        const servesProject = await mockAndSaveAIProvider({ platformId: ctx.platform.id, provider: AIProviderName.OPENAI })
        await mockAndSaveAIProvider({ platformId: ctx.platform.id, provider: AIProviderName.ANTHROPIC, projectScope: 'selected', projectIds: [apId()] })

        const response = await app!.inject({ method: 'GET', url: '/api/v1/ai-tools/search-sources', headers: { authorization: `Bearer ${await engineToken()}` } })

        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(response.json()).toEqual([
            { value: 'default', label: 'Platform default (SearXNG)' },
            { value: `service:${AiToolProvider.SEARXNG}`, label: 'SearXNG' },
            { value: `key:${servesProject.id}`, label: expect.stringMatching(/ search$/) },
            { value: 'model', label: 'Model\'s own search' },
        ])
        expect(response.body).not.toContain('10.0.0.5')
    })

    it('is only callable by a running flow', async () => {
        const response = await ctx.get('/v1/ai-tools/search-sources')

        expect(response?.statusCode).toBe(StatusCodes.FORBIDDEN)
    })
})
