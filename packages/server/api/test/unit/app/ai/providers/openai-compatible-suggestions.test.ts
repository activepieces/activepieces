import { AIProviderModelType, AIProviderSuggestedModel, AIProviderTestModelResult, isNil, OpenAICompatibleProviderConfig } from '@activepieces/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockRequest, mockIsSsrfFilterError } = vi.hoisted(() => ({ mockRequest: vi.fn(), mockIsSsrfFilterError: vi.fn() }))

vi.mock('@activepieces/server-utils', () => ({
    safeHttp: { axios: { request: mockRequest }, isSsrfFilterError: mockIsSsrfFilterError },
}))

import { litellmProvider, openAICompatibleProvider } from '../../../../../src/app/ai/providers/openai-compatible-gateway-provider'

const config = (overrides: Partial<OpenAICompatibleProviderConfig> = {}): OpenAICompatibleProviderConfig => ({
    apiKeyHeader: 'Authorization',
    baseUrl: 'https://llm.example.com/v1/',
    models: [{ modelId: 'typed-by-hand', modelName: 'typed-by-hand', modelType: AIProviderModelType.TEXT }],
    ...overrides,
})

const respondWith = (models: { id: string, shutdown_date?: string }[]): void => {
    mockRequest.mockResolvedValue({ data: { data: models } })
}

function suggest(overrides: Partial<OpenAICompatibleProviderConfig> = {}): Promise<AIProviderSuggestedModel[]> {
    const { suggestModels } = openAICompatibleProvider
    if (isNil(suggestModels)) {
        throw new Error('the OpenAI-compatible provider should suggest models')
    }
    return suggestModels({ apiKey: 'Bearer sk-test' }, config(overrides))
}

function failure(status: number, body?: unknown): Error {
    return Object.assign(new Error(`Request failed with status code ${status}`), {
        response: { status, data: body },
    })
}

describe('openAICompatibleProvider.suggestModels', () => {
    beforeEach(() => {
        mockRequest.mockReset()
        mockIsSsrfFilterError.mockReset()
    })

    it('asks the server for its models with the same headers chat calls send', async () => {
        respondWith([{ id: 'llama-4' }])

        await suggest({ apiKeyHeader: 'x-api-key', defaultHeaders: { 'x-team': 'ops' } })

        const request = mockRequest.mock.calls[0][0]
        expect(request.url).toBe('https://llm.example.com/v1/models')
        expect(request.headers).toEqual({ 'x-team': 'ops', 'x-api-key': 'Bearer sk-test' })
    })

    it('caps how long and how much the models request may read', async () => {
        respondWith([{ id: 'llama-4' }])

        await suggest()

        const request = mockRequest.mock.calls[0][0]
        expect(request.signal).toBeInstanceOf(AbortSignal)
        expect(request.maxContentLength).toBe(5 * 1024 * 1024)
    })

    it('trims a long run of trailing slashes without stalling', async () => {
        respondWith([{ id: 'llama-4' }])
        const startedAt = performance.now()

        await suggest({ baseUrl: `https://llm.example.com/v1${'/'.repeat(100_000)}x` })

        expect(performance.now() - startedAt).toBeLessThan(1_000)
    })

    it('keeps chat models and drops embeddings, speech and moderation ids', async () => {
        respondWith([
            { id: 'llama-4' },
            { id: 'text-embedding-3-small' },
            { id: 'whisper-1' },
            { id: 'omni-moderation-latest' },
            { id: 'qwen3-32b' },
        ])

        await expect(suggest()).resolves.toEqual([
            { id: 'llama-4' },
            { id: 'qwen3-32b' },
        ])
    })

    it('shows the shutdown date when the server sends one', async () => {
        respondWith([{ id: 'llama-4', shutdown_date: '2027-01-31' }])

        await expect(suggest()).resolves.toEqual([
            { id: 'llama-4', shutdownDate: '2027-01-31' },
        ])
    })

    it('turns a rejected key into a clear reason', async () => {
        mockRequest.mockRejectedValue(failure(401))

        await expect(suggest()).rejects.toMatchObject({
            error: { params: { message: expect.stringContaining('The server rejected the API key') } },
        })
    })

    it('turns a missing model list into a clear reason', async () => {
        mockRequest.mockRejectedValue(failure(404))

        await expect(suggest()).rejects.toMatchObject({
            error: { params: { message: expect.stringContaining('The server has no model list') } },
        })
    })

    it('turns a blocked address into a hint for the SSRF allow list', async () => {
        mockIsSsrfFilterError.mockReturnValue(true)
        mockRequest.mockRejectedValue(new Error('IP 10.0.0.1 is not allowed'))

        await expect(suggest()).rejects.toMatchObject({
            error: { params: { message: expect.stringContaining('AP_SSRF_ALLOW_LIST') } },
        })
    })

    it('turns a response that is not OpenAI format into a clear reason', async () => {
        mockRequest.mockResolvedValue({ data: { models: [] } })

        await expect(suggest()).rejects.toMatchObject({
            error: { params: { message: expect.stringContaining('is not in the OpenAI format') } },
        })
    })

    it('does not change the models the key actually offers', async () => {
        respondWith([{ id: 'llama-4' }])

        await expect(openAICompatibleProvider.listModels({ apiKey: 'k' }, config())).resolves.toEqual([
            { id: 'typed-by-hand', name: 'typed-by-hand', type: AIProviderModelType.TEXT },
        ])
        expect(mockRequest).not.toHaveBeenCalled()
    })
})

