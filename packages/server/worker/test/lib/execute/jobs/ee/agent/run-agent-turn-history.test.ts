import { AIProviderName } from '@activepieces/core-utils'
import { ModelMessage, tool } from 'ai'
import { convertArrayToReadableStream, MockLanguageModelV3 } from 'ai/test'
import { modelCatalog } from '@activepieces/server-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { runAgentTurn } from '../../../../../../src/lib/execute/jobs/ee/agent/run-agent-turn'

describe('the history a turn leaves behind', () => {
    it('keeps the tool call and its result, so the next turn knows the change was made by a tool', async () => {
        const progress: ModelMessage[][] = []

        const turn = await runAgentTurn({
            models: [{ model: updateThenConfirm(), provider: AIProviderName.ANTHROPIC, modelId: TIER.modelId, thinkingBudget: TIER.thinkingBudget }],
            systemPrompt: 'You are a test agent.',
            messages: [{ role: 'user', content: 'Change the instructions of New agent to: Reply in Arabic.' }],
            tools: {
                ap_update_agent: tool({ description: 'change an agent', inputSchema: z.object({ instructions: z.string() }), execute: async () => ({ saved: true }) }),
            },
            allToolNames: ['ap_update_agent'],
            tier: TIER,
            phaseState: { phase: 'build' },
            abortSignal: new AbortController().signal,
            log: SILENT_LOG,
            creditsLeft: async () => 100,
            sinks: {
                drainStream: async (result) => { await result.consumeStream(); return undefined },
                onProgress: ({ responseMessages }) => progress.push(responseMessages),
            },
        })

        expect(rolesAndParts(turn.accumulatedResponseMessages)).toEqual(['assistant:tool-call', 'tool:tool-result', 'assistant:text'])
        expect(rolesAndParts(progress[progress.length - 1])).toEqual(['assistant:tool-call', 'tool:tool-result', 'assistant:text'])
    })

    it('counts paid calls from before a cut-off when it checks credits', async () => {
        const creditsLeft = vi.fn().mockResolvedValue(100)

        await runAgentTurn({
            models: [{ model: updateThenConfirm(), provider: AIProviderName.ANTHROPIC, modelId: TIER.modelId, thinkingBudget: TIER.thinkingBudget }],
            systemPrompt: 'You are a test agent.',
            messages: [{ role: 'user', content: 'Change the instructions of New agent to: Reply in Arabic.' }],
            tools: {
                ap_update_agent: tool({ description: 'change an agent', inputSchema: z.object({ instructions: z.string() }), execute: async () => ({ saved: true }) }),
            },
            allToolNames: ['ap_update_agent'],
            tier: TIER,
            phaseState: { phase: 'build' },
            abortSignal: new AbortController().signal,
            log: SILENT_LOG,
            creditsLeft,
            priorToolCalls: [{ toolName: 'ap_web_search', output: {} }],
            sinks: { drainStream: (result) => result.consumeStream() },
        })

        expect(creditsLeft).toHaveBeenCalledWith(2)
    })

    it('keeps every finished step when the turn is cancelled partway, not just the last one', async () => {
        const controller = new AbortController()
        let saves = 0

        const turn = await runAgentTurn({
            models: [{ model: keepsUpdating(), provider: AIProviderName.ANTHROPIC, modelId: TIER.modelId, thinkingBudget: TIER.thinkingBudget }],
            systemPrompt: 'You are a test agent.',
            messages: [{ role: 'user', content: 'Update New agent three times.' }],
            tools: {
                ap_update_agent: tool({
                    description: 'change an agent',
                    inputSchema: z.object({ instructions: z.string() }),
                    execute: async () => {
                        saves++
                        if (saves === 3) {
                            controller.abort()
                        }
                        return { saved: true }
                    },
                }),
            },
            allToolNames: ['ap_update_agent'],
            tier: TIER,
            phaseState: { phase: 'build' },
            abortSignal: controller.signal,
            log: SILENT_LOG,
            creditsLeft: async () => 100,
            sinks: { drainStream: async (result) => { await result.consumeStream(); return undefined } },
        })

        const toolCalls = turn.accumulatedResponseMessages.flatMap((message) => typeof message.content === 'string'
            ? []
            : message.content.flatMap((part) => part.type === 'tool-call' ? [part.toolCallId] : []))
        expect(toolCalls).toEqual(['update-1', 'update-2'])
    })
    it('nudges a turn whose last step is only thinking after a tool call, so it still ends with a reply', async () => {
        let saves = 0

        const turn = await runAgentTurn({
            models: [{ model: updateThenThinkThenConfirm(), provider: AIProviderName.ANTHROPIC, modelId: TIER.modelId, thinkingBudget: TIER.thinkingBudget }],
            systemPrompt: 'You are a test agent.',
            messages: [{ role: 'user', content: 'Change the instructions of New agent to: Reply in Arabic.' }],
            tools: {
                ap_update_agent: tool({ description: 'change an agent', inputSchema: z.object({ instructions: z.string() }), execute: async () => { saves++; return { saved: true } } }),
            },
            allToolNames: ['ap_update_agent'],
            tier: TIER,
            phaseState: { phase: 'build' },
            abortSignal: new AbortController().signal,
            log: SILENT_LOG,
            creditsLeft: async () => 100,
            sinks: { drainStream: async (result) => { await result.consumeStream(); return undefined } },
        })

        expect(saves).toBe(1)
        expect(rolesAndParts(turn.accumulatedResponseMessages).at(-1)).toBe('assistant:text')
        expect(JSON.stringify(turn.accumulatedResponseMessages)).toContain('Done, New agent now replies in Arabic.')
    })

    it('shows the model cleared old tool output but saves the turn with the real results', async () => {
        const prompts: string[] = []
        const model = updateThenConfirm()
        const doStream = model.doStream.bind(model)
        model.doStream = async (options) => {
            prompts.push(JSON.stringify(options.prompt))
            return doStream(options)
        }
        const heavyHistory: ModelMessage[] = Array.from({ length: 4 }, (_, i): ModelMessage[] => [
            { role: 'assistant', content: [{ type: 'tool-call', toolCallId: `read-${i}`, toolName: 'ap_explore_data', input: {} }] },
            { role: 'tool', content: [{ type: 'tool-result', toolCallId: `read-${i}`, toolName: 'ap_explore_data', output: { type: 'text', value: 'r'.repeat(100_000) } }] },
        ]).flat()

        const turn = await runAgentTurn({
            models: [{ model, provider: AIProviderName.OPENROUTER, modelId: TIER.modelId, thinkingBudget: TIER.thinkingBudget }],
            systemPrompt: 'You are a test agent.',
            messages: [{ role: 'user', content: 'Read the data, then change New agent.' }, ...heavyHistory],
            tools: {
                ap_update_agent: tool({ description: 'change an agent', inputSchema: z.object({ instructions: z.string() }), execute: async () => ({ saved: true, rows: 'r'.repeat(5_000) }) }),
            },
            allToolNames: ['ap_update_agent'],
            tier: TIER,
            phaseState: { phase: 'build' },
            abortSignal: new AbortController().signal,
            log: SILENT_LOG,
            creditsLeft: async () => 100,
            sinks: { drainStream: async (result) => { await result.consumeStream(); return undefined } },
        })

        const saved = JSON.stringify(turn.accumulatedResponseMessages)
        expect(prompts.some((prompt) => prompt.includes('cleared to save context'))).toBe(true)
        expect(saved).not.toContain('cleared to save context')
        expect(saved).toContain('r'.repeat(5_000))
    })
})

