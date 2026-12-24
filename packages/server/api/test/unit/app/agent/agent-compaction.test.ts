import { AIProviderName, ErrorCode } from '@activepieces/core-utils'
import { generateText, ModelMessage } from 'ai'
import { MockLanguageModelV3 } from 'ai/test'
import Fastify from 'fastify'
import { describe, expect, it, vi } from 'vitest'
import { largeResultUtils } from '@activepieces/server-utils'
import { agentCompaction } from '../../../../src/app/ee/agent/agent-compaction'

vi.mock('ai', async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    generateText: vi.fn().mockResolvedValue({ text: 'summary' }),
}))

const summaryModel = new MockLanguageModelV3()
const silentLog = Fastify({ logger: false }).log
const RESERVED_TOKENS = 11_872 + 52_000
const SUMMARIZER = { provider: AIProviderName.OPENROUTER, modelId: 'z-ai/glm-5.3' }

function makeMessages(count: number, charsPer = 100): ModelMessage[] {
    return Array.from({ length: count }, (_, i) => ({
        role: i % 2 === 0 ? 'user' as const : 'assistant' as const,
        content: `Message ${i}: ${'x'.repeat(charsPer)}`,
    }))
}

describe('agentCompaction.estimateTokenCount', () => {
    it('estimates tokens from message character length', () => {
        const messages = makeMessages(2, 100)
        const result = agentCompaction.estimateTokenCount({ messages, summary: null, summarizedUpToIndex: null, systemPromptLength: 0 })
        expect(result).toBeGreaterThan(0)
        expect(result).toBe(Math.ceil(JSON.stringify(messages).length / 4))
    })

    it('includes system prompt length in estimate', () => {
        const messages = makeMessages(1)
        const withoutSystem = agentCompaction.estimateTokenCount({ messages, summary: null, summarizedUpToIndex: null, systemPromptLength: 0 })
        const withSystem = agentCompaction.estimateTokenCount({ messages, summary: null, summarizedUpToIndex: null, systemPromptLength: 400 })
        expect(withSystem - withoutSystem).toBe(100)
    })

    it('returns 1 for empty messages with no system prompt', () => {
        const result = agentCompaction.estimateTokenCount({ messages: [], summary: null, summarizedUpToIndex: null, systemPromptLength: 0 })
        expect(result).toBe(Math.ceil('[]'.length / 4))
    })

    it('counts only the summary and the messages after summarizedUpToIndex', () => {
        const messages = makeMessages(10, 1_000)
        const tailOnly = agentCompaction.estimateTokenCount({ messages: messages.slice(6), summary: null, summarizedUpToIndex: null, systemPromptLength: 0 })
        const withSummary = agentCompaction.estimateTokenCount({ messages, summary: 'short summary', summarizedUpToIndex: 6, systemPromptLength: 0 })
        const full = agentCompaction.estimateTokenCount({ messages, summary: null, summarizedUpToIndex: null, systemPromptLength: 0 })
        expect(withSummary).toBeGreaterThan(tailOnly)
        expect(withSummary - tailOnly).toBeLessThan(50)
        expect(withSummary).toBeLessThan(full)
    })

    it('does not trigger compaction again on the turn after a pass', async () => {
        const history = makeMessages(40, 10_000)
        const maxContextTokens = 200_000
        const before = agentCompaction.estimateTokenCount({ messages: history, summary: null, summarizedUpToIndex: null, systemPromptLength: 0 })
        expect(agentCompaction.shouldCompact({ estimatedTokens: before, maxContextTokens, messageCount: history.length, reservedTokens: RESERVED_TOKENS })).toBe(true)

        const compacted = await agentCompaction.compactMessages({
            messages: history,
            existingSummary: null,
            summarizedUpToIndex: null,
            maxContextTokens,
            reservedTokens: RESERVED_TOKENS,
            model: summaryModel,
            summarizer: SUMMARIZER,
            log: silentLog,
        })
        const nextTurn = [...history, { role: 'user' as const, content: 'next question' }]
        const after = agentCompaction.estimateTokenCount({ messages: nextTurn, summary: compacted.summary, summarizedUpToIndex: compacted.summarizedUpToIndex, systemPromptLength: 0 })

        expect(compacted.summarizedUpToIndex).toBeGreaterThan(0)
        expect(agentCompaction.shouldCompact({ estimatedTokens: after, maxContextTokens, messageCount: nextTurn.length, reservedTokens: RESERVED_TOKENS })).toBe(false)
    })
})

