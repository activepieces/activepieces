import { AIProviderName } from '@activepieces/core-utils'
import { GetProviderConfigResponse } from '@activepieces/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockListConfigs, mockGetConfigOrThrow, mockResolveFastModelId, mockGetEnabledTools, mockGetProviderChoices, mockGetServiceTool, mockFindKeyConfig } = vi.hoisted(() => ({
    mockGetServiceTool: vi.fn(),
    mockFindKeyConfig: vi.fn(),
    mockListConfigs: vi.fn(),
    mockGetConfigOrThrow: vi.fn(),
    mockResolveFastModelId: vi.fn(),
    mockGetEnabledTools: vi.fn(),
    mockGetProviderChoices: vi.fn(),
}))

vi.mock('../../../../../src/app/ai/ai-provider-service', () => ({
    aiProviderService: () => ({
        listConfigs: mockListConfigs,
        getConfigOrThrow: mockGetConfigOrThrow,
        findKeyConfig: mockFindKeyConfig,
    }),
}))

vi.mock('../../../../../src/app/ai/ai-tool-config-service', () => ({
    aiToolConfigService: () => ({
        getEnabledTools: mockGetEnabledTools,
        getProviderChoices: mockGetProviderChoices,
        getServiceTool: mockGetServiceTool,
    }),
}))

vi.mock('../../../../../src/app/ee/agent/agent-helpers', () => ({
    agentHelpers: { resolveFastModelId: mockResolveFastModelId },
}))

const { chosenProviders } = await import('../../../../../src/app/ee/agent/rpc/chosen-providers')

const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never
const platformId = 'platform-1'
const scope = { type: 'project', projectId: 'project-1' } as const

function credentialsFor({ modelScope, modelIds }: { modelScope: 'all' | 'selected', modelIds: string[] }): GetProviderConfigResponse {
    return { provider: AIProviderName.GOOGLE, configId: 'key-1', platformId, auth: { apiKey: 'k' }, config: {}, modelScope, modelIds }
}

describe('chosenProviders.resolveForRun', () => {
    beforeEach(() => {
        mockListConfigs.mockReset().mockResolvedValue([{ id: 'key-1', provider: AIProviderName.GOOGLE }])
        mockGetConfigOrThrow.mockReset().mockResolvedValue(credentialsFor({ modelScope: 'all', modelIds: [] }))
        mockResolveFastModelId.mockReset().mockResolvedValue('gemini-2.5-flash')
        mockGetEnabledTools.mockReset().mockResolvedValue({})
        mockGetProviderChoices.mockReset().mockResolvedValue({})
        mockGetServiceTool.mockReset().mockResolvedValue(null)
        mockFindKeyConfig.mockReset().mockResolvedValue(null)
    })

    it('skips every lookup when nothing was chosen', async () => {
        const chosen = await chosenProviders.resolveForRun({ platformId, surface: 'chat', scope, log })

        expect(chosen).toEqual({ aiTools: {}, search: null, image: null })
        expect(mockListConfigs).not.toHaveBeenCalled()
    })

    it('uses the chosen key and its fast model for search, checked against the run scope', async () => {
        mockGetProviderChoices.mockResolvedValue({ webSearch: { aiProviderId: 'key-1' } })
        const chosen = await chosenProviders.resolveForRun({ platformId, surface: 'chat', scope, log })

        expect(mockGetConfigOrThrow).toHaveBeenCalledWith({ platformId, provider: AIProviderName.GOOGLE, scope, configId: 'key-1' })
        expect(chosen.search).toMatchObject({ credentials: { configId: 'key-1' }, modelId: 'gemini-2.5-flash' })
    })

    it('falls back to the chat provider when the search key has no usable model', async () => {
        mockResolveFastModelId.mockRejectedValue(new Error('no text model'))

        mockGetProviderChoices.mockResolvedValue({ webSearch: { aiProviderId: 'key-1' } })
        const chosen = await chosenProviders.resolveForRun({ platformId, surface: 'chat', scope, log })

        expect(chosen.search).toBeNull()
    })

    it('falls back when the key no longer serves the run\'s project', async () => {
        mockGetConfigOrThrow.mockRejectedValue(new Error('scoped away'))

        mockGetProviderChoices.mockResolvedValue({ webSearch: { aiProviderId: 'key-1' }, imageGeneration: { aiProviderId: 'key-1', modelId: 'img-1' } })
        const chosen = await chosenProviders.resolveForRun({ platformId, surface: 'chat', scope, log })

        expect(chosen).toEqual({ aiTools: {}, search: null, image: null })
    })

    it('never resolves a key that is not on the platform', async () => {
        mockGetProviderChoices.mockResolvedValue({ webSearch: { aiProviderId: 'foreign-key' } })
        const chosen = await chosenProviders.resolveForRun({ platformId, surface: 'chat', scope, log })

        expect(chosen.search).toBeNull()
        expect(mockGetConfigOrThrow).not.toHaveBeenCalled()
    })

    it('keeps an image model the key still allows', async () => {
        mockGetConfigOrThrow.mockResolvedValue(credentialsFor({ modelScope: 'selected', modelIds: ['img-1'] }))

        mockGetProviderChoices.mockResolvedValue({ imageGeneration: { aiProviderId: 'key-1', modelId: 'img-1' } })
        const chosen = await chosenProviders.resolveForRun({ platformId, surface: 'chat', scope, log })

        expect(chosen.image).toMatchObject({ credentials: { configId: 'key-1' }, modelId: 'img-1' })
    })

    it('keeps any image model on a key that allows every model', async () => {
        mockGetConfigOrThrow.mockResolvedValue(credentialsFor({ modelScope: 'all', modelIds: [] }))

        mockGetProviderChoices.mockResolvedValue({ imageGeneration: { aiProviderId: 'key-1', modelId: 'img-1' } })
        const chosen = await chosenProviders.resolveForRun({ platformId, surface: 'chat', scope, log })

        expect(chosen.image).toMatchObject({ modelId: 'img-1' })
    })

    it('ignores an image choice that names no model', async () => {
        mockGetProviderChoices.mockResolvedValue({ imageGeneration: { aiProviderId: 'key-1' } })
        const chosen = await chosenProviders.resolveForRun({ platformId, surface: 'chat', scope, log })

        expect(chosen.image).toBeNull()
    })

    it('falls back when the saved image model was removed from the key', async () => {
        mockGetConfigOrThrow.mockResolvedValue(credentialsFor({ modelScope: 'selected', modelIds: ['img-2'] }))

        mockGetProviderChoices.mockResolvedValue({ imageGeneration: { aiProviderId: 'key-1', modelId: 'img-1' } })
        const chosen = await chosenProviders.resolveForRun({ platformId, surface: 'chat', scope, log })

        expect(chosen.image).toBeNull()
    })

    it('a service default wins over everything for its job', async () => {
        const tavily = { provider: 'tavily', apiKey: 'tvly' }
        mockGetEnabledTools.mockResolvedValue({ webSearch: tavily, webScraping: { provider: 'firecrawl', apiKey: 'fc' } })

        const chosen = await chosenProviders.resolveForRun({ platformId, surface: 'chat', scope, log })

        expect(chosen.aiTools).toEqual({ webSearch: tavily, webScraping: { provider: 'firecrawl', apiKey: 'fc' } })
        expect(chosen.search).toBeNull()
        expect(mockResolveFastModelId).not.toHaveBeenCalled()
    })
})

