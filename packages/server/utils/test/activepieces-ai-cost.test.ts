import { ActivepiecesAiBilling, ActivepiecesAiConsumerSource, ActivepiecesAiCostEvent, aiChargeFor, AiChargeBasis, AIProviderName, aiProviderCredentials } from '@activepieces/core-utils'
import { EmbeddingModelV4, LanguageModelV4 } from '@ai-sdk/provider'
import { EmbeddingModel, LanguageModel } from 'ai'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { activepiecesAiCost, UnbilledCallReason } from '../src/activepieces-ai-cost'
import { Generation } from '../src/openrouter-generation'

const generationLookup = vi.hoisted(() => ({
    answer: async (): Promise<Generation | undefined> => undefined,
}))

vi.mock('../src/openrouter-generation', () => ({
    lookupGeneration: () => generationLookup.answer(),
}))

const BILLING: ActivepiecesAiBilling = {
    source: ActivepiecesAiConsumerSource.AI_STEP_IN_FLOW,
    platformId: 'platform-1',
    projectId: 'project-1',
    flowRun: { flowId: 'flow-1', flowRunId: 'run-1' },
}

const MANAGED_KEY = 'sk-or-managed'

const reported: ActivepiecesAiCostEvent[] = []

function modelReturning(result: Record<string, unknown>): LanguageModelV4 {
    return {
        specificationVersion: 'v4',
        provider: 'test',
        modelId: 'test-model',
        supportedUrls: {},
        doGenerate: async () => result as unknown as Awaited<ReturnType<LanguageModelV4['doGenerate']>>,
        doStream: async () => ({ stream: new ReadableStream() }),
    }
}

function embeddingModelReturning(result: Record<string, unknown>): EmbeddingModelV4 {
    return {
        specificationVersion: 'v4',
        provider: 'test',
        modelId: 'test-embedding',
        maxEmbeddingsPerCall: undefined,
        supportsParallelCalls: true,
        doEmbed: async () => result as unknown as Awaited<ReturnType<EmbeddingModelV4['doEmbed']>>,
    }
}

async function generateWith(model: ReturnType<typeof activepiecesAiCost.billedLanguageModel>): Promise<void> {
    if (typeof model === 'string') {
        throw new Error('expected a model object')
    }
    await model.doGenerate({ prompt: [] })
}

async function embedWith(model: EmbeddingModel): Promise<void> {
    if (typeof model === 'string') {
        throw new Error('expected a model object')
    }
    await model.doEmbed({ values: ['hello'] })
}

function streamingModel({ provider, apiKey, chunks = [{ type: 'response-metadata', id: 'gen-stream' }] }: {
    provider: AIProviderName
    apiKey?: string
    chunks?: Record<string, unknown>[]
}): LanguageModel {
    const raw: LanguageModelV4 = {
        specificationVersion: 'v4',
        provider: 'test',
        modelId: 'test-model',
        supportedUrls: {},
        doGenerate: async () => ({}) as unknown as Awaited<ReturnType<LanguageModelV4['doGenerate']>>,
        doStream: async () => ({ stream: sourceOf(chunks) }),
    }
    return activepiecesAiCost.billedLanguageModel({
        model: raw,
        provider,
        modelId: 'anthropic/claude-sonnet-5',
        billing: BILLING,
        charge: chargeFor({ provider, apiKey }),
    })
}

function chargeFor({ provider, apiKey, turnAlreadyCharged }: { provider: AIProviderName, apiKey?: string, turnAlreadyCharged?: boolean }) {
    return aiChargeFor({ credentials: aiProviderCredentials({ provider, auth: { apiKey }, config: {} }), turnAlreadyCharged })
}

function sourceOf(chunks: Record<string, unknown>[]): ReadableStream {
    const source = new TransformStream()
    providerSide = source.writable.getWriter()
    pendingChunks = chunks
    return source.readable
}

async function streamThen(model: LanguageModel, act: (handles: { reader: ReadableStreamDefaultReader, writer: WritableStreamDefaultWriter }) => Promise<unknown>): Promise<void> {
    if (typeof model === 'string') {
        throw new Error('expected a model object')
    }
    const { stream } = await model.doStream({ prompt: [] })
    const reader = stream.getReader()
    const writer = providerSide
    for (const chunk of pendingChunks) {
        const delivered = reader.read()
        await writer.write(chunk)
        await delivered
    }
    await act({ reader, writer })
}

