import { AI_PROVIDER_CAPABILITIES, aiProviderUtils } from '@activepieces/core-piece-types'
import { aiProviderCredentials, AIProviderName, isNil } from '@activepieces/core-utils'
import { embed } from 'ai'
import { describe, expect, it } from 'vitest'
import { createEmbeddingModel } from './create-embedding-model'

const gatewayCredentials = aiProviderCredentials({ provider: AIProviderName.CLOUDFLARE_GATEWAY, auth: { apiKey: 'cf-key' }, config: { accountId: 'acct', gatewayId: 'gw', models: [] } })

describe('createEmbeddingModel', () => {
    it.each(Object.values(AIProviderName))('builds a model for %s exactly when the provider says it supports embeddings', (provider) => {
        const built = createEmbeddingModel({
            credentials: aiProviderCredentials({ provider, auth: { apiKey: 'key' }, config: { baseUrl: 'https://example.test/v1', accountId: 'acct', gatewayId: 'gw', models: [] } }),
            modelId: aiProviderUtils.builtInEmbeddingModels({ provider })[0] ?? 'openai/text-embedding-3-small',
        })
        expect(!isNil(built)).toBe(AI_PROVIDER_CAPABILITIES[provider].supportsEmbedding)
    })

    it('embeds an openai model through the cloudflare gateway openai route with only the gateway key', async () => {
        const built = createEmbeddingModel({ credentials: gatewayCredentials, modelId: 'openai/text-embedding-3-small' })
        const sent = await captureRequest({ send: async () => built && embed({ model: built.model, value: 'hello', providerOptions: built.providerOptions }) })

        expect(sent.url).toBe('https://gateway.ai.cloudflare.com/v1/acct/gw/openai/embeddings')
        expect(sent.headers.get('cf-aig-authorization')).toBe('Bearer cf-key')
        expect(sent.headers.has('authorization')).toBe(false)
        expect(sent.body).toMatchObject({ model: 'text-embedding-3-small', input: ['hello'], dimensions: 768 })
    })

    it.each([
        { provider: AIProviderName.CUSTOM, modelId: 'text-embedding-3-small', sentSize: (body: Record<string, unknown>) => body.dimensions },
        { provider: AIProviderName.LITELLM, modelId: 'text-embedding-3-small', sentSize: (body: Record<string, unknown>) => body.dimensions },
        { provider: AIProviderName.GOOGLE, modelId: 'text-embedding-004', sentSize: (body: Record<string, unknown>) => body.outputDimensionality ?? (Array.isArray(body.requests) ? body.requests[0]?.outputDimensionality : undefined) },
    ])('asks $provider for a configured embedding size, and leaves the default request unchanged', async ({ provider, modelId, sentSize }) => {
        const credentials = aiProviderCredentials({ provider, auth: { apiKey: 'key' }, config: { baseUrl: 'https://example.test/v1', models: [] } })
        const resized = createEmbeddingModel({ credentials, modelId, options: { dimensions: 1024 } })
        const standard = createEmbeddingModel({ credentials, modelId, options: { dimensions: 768 } })

        const resizedRequest = await captureRequest({ send: async () => resized && embed({ model: resized.model, value: 'hello', providerOptions: resized.providerOptions }) })
        const standardRequest = await captureRequest({ send: async () => standard && embed({ model: standard.model, value: 'hello', providerOptions: standard.providerOptions }) })

        expect(sentSize(resizedRequest.body)).toBe(1024)
        expect(sentSize(standardRequest.body)).toBeUndefined()
    })

    it.each(['anthropic/claude-sonnet-4', 'google-ai-studio/text-embedding-004', 'workers-ai/@cf/baai/bge-base-en-v1.5'])('has no cloudflare gateway embedding model for %s', (modelId) => {
        expect(createEmbeddingModel({ credentials: gatewayCredentials, modelId })).toBeUndefined()
    })
})

async function captureRequest({ send }: { send: () => Promise<unknown> }): Promise<SentRequest> {
    const original = globalThis.fetch
    let sent: SentRequest = { url: '', headers: new Headers(), body: {} }
    globalThis.fetch = (input, init) => {
        sent = { url: String(input), headers: new Headers(init?.headers), body: typeof init?.body === 'string' ? JSON.parse(init.body) : {} }
        return Promise.resolve(new Response(JSON.stringify({ data: [{ embedding: [0.1] }] }), { headers: { 'content-type': 'application/json' } }))
    }
    try {
        await send().catch(() => undefined)
    }
    finally {
        globalThis.fetch = original
    }
    return sent
}

type SentRequest = { url: string, headers: Headers, body: Record<string, unknown> }
