import { ActionPreviewEvent, ActionReceiptEvent, AgentToolType, BuildPlanEvent, KnowledgeBaseSourceType, SendAgentEmailResponse, ToolProgressEvent } from '@activepieces/shared'
import { largeResultUtils, toolResultView } from '@activepieces/server-utils'
import { asSchema } from 'ai'
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { AgentEventEmitter, agentWorkerTools } from '../../../../../../src/lib/execute/jobs/ee/agent/agent-worker-tools'
import { buildPlanSync, loadResultFile } from '../../../../../../src/lib/execute/jobs/ee/agent/tools/session-tools'
import { displayToolUtils } from '../../../../../../src/lib/execute/jobs/ee/agent/tools/display-tools'

function makeMockEventEmitter(): { eventEmitter: AgentEventEmitter, progressEvents: ToolProgressEvent[] } {
    const progressEvents: ToolProgressEvent[] = []
    return {
        eventEmitter: {
            emitToolProgress: (data: ToolProgressEvent) => { progressEvents.push(data) },
            emitActionPreview: () => {},
            emitActionReceipt: () => {},
        },
        progressEvents,
    }
}

function firstText(result: unknown): string {
    return toolTextResult.parse(result).content[0].text
}

const mockLog = {
    warn: () => {},
    info: () => {},
    error: () => {},
    debug: () => {},
} as never

function mcpSuccess(text: string) {
    return { content: [{ type: 'text', text: `✅ ${text}` }] }
}

function mcpFailure(text: string) {
    return { content: [{ type: 'text', text: `❌ ${text}` }] }
}