function settled(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 20))
}

let providerSide: WritableStreamDefaultWriter
let pendingChunks: Record<string, unknown>[] = []

beforeEach(() => {
    reported.length = 0
    generationLookup.answer = async () => undefined
    activepiecesAiCost.setReporter((event) => reported.push(event))
})

afterEach(() => {
    activepiecesAiCost.setReporter(() => undefined)
})

describe('what a model call reports back for billing', () => {
    it('bills a managed call on the dollar cost OpenRouter reports', async () => {
        const model = activepiecesAiCost.billedLanguageModel({
            model: modelReturning({
                content: [],
                finishReason: 'stop',
                usage: { inputTokens: { total: 100 }, outputTokens: { total: 20 } },
                response: { id: 'gen-abc' },
                providerMetadata: { openrouter: { usage: { cost: 0.0042 } } },
            }),
            provider: AIProviderName.ACTIVEPIECES,
            modelId: 'anthropic/claude-sonnet-5',
            billing: BILLING,
            charge: chargeFor({ provider: AIProviderName.ACTIVEPIECES }),
        })

        await generateWith(model)

        expect(reported).toHaveLength(1)
        expect(reported[0].call).toEqual({
            charge: AiChargeBasis.PROVIDER_REPORTED_COST,
            generationId: 'gen-abc',
            costUsd: 0.0042,
            inputTokens: 100,
            outputTokens: 20,
            observedCostUsd: 0.0042,
        })
    })

    it.each(['generate', 'stream'] as const)('bills the tokens of a forced tool call that failed after its retry (%s)', async (path) => {
        const usage = { inputTokens: { total: 9, noCache: 9, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 4, text: 4, reasoning: undefined } }
        const failure = Object.assign(new Error('The model answered in text twice instead of calling the extractData tool'), { name: 'ForcedToolNotCalledError', usage })
        const model = activepiecesAiCost.billedLanguageModel({
            model: {
                ...modelReturning({}),
                doGenerate: async () => Promise.reject(failure),
                doStream: async () => Promise.reject(failure),
            },
            provider: AIProviderName.META,
            modelId: 'muse-spark-1.3',
            billing: BILLING,
            charge: chargeFor({ provider: AIProviderName.META }),
        })
        if (typeof model === 'string') {
            throw new Error('expected a model object')
        }

        const outcome = await (path === 'generate' ? model.doGenerate({ prompt: [] }) : model.doStream({ prompt: [] })).then(() => 'completed', (error: Error) => error.name)

        expect(outcome).toBe('ForcedToolNotCalledError')
        expect(reported).toHaveLength(1)
        expect(reported[0].call).toMatchObject({ inputTokens: 9, outputTokens: 4 })
    })

    it.each([
        { label: 'a number', cost: 0.0031, expected: 0.0031 },
        { label: 'a numeric string', cost: '0.0031', expected: 0.0031 },
        { label: 'null', cost: null, expected: undefined },
        { label: 'an empty string', cost: '', expected: undefined },
    ])('records the cost a Vercel AI Gateway key reports as $label', async ({ cost, expected }) => {
        const model = activepiecesAiCost.billedLanguageModel({
            model: modelReturning({
                content: [],
                finishReason: 'stop',
                usage: { inputTokens: { total: 7 }, outputTokens: { total: 3 } },
                response: { id: 'gen_01' },
                providerMetadata: { gateway: { cost, generationId: 'gen_01' } },
            }),
            provider: AIProviderName.VERCEL_GATEWAY,
            modelId: 'anthropic/claude-haiku-4.5',
            billing: BILLING,
            charge: chargeFor({ provider: AIProviderName.VERCEL_GATEWAY }),
        })

        await generateWith(model)

        expect(reported).toHaveLength(1)
        expect(reported[0].call).toMatchObject({ charge: AiChargeBasis.FIXED_CREDITS, observedCostUsd: expected })
    })

    it('bills a call on the customer own key at one fixed credit, whatever it cost us', async () => {
        const model = activepiecesAiCost.billedLanguageModel({
            model: modelReturning({
                content: [],
                finishReason: 'stop',
                usage: { inputTokens: { total: 7 }, outputTokens: { total: 3 } },
                response: { id: 'resp-1' },
            }),
            provider: AIProviderName.OPENAI,
            modelId: 'gpt-5',
            billing: BILLING,
            charge: chargeFor({ provider: AIProviderName.OPENAI }),
        })

        await generateWith(model)

        expect(reported).toHaveLength(1)
        expect(reported[0].call).toEqual({
            charge: AiChargeBasis.FIXED_CREDITS,
            credits: 1,
            generationId: 'resp-1',
            inputTokens: 7,
            outputTokens: 3,
        })
    })

    it('counts a managed call whose cost never arrived, instead of quietly billing nothing', async () => {
        activepiecesAiCost.drainUnbilledCalls()
        const model = activepiecesAiCost.billedLanguageModel({
            model: modelReturning({ content: [{ type: 'text', text: 'hello' }], finishReason: 'stop', usage: {}, response: { id: 'gen-xyz' } }),
            provider: AIProviderName.ACTIVEPIECES,
            modelId: 'anthropic/claude-sonnet-5',
            billing: BILLING,
            charge: chargeFor({ provider: AIProviderName.ACTIVEPIECES }),
        })

        await generateWith(model)

        expect(reported.map((event) => event.call.charge)).toEqual([AiChargeBasis.USAGE_ONLY])
        expect(activepiecesAiCost.drainUnbilledCalls()).toHaveLength(1)
    })

    it('keeps the tokens of a managed call whose cost never arrived, so usage can still estimate it', async () => {
        activepiecesAiCost.drainUnbilledCalls()
        const model = activepiecesAiCost.billedLanguageModel({
            model: modelReturning({ content: [], finishReason: 'stop', usage: { inputTokens: { total: 50 }, outputTokens: { total: 9 } }, response: { id: 'gen-tokens' } }),
            provider: AIProviderName.ACTIVEPIECES,
            modelId: 'anthropic/claude-sonnet-5',
            billing: BILLING,
            charge: chargeFor({ provider: AIProviderName.ACTIVEPIECES }),
        })

        await generateWith(model)

        expect(reported[0].call).toMatchObject({ charge: AiChargeBasis.USAGE_ONLY, inputTokens: 50, outputTokens: 9 })
        activepiecesAiCost.drainUnbilledCalls()
    })

    it.each(['stop', 'content-filter', 'other'])('does not count an empty %s completion as unbilled, since OpenRouter charges nothing for it', async (finishReason) => {
        activepiecesAiCost.drainUnbilledCalls()
        const model = activepiecesAiCost.billedLanguageModel({
            model: modelReturning({ content: [{ type: 'text', text: '' }], finishReason, usage: {}, response: { id: 'gen-empty' } }),
            provider: AIProviderName.ACTIVEPIECES,
            modelId: 'google/gemini-3.7-flash',
            billing: BILLING,
            charge: chargeFor({ provider: AIProviderName.ACTIVEPIECES, apiKey: MANAGED_KEY }),
        })

        await generateWith(model)
        await settled()

        expect(reported.map((event) => event.call.charge)).toEqual([AiChargeBasis.USAGE_ONLY])
        expect(activepiecesAiCost.drainUnbilledCalls()).toEqual([])
    })

    it('bills an empty completion on the cost OpenRouter recorded, since it only waives blank or error finishes', async () => {
        generationLookup.answer = async () => ({ costUsd: 0.0002, inputTokens: 40, outputTokens: 0 })
        const model = activepiecesAiCost.billedLanguageModel({
            model: modelReturning({ content: [], finishReason: 'stop', usage: {}, response: { id: 'gen-empty-billed' } }),
            provider: AIProviderName.ACTIVEPIECES,
            modelId: 'google/gemini-3.7-flash',
            billing: BILLING,
            charge: chargeFor({ provider: AIProviderName.ACTIVEPIECES, apiKey: MANAGED_KEY }),
        })

        await generateWith(model)
        await settled()

        expect(reported[0].call).toMatchObject({ charge: AiChargeBasis.PROVIDER_REPORTED_COST, generationId: 'gen-empty-billed', costUsd: 0.0002 })
    })

    it('keeps the token counts the response gave when the looked-up cost comes without them', async () => {
        generationLookup.answer = async () => ({ costUsd: 0.0004 })
        const model = activepiecesAiCost.billedLanguageModel({
            model: modelReturning({ content: [{ type: 'text', text: 'hi' }], finishReason: 'stop', usage: { inputTokens: { total: 30 }, outputTokens: { total: 4 } }, response: { id: 'gen-counts' } }),
            provider: AIProviderName.ACTIVEPIECES,
            modelId: 'google/gemini-3.7-flash',
            billing: BILLING,
            charge: chargeFor({ provider: AIProviderName.ACTIVEPIECES, apiKey: MANAGED_KEY }),
        })

        await generateWith(model)
        await settled()

        expect(reported[0].call).toMatchObject({ charge: AiChargeBasis.PROVIDER_REPORTED_COST, costUsd: 0.0004, inputTokens: 30, outputTokens: 4 })
    })

    it('still counts a call with no visible content that used output tokens, since reasoning is billed', async () => {
        activepiecesAiCost.drainUnbilledCalls()
        const model = activepiecesAiCost.billedLanguageModel({
            model: modelReturning({ content: [], finishReason: 'stop', usage: { inputTokens: { total: 40 }, outputTokens: { total: 12, reasoning: 12 } }, response: { id: 'gen-reasoning' } }),
            provider: AIProviderName.ACTIVEPIECES,
            modelId: 'google/gemini-3.7-flash',
            billing: BILLING,
            charge: chargeFor({ provider: AIProviderName.ACTIVEPIECES }),
        })

        await generateWith(model)

        expect(activepiecesAiCost.drainUnbilledCalls()).toHaveLength(1)
    })

    it('still counts a tool call that reported no cost, since that output is money lost', async () => {
        activepiecesAiCost.drainUnbilledCalls()
        const model = activepiecesAiCost.billedLanguageModel({
            model: modelReturning({ content: [{ type: 'tool-call', toolCallId: 'c1', toolName: 'search', input: '{}' }], finishReason: 'tool-calls', usage: {}, response: { id: 'gen-tool' } }),
            provider: AIProviderName.ACTIVEPIECES,
            modelId: 'google/gemini-3.7-flash',
            billing: BILLING,
            charge: chargeFor({ provider: AIProviderName.ACTIVEPIECES }),
        })

        await generateWith(model)

        expect(activepiecesAiCost.drainUnbilledCalls()).toHaveLength(1)
    })

    it('keeps tokens and reported cost on a fixed-credit report, without changing its credit', () => {
        activepiecesAiCost.reportFixedCredits({ billing: BILLING, provider: AIProviderName.OPENAI, modelId: 'gpt-5', inputTokens: 12, outputTokens: 3, observedCostUsd: 0.0004 })

        expect(reported[0].call).toMatchObject({ charge: AiChargeBasis.FIXED_CREDITS, credits: 1, inputTokens: 12, outputTokens: 3, observedCostUsd: 0.0004 })
    })

    it('says which project and model lost the charge, so the page names something to chase', async () => {
        activepiecesAiCost.drainUnbilledCalls()
        const model = activepiecesAiCost.billedLanguageModel({
            model: modelReturning({ content: [{ type: 'text', text: 'hello' }], finishReason: 'stop', usage: {}, response: { id: 'gen-xyz' } }),
            provider: AIProviderName.ACTIVEPIECES,
            modelId: 'anthropic/claude-sonnet-5',
            billing: BILLING,
            charge: chargeFor({ provider: AIProviderName.ACTIVEPIECES }),
        })

        await generateWith(model)

        expect(activepiecesAiCost.drainUnbilledCalls()).toEqual([{
            reason: UnbilledCallReason.PROVIDER_REPORTED_NO_COST,
            provider: AIProviderName.ACTIVEPIECES,
            modelId: 'anthropic/claude-sonnet-5',
            source: ActivepiecesAiConsumerSource.AI_STEP_IN_FLOW,
            platformId: 'platform-1',
            projectId: 'project-1',
            flowRunId: 'run-1',
            generationId: 'gen-xyz',
        }])
    })

    it('leaves a model alone when nothing is being billed for it', async () => {
        const raw = modelReturning({ content: [], finishReason: 'stop', usage: {} })
        const model = activepiecesAiCost.billedLanguageModel({
            model: raw,
            provider: AIProviderName.ACTIVEPIECES,
            modelId: 'anthropic/claude-sonnet-5',
            billing: undefined,
            charge: chargeFor({ provider: AIProviderName.ACTIVEPIECES }),
        })

        expect(model).toBe(raw)
        await generateWith(model)
        expect(reported).toHaveLength(0)
    })

    it('reports a customer own-key call as usage only when its credit is charged once for the whole turn, so analytics still sees it', async () => {
        const model = activepiecesAiCost.billedLanguageModel({
            model: modelReturning({
                content: [],
                finishReason: 'stop',
                usage: { inputTokens: { total: 50, cacheRead: 30, cacheWrite: 5 }, outputTokens: { total: 9, reasoning: 4 } },
                response: { id: 'resp-2' },
            }),
            provider: AIProviderName.OPENAI,
            providerConfigId: 'key-1',
            modelId: 'gpt-5',
            billing: BILLING,
            charge: chargeFor({ provider: AIProviderName.OPENAI, turnAlreadyCharged: true }),
        })

        await generateWith(model)

        expect(reported).toHaveLength(1)
        expect(reported[0].providerConfigId).toBe('key-1')
        expect(reported[0].call).toEqual({
            charge: AiChargeBasis.USAGE_ONLY,
            generationId: 'resp-2',
            inputTokens: 50,
            outputTokens: 9,
            cacheReadTokens: 30,
            cacheWriteTokens: 5,
            reasoningTokens: 4,
        })
    })

    it('keeps the cost a customer own OpenRouter key reports, so analytics shows what the provider charged', async () => {
        const model = activepiecesAiCost.billedLanguageModel({
            model: modelReturning({
                content: [],
                finishReason: 'stop',
                usage: { inputTokens: { total: 10 }, outputTokens: { total: 2 } },
                response: { id: 'resp-3' },
                providerMetadata: { openrouter: { usage: { cost: 0.0009 } } },
            }),
            provider: AIProviderName.OPENROUTER,
            modelId: 'openai/gpt-5',
            billing: BILLING,
            charge: chargeFor({ provider: AIProviderName.OPENROUTER }),
        })

        await generateWith(model)

        expect(reported[0].call).toEqual({
            charge: AiChargeBasis.FIXED_CREDITS,
            credits: 1,
            generationId: 'resp-3',
            inputTokens: 10,
            outputTokens: 2,
            observedCostUsd: 0.0009,
        })
    })

    it('keeps the cost a LiteLLM gateway puts in its response header, only for custom and litellm providers', async () => {
        const response = { id: 'resp-litellm', headers: { 'x-litellm-response-cost': '0.0031' } }
        const custom = activepiecesAiCost.billedLanguageModel({
            model: modelReturning({ content: [], finishReason: 'stop', usage: { inputTokens: { total: 7 }, outputTokens: { total: 1 } }, response }),
            provider: AIProviderName.CUSTOM,
            modelId: 'gpt-5',
            billing: BILLING,
            charge: chargeFor({ provider: AIProviderName.CUSTOM }),
        })
        const openAi = activepiecesAiCost.billedLanguageModel({
            model: modelReturning({ content: [], finishReason: 'stop', usage: {}, response }),
            provider: AIProviderName.OPENAI,
            modelId: 'gpt-5',
            billing: BILLING,
            charge: chargeFor({ provider: AIProviderName.OPENAI }),
        })

        const litellm = activepiecesAiCost.billedLanguageModel({
            model: modelReturning({ content: [], finishReason: 'stop', usage: {}, response }),
            provider: AIProviderName.LITELLM,
            modelId: 'prod-smart',
            billing: BILLING,
            charge: chargeFor({ provider: AIProviderName.LITELLM }),
        })

        await generateWith(custom)
        await generateWith(openAi)
        await generateWith(litellm)

        expect(reported.map((event) => event.call.observedCostUsd)).toEqual([0.0031, undefined, 0.0031])
    })

    it('still bills a managed call on cost when the turn carries the own-key credit, since we pay per call either way', async () => {
        const model = activepiecesAiCost.billedLanguageModel({
            model: modelReturning({
                content: [],
                finishReason: 'stop',
                usage: {},
                response: { id: 'gen-def' },
                providerMetadata: { openrouter: { usage: { cost: 0.001 } } },
            }),
            provider: AIProviderName.ACTIVEPIECES,
            modelId: 'anthropic/claude-sonnet-5',
            billing: BILLING,
            charge: chargeFor({ provider: AIProviderName.ACTIVEPIECES, turnAlreadyCharged: true }),
        })

        await generateWith(model)

        expect(reported).toHaveLength(1)
        expect(reported[0].call).toEqual({ charge: AiChargeBasis.PROVIDER_REPORTED_COST, generationId: 'gen-def', costUsd: 0.001, observedCostUsd: 0.001 })
    })

    it('bills an image model call that cannot be wrapped at the same fixed credit', () => {
        activepiecesAiCost.reportFixedCredits({ billing: BILLING, provider: AIProviderName.OPENAI, modelId: 'dall-e-3' })

        expect(reported).toHaveLength(1)
        expect(reported[0].call).toEqual({ charge: AiChargeBasis.FIXED_CREDITS, credits: 1 })
    })
})

describe('an embedding call on the managed provider', () => {
    it('reports what the call cost, so knowledge base search is not served for free', async () => {
        const model = activepiecesAiCost.billedEmbeddingModel({
            model: embeddingModelReturning({
                embeddings: [[0.1]],
                usage: { tokens: 8 },
                providerMetadata: { openrouter: { usage: { cost: 0.000012 } } },
                response: { body: { id: 'embed-1' } },
                warnings: [],
            }),
            provider: AIProviderName.ACTIVEPIECES,
            modelId: 'openai/text-embedding-3-small',
            billing: BILLING,
        })

        await embedWith(model)

        expect(reported).toHaveLength(1)
        expect(reported[0].call).toEqual({
            charge: AiChargeBasis.PROVIDER_REPORTED_COST,
            generationId: 'embed-1',
            costUsd: 0.000012,
            inputTokens: 8,
            observedCostUsd: 0.000012,
        })
    })

    it('records a customer own-key embedding as usage only, never as a charge', async () => {
        const model = activepiecesAiCost.billedEmbeddingModel({
            model: embeddingModelReturning({
                embeddings: [[0.1]],
                usage: { tokens: 8 },
                response: { body: { id: 'embed-2' } },
                warnings: [],
            }),
            provider: AIProviderName.OPENAI,
            modelId: 'text-embedding-3-small',
            billing: BILLING,
        })

        await embedWith(model)

        expect(reported).toHaveLength(1)
        expect(reported[0].call).toEqual({ charge: AiChargeBasis.USAGE_ONLY, generationId: 'embed-2', inputTokens: 8 })
    })

    it('bills on the cost even when the response carried no id, because OpenRouter marks it optional', async () => {
        const model = activepiecesAiCost.billedEmbeddingModel({
            model: embeddingModelReturning({
                embeddings: [[0.1]],
                usage: { tokens: 8 },
                providerMetadata: { openrouter: { usage: { cost: 0.0004 } } },
                response: { body: { object: 'list' } },
                warnings: [],
            }),
            provider: AIProviderName.ACTIVEPIECES,
            modelId: 'openai/text-embedding-3-small',
            billing: BILLING,
        })

        await embedWith(model)

        expect(reported).toHaveLength(1)
        expect(reported[0].call).toEqual({
            charge: AiChargeBasis.PROVIDER_REPORTED_COST,
            generationId: undefined,
            costUsd: 0.0004,
            inputTokens: 8,
            observedCostUsd: 0.0004,
        })
    })

    it('counts the call as unbilled when the provider did not say what it cost', async () => {
        activepiecesAiCost.drainUnbilledCalls()
        const model = activepiecesAiCost.billedEmbeddingModel({
            model: embeddingModelReturning({
                embeddings: [[0.1]],
                usage: { tokens: 8 },
                response: { body: { id: 'embed-3' } },
                warnings: [],
            }),
            provider: AIProviderName.ACTIVEPIECES,
            modelId: 'openai/text-embedding-3-small',
            billing: BILLING,
        })

        await embedWith(model)

        expect(reported.map((event) => event.call.charge)).toEqual([AiChargeBasis.USAGE_ONLY])
        expect(activepiecesAiCost.drainUnbilledCalls()).toHaveLength(1)
    })

    it('hands the embeddings back untouched, so billing cannot change what search sees', async () => {
        const model = activepiecesAiCost.billedEmbeddingModel({
            model: embeddingModelReturning({
                embeddings: [[0.25, 0.5]],
                usage: { tokens: 4 },
                providerMetadata: { openrouter: { usage: { cost: 0.1 } } },
                response: { body: { id: 'embed-4' } },
                warnings: [],
            }),
            provider: AIProviderName.ACTIVEPIECES,
            modelId: 'openai/text-embedding-3-small',
            billing: BILLING,
        })

        if (typeof model === 'string') {
            throw new Error('expected a model object')
        }
        const { embeddings } = await model.doEmbed({ values: ['hello'] })

        expect(embeddings).toEqual([[0.25, 0.5]])
    })
})

describe('a stream that never reaches its finish chunk', () => {
    it('bills a managed call on the cost the provider reports when the client walks away mid-stream', async () => {
        generationLookup.answer = async () => ({ costUsd: 0.0031, inputTokens: 40, outputTokens: 9 })
        const model = streamingModel({ provider: AIProviderName.ACTIVEPIECES, apiKey: MANAGED_KEY })

        await streamThen(model, ({ reader }) => reader.cancel(new Error('client went away')))
        await settled()

        expect(reported).toHaveLength(1)
        expect(reported[0].call).toEqual({
            charge: AiChargeBasis.PROVIDER_REPORTED_COST,
            generationId: 'gen-stream',
            costUsd: 0.0031,
            inputTokens: 40,
            outputTokens: 9,
            observedCostUsd: 0.0031,
        })
    })

    it('bills a managed call the same way when the provider errors part-way through', async () => {
        generationLookup.answer = async () => ({ costUsd: 0.0007 })
        const model = streamingModel({ provider: AIProviderName.ACTIVEPIECES, apiKey: MANAGED_KEY })

        await streamThen(model, ({ writer }) => writer.abort(new Error('provider blew up')).catch(() => undefined))
        await settled()

        expect(reported).toHaveLength(1)
        expect(reported[0].call).toEqual({ charge: AiChargeBasis.PROVIDER_REPORTED_COST, generationId: 'gen-stream', costUsd: 0.0007, observedCostUsd: 0.0007 })
    })

    it('counts the call as unbilled when the provider cannot tell us what it cost, so the alarm fires', async () => {
        activepiecesAiCost.drainUnbilledCalls()
        const model = streamingModel({
            provider: AIProviderName.ACTIVEPIECES,
            apiKey: MANAGED_KEY,
            chunks: [{ type: 'response-metadata', id: 'gen-stream' }, { type: 'text-delta', id: 't1', delta: 'hello' }],
        })

        await streamThen(model, ({ reader }) => reader.cancel(new Error('client went away')))
        await settled()

        expect(reported.map((event) => event.call.charge)).toEqual([AiChargeBasis.USAGE_ONLY])
        expect(activepiecesAiCost.drainUnbilledCalls()).toHaveLength(1)
    })

    it.each([
        { type: 'source', sourceType: 'url', id: 's1', url: 'https://example.com' },
        { type: 'tool-result', toolCallId: 'c1', toolName: 'search', result: {} },
    ])('counts a finished stream whose only output is a $type part as unbilled, the same as a generate call', async (part) => {
        activepiecesAiCost.drainUnbilledCalls()
        const model = streamingModel({
            provider: AIProviderName.ACTIVEPIECES,
            apiKey: MANAGED_KEY,
            chunks: [
                { type: 'response-metadata', id: 'gen-part' },
                part,
                { type: 'finish', finishReason: 'stop', usage: {} },
            ],
        })

        await streamThen(model, async ({ reader, writer }) => {
            await writer.close()
            for (;;) {
                const { done } = await reader.read()
                if (done) {
                    return
                }
            }
        })
        await settled()

        expect(activepiecesAiCost.drainUnbilledCalls()).toHaveLength(1)
    })

    it('still counts a stream cut off before any output as unbilled, since its usage is unknown', async () => {
        activepiecesAiCost.drainUnbilledCalls()
        const model = streamingModel({ provider: AIProviderName.ACTIVEPIECES, apiKey: MANAGED_KEY })

        await streamThen(model, ({ reader }) => reader.cancel(new Error('client went away')))
        await settled()

        expect(activepiecesAiCost.drainUnbilledCalls()).toHaveLength(1)
    })

    it('counts the call as unbilled when the stream died before naming a generation to ask about', async () => {
        activepiecesAiCost.drainUnbilledCalls()
        generationLookup.answer = async () => ({ costUsd: 0.5 })
        const model = streamingModel({ provider: AIProviderName.ACTIVEPIECES, apiKey: MANAGED_KEY, chunks: [] })

        await streamThen(model, ({ reader }) => reader.cancel(new Error('client went away')))
        await settled()

        expect(reported.map((event) => event.call.charge)).toEqual([AiChargeBasis.USAGE_ONLY])
        expect(activepiecesAiCost.drainUnbilledCalls()).toHaveLength(1)
    })

    it('counts the call as unbilled when there is no managed key to ask with', async () => {
        activepiecesAiCost.drainUnbilledCalls()
        generationLookup.answer = async () => ({ costUsd: 0.5 })
        const model = streamingModel({ provider: AIProviderName.ACTIVEPIECES })

        await streamThen(model, ({ reader }) => reader.cancel(new Error('client went away')))
        await settled()

        expect(reported.map((event) => event.call.charge)).toEqual([AiChargeBasis.USAGE_ONLY])
        expect(activepiecesAiCost.drainUnbilledCalls()).toHaveLength(1)
    })

    it('does not count a finished stream with no output as unbilled when the provider has no record of it', async () => {
        activepiecesAiCost.drainUnbilledCalls()
        const model = streamingModel({
            provider: AIProviderName.ACTIVEPIECES,
            apiKey: MANAGED_KEY,
            chunks: [
                { type: 'response-metadata', id: 'gen-empty-stream' },
                { type: 'text-delta', id: 't1', delta: '' },
                { type: 'finish', finishReason: 'content-filter', usage: { inputTokens: { total: 40 } } },
            ],
        })

        await streamThen(model, async ({ reader, writer }) => {
            await writer.close()
            for (;;) {
                const { done } = await reader.read()
                if (done) {
                    return
                }
            }
        })
        await settled()

        expect(reported.map((event) => event.call.charge)).toEqual([AiChargeBasis.USAGE_ONLY])
        expect(activepiecesAiCost.drainUnbilledCalls()).toEqual([])
    })

    it('still charges a customer own-key stream its fixed credit, the call was made either way', async () => {
        const model = streamingModel({ provider: AIProviderName.OPENAI })

        await streamThen(model, ({ reader }) => reader.cancel(new Error('client went away')))
        await settled()

        expect(reported).toHaveLength(1)
        expect(reported[0].call).toEqual({ charge: AiChargeBasis.FIXED_CREDITS, credits: 1, generationId: 'gen-stream' })
    })

    it('keeps the cache and reasoning tokens of a finished stream whose cost had to be looked up', async () => {
        generationLookup.answer = async () => ({ costUsd: 0.004, inputTokens: 50, outputTokens: 9 })
        const model = streamingModel({
            provider: AIProviderName.ACTIVEPIECES,
            apiKey: MANAGED_KEY,
            chunks: [
                { type: 'response-metadata', id: 'gen-stream' },
                { type: 'finish', finishReason: 'stop', usage: { inputTokens: { total: 50, cacheRead: 30, cacheWrite: 5 }, outputTokens: { total: 9, reasoning: 4 } } },
            ],
        })

        await streamThen(model, async ({ reader, writer }) => {
            await writer.close()
            for (;;) {
                const { done } = await reader.read()
                if (done) {
                    return
                }
            }
        })
        await settled()

        expect(reported).toHaveLength(1)
        expect(reported[0].call).toEqual({
            charge: AiChargeBasis.PROVIDER_REPORTED_COST,
            generationId: 'gen-stream',
            costUsd: 0.004,
            inputTokens: 50,
            outputTokens: 9,
            cacheReadTokens: 30,
            cacheWriteTokens: 5,
            reasoningTokens: 4,
            observedCostUsd: 0.004,
        })
    })

    it('bills a finished stream once, and does not ask the provider again as it closes', async () => {
        let asked = 0
        generationLookup.answer = async () => {
            asked += 1
            return { costUsd: 9.99 }
        }
        const model = streamingModel({
            provider: AIProviderName.ACTIVEPIECES,
            apiKey: MANAGED_KEY,
            chunks: [
                { type: 'response-metadata', id: 'gen-stream' },
                { type: 'finish', finishReason: 'stop', usage: { inputTokens: { total: 12 }, outputTokens: { total: 5 } }, providerMetadata: { openrouter: { usage: { cost: 0.002 } } } },
            ],
        })

        await streamThen(model, async ({ reader, writer }) => {
            await writer.close()
            for (;;) {
                const { done } = await reader.read()
                if (done) {
                    return
                }
            }
        })
        await settled()

        expect(asked).toBe(0)
        expect(reported).toHaveLength(1)
        expect(reported[0].call).toEqual({
            charge: AiChargeBasis.PROVIDER_REPORTED_COST,
            generationId: 'gen-stream',
            costUsd: 0.002,
            inputTokens: 12,
            outputTokens: 5,
            observedCostUsd: 0.002,
        })
    })
})
