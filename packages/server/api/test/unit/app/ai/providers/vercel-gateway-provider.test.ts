import { AIProviderModelType } from '@activepieces/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockGet } = vi.hoisted(() => ({ mockGet: vi.fn() }))

vi.mock('@activepieces/server-utils', () => ({
    safeHttp: { axios: { get: mockGet } },
}))

import { vercelGatewayProvider } from '../../../../../src/app/ai/providers/vercel-gateway-provider'

describe('vercelGatewayProvider', () => {
    beforeEach(() => {
        mockGet.mockReset()
    })

    it('lists text and image models and skips every other gateway type', async () => {
        mockGet.mockResolvedValue({ data: { data: [
            { id: 'anthropic/claude-haiku-4.5', name: 'Claude Haiku 4.5', type: 'language', modalities: { output: ['text'] } },
            { id: 'google/gemini-3.1-flash-lite-image', name: 'Gemini Flash Lite Image', type: 'language', modalities: { output: ['text', 'image'] } },
            { id: 'openai/gpt-image-2', name: 'GPT Image 2', type: 'image', modalities: { output: ['image'] } },
            { id: 'openai/text-embedding-3-small', type: 'embedding' },
            { id: 'alibaba/happywan', type: 'video' },
            { id: 'openai/tts-1', type: 'speech' },
        ] } })

        const models = await vercelGatewayProvider.listModels({ apiKey: 'k' }, {})

        expect(mockGet.mock.calls[0][0]).toBe('https://ai-gateway.vercel.sh/v1/models')
        expect(models).toEqual([
            { id: 'anthropic/claude-haiku-4.5', name: 'Claude Haiku 4.5', type: AIProviderModelType.TEXT },
            { id: 'google/gemini-3.1-flash-lite-image', name: 'Gemini Flash Lite Image', type: AIProviderModelType.IMAGE },
            { id: 'openai/gpt-image-2', name: 'GPT Image 2', type: AIProviderModelType.IMAGE },
        ])
    })

    it('checks the key against the credits endpoint and lets a rejected key fail the save', async () => {
        mockGet.mockRejectedValue(new Error('Request failed with status code 401'))

        await expect(vercelGatewayProvider.validateConnection({ apiKey: 'bad' }, {})).rejects.toThrow('401')
        expect(mockGet.mock.calls[0][0]).toBe('https://ai-gateway.vercel.sh/v1/credits')
        expect(mockGet.mock.calls[0][1].headers.Authorization).toBe('Bearer bad')
    })
})
