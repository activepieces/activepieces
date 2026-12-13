import { AIProviderName } from '@activepieces/core-utils'
import { ACTIVEPIECES_CHAT_TIERS, PersistedAgentPartType, PersistedToolCallStatus } from '@activepieces/shared'
import { ModelMessage } from 'ai'
import { describe, expect, it, vi } from 'vitest'
import { agentAiUtils } from '../src/agent-ai-utils'
import { largeResultUtils } from '../src/large-result-utils'
import { modelCatalog } from '../src/model-catalog'

const { sanitizeTruncatedAssistantTail } = agentAiUtils

describe('sanitizeTruncatedAssistantTail', () => {
    it('returns messages unchanged when the last message is not an assistant message', () => {
        const messages: ModelMessage[] = [
            { role: 'assistant', content: [{ type: 'tool-call', toolCallId: 'call_1', toolName: 'ap_research_pieces', input: {} }] },
            { role: 'tool', content: [{ type: 'tool-result', toolCallId: 'call_1', toolName: 'ap_research_pieces', output: { type: 'json', value: { ok: true } } }] },
        ]
        expect(sanitizeTruncatedAssistantTail(messages)).toEqual(messages)
    })

    it('drops a dangling tool-call with no matching tool-result', () => {
        const messages: ModelMessage[] = [
            {
                role: 'assistant',
                content: [
                    { type: 'text', text: 'Setting things up.' },
                    { type: 'tool-call', toolCallId: 'call_truncated', toolName: 'ap_show_questions', input: {} },
                ],
            },
        ]
        const result = sanitizeTruncatedAssistantTail(messages)
        expect(result).toHaveLength(1)
        expect(result[0].content).toEqual([{ type: 'text', text: 'Setting things up.' }])
    })

    it('keeps a tool-call that has a matching tool-result', () => {
        const messages: ModelMessage[] = [
            {
                role: 'assistant',
                content: [
                    { type: 'tool-call', toolCallId: 'call_done', toolName: 'ap_get_piece_props', input: {} },
                ],
            },
            { role: 'tool', content: [{ type: 'tool-result', toolCallId: 'call_done', toolName: 'ap_get_piece_props', output: { type: 'json', value: {} } }] },
        ]
        expect(sanitizeTruncatedAssistantTail(messages)).toEqual(messages)
    })

    it('drops truncated reasoning parts from the final assistant message', () => {
        const messages: ModelMessage[] = [
            {
                role: 'assistant',
                content: [
                    { type: 'reasoning', text: 'I was thinking about…' },
                    { type: 'text', text: 'Partial answer' },
                ],
            },
        ]
        const result = sanitizeTruncatedAssistantTail(messages)
        expect(result[0].content).toEqual([{ type: 'text', text: 'Partial answer' }])
    })

    it('drops the final assistant message entirely when nothing valid remains', () => {
        const messages: ModelMessage[] = [
            { role: 'user', content: 'hello' },
            {
                role: 'assistant',
                content: [
                    { type: 'reasoning', text: 'truncated thinking only' },
                    { type: 'tool-call', toolCallId: 'call_x', toolName: 'ap_build_flow', input: {} },
                ],
            },
        ]
        const result = sanitizeTruncatedAssistantTail(messages)
        expect(result).toEqual([{ role: 'user', content: 'hello' }])
    })

    it('leaves earlier completed messages untouched', () => {
        const earlierAssistant: ModelMessage = {
            role: 'assistant',
            content: [
                { type: 'reasoning', text: 'complete signed thinking' },
                { type: 'tool-call', toolCallId: 'call_a', toolName: 'ap_research_pieces', input: {} },
            ],
        }
        const toolResult: ModelMessage = {
            role: 'tool',
            content: [{ type: 'tool-result', toolCallId: 'call_a', toolName: 'ap_research_pieces', output: { type: 'json', value: {} } }],
        }
        const truncatedTail: ModelMessage = {
            role: 'assistant',
            content: [{ type: 'reasoning', text: 'cut off mid-thought' }],
        }
        const result = sanitizeTruncatedAssistantTail([earlierAssistant, toolResult, truncatedTail])
        expect(result).toEqual([earlierAssistant, toolResult])
    })

    it('returns messages unchanged when the final assistant message has string content', () => {
        const messages: ModelMessage[] = [
            { role: 'assistant', content: 'plain text answer' },
        ]
        expect(sanitizeTruncatedAssistantTail(messages)).toEqual(messages)
    })

    it('does not mutate the input array or its messages', () => {
        const messages: ModelMessage[] = [
            {
                role: 'assistant',
                content: [
                    { type: 'text', text: 'keep' },
                    { type: 'reasoning', text: 'drop' },
                ],
            },
        ]
        const snapshot = JSON.parse(JSON.stringify(messages))
        sanitizeTruncatedAssistantTail(messages)
        expect(messages).toEqual(snapshot)
    })
})