describe('the context a step sends to a small-window model', () => {
    afterEach(() => {
        vi.restoreAllMocks()
    })

    it('clears old tool output against the window of the model, not of its provider', async () => {
        vi.spyOn(modelCatalog, 'load').mockResolvedValue({
            lookup: ({ modelId }) => modelId === 'qwen-max' ? { contextTokens: 32_768 } : undefined,
        })
        const prompts: string[] = []
        const model = updateThenConfirm()
        const doStream = model.doStream.bind(model)
        model.doStream = async (options) => {
            prompts.push(JSON.stringify(options.prompt))
            return doStream(options)
        }
        const history: ModelMessage[] = Array.from({ length: 6 }, (_, i): ModelMessage[] => [
            { role: 'assistant', content: [{ type: 'tool-call', toolCallId: `read-${i}`, toolName: 'ap_explore_data', input: {} }] },
            { role: 'tool', content: [{ type: 'tool-result', toolCallId: `read-${i}`, toolName: 'ap_explore_data', output: { type: 'text', value: 'r'.repeat(20_000) } }] },
        ]).flat()

        await runAgentTurn({
            models: [{ model, provider: AIProviderName.QWEN, modelId: 'qwen-max', thinkingBudget: 0 }],
            systemPrompt: 'You are a test agent.',
            messages: [{ role: 'user', content: 'Read the data, then change New agent.' }, ...history],
            tools: {
                ap_update_agent: tool({ description: 'change an agent', inputSchema: z.object({ instructions: z.string() }), execute: async () => ({ saved: true }) }),
            },
            allToolNames: ['ap_update_agent'],
            tier: { id: 'fast', thinkingBudget: 0, modelId: 'qwen-max' },
            phaseState: { phase: 'build' },
            abortSignal: new AbortController().signal,
            log: SILENT_LOG,
            creditsLeft: async () => 100,
            sinks: { drainStream: async (result) => { await result.consumeStream(); return undefined } },
        })

        expect(prompts.some((prompt) => prompt.includes('cleared to save context'))).toBe(true)
    })
})

function rolesAndParts(messages: ModelMessage[]): string[] {
    return messages.flatMap((message) => typeof message.content === 'string'
        ? [`${message.role}:text`]
        : message.content.map((part) => `${message.role}:${part.type}`))
}

function updateThenConfirm(): MockLanguageModelV3 {
    let calls = 0
    return new MockLanguageModelV3({
        doStream: async () => {
            calls++
            return {
                stream: convertArrayToReadableStream(calls === 1
                    ? [
                        { type: 'stream-start' as const, warnings: [] },
                        { type: 'tool-call' as const, toolCallId: 'update-1', toolName: 'ap_update_agent', input: '{"instructions":"Reply in Arabic."}' },
                        { type: 'finish' as const, finishReason: 'tool-calls' as const, usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 } },
                    ]
                    : [
                        { type: 'stream-start' as const, warnings: [] },
                        { type: 'text-start' as const, id: 'done' },
                        { type: 'text-delta' as const, id: 'done', delta: 'Done, New agent now replies in Arabic.' },
                        { type: 'text-end' as const, id: 'done' },
                        { type: 'finish' as const, finishReason: 'stop' as const, usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 } },
                    ]),
            }
        },
    })
}

const TIER = { id: 'fast', thinkingBudget: 5_000, modelId: 'anthropic/claude-haiku-4.5' }

const SILENT_LOG = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }

function keepsUpdating(): MockLanguageModelV3 {
    let calls = 0
    return new MockLanguageModelV3({
        doStream: async () => {
            calls++
            return {
                stream: convertArrayToReadableStream([
                    { type: 'stream-start' as const, warnings: [] },
                    { type: 'tool-call' as const, toolCallId: `update-${calls}`, toolName: 'ap_update_agent', input: '{"instructions":"again"}' },
                    { type: 'finish' as const, finishReason: 'tool-calls' as const, usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 } },
                ]),
            }
        },
    })
}

function updateThenThinkThenConfirm(): MockLanguageModelV3 {
    let calls = 0
    return new MockLanguageModelV3({
        doStream: async () => {
            calls++
            const finish = { type: 'finish' as const, usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 } }
            if (calls === 1) {
                return { stream: convertArrayToReadableStream([
                    { type: 'stream-start' as const, warnings: [] },
                    { type: 'tool-call' as const, toolCallId: 'update-1', toolName: 'ap_update_agent', input: '{"instructions":"Reply in Arabic."}' },
                    { ...finish, finishReason: 'tool-calls' as const },
                ]) }
            }
            if (calls === 2) {
                return { stream: convertArrayToReadableStream([
                    { type: 'stream-start' as const, warnings: [] },
                    { type: 'reasoning-start' as const, id: 'think' },
                    { type: 'reasoning-delta' as const, id: 'think', delta: 'The update worked.' },
                    { type: 'reasoning-end' as const, id: 'think' },
                    { ...finish, finishReason: 'stop' as const },
                ]) }
            }
            return { stream: convertArrayToReadableStream([
                { type: 'stream-start' as const, warnings: [] },
                { type: 'text-start' as const, id: 'done' },
                { type: 'text-delta' as const, id: 'done', delta: 'Done, New agent now replies in Arabic.' },
                { type: 'text-end' as const, id: 'done' },
                { ...finish, finishReason: 'stop' as const },
            ]) }
        },
    })
}
