import { AIProviderName, isObject } from '@activepieces/core-utils'
import { SharedV3ProviderOptions } from '@ai-sdk/provider'
import { createOpenRouter } from '@openrouter/ai-sdk-provider'
import { APICallError, LanguageModel, streamText, tool, toUIMessageStream } from 'ai'
import { convertArrayToReadableStream, MockLanguageModelV3 } from 'ai/test'
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { drainOf, NO_STEP_CONTENT, runAgentTurn, StepContentState, StreamDrain, trackStepContent, TurnModel } from '../../../../../../src/lib/execute/jobs/ee/agent/run-agent-turn'

describe('a platform tier chat turn', () => {
    it('answers on the next model when the main model fails before sending anything', async () => {
        const onStepModel = vi.fn()

        const turn = await runTurn({ models: [tierModel({ modelId: 'main', model: failingModel({ statusCode: 503 }) }), tierModel({ modelId: 'backup', model: answeringModel('from backup') })], onStepModel })

        expect(turn.streamError).toBeNull()
        expect(turn.answeredBy.modelId).toBe('backup')
        expect(onStepModel).toHaveBeenLastCalledWith(expect.objectContaining({ modelId: 'backup' }))
        expect(textOf(turn)).toBe('from backup')
    })

    it.each([
        ['statusCode, the shape the ai sdk uses', { statusCode: 503, responseBody: '{"error":"overloaded"}' }],
        ['status, the shape a client library uses', { status: 503, body: '{"error":"overloaded"}' }],
        ['no status, only a nested message', { error: { message: 'service unavailable, try another upstream' } }],
    ])('answers on the next model when the main model fails with a plain object carrying %s', async (_name, raw) => {
        const turn = await runTurn({ models: [tierModel({ modelId: 'main', model: failingModelWithoutAnError(raw) }), tierModel({ modelId: 'backup', model: answeringModel('from backup') })] })

        expect(turn.streamError).toBeNull()
        expect(turn.answeredBy.modelId).toBe('backup')
        expect(textOf(turn)).toBe('from backup')
    })

    it('says what the provider returned instead of [object Object] when the whole tier is down', async () => {
        const raw = { error: { message: 'service unavailable, try another upstream' } }

        const turn = await runTurn({ models: [tierModel({ modelId: 'main', model: failingModelWithoutAnError(raw) }), tierModel({ modelId: 'backup', model: failingModelWithoutAnError(raw) })] })

        expect(turn.allModelsFailed).toBe(true)
        expect(turn.streamError?.message).toContain('service unavailable')
        expect(turn.streamError?.message).not.toContain('[object Object]')
    })

    it('continues on the next model after the fast step already answered and ran a tool, without running it again', async () => {
        const search = vi.fn(async () => ({ content: [{ type: 'text', text: 'found' }] }))
        const backup = answeringModel('done')

        const turn = await runTurn({
            models: [tierModel({ modelId: 'main', model: failingModel({ statusCode: 503 }) }), tierModel({ modelId: 'backup', model: backup })],
            fastModel: tierModel({ modelId: 'fast', model: searchingModel() }),
            search,
        })

        expect(turn.streamError).toBeNull()
        expect(turn.answeredBy.modelId).toBe('backup')
        expect(search).toHaveBeenCalledTimes(1)
        expect(textOf(turn)).toBe('Looking.done')
        expect(JSON.stringify(backup.doStreamCalls[0].prompt)).toContain('found')
    })

    it('answers on the next model when the main model ends a step with no reply and no tool call', async () => {
        const main = silentModel()

        const turn = await runTurn({ models: [tierModel({ modelId: 'main', model: main }), tierModel({ modelId: 'backup', model: answeringModel('from backup') })] })

        expect(main.doStreamCalls).toHaveLength(1)
        expect(turn.answeredBy.modelId).toBe('backup')
        expect(turn.endedEmpty).toBe(false)
        expect(textOf(turn)).toBe('from backup')
    })

    it('treats a tool call that never arrived complete as no reply, and tells the next model it did not run', async () => {
        const search = vi.fn(async () => ({ content: [] }))
        const backup = answeringModel('done')

        const turn = await runTurn({ models: [tierModel({ modelId: 'main', model: lostToolCallModel() }), tierModel({ modelId: 'backup', model: backup })], search })

        expect(search).not.toHaveBeenCalled()
        expect(turn.answeredBy.modelId).toBe('backup')
        expect(JSON.stringify(backup.doStreamCalls[0].prompt)).toContain('ap_web_search was cut off')
    })

    it.each([
        ['streamed in several chunks', ['{"query": "unter', 'minated']],
        ['sent in one chunk', ['{"query": "unterminated']],
    ])('moves on when OpenRouter ends with stop while a tool call %s is still incomplete', async (_name, argumentChunks) => {
        const search = vi.fn(async () => ({ content: [] }))
        const backup = answeringModel('done')

        const turn = await runTurn({ models: [tierModel({ modelId: 'z-ai/glm-5.3', model: openRouterModel({ text: 'Doing it now.', argumentChunks }) }), tierModel({ modelId: 'backup', model: backup })], search })

        expect(search).not.toHaveBeenCalled()
        expect(turn.answeredBy.modelId).toBe('backup')
        expect(textOf(turn)).toContain('done')
    })

    it('runs a complete OpenRouter tool call that ends with stop, without falling back', async () => {
        const search = vi.fn(async () => ({ content: [{ type: 'text', text: 'found' }] }))
        const main = openRouterModel({ text: 'Looking.', argumentChunks: ['{"query": ', '"x"}'] })
        const backup = answeringModel('from backup')

        const turn = await runTurn({ models: [tierModel({ modelId: 'z-ai/glm-5.3', model: main }), tierModel({ modelId: 'backup', model: backup })], search })

        expect(search).toHaveBeenCalledTimes(1)
        expect(turn.answeredBy.modelId).toBe('z-ai/glm-5.3')
        expect(turn.endedEmpty).toBe(false)
    })

    it('ends the turn as empty instead of a normal reply when no model produces anything', async () => {
        const turn = await runTurn({ models: [tierModel({ modelId: 'main', model: silentModel() }), tierModel({ modelId: 'backup', model: silentModel() })] })

        expect(turn.streamError).toBeNull()
        expect(turn.endedEmpty).toBe(true)
    })

    it('counts the tokens of a step that finished before a later step failed', async () => {
        const turn = await runTurn({
            models: [tierModel({ modelId: 'main', model: failingModel({ statusCode: 503 }) }), tierModel({ modelId: 'backup', model: answeringModel('done') })],
            fastModel: tierModel({ modelId: 'fast', model: searchingModel() }),
            search: vi.fn(async () => ({ content: [{ type: 'text', text: 'found' }] })),
        })

        expect(turn.totalInputTokens).toBe(2)
        expect(turn.totalOutputTokens).toBe(2)
    })

    it('does not fall back once the failing step already sent text to the user', async () => {
        const backup = answeringModel('from backup')

        const turn = await runTurn({ models: [tierModel({ modelId: 'main', model: textThenFailingModel() }), tierModel({ modelId: 'backup', model: backup })] })

        expect(turn.streamError).not.toBeNull()
        expect(backup.doStreamCalls).toHaveLength(0)
    })

    it('tells tools which model runs each step, so a fast step\'s tool calls use the fast key', async () => {
        const onStepModel = vi.fn()

        await runTurn({
            models: [tierModel({ modelId: 'main', model: answeringModel('done') })],
            fastModel: tierModel({ modelId: 'fast', model: searchingModel() }),
            onStepModel,
        })

        expect(onStepModel.mock.calls.map(([turnModel]) => turnModel.modelId)).toEqual(['fast', 'main'])
    })

    it('does not retry a step that already sent text, even on the last model', async () => {
        const main = textThenFailingModel()

        const turn = await runTurn({ models: [tierModel({ modelId: 'main', model: main })] })

        expect(turn.streamError).not.toBeNull()
        expect(main.doStreamCalls).toHaveLength(1)
    })

    it('names the fast model as the one that answered when the turn ends on the fast step', async () => {
        const main = answeringModel('from main')

        const turn = await runTurn({
            models: [tierModel({ modelId: 'main', model: main })],
            fastModel: tierModel({ modelId: 'fast', model: answeringModel('from fast') }),
        })

        expect(turn.answeredBy.modelId).toBe('fast')
        expect(main.doStreamCalls).toHaveLength(0)
        expect(textOf(turn)).toBe('from fast')
    })

    it('drops a failing fast model and answers on the same main model', async () => {
        const turn = await runTurn({
            models: [tierModel({ modelId: 'main', model: answeringModel('from main') }), tierModel({ modelId: 'backup', model: answeringModel('from backup') })],
            fastModel: tierModel({ modelId: 'fast', model: failingModel({ statusCode: 429 }) }),
        })

        expect(turn.streamError).toBeNull()
        expect(turn.answeredBy.modelId).toBe('main')
        expect(textOf(turn)).toBe('from main')
    })

    it('drops a fast model that rejects the request outright, since the main model may still take it', async () => {
        const turn = await runTurn({
            models: [tierModel({ modelId: 'main', model: answeringModel('from main') })],
            fastModel: tierModel({ modelId: 'fast', model: failingModel({ statusCode: 400 }) }),
        })

        expect(turn.streamError).toBeNull()
        expect(textOf(turn)).toBe('from main')
    })

    it('fails on a bad request instead of trying the next model', async () => {
        const backup = answeringModel('from backup')

        const turn = await runTurn({ models: [tierModel({ modelId: 'main', model: failingModel({ statusCode: 400 }) }), tierModel({ modelId: 'backup', model: backup })] })

        expect(turn.streamError).not.toBeNull()
        expect(backup.doStreamCalls).toHaveLength(0)
        expect(turn.allModelsFailed).toBe(false)
    })

    it('says every model failed when the whole tier is down', async () => {
        const turn = await runTurn({ models: [tierModel({ modelId: 'main', model: failingModel({ statusCode: 503 }) }), tierModel({ modelId: 'backup', model: failingModel({ statusCode: 503 }) })] })

        expect(turn.allModelsFailed).toBe(true)
    })

    it('builds the provider options for the model that runs, not the one that failed', async () => {
        const sent: SharedV3ProviderOptions[] = []
        const backup = answeringModel('from backup', sent)

        await runTurn({
            models: [
                tierModel({ modelId: 'claude', model: failingModel({ statusCode: 503 }), provider: AIProviderName.ANTHROPIC }),
                tierModel({ modelId: 'gpt', model: backup, provider: AIProviderName.OPENAI }),
            ],
        })

        expect(sent[0]).not.toHaveProperty('anthropic')
    })

    it('reports a provider failure for the key that failed', async () => {
        const onModelOutcome = vi.fn()

        await runTurn({ models: [tierModel({ modelId: 'main', model: failingModel({ statusCode: 503 }) }), tierModel({ modelId: 'backup', model: answeringModel('ok') })], onModelOutcome })

        expect(onModelOutcome).toHaveBeenCalledWith(expect.objectContaining({ turnModel: expect.objectContaining({ modelId: 'main' }), signal: expect.objectContaining({ statusCode: 503 }) }))
    })

    it('leaves a single specific model on today\'s path, with no fallback', async () => {
        const turn = await runTurn({ models: [{ model: failingModel({ statusCode: 503 }), provider: AIProviderName.OPENAI, modelId: 'only', thinkingBudget: 0 }] })

        expect(turn.streamError).not.toBeNull()
        expect(turn.allModelsFailed).toBe(false)
    })
})