describe('chosenProviders.resolveForRun with tool choices', () => {
    const tavily = { provider: 'tavily', apiKey: 'tvly' }
    const fal = { provider: 'fal', apiKey: 'fal' }
    const firecrawl = { provider: 'firecrawl', apiKey: 'fc' }

    beforeEach(() => {
        mockListConfigs.mockReset().mockResolvedValue([{ id: 'key-1', provider: AIProviderName.GOOGLE }])
        mockGetConfigOrThrow.mockReset().mockResolvedValue(credentialsFor({ modelScope: 'all', modelIds: [] }))
        mockResolveFastModelId.mockReset().mockResolvedValue('gemini-2.5-flash')
        mockGetEnabledTools.mockReset().mockResolvedValue({ imageGeneration: fal, webScraping: firecrawl })
        mockGetProviderChoices.mockReset().mockResolvedValue({ webSearch: { aiProviderId: 'key-1' } })
        mockGetServiceTool.mockReset().mockImplementation(async ({ provider }: { provider: string }) => (provider === 'tavily' ? tavily : null))
        mockFindKeyConfig.mockReset().mockResolvedValue(null)
    })

    it('a chat with no tool choices uses the platform defaults', async () => {
        const chosen = await chosenProviders.resolveForRun({ platformId, surface: 'chat', scope, toolChoices: null, log })

        expect(chosen.aiTools).toEqual({ imageGeneration: fal, webScraping: firecrawl })
        expect(chosen.search?.credentials.configId).toBe('key-1')
    })

    it('a chat turn uses the conversation\'s tool choices', async () => {
        const chosen = await chosenProviders.resolveForRun({ platformId, surface: 'chat', scope, toolChoices: { search: 'service:tavily', images: 'model', scrape: 'fetch' }, log })

        expect(chosen.aiTools).toEqual({ webSearch: tavily })
        expect(chosen.search).toBeNull()
        expect(chosen.image).toBeNull()
    })

    it('search on the model\'s own drops the default search key', async () => {
        const chosen = await chosenProviders.resolveForRun({ platformId, surface: 'chat', scope, toolChoices: { search: 'model' }, log })

        expect(chosen.search).toBeNull()
        expect(chosen.aiTools.webSearch).toBeUndefined()
        expect(chosen.aiTools).toMatchObject({ imageGeneration: fal, webScraping: firecrawl })
    })

    it('a search key choice is checked against the run scope and uses its fast model', async () => {
        const other = { ...credentialsFor({ modelScope: 'all', modelIds: [] }), provider: AIProviderName.OPENAI, configId: 'key-2' }
        mockFindKeyConfig.mockResolvedValue(other)

        const chosen = await chosenProviders.resolveForRun({ platformId, surface: 'chat', scope, toolChoices: { search: 'key:key-2' }, log })

        expect(mockFindKeyConfig).toHaveBeenCalledWith({ platformId, configId: 'key-2', scope })
        expect(chosen.search).toEqual({ credentials: other, modelId: 'gemini-2.5-flash' })
    })

    it('a removed tool source falls back to the platform default', async () => {
        const chosen = await chosenProviders.resolveForRun({ platformId, surface: 'chat', scope, toolChoices: { search: 'service:brave', images: 'service:fal-gone', scrape: 'service:apify' }, log })

        expect(chosen.search?.credentials.configId).toBe('key-1')
        expect(chosen.aiTools).toEqual({ imageGeneration: fal, webScraping: firecrawl })
        expect(log.warn).toHaveBeenCalled()
    })
})
