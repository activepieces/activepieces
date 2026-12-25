import { AIProviderName } from '@activepieces/core-utils'
import { createLanguageModel, withAutoToolChoice } from '@activepieces/ai-providers'
import { PiecePropertyMap, PropertyType } from '@activepieces/pieces-framework'
import { MockLanguageModelV3 } from 'ai/test'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FillInputPorts, pieceInputFiller } from '../../../../../src/app/ee/agent/tools/piece-input-filler'

const HEADERS_SCHEMA_WITH_FREE_KEYS = {
    anyOf: [
        { type: 'object', description: 'Sent with the request', additionalProperties: true },
        { type: 'null' },
    ],
}

describe('pieceInputFiller.modelCompleter — inputs that take any keys', () => {
    it('asks through a tool whose Object input accepts any keys, and returns the keys the model wrote', async () => {
        const model = modelAnswering({ toolInput: { url: 'https://x.test', headers: { 'X-Team': 'sales' } } })

        const input = await fill({ model, properties: httpProperties })

        expect(input).toStrictEqual({ url: 'https://x.test', headers: { 'X-Team': 'sales' } })
        const call = model.doGenerateCalls[0]
        expect(call.responseFormat?.type).not.toBe('json')
        expect(call.toolChoice).toStrictEqual({ type: 'tool', toolName: 'fill_inputs' })
        expect(call.tools).toMatchObject([{ name: 'fill_inputs', strict: false }])
        expect(sentToolSchema(model)).toMatchObject({
            additionalProperties: false,
            properties: { url: { type: 'string' }, headers: HEADERS_SCHEMA_WITH_FREE_KEYS },
        })
        expect(JSON.stringify(call.tools)).not.toContain('x-free-keys')
    })

    it('accepts any keys or a list for a JSON input', async () => {
        const model = modelAnswering({ toolInput: { payload: { name: 'Ada', tags: ['a'] } } })

        const input = await fill({ model, properties: props({ payload: { type: PropertyType.JSON, required: true } }) })

        expect(input).toStrictEqual({ payload: { name: 'Ada', tags: ['a'] } })
        expect(sentToolSchema(model)).toMatchObject({
            properties: { payload: { anyOf: [{ type: 'object', additionalProperties: true }, { type: 'array' }] } },
        })
    })

    it('opens a JSON input nested in dynamic fields, and nothing around it', async () => {
        const model = modelAnswering({ toolInput: { body: { data: { name: 'Ada' } } } })

        const input = await fill({
            model,
            properties: props({ body: { type: PropertyType.DYNAMIC, required: true, refreshers: [] } }),
            resolveProperty: () => Promise.resolve({ status: 'dynamic', props: props({ data: { type: PropertyType.JSON, required: true } }) }),
        })

        expect(input).toStrictEqual({ body: { data: { name: 'Ada' } } })
        expect(sentToolSchema(model)).toMatchObject({
            properties: { body: { additionalProperties: false, properties: { data: { anyOf: [{ additionalProperties: true }, { type: 'array' }] } } } },
        })
    })

    it('takes an optional input the model left out as empty, at any depth', async () => {
        const model = modelAnswering({ toolInput: { url: 'https://x.test', body: { data: { a: 1 } }, rows: [{ name: 'r' }] } })

        const input = await fill({
            model,
            properties: { ...httpProperties, ...props({
                body: { type: PropertyType.DYNAMIC, required: false, refreshers: [] },
                rows: { type: PropertyType.ARRAY, required: false, properties: props({ name: { type: PropertyType.SHORT_TEXT, required: true }, note: { type: PropertyType.SHORT_TEXT, required: false } }) },
            }) },
            resolveProperty: () => Promise.resolve({ status: 'dynamic', props: props({ data: { type: PropertyType.JSON, required: true }, note: { type: PropertyType.SHORT_TEXT, required: false } }) }),
        })

        expect(input).toStrictEqual({ url: 'https://x.test', body: { data: { a: 1 } }, rows: [{ name: 'r' }] })
    })

    it('fails the action when the model left out a required input', async () => {
        const model = modelAnswering({ toolInput: { headers: { a: '1' } } })

        await expect(fill({ model, properties: httpProperties })).rejects.toMatchObject({
            error: { params: { message: expect.stringContaining('url') } },
        })
    })

    it('fails the action when the tool answer does not match the inputs', async () => {
        const model = modelAnswering({ toolInput: { url: 5, headers: null } })

        await expect(fill({ model, properties: httpProperties })).rejects.toMatchObject({
            error: { params: { message: expect.stringContaining('url') } },
        })
    })

    it('fails the action when the model answers without calling the tool', async () => {
        const model = modelAnswering({ text: 'done' })

        await expect(fill({ model, properties: httpProperties })).rejects.toMatchObject({
            error: { params: { message: expect.stringContaining('did not') } },
        })
    })
})

