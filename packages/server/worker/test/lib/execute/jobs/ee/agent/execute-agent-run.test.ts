import { AgentRunSource } from '@activepieces/shared'
import { describe, expect, it } from 'vitest'
import { UNATTENDED_WEB_TOOLS } from '../../../../../../src/lib/execute/jobs/ee/agent/agent-tool-policy'
import { stepResultFrom } from '../../../../../../src/lib/execute/jobs/ee/agent/agent-step-result'
import { decideLoopAction, shouldRetryStream, stepEndsWithReply } from '../../../../../../src/lib/execute/jobs/ee/agent/run-agent-turn'

describe('decideLoopAction', () => {
    it('finishes when a normal step produced visible output', () => {
        expect(decideLoopAction({ finishReason: 'stop', endedWithReply: true, continuations: 0, emptyContinuations: 0 })).toBe('finish')
        expect(decideLoopAction({ finishReason: 'tool-calls', endedWithReply: true, continuations: 0, emptyContinuations: 0 })).toBe('finish')
    })

    it('nudges (continue_empty) when a step produced no visible output, within the cap', () => {
        expect(decideLoopAction({ finishReason: 'stop', endedWithReply: false, continuations: 0, emptyContinuations: 0 })).toBe('continue_empty')
        expect(decideLoopAction({ finishReason: 'stop', endedWithReply: false, continuations: 0, emptyContinuations: 1 })).toBe('continue_empty')
    })

    it('stops nudging empty steps once the empty cap is reached', () => {
        expect(decideLoopAction({ finishReason: 'stop', endedWithReply: false, continuations: 0, emptyContinuations: 2 })).toBe('finish')
    })

    it('auto-continues on truncation until the truncation cap', () => {
        expect(decideLoopAction({ finishReason: 'length', endedWithReply: false, continuations: 0, emptyContinuations: 0 })).toBe('continue_truncation')
        expect(decideLoopAction({ finishReason: 'length', endedWithReply: true, continuations: 2, emptyContinuations: 0 })).toBe('continue_truncation')
    })

    it('finishes once the truncation cap is reached', () => {
        expect(decideLoopAction({ finishReason: 'length', endedWithReply: false, continuations: 3, emptyContinuations: 0 })).toBe('finish')
    })

    it('treats truncation as higher priority than emptiness', () => {
        expect(decideLoopAction({ finishReason: 'length', endedWithReply: false, continuations: 0, emptyContinuations: 2 })).toBe('continue_truncation')
    })
})

describe('stepEndsWithReply', () => {
    it('is false for a thinking-only final step after earlier tool calls', () => {
        expect(stepEndsWithReply({ text: '', toolCallCount: 0 })).toBe(false)
        expect(stepEndsWithReply({ text: '  \n', toolCallCount: 0 })).toBe(false)
    })

    it('is true when the final step has text or calls a tool', () => {
        expect(stepEndsWithReply({ text: 'Renamed the step.', toolCallCount: 0 })).toBe(true)
        expect(stepEndsWithReply({ text: '', toolCallCount: 1 })).toBe(true)
    })
})

describe('shouldRetryStream', () => {
    it('retries once when the stream fails before any visible output', () => {
        expect(shouldRetryStream({ producedVisibleOutput: false, streamRetries: 0 })).toBe(true)
    })

    it('does not retry after the single retry has been used', () => {
        expect(shouldRetryStream({ producedVisibleOutput: false, streamRetries: 1 })).toBe(false)
    })

    it('never retries once visible output was already streamed (avoids duplicate content)', () => {
        expect(shouldRetryStream({ producedVisibleOutput: true, streamRetries: 0 })).toBe(false)
    })
})

describe('stepResultFrom', () => {
    const text = (value: string) => ({ type: 'text' as const, text: value })
    const at = '2026-08-05T00:00:00.000Z'

    it('projects the transcript into the step blocks the run viewer reads', () => {
        const result = stepResultFrom({ tools: [], prompt: 'do it', uiParts: [text('done')], timestamp: at })

        expect(result.status).toBe('COMPLETED')
        expect(result.prompt).toBe('do it')
        expect(result.steps).toEqual([{ type: 'MARKDOWN', markdown: 'done' }])
    })

    it('keeps the partial answer when the turn did not finish, and says it failed', () => {
        const result = stepResultFrom({ tools: [], prompt: 'do it', uiParts: [text('half')], timestamp: at, failure: 'ran out of room' })

        expect(result.status).toBe('FAILED')
        expect(result.steps).toHaveLength(2)
    })

    it('drops empty text so a blank block never reaches the flow', () => {
        const result = stepResultFrom({ tools: [], prompt: 'do it', uiParts: [text('   ')], timestamp: at })

        expect(result.steps).toEqual([])
    })

    it('drops the steps that would push the result past what a resume payload should carry', () => {
        const many = Array.from({ length: 40 }, () => text('x'.repeat(10_000)))

        const result = stepResultFrom({ tools: [], prompt: 'do it', uiParts: many, timestamp: at })

        expect(result.steps.length).toBeLessThan(many.length)
        expect(JSON.stringify(result.steps.at(-1))).toContain('not shown here')
    })
})

describe('stepResultFrom — an incomplete turn stops the flow step', () => {
    const at = '2026-08-05T00:00:00.000Z'

    it('carries the reason as the failure the run-agent action throws, so later steps do not run on partial output', () => {
        const result = stepResultFrom({ tools: [], prompt: 'do it', uiParts: [], timestamp: at, failure: 'The agent run was stopped before it finished' })

        expect(result.status).toBe('FAILED')
        expect(result.failure).toBe('The agent run was stopped before it finished')
    })
})

describe('stepResultFrom — a failed tool call must not read as success', () => {
    const at = '2026-08-05T00:00:00.000Z'
    const failedCall = {
        type: 'tool-call' as const,
        toolCallId: 'call-1',
        toolName: 'send_email',
        input: { to: 'a@b.c' },
        status: 'error' as const,
        errorText: 'mailbox full',
    }

    it('marks the whole result failed when any tool call errored', () => {
        const result = stepResultFrom({ tools: [], prompt: 'send it', uiParts: [failedCall], timestamp: at })

        expect(result.status).toBe('FAILED')
    })

    it('carries the error text so a later step can see what went wrong', () => {
        const result = stepResultFrom({ tools: [], prompt: 'send it', uiParts: [failedCall], timestamp: at })

        expect(JSON.stringify(result.steps[0])).toContain('mailbox full')
    })
})

describe('stepResultFrom — a configured action keeps its identity in the run viewer', () => {
    const at = '2026-08-06T00:00:00.000Z'
    const call = {
        type: 'tool-call' as const,
        toolCallId: 'call-1',
        toolName: 'send_email',
        input: {},
        status: 'completed' as const,
    }
    const tools = [{
        type: 'PIECE' as const,
        toolName: 'send_email',
        pieceMetadata: { pieceName: '@activepieces/piece-gmail', pieceVersion: '0.1.0', actionName: 'send_email' },
    }]

    it('projects a configured call as a piece, so the timeline shows the action not a bare name', () => {
        const result = stepResultFrom({ prompt: 'send it', uiParts: [call], timestamp: at, tools })

        expect(result.steps[0]).toMatchObject({ toolCallType: 'PIECE', pieceName: '@activepieces/piece-gmail', actionName: 'send_email' })
    })

    it('falls back to unknown for a call that was not one of the configured tools', () => {
        const result = stepResultFrom({ prompt: 'send it', uiParts: [{ ...call, toolName: 'ap_web_search' }], timestamp: at, tools })

        expect(result.steps[0]).toMatchObject({ toolCallType: 'UNKNOWN' })
    })
})

describe('stepResultFrom — structured output reaches the flow', () => {
    const at = '2026-08-07T00:00:00.000Z'

    it('carries the structured result the agent reported', () => {
        const result = stepResultFrom({ prompt: 'summarise', uiParts: [], timestamp: at, tools: [], structuredOutput: { sentiment: 'positive', score: 8 } })

        expect(result.structuredOutput).toEqual({ sentiment: 'positive', score: 8 })
    })

    it('carries it even when the run failed, and lets the flow continue since later steps have what they need', () => {
        const result = stepResultFrom({ prompt: 'summarise', uiParts: [], timestamp: at, tools: [], structuredOutput: { score: 1 }, failure: 'ran out of room' })

        expect(result.structuredOutput).toEqual({ score: 1 })
        expect(result.status).toBe('FAILED')
        expect(result).not.toHaveProperty('failure')
    })

    it('omits the key entirely when the step configured no fields', () => {
        const result = stepResultFrom({ prompt: 'summarise', uiParts: [], timestamp: at, tools: [] })

        expect(result).not.toHaveProperty('structuredOutput')
        expect(result).not.toHaveProperty('failure')
    })
})

describe('stepResultFrom — a partial transcript is not a finished one', () => {
    it('reports in progress while the run is still going, so the timeline does not say Done', () => {
        const result = stepResultFrom({ tools: [], prompt: 'do it', uiParts: [], timestamp: '2026-08-07T00:00:00.000Z', stillRunning: true })

        expect(result.status).toBe('IN_PROGRESS')
    })
})

describe('UNATTENDED_WEB_TOOLS — the unattended set is listed, not subtracted', () => {
    it('names only tools that need nobody present', () => {
        expect(UNATTENDED_WEB_TOOLS).toEqual(['ap_fetch_url', 'ap_web_search', 'ap_scrape_url'])
    })

    it('excludes every tool that asks the user something', () => {
        for (const chatTool of ['ap_show_connection_picker', 'ap_show_quick_replies', 'ap_discover_action_auth', 'ap_execute_action', 'ap_run_code', 'ap_explore_data', 'ap_list_across_projects']) {
            expect(UNATTENDED_WEB_TOOLS).not.toContain(chatTool)
        }
    })
})