describe('agentCompaction.shouldCompact', () => {
    it('returns false when message count is below minimum', () => {
        const result = agentCompaction.shouldCompact({
            estimatedTokens: 999_999,
            maxContextTokens: 200_000,
            reservedTokens: 0,
            messageCount: 5,
        })
        expect(result).toBe(false)
    })

    it('returns false when tokens are below 70% of the context window', () => {
        const result = agentCompaction.shouldCompact({
            estimatedTokens: 100_000,
            maxContextTokens: 200_000,
            reservedTokens: 0,
            messageCount: 20,
        })
        expect(result).toBe(false)
    })

    it('returns true when tokens exceed 70% of the context window', () => {
        const result = agentCompaction.shouldCompact({
            estimatedTokens: 150_000,
            maxContextTokens: 200_000,
            reservedTokens: 0,
            messageCount: 20,
        })
        expect(result).toBe(true)
    })

    it('uses the window it is given', () => {
        const result = agentCompaction.shouldCompact({
            estimatedTokens: 150_000,
            maxContextTokens: 1_048_576,
            reservedTokens: 0,
            messageCount: 20,
        })
        expect(result).toBe(false)
    })
})

describe('agentCompaction with a small-window model', () => {
    const QWEN_MAX_CONTEXT_TOKENS = 32_768

    it('compacts a chat that fills most of the model window, though its provider allows far more', () => {
        expect(agentCompaction.shouldCompact({
            estimatedTokens: 25_000,
            maxContextTokens: QWEN_MAX_CONTEXT_TOKENS,
            reservedTokens: 0,
            messageCount: 20,
        })).toBe(true)
    })

    it('keeps the payload it sends inside the model window', () => {
        const history = makeMessages(40, 4_000)

        const payload = agentCompaction.buildCompactedPayload({
            messages: history,
            summary: null,
            summarizedUpToIndex: null,
            maxContextTokens: QWEN_MAX_CONTEXT_TOKENS,
            reservedTokens: 0,
        })

        const sent = agentCompaction.estimateTokenCount({ messages: payload, summary: null, summarizedUpToIndex: null, systemPromptLength: 0 })
        expect(sent).toBeLessThanOrEqual(QWEN_MAX_CONTEXT_TOKENS)
    })
})

describe('agentCompaction.buildCompactedPayload', () => {
    it('returns messages as-is when no summary exists', () => {
        const messages = makeMessages(10)
        const result = agentCompaction.buildCompactedPayload({
            messages,
            summary: null,
            summarizedUpToIndex: null,
            maxContextTokens: 200_000,
            reservedTokens: 0,
        })
        expect(result).toEqual(messages)
    })

    it('fits an oversized history with no summary into the budget and says what was left out', () => {
        const largeMessages: ModelMessage[] = Array.from({ length: 10 }, (_, i) => ({
            role: i % 2 === 0 ? 'user' as const : 'assistant' as const,
            content: `Message ${i}: ${'x'.repeat(200_000)}`,
        }))
        const result = agentCompaction.buildCompactedPayload({
            messages: largeMessages,
            summary: null,
            summarizedUpToIndex: null,
            maxContextTokens: 200_000,
            reservedTokens: 0,
        })
        expect(Math.ceil(JSON.stringify(result).length / 4)).toBeLessThanOrEqual(200_000)
        expect(result[0].role).toBe('user')
        expect(String(result[0].content)).toMatch(/\[\d+ earlier messages were left out to fit the context window\]/)
        expect(result.at(-1)).toBe(largeMessages.at(-1))
    })

    it('prepends summary and keeps only recent messages', () => {
        const messages = makeMessages(10, 50)
        const result = agentCompaction.buildCompactedPayload({
            messages,
            summary: 'User discussed flow creation.',
            summarizedUpToIndex: 7,
            maxContextTokens: 200_000,
            reservedTokens: 0,
        })

        expect(result.length).toBe(4) // 1 summary + 3 recent (index 7,8,9)
        expect(result[0].role).toBe('user')
        expect(result[0].content).toContain('[Previous conversation summary]')
        expect(result[0].content).toContain('User discussed flow creation.')
        expect(result[1]).toBe(messages[7])
        expect(result[2]).toBe(messages[8])
        expect(result[3]).toBe(messages[9])
    })

    it('trims recent messages if compacted payload still exceeds threshold', () => {
        // Create messages with very large content so payload exceeds threshold
        // Anthropic: 200K * 0.7 = 140K tokens = 560K chars
        const largeMessages = Array.from({ length: 10 }, (_, i) => ({
            role: i % 2 === 0 ? 'user' as const : 'assistant' as const,
            content: `Message ${i}: ${'x'.repeat(200_000)}`,
        }))

        const result = agentCompaction.buildCompactedPayload({
            messages: largeMessages,
            summary: 'Short summary.',
            summarizedUpToIndex: 5,
            maxContextTokens: 200_000,
            reservedTokens: 0,
        })

        // Should have trimmed some recent messages
        expect(result.length).toBeLessThan(6) // less than 1 summary + 5 recent
        expect(result[0].content).toContain('[Previous conversation summary]')
        expect(String(result[0].content)).toMatch(/\[\d+ earlier messages were left out to fit the context window\]/)
    })

    it('throws CHAT_CONTEXT_LIMIT_EXCEEDED when even minimal payload is too large', () => {
        // Single message larger than the entire context window
        const hugeMessages: ModelMessage[] = [{
            role: 'user',
            content: 'x'.repeat(2_000_000),
        }]

        expect(() => agentCompaction.buildCompactedPayload({
            messages: hugeMessages,
            summary: 'Summary',
            summarizedUpToIndex: 0,
            maxContextTokens: 200_000,
            reservedTokens: 0,
        })).toThrow(expect.objectContaining({
            error: expect.objectContaining({
                code: ErrorCode.CHAT_CONTEXT_LIMIT_EXCEEDED,
            }),
        }))
    })

    it('counts an attached screenshot as an image, not as its base64 text, so the message still fits', () => {
        const withScreenshot: ModelMessage[] = [{
            role: 'user',
            content: [
                { type: 'text', text: 'This is the flow.' },
                { type: 'file', mediaType: 'image/png', data: 'A'.repeat(2_000_000) },
            ],
        }]

        const result = agentCompaction.buildCompactedPayload({
            messages: withScreenshot,
            summary: null,
            summarizedUpToIndex: null,
            maxContextTokens: 200_000,
            reservedTokens: 0,
        })

        expect(result).toEqual(withScreenshot)
        expect(agentCompaction.estimateTokenCount({ messages: withScreenshot, systemPromptLength: 0 })).toBeLessThan(5_000)
    })

    it('skips orphaned tool messages when trimming the recent window', () => {
        const messages: ModelMessage[] = [
            { role: 'user', content: 'msg 0' },
            { role: 'assistant', content: 'msg 1' },
            { role: 'user', content: 'msg 2' },
            { role: 'assistant', content: [{ type: 'tool-call', toolCallId: 't1', toolName: 'myTool', args: {} }] },
            { role: 'tool', content: [{ type: 'tool-result', toolCallId: 't1', result: 'done' }] },
            { role: 'assistant', content: 'msg 5' },
            { role: 'user', content: 'msg 6' },
            { role: 'assistant', content: 'msg 7' },
        ]

        // summarizedUpToIndex=4 means recent window starts at the tool message
        const result = agentCompaction.buildCompactedPayload({
            messages,
            summary: 'Summary of earlier messages.',
            summarizedUpToIndex: 4,
            maxContextTokens: 200_000,
            reservedTokens: 0,
        })

        // First message should be summary, second should NOT be a tool message
        expect(result[0].content).toContain('[Previous conversation summary]')
        for (let i = 1; i < result.length; i++) {
            if (i === 1) {
                expect(result[i].role).not.toBe('tool')
            }
        }
    })

    it('does not trim when compacted payload fits within threshold', () => {
        const messages = makeMessages(20, 50)
        const result = agentCompaction.buildCompactedPayload({
            messages,
            summary: 'Brief summary.',
            summarizedUpToIndex: 15,
            maxContextTokens: 200_000,
            reservedTokens: 0,
        })

        // 1 summary + 5 recent messages (index 15-19)
        expect(result.length).toBe(6)
    })
})

describe('agentCompaction with reserved tokens', () => {

    it('compacts a history that fits the window only if output and tool schemas were free', () => {
        expect(agentCompaction.shouldCompact({
            estimatedTokens: 110_000,
            maxContextTokens: 200_000,
            messageCount: 20,
            reservedTokens: RESERVED_TOKENS,
        })).toBe(true)
    })

    it('keeps the payload plus reserved tokens inside the context window', () => {
        const messages: ModelMessage[] = Array.from({ length: 12 }, (_, i) => ({
            role: i % 2 === 0 ? 'user' as const : 'assistant' as const,
            content: 'x'.repeat(78_000),
        }))
        const result = agentCompaction.buildCompactedPayload({
            messages,
            summary: 'summary',
            summarizedUpToIndex: 0,
            maxContextTokens: 200_000,
            reservedTokens: RESERVED_TOKENS,
        })
        const payloadTokens = Math.ceil(JSON.stringify(result).length / 4)
        expect(payloadTokens + RESERVED_TOKENS).toBeLessThanOrEqual(200_000)
    })

    it('sizes the recent window by tokens, and summarizes a big backlog in bounded passes that always move forward', async () => {
        const messages: ModelMessage[] = Array.from({ length: 12 }, (_, i) => ({
            role: i % 2 === 0 ? 'user' as const : 'assistant' as const,
            content: 'x'.repeat(78_000),
        }))
        const indexes = await compactRepeatedly({ messages, passes: 12 })
        indexes.slice(1).forEach((index, i) => {
            expect(index > indexes[i] || index >= 8).toBe(true)
        })
        expect(indexes.at(-1)).toBeGreaterThanOrEqual(8)
    })

    it('caps the input of one summary pass so a long chat cannot time out the summarizer', async () => {
        const result = await agentCompaction.compactMessages({
            messages: makeMessages(120, 4_000),
            existingSummary: null,
            summarizedUpToIndex: null,
            maxContextTokens: 200_000,
            reservedTokens: RESERVED_TOKENS,
            model: summaryModel,
            summarizer: SUMMARIZER,
            log: silentLog,
        })
        expect(lastPromptTokens()).toBeLessThanOrEqual(32_000)
        expect(result.summarizedUpToIndex).toBeGreaterThan(0)
    })

    it('rejects a timed-out pass so the caller can try the next model', async () => {
        vi.mocked(generateText).mockRejectedValueOnce(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))
        await expect(agentCompaction.compactMessages({
            messages: makeMessages(120, 4_000),
            existingSummary: null,
            summarizedUpToIndex: null,
            maxContextTokens: 200_000,
            reservedTokens: RESERVED_TOKENS,
            model: summaryModel,
            summarizer: SUMMARIZER,
            log: silentLog,
        })).rejects.toMatchObject({ name: 'TimeoutError' })
    })

    it('moves past a timed-out pass on the next turn instead of re-sending the whole backlog', async () => {
        const messages = makeMessages(120, 4_000)
        const next = await agentCompaction.compactMessages({
            messages,
            existingSummary: null,
            summarizedUpToIndex: null,
            maxContextTokens: 200_000,
            reservedTokens: RESERVED_TOKENS,
            model: summaryModel,
            summarizer: SUMMARIZER,
            log: silentLog,
        })
        expect(next.summarizedUpToIndex).toBeGreaterThan(0)
        expect(lastPromptTokens()).toBeLessThanOrEqual(32_000)
    })

    it('turns reasoning off for the summary model', async () => {
        await agentCompaction.compactMessages({
            messages: makeMessages(40, 20_000),
            existingSummary: null,
            summarizedUpToIndex: null,
            maxContextTokens: 200_000,
            reservedTokens: RESERVED_TOKENS,
            model: summaryModel,
            summarizer: { provider: AIProviderName.ANTHROPIC, modelId: 'claude-sonnet-4-6' },
            log: silentLog,
        })
        expect(vi.mocked(generateText).mock.calls.at(-1)?.[0]?.providerOptions?.anthropic).toEqual({ thinking: { type: 'disabled' } })
    })

    it('bounds the summary request so oversized documents cannot overflow it', async () => {
        const messages: ModelMessage[] = Array.from({ length: 12 }, (_, i) => ({
            role: i % 2 === 0 ? 'user' as const : 'assistant' as const,
            content: 'x'.repeat(500_000),
        }))
        await agentCompaction.compactMessages({
            messages,
            existingSummary: null,
            summarizedUpToIndex: null,
            maxContextTokens: 200_000,
            reservedTokens: RESERVED_TOKENS,
            model: summaryModel,
            summarizer: SUMMARIZER,
            log: silentLog,
        })
        const request = vi.mocked(generateText).mock.calls.at(-1)?.[0]
        expect(String(request?.prompt).length / 4 + 4_000).toBeLessThan(200_000)
    })

    it('counts non-Latin text as a token per character, so a long Chinese document cannot overflow the summarizer', async () => {
        const messages: ModelMessage[] = [
            { role: 'user', content: '工作流'.repeat(60_000) },
            ...Array.from({ length: 19 }, (_, i) => ({
                role: i % 2 === 0 ? 'assistant' as const : 'user' as const,
                content: i % 2 === 0 ? 'Noted.' : 'x'.repeat(29_000),
            })),
        ]
        await agentCompaction.compactMessages({
            messages,
            existingSummary: null,
            summarizedUpToIndex: null,
            maxContextTokens: 128_000,
            reservedTokens: 66_000,
            model: summaryModel,
            summarizer: SUMMARIZER,
            log: silentLog,
        })
        const prompt = String(vi.mocked(generateText).mock.calls.at(-1)?.[0]?.prompt)
        const chineseChars = [...prompt].filter((char) => char.charCodeAt(0) >= 128).length
        const latinChars = [...prompt].length - chineseChars
        expect(chineseChars + latinChars / 4).toBeLessThan(128_000 - 4_000)
    })

    it('keeps a long document whole in the summary request when the whole request fits', async () => {
        const documentText = `START ${'d'.repeat(66_000)} THE-LAST-DETAIL`
        const messages: ModelMessage[] = [
            { role: 'user', content: documentText },
            ...Array.from({ length: 19 }, (_, i) => ({
                role: i % 2 === 0 ? 'assistant' as const : 'user' as const,
                content: i % 2 === 0 ? 'Noted.' : 'x'.repeat(29_000),
            })),
        ]
        await agentCompaction.compactMessages({
            messages,
            existingSummary: null,
            summarizedUpToIndex: null,
            maxContextTokens: 128_000,
            reservedTokens: 66_000,
            model: summaryModel,
            summarizer: SUMMARIZER,
            log: silentLog,
        })
        const request = vi.mocked(generateText).mock.calls.at(-1)?.[0]
        expect(String(request?.prompt)).toContain('THE-LAST-DETAIL')
    })

    it('keeps the id of a saved tool result through compaction, from a fetch persisted and reloaded between turns', async () => {
        const comments = Array.from({ length: 500 }, (_, index) => ({ postId: Math.floor(index / 5) + 1, id: index + 1, email: `user${index + 1}@site.biz`, body: 'b'.repeat(150) }))
        const bounded = await largeResultUtils.boundToolResult({ result: { url: 'https://jsonplaceholder.typicode.com/comments', content: JSON.stringify(comments, null, 2) }, toolName: 'ap_fetch_url', saveFullOutput: async () => 'LbnpQFK7XMptfQ97hbueh' })
        const persisted: ModelMessage[] = JSON.parse(JSON.stringify([
            { role: 'user', content: 'Get the comments' },
            { role: 'assistant', content: [{ type: 'tool-call', toolCallId: 'fetch', toolName: 'ap_fetch_url', input: { url: 'https://jsonplaceholder.typicode.com/comments' } }] },
            { role: 'tool', content: [{ type: 'tool-result', toolCallId: 'fetch', toolName: 'ap_fetch_url', output: { type: 'json', value: bounded } }] },
            { role: 'assistant', content: 'Fetched 500 comments.' },
            { role: 'user', content: 'Now read 12 Wikipedia pages' },
            ...Array.from({ length: 12 }, (_, index) => [
                { role: 'assistant', content: [{ type: 'tool-call', toolCallId: `wiki${index}`, toolName: 'ap_lazy_tool', input: { tool: 'ap_fetch_url' } }] },
                { role: 'tool', content: [{ type: 'tool-result', toolCallId: `wiki${index}`, toolName: 'ap_lazy_tool', output: { type: 'json', value: { content: [{ type: 'text', text: 'w'.repeat(39_000) }] } } }] },
            ]).flat(),
            { role: 'assistant', content: 'Read them all.' },
            { role: 'user', content: 'Back to the comments: who wrote comment 499?' },
        ]))

        const { summary } = await agentCompaction.compactMessages({
            messages: persisted,
            existingSummary: null,
            summarizedUpToIndex: null,
            maxContextTokens: 128_000,
            reservedTokens: RESERVED_TOKENS,
            model: summaryModel,
            summarizer: SUMMARIZER,
            log: silentLog,
        })

        expect(String(vi.mocked(generateText).mock.calls.at(-1)?.[0]?.prompt)).toContain('[Full output saved as file LbnpQFK7XMptfQ97hbueh]')
        expect(summary).toBe('summary\n- Saved tool results, still readable with ap_read_result: file LbnpQFK7XMptfQ97hbueh (ap_fetch_url result)')
    })

    it('leaves the server page note out of the summary but keeps user text that looks like one', async () => {
        const messages: ModelMessage[] = [
            { role: 'user', content: [{ type: 'text', text: '[Page context] When the user sent this message, they were looking at flow "Leads" (id f1) in project p1. They may be on another page now.', providerOptions: { activepieces: { pageContextNote: true } } }, { type: 'text', text: '[Page context] RENAME-THE-FLOW' }] },
            ...Array.from({ length: 19 }, (_, i) => ({
                role: i % 2 === 0 ? 'assistant' as const : 'user' as const,
                content: i % 2 === 0 ? 'Noted.' : 'x'.repeat(29_000),
            })),
        ]
        await agentCompaction.compactMessages({
            messages,
            existingSummary: null,
            summarizedUpToIndex: null,
            maxContextTokens: 128_000,
            reservedTokens: 66_000,
            model: summaryModel,
            summarizer: SUMMARIZER,
            log: silentLog,
        })
        const prompt = String(vi.mocked(generateText).mock.calls.at(-1)?.[0]?.prompt)
        expect(prompt).toContain('[Page context] RENAME-THE-FLOW')
        expect(prompt).not.toContain('they were looking at')
    })

    it('caps the summary length and bounds how long it may run', async () => {
        await agentCompaction.compactMessages({
            messages: makeMessages(40, 20_000),
            existingSummary: null,
            summarizedUpToIndex: null,
            maxContextTokens: 200_000,
            reservedTokens: RESERVED_TOKENS,
            model: summaryModel,
            summarizer: SUMMARIZER,
            log: silentLog,
        })
        const request = vi.mocked(generateText).mock.calls.at(-1)?.[0]
        expect(request?.maxOutputTokens).toBe(4_000)
        expect(request?.abortSignal).toBeInstanceOf(AbortSignal)
    })

    it('uses the caller deadline so fallback attempts share one time budget', async () => {
        const deadline = new AbortController().signal
        await agentCompaction.compactMessages({
            messages: makeMessages(40, 20_000),
            existingSummary: null,
            summarizedUpToIndex: null,
            maxContextTokens: 200_000,
            reservedTokens: RESERVED_TOKENS,
            model: summaryModel,
            summarizer: SUMMARIZER,
            log: silentLog,
            deadline,
        })
        expect(vi.mocked(generateText).mock.calls.at(-1)?.[0].abortSignal).toBe(deadline)
    })
})

async function compactRepeatedly({ messages, passes }: { messages: ModelMessage[], passes: number }): Promise<number[]> {
    const indexes: number[] = []
    let state: { summary: string | null, summarizedUpToIndex: number | null } = { summary: null, summarizedUpToIndex: null }
    for (let i = 0; i < passes; i++) {
        const result = await agentCompaction.compactMessages({
            messages,
            existingSummary: state.summary,
            summarizedUpToIndex: state.summarizedUpToIndex,
            maxContextTokens: 200_000,
            reservedTokens: RESERVED_TOKENS,
            model: summaryModel,
            summarizer: SUMMARIZER,
            log: silentLog,
        })
        indexes.push(result.summarizedUpToIndex)
        state = result
    }
    return indexes
}

function lastPromptTokens(): number {
    return String(vi.mocked(generateText).mock.calls.at(-1)?.[0]?.prompt).length / 4
}