describe('what counts as content sent in the step that failed', () => {
    it('ignores the start markers the stream sends before any content', () => {
        expect(sentContentAfter(['start', 'error'])).toBe(false)
    })

    it('counts a step that failed after a step that finished as clean', () => {
        expect(sentContentAfter(['start', 'start-step', 'text-delta', 'tool-output-available', 'finish-step', 'error'])).toBe(false)
    })

    it('counts text sent before the error, even though the step is closed after it', () => {
        expect(sentContentAfter(['start', 'start-step', 'text-start', 'text-delta', 'error', 'finish-step', 'finish'])).toBe(true)
    })
})

async function runTurn({ models, fastModel, search, onStepModel, onModelOutcome }: {
    models: [TurnModel, ...TurnModel[]]
    fastModel?: TurnModel
    search?: () => Promise<unknown>
    onStepModel?: (turnModel: TurnModel) => void
    onModelOutcome?: (outcome: unknown) => void
}): ReturnType<typeof runAgentTurn> {
    return runAgentTurn({
        models,
        ...(fastModel ? { fastModel } : {}),
        systemPrompt: 'You are a test agent.',
        messages: [{ role: 'user', content: 'hello' }],
        tools: {
            ap_web_search: tool({ description: 'search the web', inputSchema: z.object({ query: z.string() }), execute: search ?? (async () => ({ content: [] })) }),
        },
        allToolNames: ['ap_web_search'],
        tier: TIER,
        phaseState: { phase: 'discovery' },
        abortSignal: new AbortController().signal,
        log: SILENT_LOG,
        sinks: { drainStream: drainLikeTheWorker },
        ...(onStepModel ? { onStepModel } : {}),
        ...(onModelOutcome ? { onModelOutcome } : {}),
    })
}