describe('collectStepMessages', () => {
    const listCall: ModelMessage = {
        role: 'assistant',
        content: [{ type: 'tool-call', toolCallId: 'call_list', toolName: 'ap_list_tables', input: {} }],
    }
    const listResult: ModelMessage = {
        role: 'tool',
        content: [{ type: 'tool-result', toolCallId: 'call_list', toolName: 'ap_list_tables', output: { type: 'json', value: { tables: ['leads', 'orders'] } } }],
    }
    const finalText: ModelMessage = {
        role: 'assistant',
        content: [{ type: 'text', text: 'That table does not exist yet — want me to create it?' }],
    }

    it('joins every step, since each step holds only its own messages', () => {
        const steps = [
            { response: { messages: [listCall, listResult] } },
            { response: { messages: [finalText] } },
        ]

        expect(agentAiUtils.collectStepMessages(steps)).toEqual([listCall, listResult, finalText])
    })

    it('returns an empty array when there are no steps', () => {
        expect(agentAiUtils.collectStepMessages([])).toEqual([])
    })
})

describe('buildStepParts — tool call status', () => {
    it('saves a call that threw as an error with its message, and one the SDK refused to run as an error', () => {
        const content = [
            { type: 'tool-call', toolCallId: 'ran', toolName: 'ap_web_search', input: { query: 'a' } },
            { type: 'tool-result', toolCallId: 'ran', toolName: 'ap_web_search', output: { type: 'json', value: { answer: 'ok' } } },
            { type: 'tool-call', toolCallId: 'threw', toolName: 'mcp__crm__create_record', input: { name: 'b' } },
            { type: 'tool-error', toolCallId: 'threw', toolName: 'mcp__crm__create_record', error: new Error('MCP tool timed out') },
            { type: 'tool-call', toolCallId: 'refused', toolName: 'ap_web_search', input: { query: 'c' }, invalid: true },
            { type: 'tool-error', toolCallId: 'refused', toolName: 'ap_web_search' },
            { type: 'tool-call', toolCallId: 'unanswered', toolName: 'ap_web_search', input: { query: 'd' } },
        ]

        const statuses = agentAiUtils.buildStepParts({ content }).flatMap((part) => part.type === PersistedAgentPartType.TOOL_CALL ? [[part.toolCallId, part.status, part.errorText]] : [])

        expect(statuses).toEqual([
            ['ran', PersistedToolCallStatus.COMPLETED, undefined],
            ['threw', PersistedToolCallStatus.ERROR, 'MCP tool timed out'],
            ['refused', PersistedToolCallStatus.ERROR, undefined],
            ['unanswered', PersistedToolCallStatus.ERROR, undefined],
        ])
    })
})

describe('buildStepParts — ap_lazy_tool', () => {
    it('persists a wrapped call under the inner tool name and input', () => {
        const content = [
            { type: 'tool-call', toolCallId: 'w1', toolName: 'ap_lazy_tool', input: { tool: 'ap_add_step', input: { stepName: 'step_1' } } },
            { type: 'tool-result', toolCallId: 'w1', toolName: 'ap_lazy_tool', output: { type: 'json', value: { ok: true } } },
        ]

        const [part] = agentAiUtils.buildStepParts({ content })

        expect(part).toMatchObject({ type: PersistedAgentPartType.TOOL_CALL, toolName: 'ap_add_step', input: { stepName: 'step_1' } })
    })

    it('turns a thinking-status call into a status part, not a tool card', () => {
        const content = [
            { type: 'tool-call', toolCallId: 's1', toolName: 'ap_update_thinking_status', input: { status: 'I will wire up Slack' } },
            { type: 'tool-result', toolCallId: 's1', toolName: 'ap_update_thinking_status', output: { type: 'json', value: { success: true } } },
        ]

        expect(agentAiUtils.buildStepParts({ content })).toEqual([{ type: PersistedAgentPartType.THINKING_STATUS, text: 'I will wire up Slack' }])
    })
})

describe('buildStepParts — receipt title', () => {
    const run = ({ toolName, input }: { toolName: string, input: Record<string, unknown> }): Record<string, unknown> | undefined => {
        const content = [
            { type: 'tool-call', toolCallId: 'r1', toolName, input },
            { type: 'tool-result', toolCallId: 'r1', toolName, output: { type: 'json', value: { content: [{ type: 'text', text: 'ok' }] } } },
        ]
        return agentAiUtils.buildStepParts({ content }).find((part) => part.type === PersistedAgentPartType.ACTION_RECEIPT)
    }
    const action = { pieceName: '@activepieces/piece-google-sheets', actionName: 'insert_row' }

    it('saves the resultTitle of a direct call as the receipt title, and leaves doneTitle out of it', () => {
        const receipt = run({ toolName: 'ap_execute_action', input: { ...action, doneTitle: 'Added a row', resultTitle: '  Added 6 leads to the Leads sheet ' } })

        expect(receipt).toMatchObject({ title: 'Added 6 leads to the Leads sheet' })
    })

    it('saves the resultTitle of a lazy call, set inside input or on the call', () => {
        const inside = run({ toolName: 'ap_lazy_tool', input: { tool: 'ap_execute_action', input: { ...action, resultTitle: 'Added 6 leads' } } })
        const outside = run({ toolName: 'ap_lazy_tool', input: { tool: 'ap_execute_action', resultTitle: 'Added 7 leads', input: action } })

        expect([inside?.['title'], outside?.['title']]).toEqual(['Added 6 leads', 'Added 7 leads'])
    })

    it.each([
        { name: 'blank', input: { ...action, resultTitle: '   ' } },
        { name: 'missing', input: { ...action, doneTitle: 'Added a row' } },
    ])('leaves the title key out when it is $name', ({ input }) => {
        expect(run({ toolName: 'ap_execute_action', input })).not.toHaveProperty('title')
    })
})

