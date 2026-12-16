import { AIProviderName, apId } from '@activepieces/core-utils'
import { aiToolServices } from '@activepieces/server-utils'
import { AgentConversation, AiToolCapability, AiToolProvider } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { db } from '../../../helpers/db'
import { mockAndSaveAIProvider } from '../../../helpers/mocks'
import { createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

afterEach(() => {
    vi.restoreAllMocks()
})

async function context(): Promise<TestContext> {
    const ctx = await createTestContext(app, { plan: { agentsEnabled: true, chatEnabled: true, aiProvidersEnabled: true } })
    await mockAndSaveAIProvider({ platformId: ctx.platform.id, provider: AIProviderName.OPENAI, enabledForChat: true })
    return ctx
}

async function createConversation({ ctx }: { ctx: TestContext }): Promise<AgentConversation> {
    const response = await ctx.post(CONVERSATIONS_URL, { projectId: ctx.project.id })
    expect(response.statusCode).toBe(StatusCodes.CREATED)
    return response.json()
}

describe('a chat\'s tool choices', () => {
    it('are saved on the conversation', async () => {
        const ctx = await context()
        const conversation = await createConversation({ ctx })

        const response = await ctx.post(`${CONVERSATIONS_URL}/${conversation.id}`, { toolChoices: { search: 'model', scrape: 'fetch' } })

        expect(response.statusCode).toBe(StatusCodes.OK)
        const stored = await db.findOneByOrFail<{ toolChoices: unknown }>('agent_conversation', { id: conversation.id })
        expect(stored.toolChoices).toEqual({ search: 'model', scrape: 'fetch' })
    })

    it('are saved when the chat is created, before its first turn', async () => {
        const ctx = await context()

        const response = await ctx.post(CONVERSATIONS_URL, { projectId: ctx.project.id, toolChoices: { search: 'model' } })

        expect(response.statusCode).toBe(StatusCodes.CREATED)
        const stored = await db.findOneByOrFail<{ toolChoices: unknown }>('agent_conversation', { id: response.json().id })
        expect(stored.toolChoices).toEqual({ search: 'model' })
    })

    it('go back to the platform defaults when cleared', async () => {
        const ctx = await context()
        const conversation = await createConversation({ ctx })
        await ctx.post(`${CONVERSATIONS_URL}/${conversation.id}`, { toolChoices: { search: 'model' } })

        await ctx.post(`${CONVERSATIONS_URL}/${conversation.id}`, { toolChoices: null })

        const stored = await db.findOneByOrFail<{ toolChoices: unknown }>('agent_conversation', { id: conversation.id })
        expect(stored.toolChoices).toBeNull()
    })

    it('stay when only the title changes', async () => {
        const ctx = await context()
        const conversation = await createConversation({ ctx })
        await ctx.post(`${CONVERSATIONS_URL}/${conversation.id}`, { toolChoices: { images: 'model' } })

        await ctx.post(`${CONVERSATIONS_URL}/${conversation.id}`, { title: 'Renamed' })

        const stored = await db.findOneByOrFail<{ toolChoices: unknown }>('agent_conversation', { id: conversation.id })
        expect(stored.toolChoices).toEqual({ images: 'model' })
    })
})

describe('GET /v1/ai-tools/sources', () => {
    it('lists tool sources without secrets', async () => {
        const ctx = await context()
        vi.spyOn(aiToolServices, 'testConnection').mockResolvedValue()
        for (const [capability, provider] of [[AiToolCapability.WEB_SEARCH, AiToolProvider.TAVILY], [AiToolCapability.WEB_SCRAPING, AiToolProvider.FIRECRAWL], [AiToolCapability.IMAGE_GENERATION, AiToolProvider.FAL]] as const) {
            expect((await ctx.post('/v1/ai-tools', { capability, provider, auth: { apiKey: `${provider}-secret` } }))?.statusCode).toBe(StatusCodes.OK)
        }

        const response = await ctx.get(`/v1/ai-tools/sources?projectId=${ctx.project.id}`)

        expect(response?.statusCode).toBe(StatusCodes.OK)
        const body = response?.json()
        expect(body.search.map((option: { value: string }) => option.value)).toEqual(expect.arrayContaining(['default', 'service:tavily', 'model']))
        expect(body.images.map((option: { value: string }) => option.value)).toEqual(['default', 'model', 'service:fal'])
        expect(body.scrape.map((option: { value: string }) => option.value)).toEqual(['default', 'service:firecrawl', 'fetch'])
        expect(body.scrape[0].label).toBe('Platform default (Firecrawl)')
        expect(response?.body).not.toContain('secret')
    })

    it('refuses a project the user is not in', async () => {
        const ctx = await context()
        const other = await context()

        const response = await ctx.get(`/v1/ai-tools/sources?projectId=${other.project.id}`)

        expect([StatusCodes.FORBIDDEN, StatusCodes.NOT_FOUND]).toContain(response?.statusCode)
    })

    it('needs a project', async () => {
        const ctx = await context()

        const response = await ctx.get(`/v1/ai-tools/sources?projectId=${apId()}`)

        expect(response?.statusCode).not.toBe(StatusCodes.OK)
    })
})

const CONVERSATIONS_URL = '/v1/agents/conversations'