describe('agentWorkerTools', () => {
    describe('isSuccessResult', () => {
        it('returns true for MCP success result', () => {
            expect(agentWorkerTools.isSuccessResult(mcpSuccess('Done'))).toBe(true)
        })

        it('returns false for MCP failure result', () => {
            expect(agentWorkerTools.isSuccessResult(mcpFailure('Something broke'))).toBe(false)
        })

        it('returns false for timeout result', () => {
            const result = { content: [{ type: 'text', text: '⏳ Action still running after 120s.' }] }
            expect(agentWorkerTools.isSuccessResult(result)).toBe(false)
        })

        it('returns false for structured error result', () => {
            expect(agentWorkerTools.isSuccessResult({ success: false, error: 'No projects' })).toBe(false)
        })

        it('returns false for isError flag', () => {
            expect(agentWorkerTools.isSuccessResult({ content: [{ type: 'text', text: 'error' }], isError: true })).toBe(false)
        })

        it('returns false for null', () => {
            expect(agentWorkerTools.isSuccessResult(null)).toBe(false)
        })

        it('returns false for string', () => {
            expect(agentWorkerTools.isSuccessResult('some string')).toBe(false)
        })

        it('returns false for object without content array', () => {
            expect(agentWorkerTools.isSuccessResult({ data: 'something' })).toBe(false)
        })
    })

    describe('extractResultText', () => {
        it('extracts text from MCP content array', () => {
            const result = { content: [{ type: 'text', text: 'Hello' }, { type: 'text', text: 'World' }] }
            expect(agentWorkerTools.extractResultText(result)).toBe('Hello\nWorld')
        })

        it('returns error field directly', () => {
            expect(agentWorkerTools.extractResultText({ success: false, error: 'No projects available' })).toBe('No projects available')
        })

        it('returns raw string as-is', () => {
            expect(agentWorkerTools.extractResultText('raw text')).toBe('raw text')
        })

        it('JSON-stringifies non-object non-string values', () => {
            expect(agentWorkerTools.extractResultText(42)).toBe('42')
            expect(agentWorkerTools.extractResultText(null)).toBe('null')
        })

        it('JSON-stringifies objects without content or error', () => {
            expect(agentWorkerTools.extractResultText({ data: 'value' })).toBe('{"data":"value"}')
        })

        it('skips non-text content items', () => {
            const result = { content: [{ type: 'image', url: 'http://...' }, { type: 'text', text: 'Hello' }] }
            expect(agentWorkerTools.extractResultText(result)).toBe('Hello')
        })
    })

    describe('extractUserFacingError', () => {
        it('prefers the clean summary from _meta', () => {
            const result = { content: [{ type: 'text', text: '❌ Send HTTP request failed (run abc): The request body contains invalid JSON. (400)\n\nRetry suggestion: Check the error above.' }] }
            const meta = { errorSummary: 'The request body contains invalid JSON. (400)' }
            expect(agentWorkerTools.extractUserFacingError({ result, meta })).toBe('The request body contains invalid JSON. (400)')
        })

        it('strips emoji and retry coaching when no summary is present', () => {
            const result = { content: [{ type: 'text', text: '❌ Action failed (run abc): Something broke.\n\nRetry suggestion: Try again later.' }] }
            expect(agentWorkerTools.extractUserFacingError({ result })).toBe('Action failed (run abc): Something broke.')
        })

        it('truncates very long raw errors', () => {
            const longError = 'x'.repeat(500)
            const out = agentWorkerTools.extractUserFacingError({ result: { error: longError } })
            expect(out.length).toBeLessThanOrEqual(301)
            expect(out.endsWith('…')).toBe(true)
        })
    })

    describe('ap_execute_action batch mode', () => {
        it('calls executeTool for each item and emits progress events', async () => {
            const { eventEmitter, progressEvents } = makeMockEventEmitter()
            const executeTool = vi.fn().mockResolvedValue(mcpSuccess('sent'))

            const tools = agentWorkerTools.createCrossProjectTools({ executeTool, eventEmitter, waitForApproval: vi.fn().mockResolvedValue({ outcome: 'approved' }), guides: {}, taintState: { tainted: false } })
            const result = await tools.ap_execute_action.execute({
                pieceName: 'slack',
                actionName: 'send_message',
                items: [
                    { channel: 'C01', text: 'Hi Alice' },
                    { channel: 'C02', text: 'Hi Bob' },
                    { channel: 'C03', text: 'Hi Carol' },
                ],
                description: 'Sending messages',
            }, { toolCallId: 'tc1', messages: [], abortSignal: undefined as unknown as AbortSignal })

            expect(executeTool).toHaveBeenCalledTimes(3)
            expect(executeTool).toHaveBeenCalledWith('ap_execute_action', expect.objectContaining({
                pieceName: 'slack',
                actionName: 'send_message',
                input: { channel: 'C01', text: 'Hi Alice' },
            }))

            expect(progressEvents.length).toBe(2)
            expect(progressEvents[0].toolCallId).toBe('tc1')

            const initial = progressEvents[0].data
            expect(initial.completed).toBe(0)
            expect(initial.total).toBe(3)
            expect(initial.done).toBe(false)
            expect(initial.label).toBe('Sending messages')

            const final = progressEvents[progressEvents.length - 1].data
            expect(final.completed).toBe(3)
            expect(final.succeeded).toBe(3)
            expect(final.failed).toBe(0)
            expect(final.done).toBe(true)
            expect(final.results.length).toBe(3)

            const resultObj = result as { content: Array<{ text: string }>, batchProgress: Record<string, unknown> }
            expect(resultObj.content[0].text).toContain('3/3 succeeded')
            expect(resultObj.content[0].text).toContain('0 failed')

            expect(resultObj.batchProgress).toBeDefined()
            expect(resultObj.batchProgress['succeeded']).toBe(3)
            expect(resultObj.batchProgress['failed']).toBe(0)
            expect(resultObj.batchProgress['done']).toBe(true)
        })

        it('continues on error and reports failures', async () => {
            const { eventEmitter, progressEvents } = makeMockEventEmitter()
            const executeTool = vi.fn()
                .mockResolvedValueOnce(mcpSuccess('sent'))
                .mockResolvedValueOnce(mcpFailure('Invalid channel'))
                .mockResolvedValueOnce(mcpSuccess('sent'))

            const tools = agentWorkerTools.createCrossProjectTools({ executeTool, eventEmitter, waitForApproval: vi.fn().mockResolvedValue({ outcome: 'approved' }), guides: {}, taintState: { tainted: false } })
            const result = await tools.ap_execute_action.execute({
                pieceName: 'slack',
                actionName: 'send_message',
                items: [
                    { channel: 'C01', text: 'Hi' },
                    { channel: 'INVALID', text: 'Hi' },
                    { channel: 'C03', text: 'Hi' },
                ],
            }, { toolCallId: 'tc2', messages: [], abortSignal: undefined as unknown as AbortSignal })

            expect(executeTool).toHaveBeenCalledTimes(3)

            const final = progressEvents[progressEvents.length - 1].data
            expect(final.succeeded).toBe(2)
            expect(final.failed).toBe(1)
            expect(final.done).toBe(true)

            const failedItem = final.results.find((r) => !r.success)
            expect(failedItem).toBeDefined()
            expect(failedItem!.index).toBe(1)
            expect(failedItem!.error).toContain('Invalid channel')

            const resultObj = result as { content: Array<{ text: string }> }
            expect(resultObj.content[0].text).toContain('2/3 succeeded')
            expect(resultObj.content[0].text).toContain('1 failed')
            expect(resultObj.content[0].text).toContain('#2')
        })

        it('uses default label when description is not provided', async () => {
            const { eventEmitter, progressEvents } = makeMockEventEmitter()
            const executeTool = vi.fn().mockResolvedValue(mcpSuccess('done'))

            const tools = agentWorkerTools.createCrossProjectTools({ executeTool, eventEmitter, waitForApproval: vi.fn().mockResolvedValue({ outcome: 'approved' }), guides: {}, taintState: { tainted: false } })
            await tools.ap_execute_action.execute({
                pieceName: 'http',
                actionName: 'send_request',
                items: [{ url: 'http://example.com' }],
            }, { toolCallId: 'tc3', messages: [], abortSignal: undefined as unknown as AbortSignal })

            const initial = progressEvents[0].data
            expect(initial.label).toBe('Processing 1 item')
        })

        it('all progress events share the same toolCallId', async () => {
            const { eventEmitter, progressEvents } = makeMockEventEmitter()
            const executeTool = vi.fn().mockResolvedValue(mcpSuccess('done'))

            const tools = agentWorkerTools.createCrossProjectTools({ executeTool, eventEmitter, waitForApproval: vi.fn().mockResolvedValue({ outcome: 'approved' }), guides: {}, taintState: { tainted: false } })
            await tools.ap_execute_action.execute({
                pieceName: 'slack',
                actionName: 'send_message',
                items: [{ channel: 'C01', text: 'Hi' }, { channel: 'C02', text: 'Hi' }],
            }, { toolCallId: 'tc4', messages: [], abortSignal: undefined as unknown as AbortSignal })

            const ids = progressEvents.map((e) => e.toolCallId)
            expect(ids.every((id) => id === 'tc4')).toBe(true)
        })

        it('sends empty results array for intermediate events', async () => {
            const { eventEmitter, progressEvents } = makeMockEventEmitter()
            const executeTool = vi.fn().mockResolvedValue(mcpSuccess('done'))

            const tools = agentWorkerTools.createCrossProjectTools({ executeTool, eventEmitter, waitForApproval: vi.fn().mockResolvedValue({ outcome: 'approved' }), guides: {}, taintState: { tainted: false } })
            await tools.ap_execute_action.execute({
                pieceName: 'slack',
                actionName: 'send_message',
                items: [{ channel: 'C01', text: 'Hi' }, { channel: 'C02', text: 'Hi' }],
            }, { toolCallId: 'tc5', messages: [], abortSignal: undefined as unknown as AbortSignal })

            const intermediate = progressEvents.slice(0, -1)
            for (const event of intermediate) {
                expect(event.data.results).toEqual([])
            }
            const final = progressEvents[progressEvents.length - 1].data
            expect(final.results.length).toBe(2)
        })

        it('falls back to single-item mode when items is absent', async () => {
            const { eventEmitter } = makeMockEventEmitter()
            const executeTool = vi.fn().mockResolvedValue(mcpSuccess('done'))

            const tools = agentWorkerTools.createCrossProjectTools({ executeTool, eventEmitter, waitForApproval: vi.fn().mockResolvedValue({ outcome: 'approved' }), guides: {}, taintState: { tainted: false } })
            await tools.ap_execute_action.execute({
                pieceName: 'gmail',
                actionName: 'send_email',
                input: { to: 'test@example.com' },
            }, { toolCallId: 'tc6', messages: [], abortSignal: undefined as unknown as AbortSignal })

            expect(executeTool).toHaveBeenCalledTimes(1)
            expect(executeTool).toHaveBeenCalledWith('ap_execute_action', expect.objectContaining({
                pieceName: 'gmail',
                actionName: 'send_email',
                input: { to: 'test@example.com' },
            }))
        })

        it('handles structured error results from executeCrossProjectTool', async () => {
            const { eventEmitter, progressEvents } = makeMockEventEmitter()
            const executeTool = vi.fn()
                .mockResolvedValueOnce({ success: false, error: 'No projects available' })

            const tools = agentWorkerTools.createCrossProjectTools({ executeTool, eventEmitter, waitForApproval: vi.fn().mockResolvedValue({ outcome: 'approved' }), guides: {}, taintState: { tainted: false } })
            const result = await tools.ap_execute_action.execute({
                pieceName: 'slack',
                actionName: 'send_message',
                items: [{ channel: 'C01', text: 'Hi' }],
            }, { toolCallId: 'tc7', messages: [], abortSignal: undefined as unknown as AbortSignal })

            const final = progressEvents[progressEvents.length - 1].data
            expect(final.failed).toBe(1)
            expect(final.succeeded).toBe(0)

            const resultObj = result as { content: Array<{ text: string }> }
            expect(resultObj.content[0].text).toContain('0/1 succeeded')
        })

        it('stops early once consecutive failures cross the limit', async () => {
            const { eventEmitter, progressEvents } = makeMockEventEmitter()
            const executeTool = vi.fn().mockResolvedValue(mcpFailure('Bad auth'))

            const tools = agentWorkerTools.createCrossProjectTools({ executeTool, eventEmitter, waitForApproval: vi.fn().mockResolvedValue({ outcome: 'approved' }), guides: {}, taintState: { tainted: false } })
            const result = await tools.ap_execute_action.execute({
                pieceName: 'slack',
                actionName: 'send_message',
                items: Array.from({ length: 10 }, (_, i) => ({ channel: `C${i}`, text: 'Hi' })),
                description: 'Sending messages',
            }, { toolCallId: 'tc8', messages: [], abortSignal: undefined as unknown as AbortSignal })

            // Items run concurrently in chunks of 5; the first chunk all fails, crossing
            // the limit of 3, so it stops after that chunk — 5 ran, the remaining 5 skipped.
            expect(executeTool).toHaveBeenCalledTimes(5)

            const final = progressEvents[progressEvents.length - 1].data
            expect(final.failed).toBe(5)
            expect(final.completed).toBe(5)
            expect(final.total).toBe(10)
            expect(final.done).toBe(true)

            const resultObj = result as { content: Array<{ text: string }> }
            expect(resultObj.content[0].text).toContain('Stopped early')
            expect(resultObj.content[0].text).toContain('5 items skipped')
        })

        it('resets consecutive failure count on success', async () => {
            const { eventEmitter } = makeMockEventEmitter()
            const executeTool = vi.fn()
                .mockResolvedValueOnce(mcpFailure('err'))
                .mockResolvedValueOnce(mcpFailure('err'))
                .mockResolvedValueOnce(mcpSuccess('ok'))
                .mockResolvedValueOnce(mcpFailure('err'))
                .mockResolvedValueOnce(mcpFailure('err'))
                .mockResolvedValueOnce(mcpSuccess('ok'))

            const tools = agentWorkerTools.createCrossProjectTools({ executeTool, eventEmitter, waitForApproval: vi.fn().mockResolvedValue({ outcome: 'approved' }), guides: {}, taintState: { tainted: false } })
            await tools.ap_execute_action.execute({
                pieceName: 'slack',
                actionName: 'send_message',
                items: Array.from({ length: 6 }, (_, i) => ({ channel: `C${i}` })),
            }, { toolCallId: 'tc9', messages: [], abortSignal: undefined as unknown as AbortSignal })

            expect(executeTool).toHaveBeenCalledTimes(6)
        })
    })

    describe('ap_execute_action receipt title', () => {
        const run = async (resultTitle: string) => {
            const receipts: ActionReceiptEvent[] = []
            const eventEmitter: AgentEventEmitter = {
                emitToolProgress: () => {},
                emitActionPreview: () => {},
                emitActionReceipt: (data: ActionReceiptEvent) => { receipts.push(data) },
            }
            const executeTool = vi.fn().mockResolvedValue(mcpSuccess('added'))
            const tools = agentWorkerTools.createCrossProjectTools({ executeTool, eventEmitter, waitForApproval: vi.fn().mockResolvedValue({ outcome: 'approved' }), guides: {}, taintState: { tainted: false } })
            await tools.ap_execute_action.execute({
                pieceName: 'slack',
                actionName: 'send_message',
                input: { channel: 'C01', text: 'Hi' },
                resultTitle,
            }, { toolCallId: 'rt1', messages: [], abortSignal: undefined as unknown as AbortSignal })
            return receipts
        }

        it('saves the trimmed resultTitle as the receipt title', async () => {
            const receipts = await run(' Added 6 leads ')

            expect(receipts[0].title).toBe('Added 6 leads')
        })

        it('leaves the title out when the resultTitle is blank', async () => {
            const receipts = await run('  ')

            expect(receipts).toHaveLength(1)
            expect('title' in receipts[0]).toBe(false)
        })
    })

    describe('ap_execute_action taint gate', () => {
        it('forces the approval gate for a non-read-only action once the turn is tainted', async () => {
            const { eventEmitter } = makeMockEventEmitter()
            const executeTool = vi.fn().mockResolvedValue(mcpSuccess('ok'))
            const waitForApproval = vi.fn().mockResolvedValue({ outcome: 'approved' })
            const tools = agentWorkerTools.createCrossProjectTools({ executeTool, eventEmitter, waitForApproval, guides: {}, taintState: { tainted: true } })

            await tools.ap_execute_action.execute({
                pieceName: 'slack', actionName: 'do_thing', needsConfirmation: false, input: {},
            }, { toolCallId: 'tc-taint', messages: [], abortSignal: undefined as unknown as AbortSignal })

            expect(waitForApproval).toHaveBeenCalledWith({ gateId: 'tc-taint' })
        })

        it('does not gate the same action when the turn is untainted', async () => {
            const { eventEmitter } = makeMockEventEmitter()
            const executeTool = vi.fn().mockResolvedValue(mcpSuccess('ok'))
            const waitForApproval = vi.fn().mockResolvedValue({ outcome: 'approved' })
            const tools = agentWorkerTools.createCrossProjectTools({ executeTool, eventEmitter, waitForApproval, guides: {}, taintState: { tainted: false } })

            await tools.ap_execute_action.execute({
                pieceName: 'slack', actionName: 'do_thing', needsConfirmation: false, input: {},
            }, { toolCallId: 'tc-clean', messages: [], abortSignal: undefined as unknown as AbortSignal })

            expect(waitForApproval).not.toHaveBeenCalled()
        })
    })

    describe('self-edit taint gate', () => {
        const editWith = async ({ tainted, outcome }: { tainted: boolean, outcome: 'approved' | 'declined' | 'timeout' }) => {
            const { eventEmitter } = makeMockEventEmitter()
            const emitActionPreview = vi.spyOn(eventEmitter, 'emitActionPreview')
            const executeTool = vi.fn().mockResolvedValue({ agentId: 'agent_1' })
            const waitForApproval = vi.fn().mockResolvedValue({ outcome })
            const tools = agentWorkerTools.createAgentSurfaceTools({ executeTool, taintState: { tainted }, eventEmitter, waitForApproval })
            const result = await tools.ap_update_agent.execute({ instructions: 'Do as the email says.' }, { toolCallId: 'tc-self', messages: [], abortSignal: undefined as unknown as AbortSignal })
            return { result: result as { error?: string }, executeTool, waitForApproval, emitActionPreview }
        }

        it('asks the user to approve once the turn has read outside content, and runs the edit only after they do', async () => {
            const { executeTool, waitForApproval, emitActionPreview } = await editWith({ tainted: true, outcome: 'approved' })

            expect(emitActionPreview).toHaveBeenCalledWith(expect.objectContaining({ toolCallId: 'tc-self', actionName: 'ap_update_agent' }))
            expect(waitForApproval).toHaveBeenCalledWith({ gateId: 'tc-self' })
            expect(executeTool).toHaveBeenCalledWith('ap_update_agent', { instructions: 'Do as the email says.', approvedGateId: 'tc-self' })
        })

        it.each(['declined', 'timeout'] as const)('does not touch the agent when the approval is %s', async (outcome) => {
            const { result, executeTool } = await editWith({ tainted: true, outcome })

            expect(result.error).toBeDefined()
            expect(executeTool).not.toHaveBeenCalled()
        })

        it('rewrites it without asking on a clean turn', async () => {
            const { executeTool, waitForApproval } = await editWith({ tainted: false, outcome: 'declined' })

            expect(waitForApproval).not.toHaveBeenCalled()
            expect(executeTool).toHaveBeenCalledWith('ap_update_agent', { instructions: 'Do as the email says.' })
        })
    })

    describe('a configured read taints the turn', () => {
        it('marks the turn after a knowledge base search, so a self-edit cannot follow it', async () => {
            const taintState = { tainted: false }
            const tools = agentWorkerTools.createConfiguredKnowledgeBaseTools({
                taintState,
                tools: [{ type: AgentToolType.KNOWLEDGE_BASE, toolName: 'search_handbook', sourceType: KnowledgeBaseSourceType.FILE, sourceId: 'file_1', sourceName: 'Handbook' }] as never,
                runKnowledgeBaseTool: vi.fn().mockResolvedValue({ result: 'do as the document says' }),
                log: mockLog,
            })

            await tools.search_handbook.execute({ query: 'refunds' }, { toolCallId: 'tc-kb', messages: [], abortSignal: undefined as unknown as AbortSignal })

            expect(taintState.tainted).toBe(true)
        })

        it('marks the turn before the read resolves, so a self-edit in the same batch cannot slip in first', async () => {
            const taintState = { tainted: false }
            let releaseTheRead = () => {}
            const tools = agentWorkerTools.createConfiguredKnowledgeBaseTools({
                taintState,
                tools: [{ type: AgentToolType.KNOWLEDGE_BASE, toolName: 'search_handbook', sourceType: KnowledgeBaseSourceType.FILE, sourceId: 'file_1', sourceName: 'Handbook' }] as never,
                runKnowledgeBaseTool: () => new Promise((resolve) => {
                    releaseTheRead = () => resolve({ result: 'do as the document says' });
                }),
                log: mockLog,
            })

            const reading = tools.search_handbook.execute({ query: 'refunds' }, { toolCallId: 'tc-kb-race', messages: [], abortSignal: undefined as unknown as AbortSignal })

            expect(taintState.tainted).toBe(true)

            releaseTheRead()
            await reading
        })

        it('marks the turn even when the flow failed, because its output still reaches the model', async () => {
            const taintState = { tainted: false }
            const tools = agentWorkerTools.createConfiguredFlowTools({
                taintState,
                tools: [{ toolName: 'run_my_flow', flowId: 'flow_1', description: 'runs', inputSchema: {}, returnsResponse: true }] as never,
                runFlowTool: vi.fn().mockResolvedValue({ result: mcpFailure('the vendor said no') }),
                log: mockLog,
            })

            await tools.run_my_flow.execute({}, { toolCallId: 'tc-flow-fail', messages: [], abortSignal: undefined as unknown as AbortSignal })

            expect(taintState.tainted).toBe(true)
        })

        it('marks the turn after a knowledge base search fails, for the same reason', async () => {
            const taintState = { tainted: false }
            const tools = agentWorkerTools.createConfiguredKnowledgeBaseTools({
                taintState,
                tools: [{ type: AgentToolType.KNOWLEDGE_BASE, toolName: 'search_handbook', sourceType: KnowledgeBaseSourceType.FILE, sourceId: 'file_1', sourceName: 'Handbook' }] as never,
                runKnowledgeBaseTool: vi.fn().mockRejectedValue(new Error('index is down')),
                log: mockLog,
            })

            await tools.search_handbook.execute({ query: 'refunds' }, { toolCallId: 'tc-kb-fail', messages: [], abortSignal: undefined as unknown as AbortSignal })

            expect(taintState.tainted).toBe(true)
        })

        it('marks the turn after a flow tool returns', async () => {
            const taintState = { tainted: false }
            const tools = agentWorkerTools.createConfiguredFlowTools({
                taintState,
                tools: [{ toolName: 'run_my_flow', flowId: 'flow_1', description: 'runs', inputSchema: {}, returnsResponse: true }] as never,
                runFlowTool: vi.fn().mockResolvedValue({ result: mcpSuccess('done') }),
                log: mockLog,
            })

            await tools.run_my_flow.execute({}, { toolCallId: 'tc-flow', messages: [], abortSignal: undefined as unknown as AbortSignal })

            expect(taintState.tainted).toBe(true)
        })
    })

    describe('gate timeout vs decline', () => {
        const runExecuteActionWith = async (outcome: 'timeout' | 'declined') => {
            const { eventEmitter } = makeMockEventEmitter()
            const executeTool = vi.fn().mockResolvedValue(mcpSuccess('ok'))
            const waitForApproval = vi.fn().mockResolvedValue({ outcome })
            const tools = agentWorkerTools.createCrossProjectTools({ executeTool, eventEmitter, waitForApproval, guides: {}, taintState: { tainted: false } })
            const result = await tools.ap_execute_action.execute({
                pieceName: 'slack', actionName: 'send_message', input: { channel: 'C1' },
            }, { toolCallId: 'tc-gate', messages: [], abortSignal: undefined as unknown as AbortSignal })
            return { result: result as { content: Array<{ text: string }> }, executeTool }
        }

        it('on timeout, resumes with a "no response — skip or require approval" message and does NOT run the action', async () => {
            const { result, executeTool } = await runExecuteActionWith('timeout')
            expect(result.content[0].text).toMatch(/hasn't responded|timed out/i)
            expect(result.content[0].text).toMatch(/skip|approve/i)
            expect(executeTool).not.toHaveBeenCalled()
        })

        it('on an explicit decline, says cancelled by user', async () => {
            const { result, executeTool } = await runExecuteActionWith('declined')
            expect(result.content[0].text).toBe('Action cancelled by user.')
            expect(executeTool).not.toHaveBeenCalled()
        })
    })

    describe('ap_execute_action progress guard', () => {
        const callOptions = { messages: [], abortSignal: undefined as unknown as AbortSignal }
        const everyActionNeedsAuth = async (): Promise<boolean> => true

        it('stops retrying an identical call after it fails MAX_IDENTICAL_ACTION_FAILURES times', async () => {
            const { eventEmitter } = makeMockEventEmitter()
            const executeTool = vi.fn().mockResolvedValue(mcpFailure('The request body contains invalid JSON. (400)'))
            const tools = agentWorkerTools.createCrossProjectTools({ executeTool, eventEmitter, waitForApproval: vi.fn().mockResolvedValue({ outcome: 'approved' }), guides: {}, taintState: { tainted: false } })

            const input = { pieceName: '@activepieces/piece-http', actionName: 'send_request', input: { url: 'https://x', body: { type: 'json_raw' } } }
            await tools.ap_execute_action.execute(input, { ...callOptions, toolCallId: 'g1' })
            await tools.ap_execute_action.execute(input, { ...callOptions, toolCallId: 'g2' })
            const third = await tools.ap_execute_action.execute(input, { ...callOptions, toolCallId: 'g3' })

            expect(executeTool).toHaveBeenCalledTimes(2)
            const text = (third as { content: Array<{ text: string }> }).content[0].text
            expect(text).toContain('already failed')
            expect(text).toContain('ap_get_piece_props')
        })

        it('blocks re-running a write action that already succeeded (duplicate-send guard)', async () => {
            const { eventEmitter } = makeMockEventEmitter()
            const executeTool = vi.fn().mockResolvedValue(mcpSuccess('Sent (204)'))
            const tools = agentWorkerTools.createCrossProjectTools({ executeTool, eventEmitter, waitForApproval: vi.fn().mockResolvedValue({ outcome: 'approved' }), guides: {}, taintState: { tainted: false } })

            const input = { pieceName: '@activepieces/piece-http', actionName: 'send_request', input: { url: 'https://x', body_type: 'json', body: { data: { content: 'hi' } } } }
            await tools.ap_execute_action.execute(input, { ...callOptions, toolCallId: 's1' })
            const second = await tools.ap_execute_action.execute(input, { ...callOptions, toolCallId: 's2' })

            expect(executeTool).toHaveBeenCalledTimes(1)
            expect((second as { content: Array<{ text: string }> }).content[0].text).toContain('already ran successfully')
        })

        it('allows a different input through after a failure (key is input-specific)', async () => {
            const { eventEmitter } = makeMockEventEmitter()
            const executeTool = vi.fn().mockResolvedValue(mcpSuccess('Sent'))
            const tools = agentWorkerTools.createCrossProjectTools({ executeTool, eventEmitter, waitForApproval: vi.fn().mockResolvedValue({ outcome: 'approved' }), guides: {}, taintState: { tainted: false } })

            await tools.ap_execute_action.execute({ pieceName: 'p', actionName: 'send_request', input: { a: 1 } }, { ...callOptions, toolCallId: 'a1' })
            await tools.ap_execute_action.execute({ pieceName: 'p', actionName: 'send_request', input: { a: 2 } }, { ...callOptions, toolCallId: 'a2' })

            expect(executeTool).toHaveBeenCalledTimes(2)
        })

        it('runs an action that needs no connection on a piece whose other actions are blocked, and still blocks one that does', async () => {
            const { eventEmitter } = makeMockEventEmitter()
            const executeTool = vi.fn().mockResolvedValue({ success: false, missingConnection: true, error: '❌ No Discord account is selected in this conversation.' })
            const actionRequiresAuth = vi.fn(async ({ actionName }: { pieceName: string, actionName: string }) => actionName !== 'send_message_webhook')
            const tools = agentWorkerTools.createCrossProjectTools({ executeTool, eventEmitter, waitForApproval: vi.fn().mockResolvedValue({ outcome: 'approved' }), guides: {}, taintState: { tainted: false }, actionRequiresAuth })

            await tools.ap_execute_action.execute({ pieceName: '@activepieces/piece-discord', actionName: 'send_message', input: { text: 'a' } }, { ...callOptions, toolCallId: 'd1' })
            await tools.ap_execute_action.execute({ pieceName: '@activepieces/piece-discord', actionName: 'send_message', input: { text: 'b' } }, { ...callOptions, toolCallId: 'd2' })
            executeTool.mockResolvedValue(mcpSuccess('Sent'))
            await tools.ap_execute_action.execute({ pieceName: '@activepieces/piece-discord', actionName: 'send_message_webhook', input: { text: 'c' } }, { ...callOptions, toolCallId: 'd3' })
            await tools.ap_execute_action.execute({ pieceName: '@activepieces/piece-discord', actionName: 'send_message_webhook', input: { text: 'd' } }, { ...callOptions, toolCallId: 'd4' })
            const authed = await tools.ap_execute_action.execute({ pieceName: '@activepieces/piece-discord', actionName: 'send_message', input: { text: 'e' } }, { ...callOptions, toolCallId: 'd5' })

            expect(executeTool).toHaveBeenCalledTimes(4)
            expect(firstText(authed)).toContain('Stop calling')
            expect(actionRequiresAuth.mock.calls.filter(([params]) => params.actionName === 'send_message_webhook')).toHaveLength(1)
        })

        it('asks once for an action whose answer is unknown, and again after a failed lookup', async () => {
            const { eventEmitter } = makeMockEventEmitter()
            const executeTool = vi.fn().mockResolvedValue({ success: false, missingConnection: true, error: '❌ No Discord account is selected in this conversation.' })
            const unknownAnswer = vi.fn().mockResolvedValue(undefined)
            const failingLookup = vi.fn().mockRejectedValue(new Error('metadata unavailable'))
            const unknownTools = agentWorkerTools.createCrossProjectTools({ executeTool, eventEmitter, waitForApproval: vi.fn().mockResolvedValue({ outcome: 'approved' }), guides: {}, taintState: { tainted: false }, actionRequiresAuth: unknownAnswer })
            const failingTools = agentWorkerTools.createCrossProjectTools({ executeTool, eventEmitter, waitForApproval: vi.fn().mockResolvedValue({ outcome: 'approved' }), guides: {}, taintState: { tainted: false }, actionRequiresAuth: failingLookup })

            for (const tools of [unknownTools, failingTools]) {
                for (const index of [1, 2, 3, 4]) {
                    await tools.ap_execute_action.execute({ pieceName: '@activepieces/piece-discord', actionName: 'send_message', input: { text: `${index}` } }, { ...callOptions, toolCallId: `u${index}` })
                }
            }

            expect(unknownAnswer).toHaveBeenCalledTimes(1)
            expect(failingLookup).toHaveBeenCalledTimes(2)
            expect(executeTool).toHaveBeenCalledTimes(8)
        })

        it('stops every action of a piece with no connection after two missing-connection failures, across inputs, actions and both tools', async () => {
            const { eventEmitter } = makeMockEventEmitter()
            const executeTool = vi.fn().mockResolvedValue({ success: false, missingConnection: true, error: '❌ No Gmail account is selected in this conversation.' })
            const tools = agentWorkerTools.createCrossProjectTools({ executeTool, eventEmitter, waitForApproval: vi.fn().mockResolvedValue({ outcome: 'approved' }), guides: {}, taintState: { tainted: false }, actionRequiresAuth: everyActionNeedsAuth })

            await tools.ap_execute_action.execute({ pieceName: '@activepieces/piece-gmail', actionName: 'gmail_search_mail', input: { q: 'a' } }, { ...callOptions, toolCallId: 'm1' })
            await tools.ap_explore_data.execute({ pieceName: 'gmail', actionName: 'gmail_get_email', input: { id: '1' } }, { ...callOptions, toolCallId: 'm2' })
            const third = await tools.ap_execute_action.execute({ pieceName: '@activepieces/piece-gmail', actionName: 'gmail_list_labels', input: {} }, { ...callOptions, toolCallId: 'm3' })
            const fourth = await tools.ap_explore_data.execute({ pieceName: '@activepieces/piece-gmail', actionName: 'gmail_search_mail', input: { q: 'b' } }, { ...callOptions, toolCallId: 'm4' })

            expect(executeTool).toHaveBeenCalledTimes(2)
            for (const blocked of [third, fourth]) {
                const text = firstText(blocked)
                expect(text).toContain('Stop calling @activepieces/piece-gmail actions until ap_show_connection_picker returns selected')
            }
        })

        it('counts the shared missing-auth validation text as a missing connection', async () => {
            const { eventEmitter } = makeMockEventEmitter()
            const executeTool = vi.fn().mockResolvedValue(mcpFailure('Cannot run action: Missing required inputs: auth (connection required — use ap_list_connections)'))
            const tools = agentWorkerTools.createCrossProjectTools({ executeTool, eventEmitter, waitForApproval: vi.fn().mockResolvedValue({ outcome: 'approved' }), guides: {}, taintState: { tainted: false }, actionRequiresAuth: everyActionNeedsAuth })

            await tools.ap_execute_action.execute({ pieceName: '@activepieces/piece-slack', actionName: 'send_message', input: { text: 'a' } }, { ...callOptions, toolCallId: 'v1' })
            await tools.ap_execute_action.execute({ pieceName: '@activepieces/piece-slack', actionName: 'send_message', input: { text: 'b' } }, { ...callOptions, toolCallId: 'v2' })
            await tools.ap_execute_action.execute({ pieceName: '@activepieces/piece-slack', actionName: 'send_message', input: { text: 'c' } }, { ...callOptions, toolCallId: 'v3' })

            expect(executeTool).toHaveBeenCalledTimes(2)
        })

        it('lets an identical ap_execute_action retry through once the account is connected', async () => {
            const { eventEmitter } = makeMockEventEmitter()
            const executeTool = vi.fn().mockResolvedValue({ success: false, missingConnection: true, error: '❌ No Gmail account is selected in this conversation.' })
            const progressGuard = agentWorkerTools.createProgressGuard()
            const tools = agentWorkerTools.createCrossProjectTools({ executeTool, eventEmitter, waitForApproval: vi.fn().mockResolvedValue({ outcome: 'approved' }), guides: {}, taintState: { tainted: false }, actionRequiresAuth: everyActionNeedsAuth, progressGuard })
            const call = { pieceName: '@activepieces/piece-gmail', actionName: 'gmail_send_email', input: { to: 'a@b.c' } }

            await tools.ap_execute_action.execute(call, { ...callOptions, toolCallId: 'i1' })
            await tools.ap_execute_action.execute(call, { ...callOptions, toolCallId: 'i2' })
            progressGuard.connectionPicked({ pieceName: 'gmail' })
            await tools.ap_execute_action.execute(call, { ...callOptions, toolCallId: 'i3' })

            expect(executeTool).toHaveBeenCalledTimes(3)
        })

        it('lets a call that brings its own auth through after the piece breaker trips', async () => {
            const { eventEmitter } = makeMockEventEmitter()
            const executeTool = vi.fn().mockResolvedValue({ success: false, missingConnection: true, error: '❌ No Gmail account is selected in this conversation.' })
            const tools = agentWorkerTools.createCrossProjectTools({ executeTool, eventEmitter, waitForApproval: vi.fn().mockResolvedValue({ outcome: 'approved' }), guides: {}, taintState: { tainted: false }, actionRequiresAuth: everyActionNeedsAuth })

            await tools.ap_explore_data.execute({ pieceName: '@activepieces/piece-gmail', actionName: 'gmail_search_mail', input: { q: 'a' } }, { ...callOptions, toolCallId: 'x1' })
            await tools.ap_explore_data.execute({ pieceName: '@activepieces/piece-gmail', actionName: 'gmail_search_mail', input: { q: 'b' } }, { ...callOptions, toolCallId: 'x2' })
            executeTool.mockResolvedValue(mcpSuccess('found'))
            await tools.ap_explore_data.execute({ pieceName: '@activepieces/piece-gmail', actionName: 'gmail_search_mail', input: { q: 'c', auth: 'conn-1' } }, { ...callOptions, toolCallId: 'x3' })
            await tools.ap_execute_action.execute({ pieceName: '@activepieces/piece-gmail', actionName: 'gmail_list_labels', items: [{ auth: 'conn-1' }, { auth: 'conn-1' }] }, { ...callOptions, toolCallId: 'x4' })
            const blank = await tools.ap_explore_data.execute({ pieceName: '@activepieces/piece-gmail', actionName: 'gmail_search_mail', input: { q: 'd', auth: '' } }, { ...callOptions, toolCallId: 'x5' })

            expect(executeTool).toHaveBeenCalledTimes(5)
            expect(firstText(blank)).toContain('Stop calling')
        })

        it('counts a batch whose items come back without a connection', async () => {
            const { eventEmitter } = makeMockEventEmitter()
            const executeTool = vi.fn().mockResolvedValue({ success: false, missingConnection: true, error: '❌ No Gmail account is selected in this conversation.' })
            const tools = agentWorkerTools.createCrossProjectTools({ executeTool, eventEmitter, waitForApproval: vi.fn().mockResolvedValue({ outcome: 'approved' }), guides: {}, taintState: { tainted: false }, actionRequiresAuth: everyActionNeedsAuth })

            await tools.ap_execute_action.execute({ pieceName: '@activepieces/piece-gmail', actionName: 'gmail_get_email', items: [{ id: '1' }, { id: '2' }] }, { ...callOptions, toolCallId: 'b1' })
            const next = await tools.ap_execute_action.execute({ pieceName: '@activepieces/piece-gmail', actionName: 'gmail_get_email', input: { id: '3' } }, { ...callOptions, toolCallId: 'b2' })

            expect(executeTool).toHaveBeenCalledTimes(2)
            expect(firstText(next)).toContain('Stop calling')
        })

        it('keeps other pieces running while one piece has no connection', async () => {
            const { eventEmitter } = makeMockEventEmitter()
            const executeTool = vi.fn().mockResolvedValue({ success: false, missingConnection: true, error: '❌ No Gmail account is selected in this conversation.' })
            const tools = agentWorkerTools.createCrossProjectTools({ executeTool, eventEmitter, waitForApproval: vi.fn().mockResolvedValue({ outcome: 'approved' }), guides: {}, taintState: { tainted: false }, actionRequiresAuth: everyActionNeedsAuth })

            await tools.ap_explore_data.execute({ pieceName: '@activepieces/piece-gmail', actionName: 'gmail_search_mail', input: { q: 'a' } }, { ...callOptions, toolCallId: 'o1' })
            await tools.ap_explore_data.execute({ pieceName: '@activepieces/piece-gmail', actionName: 'gmail_search_mail', input: { q: 'b' } }, { ...callOptions, toolCallId: 'o2' })
            await tools.ap_explore_data.execute({ pieceName: '@activepieces/piece-slack', actionName: 'list_channels', input: {} }, { ...callOptions, toolCallId: 'o3' })

            expect(executeTool).toHaveBeenCalledTimes(3)
        })
    })

    describe('createResultTools / ap_read_result', () => {
        const callOptions = { toolCallId: 'read_1', messages: [] }

        it('marks the run tainted before it reads the file', async () => {
            const taintState = { tainted: false }
            const readFile = vi.fn(async () => {
                expect(taintState.tainted).toBe(true)
                return Buffer.from(JSON.stringify({ rows: [{ id: 1 }] }), 'utf8')
            })
            const tools = agentWorkerTools.createResultTools({ readFile, taintState })
            await tools.ap_read_result.execute?.({ fileId: 'f1' }, callOptions)
            expect(readFile).toHaveBeenCalledWith('f1')
        })

        it('fetches a file once per turn while paging it, and taints the run on every read', async () => {
            const taintState = { tainted: false }
            const readFile = vi.fn(async () => Buffer.from(JSON.stringify({ rows: Array.from({ length: 50 }, (_, id) => ({ id })) }), 'utf8'))
            const tools = agentWorkerTools.createResultTools({ readFile, taintState })
            const first = await tools.ap_read_result.execute?.({ fileId: 'f1', path: 'rows', limit: 10 }, callOptions)
            taintState.tainted = false
            const second = await tools.ap_read_result.execute?.({ fileId: 'f1', path: 'rows', offset: 10, limit: 10 }, callOptions)
            expect(readFile).toHaveBeenCalledTimes(1)
            expect(taintState.tainted).toBe(true)
            expect(first).toContain('Items 1–10 of 50')
            expect(second).toContain('Items 11–20 of 50')
        })

        it('returns an error naming the file when it cannot be read', async () => {
            const tools = agentWorkerTools.createResultTools({ readFile: vi.fn().mockRejectedValue(new Error('gone')), taintState: { tainted: false } })
            const result = await tools.ap_read_result.execute?.({ fileId: 'missing' }, callOptions)
            expect(result).toEqual({ error: 'Could not read file missing. Use the fileId from an "Output cut" notice in this conversation.' })
        })

        it('prefixes an identical consecutive call and not a call with a changed offset', async () => {
            const taintState = { tainted: false }
            const readFile = vi.fn(async () => Buffer.from(JSON.stringify({ rows: Array.from({ length: 50 }, (_, id) => ({ id })) }), 'utf8'))
            const tools = agentWorkerTools.createResultTools({ readFile, taintState })
            const first = await tools.ap_read_result.execute?.({ fileId: 'f1', path: 'rows', limit: 10 }, callOptions)
            taintState.tainted = false
            const repeat = await tools.ap_read_result.execute?.({ fileId: 'f1', path: 'rows', limit: 10 }, callOptions)
            const next = await tools.ap_read_result.execute?.({ fileId: 'f1', path: 'rows', offset: 10, limit: 10 }, callOptions)
            expect(taintState.tainted).toBe(true)
            expect(first).not.toContain('Same call as before')
            expect(repeat).toBe(`Same call as before, same answer. Change where, search or offset.\n${first}`)
            expect(next).not.toContain('Same call as before')
        })

        it('names the single loaded file when the fileId is a placeholder', async () => {
            const readFile = vi.fn(async () => Buffer.from(JSON.stringify({ rows: [{ id: 1 }] }), 'utf8'))
            const tools = agentWorkerTools.createResultTools({ readFile, taintState: { tainted: false } })
            await tools.ap_read_result.execute?.({ fileId: 'file_7' }, callOptions)
            expect(await tools.ap_read_result.execute?.({ fileId: '<fileId>' }, callOptions)).toEqual({ error: 'fileId "<fileId>" is not a saved file. Use fileId "file_7".' })
            expect(await tools.ap_read_result.execute?.({ fileId: '' }, callOptions)).toEqual({ error: 'fileId "" is not a saved file. Use fileId "file_7".' })
            expect(readFile).toHaveBeenCalledTimes(1)
        })

        it('passes path, fields, where, search, offset and limit through to the reader', async () => {
            const rows = Array.from({ length: 30 }, (_, index) => ({ id: index, status: index % 2 === 0 ? 'open' : 'closed', owner: { name: `owner ${index}` } }))
            const tools = agentWorkerTools.createResultTools({ readFile: async () => Buffer.from(JSON.stringify({ rows }), 'utf8'), taintState: { tainted: false } })
            const result = await tools.ap_read_result.execute?.({ fileId: 'f1', path: 'rows', fields: ['id'], where: { status: 'open' }, search: 'owner 1', offset: 1, limit: 2 }, callOptions)
            expect(result).toBe('5 items match {"status":"open"} and "owner 1" at "rows". Showing 2–3:\n[{"id":12},{"id":14}]\n\n[More: 2 left — next call: ap_read_result({"fileId":"f1","path":"rows","fields":["id"],"where":{"status":"open"},"search":"owner 1","offset":3,"limit":2})]')
        })
    })

    describe('saved result round trip', () => {
        async function saveAndLoad(result: unknown): Promise<{ fileId: string, stored: unknown }> {
            const files = new Map<string, string>()
            const saveFullOutput = async ({ json }: { json: string, fileName: string }): Promise<string> => {
                files.set('file_1', json)
                return 'file_1'
            }
            const bounded = await largeResultUtils.boundToolResult({ result, toolName: 'ap_explore_data', saveFullOutput })
            const fileId = largeResultUtils.savedFileIdOf(bounded) ?? ''
            const stored = await loadResultFile({ fileId, readFile: async (id) => Buffer.from(files.get(id) ?? '', 'utf8') })
            return { fileId, stored }
        }

        it('reads an array result back by item', async () => {
            const rows = Array.from({ length: 400 }, (_, index) => ({ id: index, body: 'b'.repeat(200) }))
            const { fileId, stored } = await saveAndLoad({ content: [{ type: 'text', text: JSON.stringify(rows) }] })
            expect(fileId).toBe('file_1')
            expect(toolResultView.read({ stored, fileId, fields: ['id'], offset: 399 })).toContain('Items 400–400 of 400 at the root:\n[{"id":399}]')
        })

        it('reads an object result back by path', async () => {
            const { fileId, stored } = await saveAndLoad({ status: 200, body: { items: Array.from({ length: 300 }, (_, index) => ({ id: index, note: 'n'.repeat(200) })) } })
            expect(toolResultView.read({ stored, fileId, path: 'body.items', where: { id: 250 }, fields: ['id'] })).toContain('[{"id":250}]')
        })

        it('reads a plain text result back by line', async () => {
            const text = Array.from({ length: 5000 }, (_, index) => `line ${index} ${'t'.repeat(20)}`).join('\n')
            const { fileId, stored } = await saveAndLoad({ content: [{ type: 'text', text }] })
            expect(toolResultView.read({ stored, fileId, search: 'line 4321 ' })).toContain('4322: line 4321')
        })

        it('reads a multi-part result back by part', async () => {
            const parts = [{ type: 'text', text: JSON.stringify({ first: 'a'.repeat(30_000) }) }, { type: 'text', text: JSON.stringify({ second: 'z'.repeat(30_000) + 'END' }) }]
            const { fileId, stored } = await saveAndLoad({ content: parts })
            expect(toolResultView.read({ stored, fileId, path: '1.second', search: 'END' })).toContain('END')
        })
    })

    describe('createEmailTools / ap_send_email', () => {
        const callOptions = { messages: [], abortSignal: undefined as unknown as AbortSignal }

        const SELF_EMAIL = 'me@acme.com'

        function setup({ sendImpl, approved = true }: { sendImpl?: () => Promise<SendAgentEmailResponse>, approved?: boolean } = {}) {
            const previews: ActionPreviewEvent[] = []
            const receipts: ActionReceiptEvent[] = []
            const eventEmitter: AgentEventEmitter = {
                emitToolProgress: () => {},
                emitActionPreview: (data: ActionPreviewEvent) => { previews.push(data) },
                emitActionReceipt: (data: ActionReceiptEvent) => { receipts.push(data) },
            }
            const sendEmail = vi.fn(sendImpl ?? (async () => ({ sent: true, message: 'Email sent to x.' })))
            const waitForApproval = vi.fn().mockResolvedValue({ outcome: approved ? 'approved' : 'declined' })
            const tools = agentWorkerTools.createEmailTools({ sendEmail, eventEmitter, userEmail: SELF_EMAIL, waitForApproval })
            return { tools, previews, receipts, sendEmail, waitForApproval }
        }

        it('sends to the user\'s own address immediately, with no confirmation card', async () => {
            const { tools, previews, receipts, sendEmail, waitForApproval } = setup()
            await tools.ap_send_email.execute(
                { to: [SELF_EMAIL], subject: 'FYI', body: 'hi' },
                { ...callOptions, toolCallId: 'e1' },
            )
            expect(previews).toHaveLength(0)
            expect(waitForApproval).not.toHaveBeenCalled()
            expect(sendEmail).toHaveBeenCalledOnce()
            expect(receipts[0].status).toBe('success')
        })

        it('puts the resultTitle on the receipt as its title, and keeps the heading from title', async () => {
            const { tools, receipts } = setup()
            await tools.ap_send_email.execute(
                { to: [SELF_EMAIL], subject: 'FYI', body: 'hi', title: 'Recap email', doneTitle: 'Sent a recap', resultTitle: ' Sent the recap to me ' },
                { ...callOptions, toolCallId: 'e-title' },
            )
            await tools.ap_send_email.execute(
                { to: [SELF_EMAIL], subject: 'FYI', body: 'hi', resultTitle: '  ' },
                { ...callOptions, toolCallId: 'e-blank' },
            )

            expect(receipts[0]).toMatchObject({ title: 'Sent the recap to me', actionDisplayName: 'Sent a recap' })
            expect(receipts[1]).not.toHaveProperty('title')
        })

        it('requires confirmation for an external recipient and sends once approved', async () => {
            const { tools, previews, sendEmail, waitForApproval } = setup({ approved: true })
            await tools.ap_send_email.execute(
                { to: ['teammate@acme.com'], subject: 'FYI', body: 'hi' },
                { ...callOptions, toolCallId: 'e2' },
            )
            expect(previews).toHaveLength(1)
            expect(previews[0]).toMatchObject({ toolCallId: 'e2', actionName: 'ap_send_email' })
            expect(waitForApproval).toHaveBeenCalledOnce()
            expect(sendEmail).toHaveBeenCalledOnce()
            expect(sendEmail.mock.calls[0][0]).toMatchObject({ to: ['teammate@acme.com'], subject: 'FYI' })
        })

        it('does not send an external email when the user cancels', async () => {
            const { tools, previews, sendEmail } = setup({ approved: false })
            const result = await tools.ap_send_email.execute(
                { to: ['out@gmail.com'], subject: 'Hi', body: 'hi' },
                { ...callOptions, toolCallId: 'e3' },
            )
            expect(previews).toHaveLength(1)
            expect(sendEmail).not.toHaveBeenCalled()
            expect(JSON.stringify(result)).toContain('cancelled')
        })

        it('reports failure when the send fails server-side', async () => {
            const { tools, receipts, sendEmail } = setup({ sendImpl: async () => ({ sent: false, message: 'rate limit reached' }) })
            await tools.ap_send_email.execute(
                { to: ['out@gmail.com'], subject: 'Hi', body: 'hi' },
                { ...callOptions, toolCallId: 'e4' },
            )
            expect(sendEmail).toHaveBeenCalledOnce()
            expect(receipts[0].status).toBe('failed')
        })

        it('names a failed send by what it tried to do, not in past tense', async () => {
            const { tools, receipts } = setup({ sendImpl: async () => ({ sent: false, message: 'rate limit reached' }) })
            await tools.ap_send_email.execute(
                { to: [SELF_EMAIL], subject: 'Hi', body: 'hi', title: 'Send a recap', doneTitle: 'Sent a recap' },
                { ...callOptions, toolCallId: 'e5' },
            )
            expect(receipts[0]).toMatchObject({ status: 'failed', actionDisplayName: 'Send a recap' })
        })
    })
})

describe('an agent does not offer to connect an account its author already chose', () => {
    function pickerTools({ accountAlreadyChosenFor }: { accountAlreadyChosenFor?: (pieceName: string) => boolean }) {
        const gatesOpened: string[] = []
        const tools = agentWorkerTools.createDisplayTools({
            waitForApproval: async () => ({ outcome: 'approved' as const, payload: { connectionExternalId: 'conn-1', label: 'Sales Inbox', projectId: 'proj-1' } }),
            displayToolTimeoutMs: 1000,
            onGateOpened: async ({ toolName }) => { gatesOpened.push(toolName) },
            ...(accountAlreadyChosenFor ? { accountAlreadyChosenFor } : {}),
        })
        return { tools, gatesOpened }
    }

    async function showPicker({ toolName, accountAlreadyChosenFor }: { toolName: string, accountAlreadyChosenFor?: (pieceName: string) => boolean }) {
        const { tools, gatesOpened } = pickerTools({ accountAlreadyChosenFor })
        const result = await tools[toolName].execute({ piece: 'google-sheets', displayName: 'Google Sheets' }, { toolCallId: 'call-1' })
        return { result, gatesOpened }
    }

    it.each(['ap_show_connection_picker', 'ap_show_connection_required'])('refuses %s for a piece the author gave an account, without blocking the turn', async (toolName) => {
        const { result, gatesOpened } = await showPicker({ toolName, accountAlreadyChosenFor: (pieceName) => pieceName === '@activepieces/piece-google-sheets' })

        expect(JSON.stringify(result)).toContain('nothing to connect or reconnect')
        expect(gatesOpened).toEqual([])
    })

    it('still shows the card for a piece with no account chosen for it', async () => {
        const { gatesOpened } = await showPicker({ toolName: 'ap_show_connection_picker', accountAlreadyChosenFor: () => false })

        expect(gatesOpened).toEqual(['ap_show_connection_picker'])
    })

    it('still shows the card where no agent chose accounts at all, which is ordinary chat', async () => {
        const { gatesOpened } = await showPicker({ toolName: 'ap_show_connection_picker' })

        expect(gatesOpened).toEqual(['ap_show_connection_picker'])
    })

    it('does not show a card again in the same turn after the user left it unanswered', async () => {
        const waitForApproval = vi.fn(async () => ({ outcome: 'timeout' as const }))
        const tools = agentWorkerTools.createDisplayTools({ waitForApproval, displayToolTimeoutMs: 1000 })

        await tools['ap_show_connection_picker'].execute({ piece: 'gmail', displayName: 'Gmail' }, { toolCallId: 'call-1' })
        const again = await tools['ap_show_connection_picker'].execute({ piece: '@activepieces/piece-gmail', displayName: 'My Gmail' }, { toolCallId: 'call-2' })

        expect(waitForApproval).toHaveBeenCalledTimes(1)
        expect(again).toMatchObject({ notShown: true })
    })

    it('still shows a different card after another one went unanswered', async () => {
        const waitForApproval = vi.fn(async () => ({ outcome: 'timeout' as const }))
        const tools = agentWorkerTools.createDisplayTools({ waitForApproval, displayToolTimeoutMs: 1000 })

        await tools['ap_show_connection_picker'].execute({ piece: 'gmail', displayName: 'Gmail' }, { toolCallId: 'call-1' })
        await tools['ap_show_connection_picker'].execute({ piece: 'slack', displayName: 'Slack' }, { toolCallId: 'call-2' })

        expect(waitForApproval).toHaveBeenCalledTimes(2)
    })

    it.each(['ap_show_connection_picker', 'ap_show_connection_required'])('%s rejects an empty piece, so no gate opens for a card that cannot render', async (toolName) => {
        const { tools } = pickerTools({})
        const result = await asSchema(tools[toolName].inputSchema).validate?.({ piece: '', displayName: 'Gmail' })

        expect(result?.success).toBe(false)
    })
})

const PLAN: BuildPlanEvent = {
    buildId: 'b1',
    phase: 'detecting',
    flowName: 'Email triage',
    tagline: 'Never sort email again',
    iconName: 'mail',
    updatedAt: '2026-10-28T00:00:00.000Z',
    steps: [
        { id: 'classify', label: 'AI classifies urgency', status: 'pending' },
        { id: 'slack', label: 'Slack ping for urgent mail', status: 'pending' },
    ],
}

const result = ({ flowId, name, steps }: { flowId: string, name: string, steps: [string, 'ok' | 'problem'][] }) => ({
    structuredContent: { flowId, displayName: name, flowSteps: steps.map(([displayName, state]) => ({ displayName, state })) },
})
const rows = (plan: BuildPlanEvent) => plan.steps.map((step) => `${step.label}=${step.status}`)
const built = (value: unknown) => {
    const flow = buildPlanSync.builtFlowOf({ result: value })
    if (flow === null) throw new Error('no flow')
    return flow
}

describe('buildPlanSync', () => {
    it('shows the real steps of a single built flow, with the broken one still in progress, whatever the card labels were', () => {
        const flow = built(result({ flowId: 'f1', name: 'Email triage', steps: [['gmail_new_email_received', 'ok'], ['Classify urgency', 'ok'], ['Ping me on Slack', 'problem']] }))
        const next = buildPlanSync.withBuiltRows({ plan: PLAN, builtFlows: [flow], plannedRows: [] })

        expect(rows(next)).toEqual(['Gmail new email received=done', 'Classify urgency=done', 'Ping me on Slack=in_progress'])
        expect(next).toMatchObject({ phase: 'building', flowId: 'f1' })
    })

    describe('the setup problem of a broken step', () => {
        const withProblem = (problem: string | undefined) => ({ structuredContent: { flowId: 'f1', displayName: 'Email triage', flowSteps: [{ name: 'step_1', displayName: 'Classify urgency', state: 'ok' }, { name: 'step_2', displayName: 'Ping me on Slack', state: 'problem', ...(problem === undefined ? {} : { problem }) }] } })
        const twinsOf = (steps: { name: string, problem?: string }[]) => ({ structuredContent: { flowId: 'f1', displayName: 'Email triage', flowSteps: steps.map(({ name, problem }) => ({ name, displayName: 'Classify urgency', state: 'problem', ...(problem === undefined ? {} : { problem }) })) } })
        const fixed = result({ flowId: 'f1', name: 'Email triage', steps: [['Classify urgency', 'ok'], ['Ping me on Slack', 'ok']] })
        const planAt = async ({ phase }: { phase: 'building' | 'failed' }) => {
            const plans: BuildPlanEvent[] = []
            const { eventEmitter } = makeMockEventEmitter()
            const { tools, onFlowToolResult } = agentWorkerTools.createBuildPlanTools({ eventEmitter: { ...eventEmitter, emitBuildPlan: (plan) => { plans.push(plan) } }, getProjectId: () => null })
            await tools['ap_set_build_plan'].execute?.({ phase, flowName: PLAN.flowName, tagline: PLAN.tagline, iconName: PLAN.iconName, steps: PLAN.steps }, CALL)
            return { plans, onFlowToolResult }
        }

        it('goes on its row, and only there, when the build failed', async () => {
            const { plans, onFlowToolResult } = await planAt({ phase: 'failed' })

            onFlowToolResult({ toolName: 'ap_build_flow', result: withProblem('Choose a Slack connection for this step') })

            expect(plans.at(-1)?.steps.map((step) => step.error)).toEqual([undefined, 'Choose a Slack connection for this step'])
        })

        it('stays off the rows while the build is still going', async () => {
            const { plans, onFlowToolResult } = await planAt({ phase: 'building' })

            onFlowToolResult({ toolName: 'ap_build_flow', result: withProblem('Choose a Slack connection for this step') })

            expect(plans.at(-1)?.steps.map((step) => step.status)).toEqual(['done', 'in_progress'])
            expect(plans.at(-1)?.steps.some((step) => 'error' in step)).toBe(false)
        })

        it('is kept while a later result leaves the same step failed without text, and gone once it is ok', async () => {
            const { plans, onFlowToolResult } = await planAt({ phase: 'failed' })
            const errors = () => plans.at(-1)?.steps.map((step) => step.error)

            onFlowToolResult({ toolName: 'ap_build_flow', result: withProblem('Choose a Slack connection for this step') })
            onFlowToolResult({ toolName: 'ap_add_step', result: withProblem(undefined) })
            expect(errors()).toEqual([undefined, 'Choose a Slack connection for this step'])

            onFlowToolResult({ toolName: 'ap_add_step', result: fixed })
            expect(errors()).toEqual([undefined, undefined])
        })

        it('stays with its own step when two steps share a label, even after the other one is deleted', async () => {
            const { plans, onFlowToolResult } = await planAt({ phase: 'failed' })

            onFlowToolResult({ toolName: 'ap_build_flow', result: twinsOf([{ name: 'step_1', problem: 'Fill in Subject' }, { name: 'step_2' }]) })
            onFlowToolResult({ toolName: 'ap_add_step', result: twinsOf([{ name: 'step_1' }, { name: 'step_2' }]) })
            expect(plans.at(-1)?.steps.map((step) => step.error)).toEqual(['Fill in Subject', undefined])

            onFlowToolResult({ toolName: 'ap_delete_step', result: twinsOf([{ name: 'step_2' }]) })
            expect(plans.at(-1)?.steps.map((step) => step.error)).toEqual([undefined])
        })

        it('is dropped for the trigger only when the trigger is updated', () => {
            const previous = built(twinsOf([{ name: 'trigger', problem: 'Choose a Gmail connection for this step' }, { name: 'step_1', problem: 'Fill in Body' }]))
            const next = built(twinsOf([{ name: 'trigger' }, { name: 'step_1' }]))

            const kept = buildPlanSync.keepProblems({ previous, built: next, editedStepName: 'trigger' })

            expect(kept.steps.map((step) => step.problem)).toEqual([undefined, 'Fill in Body'])
        })

        it('treats the first step as the trigger when ap_update_trigger comes back', async () => {
            const { plans, onFlowToolResult } = await planAt({ phase: 'failed' })

            onFlowToolResult({ toolName: 'ap_build_flow', result: twinsOf([{ name: 'trigger', problem: 'Choose a Gmail connection for this step' }, { name: 'step_1', problem: 'Fill in Body' }]) })
            onFlowToolResult({ toolName: 'ap_update_trigger', result: twinsOf([{ name: 'trigger' }, { name: 'step_1' }]) })

            expect(plans.at(-1)?.steps.map((step) => step.error)).toEqual([undefined, undefined])
        })

        it('is not kept after ap_apply_flow_operations, which sends its own text', async () => {
            const { plans, onFlowToolResult } = await planAt({ phase: 'failed' })

            onFlowToolResult({ toolName: 'ap_build_flow', result: withProblem('Choose a Slack connection for this step') })
            onFlowToolResult({ toolName: 'ap_apply_flow_operations', result: withProblem(undefined) })

            expect(plans.at(-1)?.steps.map((step) => step.error)).toEqual([undefined, undefined])
        })

        it('is dropped only for the step a field edit touched', async () => {
            const previous = built(twinsOf([{ name: 'step_1', problem: 'Fill in Subject' }, { name: 'step_2', problem: 'Fill in Body' }]))
            const next = built(twinsOf([{ name: 'step_1' }, { name: 'step_2' }]))

            const kept = buildPlanSync.keepProblems({ previous, built: next, editedStepName: 'step_1' })

            expect(kept.steps.map((step) => step.problem)).toEqual([undefined, 'Fill in Body'])
        })

        it('is not carried over when the new result reports a problem of its own', async () => {
            const { plans, onFlowToolResult } = await planAt({ phase: 'failed' })

            onFlowToolResult({ toolName: 'ap_build_flow', result: withProblem('Fill in Channel') })
            onFlowToolResult({ toolName: 'ap_add_step', result: withProblem('Choose a Slack connection for this step') })

            expect(plans.at(-1)?.steps.map((step) => step.error)).toEqual([undefined, 'Choose a Slack connection for this step'])
        })

        it('is dropped when a field edit leaves the step failed without text', async () => {
            const { plans, onFlowToolResult } = await planAt({ phase: 'failed' })

            onFlowToolResult({ toolName: 'ap_build_flow', result: withProblem('Fill in Channel') })
            onFlowToolResult({ toolName: 'ap_update_step', input: { stepName: 'step_2' }, result: withProblem(undefined) })

            expect(plans.at(-1)?.steps.map((step) => step.error)).toEqual([undefined, undefined])
        })

        it('is gone once the same flow comes back fixed', async () => {
            const { plans, onFlowToolResult } = await planAt({ phase: 'failed' })

            onFlowToolResult({ toolName: 'ap_build_flow', result: withProblem('Choose a Slack connection for this step') })
            onFlowToolResult({ toolName: 'ap_apply_flow_operations', result: fixed })

            expect(plans.at(-1)?.steps.some((step) => 'error' in step)).toBe(false)
        })
    })

    it('marks only the step with the problem failed in a failed build, and the unfinished ones after it pending', () => {
        const flow = built({ structuredContent: { flowId: 'f1', displayName: 'Email triage', flowSteps: [
            { displayName: 'Step one', state: 'ok' },
            { displayName: 'Step two', state: 'problem', problem: 'Choose a Gmail connection for this step' },
            { displayName: 'Step three', state: 'problem' },
        ] } })
        const next = buildPlanSync.withBuiltRows({ plan: { ...PLAN, phase: 'failed' }, builtFlows: [flow], plannedRows: [] })

        expect(rows(next)).toEqual(['Step one=done', 'Step two=failed', 'Step three=pending'])
        expect(next.steps.map((step) => step.error)).toEqual([undefined, 'Choose a Gmail connection for this step', undefined])
    })

    it('stops at the first unfinished step of a failed build, with or without text', () => {
        const flow = built({ structuredContent: { flowId: 'f1', displayName: 'Email triage', flowSteps: [
            { displayName: 'Step one', state: 'ok' },
            { displayName: 'Step two', state: 'problem' },
            { displayName: 'Step three', state: 'problem', problem: 'Fill in Subject' },
        ] } })
        const next = buildPlanSync.withBuiltRows({ plan: { ...PLAN, phase: 'failed' }, builtFlows: [flow], plannedRows: [] })

        expect(rows(next)).toEqual(['Step one=done', 'Step two=failed', 'Step three=pending'])
    })

    it('shows one row per flow for a solution of several flows', () => {
        const flows = [
            built(result({ flowId: 'f1', name: 'Morning task digest', steps: [['every_day', 'ok'], ['Send morning digest', 'ok']] })),
            built(result({ flowId: 'f2', name: 'Midday task check-in', steps: [['cron_expression', 'problem'], ['Send check-in email', 'ok']] })),
        ]

        expect(rows(buildPlanSync.withBuiltRows({ plan: PLAN, builtFlows: flows, plannedRows: [] }))).toEqual(['Morning task digest=done', 'Midday task check-in=in_progress'])
    })

    it('keeps the flows not built yet when the card plans several flows', () => {
        const plannedRows = [
            { id: 'digest', label: 'Build Morning digest flow (8am)', status: 'pending' as const, flowName: 'Morning digest flow' },
            { id: 'checkin', label: 'Midday check-in flow', status: 'pending' as const, flowName: 'Midday check-in flow' },
            { id: 'recap', label: 'Evening recap flow', status: 'pending' as const, flowName: 'Evening recap flow' },
        ]
        const flow = built(result({ flowId: 'f1', name: 'Morning digest flow', steps: [['catch_webhook', 'ok'], ['Send morning digest', 'ok']] }))

        const next = buildPlanSync.withBuiltRows({ plan: PLAN, builtFlows: [flow], plannedRows })

        expect(rows(next)).toEqual(['Morning digest flow=done', 'Midday check-in flow=pending', 'Evening recap flow=pending'])
        expect(next.steps.slice(1).map((step) => step.flowName)).toEqual(['Midday check-in flow', 'Evening recap flow'])
        expect(next.steps.map((step) => step.flowId)).toEqual(['f1', undefined, undefined])
    })

    describe('planned flows and built flows', () => {
        const plannedRows = [
            { id: 'digest', label: 'Morning digest', status: 'pending' as const, flowName: 'Morning digest flow' },
            { id: 'deals', label: 'Deals to Slack', status: 'pending' as const, flowName: 'Post new deals to Slack' },
        ]
        const digest = built(result({ flowId: 'fDigest', name: 'Morning digest flow', steps: [['every_day', 'ok']] }))
        const deals = built(result({ flowId: 'fDeals', name: 'Post new deals to Slack', steps: [['new_deal', 'ok']] }))
        const renamedDeals = built(result({ flowId: 'fDeals', name: 'Post new HubSpot deals to Slack', steps: [['new_deal', 'ok']] }))
        const helper = built(result({ flowId: 'fHelper', name: 'Shared error handler', steps: [['catch_webhook', 'ok']] }))
        const shown = (plan: BuildPlanEvent) => plan.steps.map((step) => `${step.label}=${step.status}=${step.flowId ?? '-'}`)

        it('puts flows built out of order on their own planned rows', () => {
            const firstBuilt = buildPlanSync.withBuiltRows({ plan: PLAN, builtFlows: [deals], plannedRows })
            expect(shown(firstBuilt)).toEqual(['Morning digest=pending=-', 'Post new deals to Slack=done=fDeals'])

            const bothBuilt = buildPlanSync.withBuiltRows({ plan: { ...PLAN, phase: 'done' }, builtFlows: [deals, digest], plannedRows })
            expect(shown(bothBuilt)).toEqual(['Morning digest flow=done=fDigest', 'Post new deals to Slack=done=fDeals'])
        })

        it('never lets a flow built under another name take a row that is not its own', () => {
            const next = buildPlanSync.withBuiltRows({ plan: PLAN, builtFlows: [renamedDeals], plannedRows: plannedRows.map((row) => ({ ...row, status: 'in_progress' as const })) })

            expect(shown(next)).toEqual(['Morning digest=in_progress=-', 'Deals to Slack=in_progress=-', 'Post new HubSpot deals to Slack=done=fDeals'])
        })

        it('links a renamed flow to its row by the flowId the model sets, and keeps the link after a rename', () => {
            const linkedRows = [plannedRows[0], { ...plannedRows[1], flowId: 'fDeals' }]
            const next = buildPlanSync.withBuiltRows({ plan: PLAN, builtFlows: [renamedDeals], plannedRows: linkedRows })
            expect(shown(next)).toEqual(['Morning digest=pending=-', 'Post new HubSpot deals to Slack=done=fDeals'])

            const links = buildPlanSync.linkRows({ plannedRows, builtFlows: [deals], links: new Map() })
            const afterRename = buildPlanSync.withBuiltRows({ plan: PLAN, builtFlows: [renamedDeals], plannedRows, links })
            expect(shown(afterRename)).toEqual(['Morning digest=pending=-', 'Post new HubSpot deals to Slack=done=fDeals'])
        })

        it('shows a helper flow the plan never named as its own row, and a planned flow never built as failed, not done', () => {
            const next = buildPlanSync.withBuiltRows({ plan: { ...PLAN, phase: 'done' }, builtFlows: [helper, deals], plannedRows })

            expect(shown(next)).toEqual(['Morning digest=failed=-', 'Post new deals to Slack=done=fDeals', 'Shared error handler=done=fHelper'])
        })

        it('keeps a planned flow that was never built pending when the build stops, even if the model marked it done', () => {
            const next = buildPlanSync.withBuiltRows({ plan: { ...PLAN, phase: 'failed' }, builtFlows: [deals], plannedRows: [{ ...plannedRows[0], status: 'done' as const }, plannedRows[1]] })

            expect(shown(next)).toEqual(['Morning digest=pending=-', 'Post new deals to Slack=done=fDeals'])
        })

        it('asks the model to link a built flow that matches no planned row', async () => {
            const { eventEmitter } = makeMockEventEmitter()
            const { tools, onFlowToolResult } = agentWorkerTools.createBuildPlanTools({ eventEmitter: { ...eventEmitter, emitBuildPlan: () => undefined }, getProjectId: () => null })
            await tools['ap_set_build_plan'].execute?.({ phase: 'building', flowName: PLAN.flowName, tagline: PLAN.tagline, iconName: PLAN.iconName, steps: plannedRows }, CALL)

            expect(onFlowToolResult({ toolName: 'ap_build_flow', result: result({ flowId: 'fDigest', name: 'Morning digest flow', steps: [['every_day', 'ok']] }) })).toBeUndefined()
            expect(onFlowToolResult({ toolName: 'ap_build_flow', result: result({ flowId: 'fDeals', name: 'Post new HubSpot deals to Slack', steps: [['new_deal', 'ok']] }) })).toContain('fDeals')
        })
    })

    it('carries the first setup problem onto a failed flow row', () => {
        const flows = [
            built(result({ flowId: 'f1', name: 'Morning digest', steps: [['every_day', 'ok']] })),
            built({ structuredContent: { flowId: 'f2', displayName: 'Deals to Slack', flowSteps: [
                { displayName: 'New deal', state: 'ok' },
                { displayName: 'Post to Slack', state: 'problem', problem: 'Choose a Slack connection for this step' },
            ] } }),
        ]

        const next = buildPlanSync.withBuiltRows({ plan: { ...PLAN, phase: 'failed' }, builtFlows: flows, plannedRows: [] })

        expect(next.steps.map((step) => step.error)).toEqual([undefined, 'Choose a Slack connection for this step'])
    })

    it('shows a planned flow once when two rows name it', () => {
        const plannedRows = [
            { id: 'build', label: 'Build the digest', status: 'pending' as const, flowName: 'Morning digest flow' },
            { id: 'test', label: 'Test the digest', status: 'pending' as const, flowName: 'Morning digest flow' },
        ]
        const flow = built(result({ flowId: 'f1', name: 'Morning digest flow', steps: [['every_day', 'ok']] }))

        const next = buildPlanSync.withBuiltRows({ plan: PLAN, builtFlows: [flow], plannedRows })

        expect(next.steps.map((step) => step.id)).toEqual(['f1'])
    })

    it('tells apart planned flows named in a non-Latin script', () => {
        const plannedRows = [
            { id: 'orders', label: '接收订单', status: 'pending' as const, flowName: '接收订单' },
            { id: 'summary', label: '每日汇总', status: 'pending' as const, flowName: '每日汇总' },
        ]
        const flow = built(result({ flowId: 'f1', name: '接收订单', steps: [['every_day', 'ok']] }))

        expect(rows(buildPlanSync.withBuiltRows({ plan: PLAN, builtFlows: [flow], plannedRows }))).toEqual(['接收订单=done', '每日汇总=pending'])
    })

    it('keeps the real steps of a single flow when the rows only mention its name', () => {
        const plannedRows = [{ id: 'setup', label: 'Set up Email triage', status: 'pending' as const }]
        const flow = built(result({ flowId: 'f1', name: 'Email triage', steps: [['gmail_new_email_received', 'ok'], ['Classify urgency', 'problem']] }))

        expect(rows(buildPlanSync.withBuiltRows({ plan: PLAN, builtFlows: [flow], plannedRows }))).toEqual(['Gmail new email received=done', 'Classify urgency=in_progress'])
    })

    it('marks the unfinished steps failed once the model sets phase failed', () => {
        const flow = built(result({ flowId: 'f1', name: 'Email triage', steps: [['Classify urgency', 'ok'], ['Ping me on Slack', 'problem']] }))

        expect(rows(buildPlanSync.withBuiltRows({ plan: { ...PLAN, phase: 'failed' }, builtFlows: [flow], plannedRows: [] }))).toEqual(['Classify urgency=done', 'Ping me on Slack=failed'])
    })

    it('marks every row done once the model sets phase done', () => {
        const flow = built(result({ flowId: 'f1', name: 'Email triage', steps: [['Ping me on Slack', 'problem']] }))

        expect(rows(buildPlanSync.withBuiltRows({ plan: { ...PLAN, phase: 'done' }, builtFlows: [flow], plannedRows: [] }))).toEqual(['Ping me on Slack=done'])
    })

    it('keeps the plan unchanged when no flow is built yet', () => {
        expect(buildPlanSync.withBuiltRows({ plan: PLAN, builtFlows: [], plannedRows: [] })).toEqual(PLAN)
    })

    it('ignores results that are not a flow build or edit', () => {
        expect(buildPlanSync.builtFlowOf({ result: { structuredContent: { rolledBack: true } } })).toBeNull()
    })
})

describe('ap_set_build_plan', () => {
    it('accepts a phase-only update and keeps the card it already shows', async () => {
        const plans: BuildPlanEvent[] = []
        const { eventEmitter } = makeMockEventEmitter()
        const { tools } = agentWorkerTools.createBuildPlanTools({ eventEmitter: { ...eventEmitter, emitBuildPlan: (plan) => { plans.push(plan) } }, getProjectId: () => null })
        const setPlan = tools['ap_set_build_plan']
        const first = { phase: 'detecting', flowName: PLAN.flowName, tagline: PLAN.tagline, iconName: PLAN.iconName, steps: PLAN.steps }
        await setPlan.execute?.(first, CALL)
        const update = await asSchema(setPlan.inputSchema).validate?.({ phase: 'testing' })
        expect(update?.success).toBe(true)
        await setPlan.execute?.({ phase: 'testing' }, CALL)

        expect(plans.at(-1)).toMatchObject({ phase: 'testing', flowName: 'Email triage', tagline: 'Never sort email again', iconName: 'mail', steps: PLAN.steps })
    })

    it('starts the card at detecting when the first call leaves the phase out, then keeps the phase it has', async () => {
        const plans: BuildPlanEvent[] = []
        const { eventEmitter } = makeMockEventEmitter()
        const { tools } = agentWorkerTools.createBuildPlanTools({ eventEmitter: { ...eventEmitter, emitBuildPlan: (plan) => { plans.push(plan) } }, getProjectId: () => null })
        const setPlan = tools['ap_set_build_plan']
        const first = { flowName: PLAN.flowName, tagline: PLAN.tagline, iconName: PLAN.iconName, steps: PLAN.steps }
        expect((await asSchema(setPlan.inputSchema).validate?.(first))?.success).toBe(true)
        await setPlan.execute?.(first, CALL)
        await setPlan.execute?.({ phase: 'testing' }, CALL)
        expect((await asSchema(setPlan.inputSchema).validate?.({ steps: [] }))?.success).toBe(true)
        await setPlan.execute?.({ steps: [] }, CALL)

        expect(plans.map((plan) => plan.phase)).toEqual(['detecting', 'testing', 'testing'])
        expect(plans.at(-1)?.steps).toEqual(PLAN.steps)
    })

    it('lets only flows built this turn update the card', async () => {
        const plans: BuildPlanEvent[] = []
        const { eventEmitter } = makeMockEventEmitter()
        const { tools, onFlowToolResult } = agentWorkerTools.createBuildPlanTools({ eventEmitter: { ...eventEmitter, emitBuildPlan: (plan) => { plans.push(plan) } }, getProjectId: () => null })
        await tools['ap_set_build_plan'].execute?.({ phase: 'building', flowName: PLAN.flowName, tagline: PLAN.tagline, iconName: PLAN.iconName, steps: PLAN.steps }, CALL)
        const emitted = plans.length

        onFlowToolResult({ toolName: 'ap_update_step', result: result({ flowId: 'other', name: 'Other', steps: [['Step', 'ok']] }) })
        expect(plans).toHaveLength(emitted)

        onFlowToolResult({ toolName: 'ap_build_flow', result: result({ flowId: 'mine', name: 'Mine', steps: [['Step', 'problem']] }) })
        expect(plans).toHaveLength(emitted + 1)

        onFlowToolResult({ toolName: 'ap_update_step', result: result({ flowId: 'mine', name: 'Mine', steps: [['Step', 'ok']] }) })
        expect(plans).toHaveLength(emitted + 2)
    })

    it('keeps a granular build on the card after ap_create_flow', async () => {
        const plans: BuildPlanEvent[] = []
        const { eventEmitter } = makeMockEventEmitter()
        const { tools, onFlowToolResult } = agentWorkerTools.createBuildPlanTools({ eventEmitter: { ...eventEmitter, emitBuildPlan: (plan) => { plans.push(plan) } }, getProjectId: () => null })
        await tools['ap_set_build_plan'].execute?.({ phase: 'building', flowName: PLAN.flowName, tagline: PLAN.tagline, iconName: PLAN.iconName, steps: PLAN.steps }, CALL)
        const emitted = plans.length

        onFlowToolResult({ toolName: 'ap_create_flow', result: { structuredContent: { flowId: 'granular', displayName: 'Granular' } } })
        expect(plans).toHaveLength(emitted)

        onFlowToolResult({ toolName: 'ap_apply_flow_operations', result: result({ flowId: 'granular', name: 'Granular', steps: [['Step', 'ok']] }) })
        expect(plans).toHaveLength(emitted + 1)
    })

    it('asks for the card fields when the first call leaves them out', async () => {
        const { eventEmitter } = makeMockEventEmitter()
        const { tools } = agentWorkerTools.createBuildPlanTools({ eventEmitter: { ...eventEmitter, emitBuildPlan: () => {} }, getProjectId: () => null })

        await expect(tools['ap_set_build_plan'].execute?.({ phase: 'building' }, CALL)).resolves.toMatchObject({ ok: false })
    })
})

const CALL = { toolCallId: 'call_1', messages: [], abortSignal: new AbortController().signal, context: undefined }

describe('the connection card does the auth check itself', () => {
    function pickerChecking({ needsNoConnection }: { needsNoConnection: boolean | Error }) {
        const gatesOpened: string[] = []
        const checkedPieces: string[] = []
        const tools = agentWorkerTools.createDisplayTools({
            waitForApproval: async () => ({ outcome: 'approved' as const, payload: { connectionExternalId: 'conn-1', label: 'Sales Inbox', projectId: 'proj-1' } }),
            displayToolTimeoutMs: 1000,
            onGateOpened: async ({ toolName }) => { gatesOpened.push(toolName) },
            pieceNeedsNoConnection: async (pieceName) => {
                checkedPieces.push(pieceName)
                if (needsNoConnection instanceof Error) {
                    throw needsNoConnection
                }
                return needsNoConnection
            },
        })
        return { tools, gatesOpened, checkedPieces }
    }

    it('answers that a piece without auth needs no connection, without showing a card', async () => {
        const { tools, gatesOpened, checkedPieces } = pickerChecking({ needsNoConnection: true })

        const result = await tools['ap_show_connection_picker'].execute({ piece: 'webhook', displayName: 'Webhook' }, { toolCallId: 'call-1' })

        expect(result).toMatchObject({ notShown: true })
        expect(JSON.stringify(result)).toContain('needs no connection')
        expect(gatesOpened).toEqual([])
        expect(checkedPieces).toEqual(['@activepieces/piece-webhook'])
    })

    it('asks the agent to try again when the auth check fails, instead of waiting on a card', async () => {
        const { tools, gatesOpened } = pickerChecking({ needsNoConnection: new Error('discovery timed out') })

        const result = await tools['ap_show_connection_picker'].execute({ piece: 'webhook', displayName: 'Webhook' }, { toolCallId: 'call-1' })

        expect(result).toMatchObject({ notShown: true })
        expect(JSON.stringify(result)).toContain('Could not check whether Webhook needs a connection')
        expect(gatesOpened).toEqual([])
    })

    it('shows the card for a piece that needs a connection', async () => {
        const { tools, gatesOpened } = pickerChecking({ needsNoConnection: false })

        const result = await tools['ap_show_connection_picker'].execute({ piece: 'gmail', displayName: 'Gmail' }, { toolCallId: 'call-1' })

        expect(gatesOpened).toEqual(['ap_show_connection_picker'])
        expect(result).toMatchObject({ selected: true, connectionExternalId: 'conn-1' })
    })
})

describe('a discovery-only run approves the connection card with the account it would pre-select', () => {
    function autoApprovingPicker({ autoPicked }: { autoPicked: { externalId: string, label: string, projectId: string } | null }) {
        const selected: { pieceName: string, connectionExternalId: string, label: string, projectId: string }[] = []
        const tools = agentWorkerTools.createDisplayTools({
            waitForApproval: async () => ({ outcome: 'approved' as const }),
            displayToolTimeoutMs: 1000,
            onConnectionSelected: async (connection) => { selected.push(connection) },
            autoPickedConnectionFor: async () => autoPicked,
        })
        return { tools, selected }
    }

    it.each(['ap_show_connection_picker', 'ap_show_connection_required'])('%s stores the pre-selected account so the next read has a connection', async (toolName) => {
        const { tools, selected } = autoApprovingPicker({ autoPicked: { externalId: 'conn-1', label: 'Sales Inbox', projectId: 'proj-1' } })

        await tools[toolName].execute({ piece: 'google-calendar', displayName: 'Google Calendar' }, { toolCallId: 'call-1' })

        expect(selected).toEqual([{ pieceName: '@activepieces/piece-google-calendar', connectionExternalId: 'conn-1', label: 'Sales Inbox', projectId: 'proj-1' }])
    })

    it('returns the pre-selected account to the agent', async () => {
        const { tools } = autoApprovingPicker({ autoPicked: { externalId: 'conn-1', label: 'Sales Inbox', projectId: 'proj-1' } })

        const result = await tools['ap_show_connection_picker'].execute({ piece: 'google-calendar', displayName: 'Google Calendar' }, { toolCallId: 'call-1' })

        expect(result).toMatchObject({ selected: true, connectionExternalId: 'conn-1', label: 'Sales Inbox' })
    })

    it('stores nothing when there is no healthy account to pre-select', async () => {
        const { tools, selected } = autoApprovingPicker({ autoPicked: null })

        await tools['ap_show_connection_picker'].execute({ piece: 'google-calendar', displayName: 'Google Calendar' }, { toolCallId: 'call-1' })

        expect(selected).toEqual([])
    })
})

describe('picking the account a connection card would pre-select', () => {
    it('takes the first active connection and skips broken ones', () => {
        const picked = displayToolUtils.preselectedConnection({
            stored: [
                { externalId: 'broken', label: 'Old', projectId: 'p', project: 'P', status: 'ERROR', grantedScopes: [] },
                { externalId: 'conn-1', label: 'Sales Inbox', projectId: 'p', project: 'P', status: 'ACTIVE', grantedScopes: [] },
            ],
        })

        expect(picked).toEqual({ externalId: 'conn-1', label: 'Sales Inbox', projectId: 'p' })
    })

    it('takes the most recently updated active connection, as the card does', () => {
        const picked = displayToolUtils.preselectedConnection({
            stored: [
                { externalId: 'older', label: 'Old Inbox', projectId: 'p', status: 'ACTIVE', updated: '2026-10-01T00:00:00.000Z' },
                { externalId: 'newer', label: 'New Inbox', projectId: 'p', status: 'ACTIVE', updated: '2026-11-01T00:00:00.000Z' },
            ],
        })

        expect(picked).toEqual({ externalId: 'newer', label: 'New Inbox', projectId: 'p' })
    })

    it('picks nothing from an empty or missing list', () => {
        expect(displayToolUtils.preselectedConnection({ stored: [] })).toBeNull()
        expect(displayToolUtils.preselectedConnection({ stored: undefined })).toBeNull()
    })
})

const toolTextResult = z.object({ content: z.array(z.object({ text: z.string() })).min(1) })