describe('pieceInputFiller.modelCompleter — every other input', () => {
    it.each([
        { title: 'plain inputs', properties: { url: { type: PropertyType.SHORT_TEXT, required: true } }, answer: { url: 'x' } },
        { title: 'a dropdown whose options could not be listed', properties: { url: { type: PropertyType.DROPDOWN, required: true, refreshers: [] } }, answer: { url: 'x' } },
        { title: 'a list with no declared fields', properties: { url: { type: PropertyType.ARRAY, required: true } }, answer: { url: ['x'] } },
    ])('keeps the structured output request for $title', async ({ properties, answer }) => {
        const model = modelAnswering({ text: JSON.stringify(answer) })

        const input = await fill({ model, properties: props(properties) })

        expect(input).toStrictEqual(answer)
        expect(model.doGenerateCalls[0].responseFormat?.type).toBe('json')
        expect(model.doGenerateCalls[0].tools).toBeUndefined()
        expect(model.doGenerateCalls[0].temperature).toBe(0)
    })

    it('keeps the structured output request for dynamic fields that resolve to nothing', async () => {
        const model = modelAnswering({ text: JSON.stringify({ body: {} }) })

        await fill({
            model,
            properties: props({ body: { type: PropertyType.DYNAMIC, required: true, refreshers: [] } }),
            resolveProperty: () => Promise.resolve({ status: 'dynamic', props: {} }),
        })

        expect(model.doGenerateCalls[0].responseFormat?.type).toBe('json')
    })
})

describe('pieceInputFiller.modelCompleter — the request each provider receives', () => {
    afterEach(() => {
        vi.unstubAllGlobals()
    })

    it('never forces the tool on Claude, which newer models answer with a 400', async () => {
        const body = await requestSentTo(AIProviderName.ANTHROPIC, 'claude-opus-5-5')

        expect(body).toMatchObject({ tool_choice: { type: 'auto' }, tools: [{ name: 'fill_inputs', input_schema: { properties: { headers: HEADERS_SCHEMA_WITH_FREE_KEYS } } }] })
        expect(body).not.toHaveProperty('output_config')
        expect(body).not.toHaveProperty('temperature')
    })

    it('opts out of the strict mode OpenAI applies when strict is left out, since it closes free keys', async () => {
        const body = await requestSentTo(AIProviderName.OPENAI, 'gpt-5')

        expect(body).toMatchObject({ tool_choice: 'auto', tools: [{ name: 'fill_inputs', strict: false, parameters: { properties: { headers: HEADERS_SCHEMA_WITH_FREE_KEYS } } }] })
    })

    it('sends Gemini a free-key object without an empty properties map, which it rejects', async () => {
        const body = await requestSentTo(AIProviderName.GOOGLE, 'gemini-2.5-pro')

        expect(body).toMatchObject({ tools: [{ functionDeclarations: [{ name: 'fill_inputs', parameters: { properties: { headers: { type: 'object', nullable: true } } } }] }] })
        expect(JSON.stringify(body)).not.toContain('"properties":{}')
    })
})

function props(map: Record<string, Record<string, unknown>>): PiecePropertyMap {
    return Object.fromEntries(Object.entries(map).map(([name, property]) => [name, { displayName: name, ...property }])) as never
}

const httpProperties = props({
    url: { type: PropertyType.SHORT_TEXT, required: true },
    headers: { type: PropertyType.OBJECT, required: false, description: 'Sent with the request' },
})

function fill({ model, properties, resolveProperty = () => Promise.resolve({ status: 'failed', message: 'none' }) }: {
    model: Parameters<typeof pieceInputFiller.modelCompleter>[0]
    properties: PiecePropertyMap
    resolveProperty?: FillInputPorts['resolveProperty']
}): Promise<Record<string, unknown>> {
    return pieceInputFiller.fillInput({
        action: { name: 'send_request', properties },
        instruction: 'GET https://x.test with header X-Team: sales',
        ports: { resolveProperty, completeObject: pieceInputFiller.modelCompleter(model) },
    })
}

function modelAnswering({ toolInput, text }: { toolInput?: unknown, text?: string }): MockLanguageModelV3 {
    return new MockLanguageModelV3({
        doGenerate: async () => ({
            content: text === undefined
                ? [{ type: 'tool-call', toolCallId: 'call_1', toolName: 'fill_inputs', input: JSON.stringify(toolInput) }]
                : [{ type: 'text', text }],
            finishReason: { unified: text === undefined ? 'tool-calls' : 'stop', raw: undefined },
            usage: { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } },
            warnings: [],
        }),
    })
}

function sentToolSchema(model: MockLanguageModelV3): unknown {
    const [sent] = model.doGenerateCalls[0].tools ?? []
    return sent?.type === 'function' ? sent.inputSchema : undefined
}

async function requestSentTo(provider: AIProviderName.ANTHROPIC | AIProviderName.OPENAI | AIProviderName.GOOGLE, modelId: string): Promise<unknown> {
    const fetchSpy = vi.fn<typeof fetch>().mockImplementation(() => Promise.resolve(new Response('{"error":{"message":"stop","type":"x"}}', { status: 400 })))
    vi.stubGlobal('fetch', fetchSpy)
    const model = withAutoToolChoice(createLanguageModel({ credentials: { provider, auth: { apiKey: 'test' }, config: {} }, modelId }))
    await fill({ model, properties: httpProperties }).catch(() => undefined)
    return JSON.parse(String(fetchSpy.mock.calls[0][1]?.body))
}