describe('openAICompatibleProvider.checkConnection', () => {
    beforeEach(() => {
        mockRequest.mockReset()
    })

    it('reads the server model list', async () => {
        respondWith([{ id: 'llama-4' }])

        const { checkConnection } = openAICompatibleProvider
        if (isNil(checkConnection)) {
            throw new Error('the OpenAI-compatible provider should check its connection')
        }
        await checkConnection({ apiKey: 'Bearer sk-test' }, config())

        expect(mockRequest.mock.calls[0][0].url).toBe('https://llm.example.com/v1/models')
    })

    it('passes the raw failure on so the outcome can be classified', async () => {
        mockRequest.mockRejectedValue(failure(502))

        const { checkConnection } = openAICompatibleProvider
        if (isNil(checkConnection)) {
            throw new Error('the OpenAI-compatible provider should check its connection')
        }
        await expect(checkConnection({ apiKey: 'k' }, config())).rejects.toThrow('Request failed with status code 502')
    })
})

describe('openAICompatibleProvider.testModel', () => {
    beforeEach(() => {
        mockRequest.mockReset()
    })

    function testModel(configOverrides: Partial<OpenAICompatibleProviderConfig> = {}): Promise<AIProviderTestModelResult> {
        const { testModel } = openAICompatibleProvider
        if (isNil(testModel)) {
            throw new Error('the OpenAI-compatible provider should test a model')
        }
        return testModel({
            authConfig: { apiKey: 'Bearer sk-test' },
            config: config(configOverrides),
            modelId: 'llama-4',
        })
    }

    it('sends a short chat completion when the key uses chat completions', async () => {
        mockRequest.mockResolvedValue({ data: { choices: [{ message: { content: 'OK' } }] } })

        const result = await testModel()

        const request = mockRequest.mock.calls[0][0]
        expect(request.url).toBe('https://llm.example.com/v1/chat/completions')
        expect(request.data).toMatchObject({ model: 'llama-4', max_tokens: 16 })
        expect(request.data.max_output_tokens).toBeUndefined()
        expect(result).toMatchObject({ ok: true, reply: 'OK' })
        expect(result.latencyMs).toBeGreaterThanOrEqual(0)
    })

    it('sends a short response when the key uses the responses API', async () => {
        mockRequest.mockResolvedValue({ data: { output_text: 'OK' } })

        const result = await testModel({ apiStyle: 'responses' })

        const request = mockRequest.mock.calls[0][0]
        expect(request.url).toBe('https://llm.example.com/v1/responses')
        expect(request.data).toMatchObject({ model: 'llama-4', max_output_tokens: 16, store: false })
        expect(request.data.max_tokens).toBeUndefined()
        expect(result).toMatchObject({ ok: true, reply: 'OK' })
    })

    it('returns the status and the server message instead of throwing', async () => {
        mockRequest.mockRejectedValue(failure(502, { error: { message: 'Upstream is logged out' } }))

        await expect(testModel()).resolves.toMatchObject({
            ok: false,
            statusCode: 502,
            message: 'Upstream is logged out',
        })
    })
})

describe('litellmProvider.suggestModels', () => {
    beforeEach(() => {
        mockRequest.mockReset()
    })

    it.each([
        { apiKey: 'sk-test', apiKeyHeader: 'Authorization', expected: { authorization: 'Bearer sk-test' } },
        { apiKey: 'Bearer sk-test', apiKeyHeader: 'Authorization', expected: { authorization: 'Bearer sk-test' } },
        { apiKey: 'sk-test', apiKeyHeader: '', expected: { authorization: 'Bearer sk-test' } },
        { apiKey: 'sk-test', apiKeyHeader: 'x-litellm-api-key', expected: { 'x-litellm-api-key': 'sk-test' } },
    ])('sends the key the way generation does for header "$apiKeyHeader" and key "$apiKey"', async ({ apiKey, apiKeyHeader, expected }) => {
        respondWith([{ id: 'prod-smart' }])
        const { suggestModels } = litellmProvider
        if (isNil(suggestModels)) {
            throw new Error('the LiteLLM provider should suggest models')
        }

        await expect(suggestModels({ apiKey }, config({ apiKeyHeader }))).resolves.toEqual([{ id: 'prod-smart' }])

        const headers: Record<string, string> = mockRequest.mock.calls[0][0].headers
        expect(Object.fromEntries(Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]))).toEqual(expected)
    })

    it('tests a model over chat completions even when an API style is set', async () => {
        mockRequest.mockResolvedValue({ data: { choices: [{ message: { content: 'OK' } }] } })

        const { testModel } = litellmProvider
        if (isNil(testModel)) {
            throw new Error('the LiteLLM provider should test a model')
        }
        await testModel({ authConfig: { apiKey: 'sk-test' }, config: config({ apiStyle: 'responses' }), modelId: 'prod-smart' })

        const request = mockRequest.mock.calls[0][0]
        expect(request.url).toBe('https://llm.example.com/v1/chat/completions')
        expect(Object.fromEntries(Object.entries(request.headers).map(([name, value]) => [name.toLowerCase(), value]))).toMatchObject({ authorization: 'Bearer sk-test' })
    })
})