describe('buildStepParts — ap_set_build_plan', () => {
    it('emits a build-plan part carrying the buildId from output and the plan from input', () => {
        const content = [
            {
                type: 'tool-call',
                toolCallId: 'call_plan',
                toolName: 'ap_set_build_plan',
                input: {
                    phase: 'building',
                    flowName: 'Lead triage',
                    steps: [{ id: 'trigger', label: 'Gmail trigger', status: 'done' }],
                },
            },
            {
                type: 'tool-result',
                toolCallId: 'call_plan',
                toolName: 'ap_set_build_plan',
                output: { type: 'json', value: { ok: true, buildId: 'build_1' } },
            },
        ]
        const parts = agentAiUtils.buildStepParts({ content })
        const buildPlanPart = parts.find((p) => p.type === 'build-plan')
        expect(buildPlanPart).toBeDefined()
        expect(buildPlanPart).toMatchObject({
            type: 'build-plan',
            buildId: 'build_1',
            data: {
                phase: 'building',
                flowName: 'Lead triage',
                steps: [{ id: 'trigger', label: 'Gmail trigger', status: 'done' }],
            },
        })
    })

    it('saves the plan the tool computed from the built flow over the model input', () => {
        const content = [
            { type: 'tool-call', toolCallId: 'call_plan', toolName: 'ap_set_build_plan', input: { phase: 'done', flowName: 'Lead triage', steps: [{ id: 'trigger', label: 'Planned', status: 'pending' }] } },
            { type: 'tool-result', toolCallId: 'call_plan', toolName: 'ap_set_build_plan', output: { type: 'json', value: { ok: true, buildId: 'build_1', plan: { phase: 'done', flowName: 'Lead triage', flowId: 'flow_1', steps: [{ id: 'flow_1:0', label: 'New email', status: 'done' }] } } } },
        ]
        const buildPlanPart = agentAiUtils.buildStepParts({ content }).find((p) => p.type === 'build-plan')
        expect(buildPlanPart).toMatchObject({ data: { flowId: 'flow_1', steps: [{ id: 'flow_1:0', label: 'New email', status: 'done' }] } })
    })

    it('does not emit a build-plan part when the output has no buildId', () => {
        const content = [
            {
                type: 'tool-call',
                toolCallId: 'call_plan',
                toolName: 'ap_set_build_plan',
                input: { phase: 'detecting', flowName: 'X', steps: [{ id: 'a', label: 'A', status: 'pending' }] },
            },
            {
                type: 'tool-result',
                toolCallId: 'call_plan',
                toolName: 'ap_set_build_plan',
                output: { type: 'json', value: { ok: true } },
            },
        ]
        const parts = agentAiUtils.buildStepParts({ content })
        expect(parts.find((p) => p.type === 'build-plan')).toBeUndefined()
    })
})

