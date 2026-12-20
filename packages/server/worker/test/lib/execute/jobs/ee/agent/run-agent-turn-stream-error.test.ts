import { AIProviderName } from '@activepieces/core-utils'
import { TypeValidationError } from 'ai'
import { convertArrayToReadableStream, MockLanguageModelV3 } from 'ai/test'
import { describe, expect, it } from 'vitest'
import { classifyAgentRunError, runAgentTurn } from '../../../../../../src/lib/execute/jobs/ee/agent/run-agent-turn'

describe('an error a provider sends inside its response stream', () => {
    it.each([AIProviderName.CUSTOM, AIProviderName.LITELLM])('is the %s gateway\'s failure when it sends an error event', async (provider) => {
        const turn = await runTurn({ provider, model: streamsChunk({ type: 'error', error: { message: 'gateway overloaded' } }) })

        expect(turn.streamError?.message).toContain('gateway overloaded')
        expect(classifyAgentRunError({ error: turn.streamError, provider })).toBe('provider')
    })

    it('is the custom gateway\'s failure when it sends a chunk that is not a chat completion', async () => {
        const malformed = new TypeValidationError({ value: { unexpected: 'shape' }, cause: new Error('expected choices') })
        const turn = await runTurn({ provider: AIProviderName.CUSTOM, model: streamsChunk({ type: 'error', error: malformed }) })

        expect(classifyAgentRunError({ error: turn.streamError, provider: AIProviderName.CUSTOM })).toBe('provider')
    })

    it('stays an internal failure on the managed provider', async () => {
        const turn = await runTurn({ provider: AIProviderName.ACTIVEPIECES, model: streamsChunk({ type: 'error', error: { message: 'gateway overloaded' } }) })

        expect(classifyAgentRunError({ error: turn.streamError, provider: AIProviderName.ACTIVEPIECES })).toBe('internal')
    })

    it('stays an internal failure when our own code throws during the stream', () => {
        expect(classifyAgentRunError({ error: new Error('our bug'), provider: AIProviderName.CUSTOM })).toBe('internal')
    })
})

async function runTurn({ provider, model }: { provider: AIProviderName, model: MockLanguageModelV3 }): ReturnType<typeof runAgentTurn> {
    return runAgentTurn({
        models: [{ model, provider, modelId: 'gateway-model', thinkingBudget: 0 }],
        systemPrompt: 'You are a test agent.',
        messages: [{ role: 'user', content: 'Hello' }],
        tools: {},
        allToolNames: [],
        tier: { id: 'smart', thinkingBudget: 0, modelId: 'gateway-model' },
        phaseState: { phase: 'discovery' },
        abortSignal: new AbortController().signal,
        log: SILENT_LOG,
        sinks: { drainStream: (result) => result.consumeStream() },
    })
}

function streamsChunk(chunk: { type: 'error', error: unknown }): MockLanguageModelV3 {
    return new MockLanguageModelV3({
        doStream: async () => ({
            stream: convertArrayToReadableStream([
                { type: 'stream-start' as const, warnings: [] },
                chunk,
            ]),
        }),
    })
}

const SILENT_LOG = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }
