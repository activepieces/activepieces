import { beforeEach, describe, expect, it, vi } from 'vitest'

const get = vi.fn()

vi.mock('../src/safe-http', () => ({
    safeHttp: {
        get axios() {
            return { get }
        },
    },
}))

const MODELS = {
    data: [
        { id: 'openai/gpt-image-2', type: 'image' },
        { id: 'google/gemini-3.1-flash-lite-image', type: 'language' },
        { id: 'anthropic/claude-haiku-4.5', type: 'language' },
    ],
}

async function freshModels(): Promise<typeof import('../src/vercel-gateway-models').vercelGatewayModels> {
    vi.resetModules()
    const { vercelGatewayModels } = await import('../src/vercel-gateway-models')
    return vercelGatewayModels
}

describe('vercelGatewayModels.isImageOnly', () => {
    beforeEach(() => {
        get.mockReset()
    })

    it('answers from the gateway model type, fetching the list once', async () => {
        get.mockResolvedValue({ data: MODELS })
        const models = await freshModels()

        expect(await models.isImageOnly({ modelId: 'openai/gpt-image-2' })).toBe(true)
        expect(await models.isImageOnly({ modelId: 'google/gemini-3.1-flash-lite-image' })).toBe(false)
        expect(await models.isImageOnly({ modelId: 'not/listed' })).toBe(false)
        expect(get).toHaveBeenCalledTimes(1)
        expect(get.mock.calls[0][0]).toBe('https://ai-gateway.vercel.sh/v1/models')
    })

    it('falls back to the text path when the list cannot be loaded, and backs off before retrying', async () => {
        get.mockRejectedValue(new Error('timeout'))
        const models = await freshModels()

        expect(await models.isImageOnly({ modelId: 'openai/gpt-image-2' })).toBe(false)
        expect(await models.isImageOnly({ modelId: 'openai/gpt-image-2' })).toBe(false)
        expect(get).toHaveBeenCalledTimes(1)
    })
})