describe('buildStepParts — ap_run_code', () => {
    it('emits a file part for each produced file in the tool output', () => {
        const content = [
            {
                type: 'tool-call',
                toolCallId: 'call_code',
                toolName: 'ap_run_code',
                input: { title: 'Resize image', code: 'export const code = async () => ({})' },
            },
            {
                type: 'tool-result',
                toolCallId: 'call_code',
                toolName: 'ap_run_code',
                output: {
                    type: 'json',
                    value: {
                        text: '✅ Code ran. Returned 1 file(s) to the user: small.png.',
                        producedFiles: [
                            { fileId: 'file_1', url: 'https://api.example.com/v1/files/file_1?token=x', mediaType: 'image/png', fileName: 'small.png', byteSize: 1234 },
                        ],
                    },
                },
            },
        ]
        const parts = agentAiUtils.buildStepParts({ content })
        const filePart = parts.find((p) => p.type === 'file')
        expect(filePart).toMatchObject({
            type: 'file',
            toolCallId: 'call_code',
            fileId: 'file_1',
            url: 'https://api.example.com/v1/files/file_1?token=x',
            mediaType: 'image/png',
            fileName: 'small.png',
            byteSize: 1234,
            title: 'Resize image',
        })
    })

    it('does not emit a file part when no files were produced', () => {
        const content = [
            {
                type: 'tool-call',
                toolCallId: 'call_code',
                toolName: 'ap_run_code',
                input: { code: 'export const code = async () => ({ result: 4 })' },
            },
            {
                type: 'tool-result',
                toolCallId: 'call_code',
                toolName: 'ap_run_code',
                output: { type: 'json', value: { text: '✅ Code ran.\n\n{"result":4}', producedFiles: [] } },
            },
        ]
        const parts = agentAiUtils.buildStepParts({ content })
        expect(parts.find((p) => p.type === 'file')).toBeUndefined()
    })

    it('keeps the file cards of a cut result by reading the files from the uncut output', () => {
        const producedFiles = [{ fileId: 'file_1', url: `https://api.example.com/v1/files/file_1?token=${'t'.repeat(300)}`, mediaType: 'text/csv', fileName: 'rows.csv', byteSize: 99 }]
        const cutOutput = { content: [{ type: 'text', text: '✅ Code ran.' }, { type: 'text', text: '[Output cut: showing about 39000 of 80000 chars.]' }] }
        const content = [
            { type: 'tool-call', toolCallId: 'call_code', toolName: 'ap_run_code', input: { code: 'export const code = async () => ({})' } },
            { type: 'tool-result', toolCallId: 'call_code', toolName: 'ap_run_code', output: { type: 'json', value: cutOutput } },
        ]
        const parts = agentAiUtils.buildStepParts({ content, rawOutputs: new Map([['call_code', { text: '✅ Code ran.', producedFiles }]]) })

        expect(parts.find((p) => p.type === 'file')).toMatchObject({ type: 'file', fileId: 'file_1', fileName: 'rows.csv' })
        expect(parts.find((p) => p.type === PersistedAgentPartType.TOOL_CALL)).toMatchObject({ output: cutOutput })
    })
})

function toolResults({ count, chars, toolName = 'ap_explore_data' }: { count: number, chars: number, toolName?: string }): ModelMessage[] {
    return Array.from({ length: count }, (_, i): ModelMessage => ({
        role: 'tool',
        content: [{ type: 'tool-result', toolCallId: `c${i}`, toolName, output: { type: 'text', value: String(i).padEnd(chars, 'z') } }],
    }))
}

function clearedCount(messages: ModelMessage[]): number {
    return messages.filter((message) => JSON.stringify(message).includes('cleared to save context')).length
}