async function drainLikeTheWorker(result: ReturnType<typeof streamText>): Promise<StreamDrain> {
    let state: StepContentState = NO_STEP_CONTENT
    const reader = toUIMessageStream({ stream: result.stream }).getReader()
    for (let next = await reader.read(); !next.done; next = await reader.read()) {
        const chunkType = isObject(next.value) && typeof next.value['type'] === 'string' ? next.value['type'] : undefined
        state = trackStepContent({ state, chunkType })
    }
    return drainOf({ state })
}

function sentContentAfter(chunkTypes: string[]): boolean {
    return drainOf({ state: chunkTypes.reduce((state, chunkType) => trackStepContent({ state, chunkType }), NO_STEP_CONTENT) }).lastStepSentContent
}

function tierModel({ modelId, model, provider = AIProviderName.OPENAI }: { modelId: string, model: LanguageModel, provider?: AIProviderName }): TurnModel {
    return { model, provider, modelId, thinkingBudget: 0, key: { providerConfigId: `key-${modelId}`, status: 'active' } }
}

function failingModel({ statusCode }: { statusCode: number }): MockLanguageModelV3 {
    return new MockLanguageModelV3({
        doStream: async () => {
            throw new APICallError({ message: `HTTP ${statusCode}`, url: 'https://llm.example/v1', requestBodyValues: {}, statusCode, isRetryable: false })
        },
    })
}

function failingModelWithoutAnError(raw: unknown): MockLanguageModelV3 {
    return new MockLanguageModelV3({
        doStream: async () => {
            throw raw
        },
    })
}

function answeringModel(text: string, sentOptions?: SharedV3ProviderOptions[]): MockLanguageModelV3 {
    return new MockLanguageModelV3({
        doStream: async ({ providerOptions }) => {
            sentOptions?.push(providerOptions ?? {})
            return {
                stream: convertArrayToReadableStream([
                    { type: 'stream-start' as const, warnings: [] },
                    { type: 'text-start' as const, id: 't' },
                    { type: 'text-delta' as const, id: 't', delta: text },
                    { type: 'text-end' as const, id: 't' },
                    { type: 'finish' as const, finishReason: 'stop' as const, usage: USAGE },
                ]),
            }
        },
    })
}

function silentModel(): MockLanguageModelV3 {
    return new MockLanguageModelV3({
        doStream: async () => ({
            stream: convertArrayToReadableStream([
                { type: 'stream-start' as const, warnings: [] },
                { type: 'finish' as const, finishReason: 'stop' as const, usage: USAGE },
            ]),
        }),
    })
}

function lostToolCallModel(): MockLanguageModelV3 {
    return new MockLanguageModelV3({
        doStream: async () => ({
            stream: convertArrayToReadableStream([
                { type: 'stream-start' as const, warnings: [] },
                { type: 'text-start' as const, id: 't' },
                { type: 'text-delta' as const, id: 't', delta: 'Doing it now.' },
                { type: 'text-end' as const, id: 't' },
                { type: 'tool-input-start' as const, id: 'call-1', toolName: 'ap_web_search' },
                { type: 'tool-input-delta' as const, id: 'call-1', delta: '{"query": "unterminated' },
                { type: 'finish' as const, finishReason: 'stop' as const, usage: USAGE },
            ]),
        }),
    })
}

