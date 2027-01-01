import { AIProviderName, apId } from '@activepieces/core-utils'
import { aiToolServices, modelTierCatalog } from '@activepieces/server-utils'
import { AiStepAction, AiToolCapability, AiToolProvider, PrincipalType } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { vi } from 'vitest'
import { keyModelIds } from '../../../../src/app/ai/key-model-ids'
import { encryptUtils } from '../../../../src/app/helper/encryption'
import { generateMockToken } from '../../../helpers/auth'
import { db } from '../../../helpers/db'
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

async function generateImage(body: Record<string, unknown>) {
    return app!.inject({
        method: 'POST',
        url: '/api/v1/ai/execute',
        headers: { authorization: `Bearer ${await engineToken()}` },
        body: { action: AiStepAction.GENERATE_IMAGE, flowId: apId(), flowRunId: apId(), waitpointId: apId(), prompt: 'a fox', ...body },
    })
}

function enqueuedJob(): Record<string, unknown> {
    return enqueue.mock.calls[0][0]
}

async function saveFal(): Promise<void> {
    const response = await ctx.post('/v1/ai-tools', { capability: AiToolCapability.IMAGE_GENERATION, provider: AiToolProvider.FAL, auth: { apiKey: 'fal-secret' } })
    expect(response?.statusCode).toBe(StatusCodes.OK)
}

describe('Generate Image source', () => {
    it('an old image step keeps its provider and model', async () => {
        const key = await mockAndSaveAIProvider({ platformId: ctx.platform.id, provider: AIProviderName.OPENAI })

        const response = await generateImage({ provider: AIProviderName.OPENAI, providerConfigId: key.id, modelId: 'gpt-image-1', adminChosenImageModelId: 'gpt-image-1' })

        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(enqueuedJob()).toMatchObject({ provider: AIProviderName.OPENAI, providerConfigId: key.id, modelId: 'gpt-image-1' })
        expect(enqueuedJob()).not.toHaveProperty('imageService')
        expect(enqueuedJob()).not.toHaveProperty('adminChosenImageModelId')
    })

    it('platform default runs the images default', async () => {
        const key = await mockAndSaveAIProvider({ platformId: ctx.platform.id, provider: AIProviderName.OPENAI })
        await db.save('ai_tool_config', { id: apId(), platformId: ctx.platform.id, capability: AiToolCapability.IMAGE_GENERATION, provider: AiToolProvider.AI_PROVIDER, config: { aiProviderId: key.id, modelId: 'gpt-image-1' }, auth: await encryptUtils.encryptObject({}), enabled: true, isDefault: true })

        const response = await generateImage({ imageSource: 'default' })

        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(enqueuedJob()).toMatchObject({ provider: AIProviderName.OPENAI, providerConfigId: key.id, modelId: 'gpt-image-1', adminChosenImageModelId: 'gpt-image-1' })
    })

    it('platform default runs fal when fal is the images default', async () => {
        await saveFal()

        const response = await generateImage({ imageSource: 'default' })

        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(enqueuedJob()).toMatchObject({ imageService: { provider: AiToolProvider.FAL }, modelId: 'fal-ai/flux-pro/v1.1' })
        expect(enqueuedJob().provider).toBeUndefined()
    })

    it('platform default on auto uses the chat key\'s image model', async () => {
        const chatKey = await mockAndSaveAIProvider({ platformId: ctx.platform.id, provider: AIProviderName.OPENAI, enabledForChat: true })
        vi.spyOn(keyModelIds, 'resolveImageModelId').mockResolvedValue('gpt-image-1')

        const response = await generateImage({ imageSource: 'default' })

        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(enqueuedJob()).toMatchObject({ provider: AIProviderName.OPENAI, providerConfigId: chatKey.id, modelId: 'gpt-image-1' })
        expect(enqueuedJob()).not.toHaveProperty('adminChosenImageModelId')
    })

    it('platform default fails clearly when nothing can make images', async () => {
        await mockAndSaveAIProvider({ platformId: ctx.platform.id, provider: AIProviderName.ANTHROPIC, enabledForChat: true })

        const response = await generateImage({ imageSource: 'default' })

        expect(response.statusCode).not.toBe(StatusCodes.OK)
        expect(response.body).toContain('Images default')
        expect(enqueue).not.toHaveBeenCalled()
    })

    it('a fal step runs the picked fal model', async () => {
        await saveFal()

        const response = await generateImage({ imageSource: 'fal', modelId: 'fal-ai/recraft-v3' })

        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(enqueuedJob()).toMatchObject({ imageService: { provider: AiToolProvider.FAL }, modelId: 'fal-ai/recraft-v3' })
        expect(JSON.stringify(enqueuedJob())).not.toContain('fal-secret')
    })

    it('refuses a model fal does not offer', async () => {
        await saveFal()

        const response = await generateImage({ imageSource: 'fal', modelId: 'fal-ai/unknown' })

        expect(response.statusCode).not.toBe(StatusCodes.OK)
        expect(enqueue).not.toHaveBeenCalled()
    })
})

describe('GET /v1/ai-tools/image-sources', () => {
    it('lists image sources without secrets', async () => {
        await saveFal()

        const response = await app!.inject({ method: 'GET', url: '/api/v1/ai-tools/image-sources', headers: { authorization: `Bearer ${await engineToken()}` } })

        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(response.json()).toEqual([
            { value: 'default', label: 'Platform default (fal.ai)' },
            { value: 'fal', label: 'fal.ai', models: [
                { value: 'fal-ai/flux-pro/v1.1', label: 'Flux Pro 1.1' },
                { value: 'fal-ai/ideogram/v3', label: 'Ideogram v3' },
                { value: 'fal-ai/recraft-v3', label: 'Recraft v3' },
                { value: 'fal-ai/flux/dev', label: 'Flux Dev' },
            ] },
        ])
        expect(response.body).not.toContain('fal-secret')
    })

    it('is only callable by a running flow', async () => {
        const response = await ctx.get('/v1/ai-tools/image-sources')

        expect(response?.statusCode).toBe(StatusCodes.FORBIDDEN)
    })
})