describe('clearStaleToolOutputs', () => {
    const maxContextTokens = 10_000
    const systemPromptLength = 0

    it('leaves the history alone while it is under the trigger', () => {
        const messages = toolResults({ count: 4, chars: 5_000 })
        expect(agentAiUtils.clearStaleToolOutputs({ messages, clearBefore: 0, maxContextTokens, systemPromptLength })).toEqual({ messages, clearBefore: 0 })
    })

    it('never clears small results, however many there are', () => {
        const messages = toolResults({ count: 300, chars: 500 })
        expect(agentAiUtils.clearStaleToolOutputs({ messages, clearBefore: 0, maxContextTokens, systemPromptLength }).clearBefore).toBe(0)
    })

    it('clears the oldest heavy results and keeps the recent ones', () => {
        const messages = toolResults({ count: 10, chars: 4_000 })
        const cleared = agentAiUtils.clearStaleToolOutputs({ messages, clearBefore: 0, maxContextTokens, systemPromptLength })

        expect(cleared.clearBefore).toBe(8)
        expect(cleared.messages).toHaveLength(10)
        expect(clearedCount(cleared.messages)).toBe(8)
        expect(cleared.messages.slice(8)).toEqual(messages.slice(8))
    })

    it('keeps pinned schema results', () => {
        const messages = [...toolResults({ count: 2, chars: 5_000, toolName: 'ap_get_piece_props' }), ...toolResults({ count: 10, chars: 5_000 })]
        const cleared = agentAiUtils.clearStaleToolOutputs({ messages, clearBefore: 0, maxContextTokens, systemPromptLength })
        expect(cleared.messages.slice(0, 2)).toEqual(messages.slice(0, 2))
    })

    it('changes nothing when clearing would free too little', () => {
        const messages = toolResults({ count: 10, chars: 5_000 })
        const config = { ...agentAiUtils.TOOL_OUTPUT_CLEARING, minFreedRatio: 2 }
        expect(agentAiUtils.clearStaleToolOutputs({ messages, clearBefore: 0, maxContextTokens, systemPromptLength, config })).toEqual({ messages, clearBefore: 0 })
    })

    it('keeps cleared messages byte-identical across later steps until the next batch', () => {
        const messages = toolResults({ count: 10, chars: 5_000 })
        const first = agentAiUtils.clearStaleToolOutputs({ messages, clearBefore: 0, maxContextTokens, systemPromptLength })
        const later = agentAiUtils.clearStaleToolOutputs({ messages: [...messages, ...toolResults({ count: 3, chars: 100 })], clearBefore: first.clearBefore, maxContextTokens, systemPromptLength })

        expect(later.clearBefore).toBe(first.clearBefore)
        expect(JSON.stringify(later.messages.slice(0, 10))).toBe(JSON.stringify(first.messages))
    })

    it('never clears a newest result larger than the keep budget', () => {
        const messages = [...toolResults({ count: 5, chars: 40_000 }), ...toolResults({ count: 1, chars: 130_000 })]
        const cleared = agentAiUtils.clearStaleToolOutputs({ messages, clearBefore: 0, maxContextTokens: 32_000, systemPromptLength })

        expect(cleared.clearBefore).toBe(5)
        expect(clearedCount(cleared.messages)).toBe(5)
        expect(cleared.messages[5]).toEqual(messages[5])
    })

    it('never clears any parallel result of the newest step', () => {
        const parallel: ModelMessage = {
            role: 'tool',
            content: toolResults({ count: 4, chars: 40_000 }).flatMap((message) => Array.isArray(message.content) ? message.content : []),
        }
        const messages = [...toolResults({ count: 4, chars: 40_000 }), parallel]
        const cleared = agentAiUtils.clearStaleToolOutputs({ messages, clearBefore: 0, maxContextTokens: 32_000, systemPromptLength })

        expect(cleared.clearBefore).toBe(4)
        expect(clearedCount(cleared.messages)).toBe(4)
        expect(cleared.messages[4]).toEqual(parallel)
    })

    it('points a cleared result at its saved file', async () => {
        const bounded = await largeResultUtils.boundToolResult({ result: { content: [{ type: 'text', text: 'x'.repeat(80_000) }] }, toolName: 'ap_explore_data', saveFullOutput: async () => 'file_9' })
        const messages: ModelMessage[] = [
            { role: 'tool', content: [{ type: 'tool-result', toolCallId: 's', toolName: 'ap_explore_data', output: { type: 'json', value: JSON.parse(JSON.stringify(bounded)) } }] },
            ...toolResults({ count: 10, chars: 5_000 }),
        ]
        const cleared = agentAiUtils.clearStaleToolOutputs({ messages, clearBefore: 0, maxContextTokens, systemPromptLength })
        expect(cleared.messages[0]).toEqual({ role: 'tool', content: [{ type: 'tool-result', toolCallId: 's', toolName: 'ap_explore_data', output: { type: 'text', value: '[Earlier ap_explore_data result cleared to save context. Its full output is still saved: read it with ap_read_result({ fileId: "file_9" }) instead of calling the tool again.]' } }] })
    })

    it('points a cleared web fetch at its saved file after the history is persisted and reloaded', async () => {
        const comments = Array.from({ length: 500 }, (_, index) => ({ postId: Math.floor(index / 5) + 1, id: index + 1, email: `user${index + 1}@site.biz`, body: 'b'.repeat(150) }))
        const bounded = await largeResultUtils.boundToolResult({ result: { url: 'https://jsonplaceholder.typicode.com/comments', content: JSON.stringify(comments, null, 2) }, toolName: 'ap_fetch_url', saveFullOutput: async () => 'LbnpQFK7XMptfQ97hbueh' })
        const reloaded: ModelMessage[] = JSON.parse(JSON.stringify([
            { role: 'tool', content: [{ type: 'tool-result', toolCallId: 'fetch', toolName: 'ap_fetch_url', output: { type: 'json', value: bounded } }] },
            ...toolResults({ count: 12, chars: 39_000 }),
        ]))
        const cleared = agentAiUtils.clearStaleToolOutputs({ messages: reloaded, clearBefore: 0, maxContextTokens, systemPromptLength })
        expect(JSON.stringify(cleared.messages[0])).toContain('read it with ap_read_result({ fileId: \\"LbnpQFK7XMptfQ97hbueh\\" })')
    })

    it('returns the same clearing on repeated calls over the same and over copied outputs', () => {
        const messages = toolResults({ count: 10, chars: 4_000 })
        const first = agentAiUtils.clearStaleToolOutputs({ messages, clearBefore: 0, maxContextTokens, systemPromptLength })
        const again = agentAiUtils.clearStaleToolOutputs({ messages, clearBefore: 0, maxContextTokens, systemPromptLength })
        const copied = agentAiUtils.clearStaleToolOutputs({ messages: structuredClone(messages), clearBefore: 0, maxContextTokens, systemPromptLength })

        expect(again).toEqual(first)
        expect(copied).toEqual(first)
        expect(first.clearBefore).toBe(8)
    })

    it('asks for a fresh call when a cleared result was not saved', () => {
        const messages: ModelMessage[] = [
            { role: 'tool', content: [{ type: 'tool-result', toolCallId: 's', toolName: 'ap_explore_data', output: { type: 'text', value: 'x'.repeat(40_000) } }] },
            ...toolResults({ count: 10, chars: 5_000 }),
        ]
        const cleared = agentAiUtils.clearStaleToolOutputs({ messages, clearBefore: 0, maxContextTokens, systemPromptLength })
        expect(cleared.messages[0]).toEqual({ role: 'tool', content: [{ type: 'tool-result', toolCallId: 's', toolName: 'ap_explore_data', output: { type: 'text', value: '[Earlier ap_explore_data result cleared to save context. Call the tool again if you need it.]' } }] })
    })
})