function openRouterModel({ text, argumentChunks }: { text: string, argumentChunks: string[] }): LanguageModel {
    const toolCallDeltas = argumentChunks.map((args, i) => ({ index: 0, ...(i === 0 ? { id: 'call-1', type: 'function', function: { name: 'ap_web_search', arguments: args } } : { function: { arguments: args } }) }))
    const events = [
        { choices: [{ index: 0, delta: { role: 'assistant', content: text } }] },
        ...toolCallDeltas.map((toolCall) => ({ choices: [{ index: 0, delta: { tool_calls: [toolCall] } }] })),
        { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } },
    ]
    const answer = [{ choices: [{ index: 0, delta: { role: 'assistant', content: 'done' }, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }]
    const responses = [events, answer]
    const fetch = async (): Promise<Response> => new Response(sseBody(responses.shift() ?? answer), { status: 200, headers: { 'content-type': 'text/event-stream' } })
    return createOpenRouter({ apiKey: 'test', fetch }).chat('z-ai/glm-5.3')
}

function sseBody(events: Record<string, unknown>[]): string {
    return events.map((event) => `data: ${JSON.stringify({ id: 'gen-1', provider: 'SomeHost', model: 'z-ai/glm-5.3', ...event })}\n\n`).join('') + 'data: [DONE]\n\n'
}

function searchingModel(): MockLanguageModelV3 {
    return new MockLanguageModelV3({
        doStream: async () => ({
            stream: convertArrayToReadableStream([
                { type: 'stream-start' as const, warnings: [] },
                { type: 'text-start' as const, id: 't' },
                { type: 'text-delta' as const, id: 't', delta: 'Looking.' },
                { type: 'text-end' as const, id: 't' },
                { type: 'tool-call' as const, toolCallId: 'call-1', toolName: 'ap_web_search', input: '{"query":"x"}' },
                { type: 'finish' as const, finishReason: 'tool-calls' as const, usage: USAGE },
            ]),
        }),
    })
}

function textThenFailingModel(): MockLanguageModelV3 {
    return new MockLanguageModelV3({
        doStream: async () => ({
            stream: convertArrayToReadableStream([
                { type: 'stream-start' as const, warnings: [] },
                { type: 'text-start' as const, id: 't' },
                { type: 'text-delta' as const, id: 't', delta: 'Half an ans' },
                { type: 'error' as const, error: new APICallError({ message: 'HTTP 503', url: 'https://llm.example/v1', requestBodyValues: {}, statusCode: 503, isRetryable: false }) },
            ]),
        }),
    })
}

function textOf(turn: Awaited<ReturnType<typeof runAgentTurn>>): string {
    return turn.uiParts.map((part) => isObject(part) && typeof part['text'] === 'string' ? part['text'] : '').join('')
}

const TIER = { id: 'fast', thinkingBudget: 0, modelId: 'main' }
const USAGE = { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } }
const SILENT_LOG = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }
