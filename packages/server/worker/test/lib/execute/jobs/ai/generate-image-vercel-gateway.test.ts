import { ActivepiecesAiConsumerSource, AIProviderName } from '@activepieces/core-utils'
import { aiProviderCredentials } from '@activepieces/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { isImageOnly, createModelForImages, createModel, generateImage, generateText, reportFixedCredits } = vi.hoisted(() => ({
    isImageOnly: vi.fn(),
    createModelForImages: vi.fn(() => ({ modelId: 'image-model' })),
    createModel: vi.fn(() => ({ modelId: 'language-model' })),
    generateImage: vi.fn(async () => ({
        image: { base64: Buffer.from('png').toString('base64'), uint8Array: new Uint8Array(), mediaType: 'image/png' },
        responses: [{ headers: {} }],
        providerMetadata: { gateway: { images: [], cost: '0.04' } },
    })),
    generateText: vi.fn(async () => ({ response: { body: {} }, files: [{ base64: Buffer.from('png').toString('base64'), uint8Array: new Uint8Array(), mediaType: 'image/png' }] })),
    reportFixedCredits: vi.fn(),
}))

vi.mock('@activepieces/server-utils', async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    vercelGatewayModels: { isImageOnly },
    aiUtils: { createModelForImages, createModel },
    activepiecesAiCost: { ...(await importOriginal<{ activepiecesAiCost: Record<string, unknown> }>()).activepiecesAiCost, reportFixedCredits },
}))

vi.mock('ai', async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    generateImage,
    generateText,
}))

const { getGeneratedImage } = await import('../../../../../src/lib/execute/jobs/ai/generate-image')

describe('getGeneratedImage on a Vercel AI Gateway key', () => {
    beforeEach(() => {
        vi.clearAllMocks()
    })

    it('sends an image-only gateway model to generateImage and records the cost the gateway reports', async () => {
        isImageOnly.mockResolvedValue(true)

        await generate({ modelId: 'openai/gpt-image-2' })

        expect(isImageOnly).toHaveBeenCalledWith({ modelId: 'openai/gpt-image-2' })
        expect(generateImage).toHaveBeenCalledTimes(1)
        expect(generateText).not.toHaveBeenCalled()
        expect(reportFixedCredits).toHaveBeenCalledWith(expect.objectContaining({ provider: AIProviderName.VERCEL_GATEWAY, observedCostUsd: 0.04 }))
    })

    it('sends a Gemini-style gateway model through generateText, without building an image model', async () => {
        isImageOnly.mockResolvedValue(false)

        await generate({ modelId: 'google/gemini-3.1-flash-lite-image' })

        expect(createModelForImages).not.toHaveBeenCalled()
        expect(createModel).toHaveBeenCalledTimes(1)
        expect(generateText).toHaveBeenCalledTimes(1)
        expect(generateImage).not.toHaveBeenCalled()
    })
})

function generate({ modelId }: { modelId: string }): ReturnType<typeof getGeneratedImage> {
    return getGeneratedImage({
        credentials: aiProviderCredentials({ provider: AIProviderName.VERCEL_GATEWAY, auth: { apiKey: 'vck_test' }, config: {} }),
        modelId,
        prompt: 'a banner',
        inputImages: [],
        billing: { source: ActivepiecesAiConsumerSource.CHAT, platformId: 'platform-1', projectId: null, conversationId: 'conversation-1', chat: { userId: 'user-1', turnIndex: 0, tier: 'fast' } },
    })
}