describe('estimateTokenCount', () => {
    it('grows with message size and system prompt length', () => {
        const small = agentAiUtils.estimateTokenCount({ messages: [{ role: 'user', content: 'hi' }], systemPromptLength: 0 })
        const large = agentAiUtils.estimateTokenCount({ messages: [{ role: 'user', content: 'x'.repeat(4000) }], systemPromptLength: 4000 })
        expect(large).toBeGreaterThan(small)
    })
})

describe('buildProviderOptions', () => {
    const THINKING_BUDGET = 5_000
    const REASONING_OPTIONAL = 'anthropic/claude-haiku-4.5'
    const REASONING_NATIVE = 'google/gemini-3.8-flash'

    const reasoningFor = ({ provider, modelId, disableThinking }: { provider: AIProviderName, modelId: string, disableThinking: boolean }) =>
        agentAiUtils.buildProviderOptions({ provider, thinkingBudget: THINKING_BUDGET, modelId, disableThinking }).openrouter?.reasoning

    for (const provider of [AIProviderName.ACTIVEPIECES, AIProviderName.OPENROUTER]) {
        it(`switches reasoning off on ${provider} for a model documented to allow it`, () => {
            expect(reasoningFor({ provider, modelId: REASONING_OPTIONAL, disableThinking: true })).toEqual({ enabled: false })
        })

        it(`never asks ${provider} to switch reasoning off on a reasoning-native model`, () => {
            const reasoning = reasoningFor({ provider, modelId: REASONING_NATIVE, disableThinking: true })
            expect(reasoning).not.toHaveProperty('enabled')
            expect(reasoning).not.toMatchObject({ effort: 'none' })
            expect(reasoning).toEqual({ effort: 'minimal' })
        })

        it(`spends the tier's thinking budget on ${provider} when thinking is on`, () => {
            expect(reasoningFor({ provider, modelId: REASONING_NATIVE, disableThinking: false })).toEqual({ max_tokens: THINKING_BUDGET })
        })
    }

    it('leaves every default tier model on the zero-reasoning path it runs on today', () => {
        for (const tier of ACTIVEPIECES_CHAT_TIERS) {
            expect(reasoningFor({ provider: AIProviderName.ACTIVEPIECES, modelId: tier.modelId, disableThinking: true }), tier.modelId).toEqual({ enabled: false })
        }
    })

    it('turns thinking off on Anthropic, where disabling it is legal', () => {
        const options = agentAiUtils.buildProviderOptions({ provider: AIProviderName.ANTHROPIC, thinkingBudget: THINKING_BUDGET, modelId: REASONING_OPTIONAL, disableThinking: true })
        expect(options.anthropic?.thinking).toEqual({ type: 'disabled' })
    })

    it('turns thinking off on Bedrock, where disabling it is legal', () => {
        const options = agentAiUtils.buildProviderOptions({ provider: AIProviderName.BEDROCK, thinkingBudget: THINKING_BUDGET, modelId: REASONING_OPTIONAL, disableThinking: true })
        expect(options.anthropic?.thinking).toEqual({ type: 'disabled' })
    })

    for (const provider of [AIProviderName.ANTHROPIC, AIProviderName.BEDROCK]) {
        for (const modelId of ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-opus-4-8', 'claude-opus-4-7', 'claude-haiku-5-5', 'claude-mythos-5-1', 'anthropic.claude-opus-5-5', 'claude-fable-5-1']) {
            it(`keeps ${modelId} on ${provider} thinking at low effort instead of sending disabled`, () => {
                const options = agentAiUtils.buildProviderOptions({ provider, thinkingBudget: THINKING_BUDGET, modelId, disableThinking: true })
                expect(options.anthropic).toEqual({ thinking: { type: 'adaptive' }, effort: 'low' })
            })

            it(`never sends a thinking budget to ${modelId} on ${provider}`, () => {
                const options = agentAiUtils.buildProviderOptions({ provider, thinkingBudget: THINKING_BUDGET, modelId, disableThinking: false })
                expect(options.anthropic).toEqual({ thinking: { type: 'adaptive' } })
            })
        }
    }

    it('still spends the tier budget on an Anthropic model that takes one', () => {
        const options = agentAiUtils.buildProviderOptions({ provider: AIProviderName.ANTHROPIC, thinkingBudget: THINKING_BUDGET, modelId: 'claude-sonnet-4-6', disableThinking: false })
        expect(options.anthropic?.thinking).toEqual({ type: 'enabled', budgetTokens: THINKING_BUDGET })
    })

    it('leaves the ephemeral prompt cache in place beside the reasoning directive', () => {
        const options = agentAiUtils.buildProviderOptions({ provider: AIProviderName.ACTIVEPIECES, thinkingBudget: THINKING_BUDGET, modelId: REASONING_OPTIONAL, disableThinking: true })
        expect(options.openrouter?.cache_control).toEqual({ type: 'ephemeral' })
    })

    for (const provider of [AIProviderName.ACTIVEPIECES, AIProviderName.OPENROUTER]) {
        it(`maps the tier's thinking budget to an effort level GLM accepts on ${provider}, since it ignores a token budget`, () => {
            const effortAt = (thinkingBudget: number, disableThinking = false) => agentAiUtils.buildProviderOptions({ provider, thinkingBudget, modelId: 'z-ai/glm-5.3', disableThinking }).openrouter?.reasoning
            expect(effortAt(5_000)).toEqual({ effort: 'low' })
            expect(effortAt(10_000)).toEqual({ effort: 'high' })
            expect(effortAt(20_000)).toEqual({ effort: 'high' })
            expect(effortAt(20_000, true)).toEqual({ effort: 'low' })
        })

        it(`switches DeepSeek reasoning off with effort none on ${provider}`, () => {
            const reasoning = agentAiUtils.buildProviderOptions({ provider, thinkingBudget: THINKING_BUDGET, modelId: 'deepseek/deepseek-v4.1-flash', disableThinking: true }).openrouter?.reasoning
            expect(reasoning).toEqual({ effort: 'none' })
        })
    }

    it('sends nothing for a provider that does not take a reasoning directive', () => {
        expect(agentAiUtils.buildProviderOptions({ provider: AIProviderName.GOOGLE, thinkingBudget: THINKING_BUDGET, modelId: 'gemini-2.5-flash', disableThinking: true })).toEqual({})
    })
})

describe('a message transform never hands the provider an empty history', () => {
    const onlyThinking: ModelMessage[] = [
        { role: 'assistant', content: [{ type: 'reasoning', text: 'weighing it up' }] } as unknown as ModelMessage,
    ]

    it('sends a plain nudge rather than nothing when stripping reasoning empties the turn', () => {
        const stripped = agentAiUtils.stripThinkingBlocks(onlyThinking, AIProviderName.ANTHROPIC)

        expect(stripped).toHaveLength(1)
        expect(stripped[0].role).toBe('user')
        expect(JSON.stringify(stripped)).not.toContain('reasoning')
    })

    it('does the same for a truncated tail, rather than replaying a message that cannot be replayed', () => {
        const sanitized = sanitizeTruncatedAssistantTail(onlyThinking)

        expect(sanitized).toHaveLength(1)
        expect(sanitized[0].role).toBe('user')
        expect(JSON.stringify(sanitized)).not.toContain('reasoning')
    })

    it('never replays an unresolved tool call as the last thing the model sees', () => {
        const danglingCall: ModelMessage[] = [
            { role: 'assistant', content: [{ type: 'tool-call', toolCallId: 'never-answered', toolName: 'ap_web_search', input: {} }] } as unknown as ModelMessage,
        ]

        const sanitized = sanitizeTruncatedAssistantTail(danglingCall)

        expect(JSON.stringify(sanitized)).not.toContain('never-answered')
    })

    it('still drops a spent reasoning message when a real one survives beside it', () => {
        const withRealContent: ModelMessage[] = [
            { role: 'user', content: 'do the thing' },
            { role: 'assistant', content: [{ type: 'reasoning', text: 'weighing it up' }] } as unknown as ModelMessage,
        ]

        const stripped = agentAiUtils.stripThinkingBlocks(withRealContent, AIProviderName.ANTHROPIC)

        expect(stripped).toHaveLength(1)
        expect(stripped[0].role).toBe('user')
    })
})

const catalogOf = (byId: Record<string, number>) => ({
    lookup: ({ modelId }: { modelId: string }) => {
        const stripped = modelId.replace(/^(us|eu|apac|global)\./, '')
        const maxOutputTokens = byId[stripped]
        return maxOutputTokens === undefined ? undefined : { maxOutputTokens }
    },
})

describe('agentAiUtils.affordableOutputTokens', () => {
    const SMART_TIER_THINKING = 10_000

    it('reads through a region-prefixed Bedrock id, which is how the picker spells them', async () => {
        vi.spyOn(modelCatalog, 'load').mockResolvedValue(catalogOf({ 'amazon.nova-pro-v1:0': 10_000 }))

        await expect(agentAiUtils.affordableOutputTokens({
            provider: AIProviderName.BEDROCK,
            modelIds: ['eu.amazon.nova-pro-v1:0'],
            thinkingBudget: SMART_TIER_THINKING,
        })).resolves.toBe(10_000)
    })

    it('keeps the turn inside the smaller ceiling when the fast round runs a different model', async () => {
        vi.spyOn(modelCatalog, 'load').mockResolvedValue(catalogOf({ 'amazon.nova-pro-v1:0': 10_000, 'amazon.nova-micro-v1:0': 5_000 }))

        await expect(agentAiUtils.affordableOutputTokens({
            provider: AIProviderName.BEDROCK,
            modelIds: ['eu.amazon.nova-pro-v1:0', 'eu.amazon.nova-micro-v1:0'],
            thinkingBudget: SMART_TIER_THINKING,
        })).resolves.toBe(5_000)
    })

    it('leaves the budget alone for a model the catalog has never heard of', async () => {
        vi.spyOn(modelCatalog, 'load').mockResolvedValue(catalogOf({}))

        await expect(agentAiUtils.affordableOutputTokens({
            provider: AIProviderName.BEDROCK,
            modelIds: ['eu.some.brand-new-model-v9:0'],
            thinkingBudget: SMART_TIER_THINKING,
        })).resolves.toBe(42_000)
    })

    it('caps a Cohere model the catalog has never heard of at the smallest Cohere output limit', async () => {
        vi.spyOn(modelCatalog, 'load').mockResolvedValue(catalogOf({ 'command-a-03-2025': 8_000 }))

        await expect(agentAiUtils.affordableOutputTokens({
            provider: AIProviderName.COHERE,
            modelIds: ['command-a-03-2025'],
            thinkingBudget: SMART_TIER_THINKING,
        })).resolves.toBe(8_000)
        await expect(agentAiUtils.affordableOutputTokens({
            provider: AIProviderName.COHERE,
            modelIds: ['command-z-brand-new'],
            thinkingBudget: SMART_TIER_THINKING,
        })).resolves.toBe(4_000)
    })

    it('does not shrink a turn because the catalog was unreachable', async () => {
        vi.spyOn(modelCatalog, 'load').mockResolvedValue({ lookup: () => undefined })

        await expect(agentAiUtils.affordableOutputTokens({
            provider: AIProviderName.BEDROCK,
            modelIds: ['eu.amazon.nova-pro-v1:0', undefined],
            thinkingBudget: SMART_TIER_THINKING,
        })).resolves.toBe(42_000)
    })
})

describe('agentAiUtils.maxContextTokens', () => {
    const contextCatalogOf = (byId: Record<string, number>) => ({
        lookup: ({ modelId }: { modelId: string }) => modelId in byId ? { contextTokens: byId[modelId] } : undefined,
    })

    it('reads the window of the model itself, not of its provider', async () => {
        vi.spyOn(modelCatalog, 'load').mockResolvedValue(contextCatalogOf({ 'qwen-max': 32_768, 'qwen3-omni-flash': 65_536 }))

        await expect(agentAiUtils.maxContextTokens({ provider: AIProviderName.QWEN, modelId: 'qwen-max' })).resolves.toBe(32_768)
        await expect(agentAiUtils.maxContextTokens({ provider: AIProviderName.QWEN, modelId: 'qwen3-omni-flash' })).resolves.toBe(65_536)
    })

    it('never gives a model more room than its provider window, so a long chat does not cost more per turn', async () => {
        vi.spyOn(modelCatalog, 'load').mockResolvedValue(contextCatalogOf({ 'claude-sonnet-4-6': 1_000_000 }))

        await expect(agentAiUtils.maxContextTokens({ provider: AIProviderName.ANTHROPIC, modelId: 'claude-sonnet-4-6' })).resolves.toBe(200_000)
    })

    it('falls back to the provider window for a model the catalog does not know', async () => {
        vi.spyOn(modelCatalog, 'load').mockResolvedValue(contextCatalogOf({}))

        await expect(agentAiUtils.maxContextTokens({ provider: AIProviderName.ANTHROPIC, modelId: 'claude-brand-new' })).resolves.toBe(200_000)
    })

    it('falls back to the provider window when the catalog lists no window for the model', async () => {
        vi.spyOn(modelCatalog, 'load').mockResolvedValue(contextCatalogOf({ 'gpt-image-2': 0 }))

        await expect(agentAiUtils.maxContextTokens({ provider: AIProviderName.OPENAI, modelId: 'gpt-image-2' })).resolves.toBe(128_000)
    })
})

describe('agentAiUtils.clampOutputTokens', () => {
    const SMART_TIER_THINKING = 10_000

    it('asks for the full budget when no model declares a ceiling', () => {
        expect(agentAiUtils.clampOutputTokens({ thinkingBudget: SMART_TIER_THINKING, ceilings: [undefined, undefined] })).toBe(42_000)
    })

    it('never asks a model for more than it accepts', () => {
        expect(agentAiUtils.clampOutputTokens({ thinkingBudget: SMART_TIER_THINKING, ceilings: [10_000] })).toBe(10_000)
    })

    it('respects the smaller ceiling when the turn spans two models', () => {
        expect(agentAiUtils.clampOutputTokens({ thinkingBudget: SMART_TIER_THINKING, ceilings: [64_000, 8_192] })).toBe(8_192)
    })

    it('leaves a generous ceiling alone rather than raising the ask to meet it', () => {
        expect(agentAiUtils.clampOutputTokens({ thinkingBudget: SMART_TIER_THINKING, ceilings: [200_000] })).toBe(42_000)
    })
})
