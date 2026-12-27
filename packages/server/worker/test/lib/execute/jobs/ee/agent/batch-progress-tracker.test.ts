import { ActionReceiptEvent, PersistedAgentPart, PersistedAgentPartType, PersistedToolCallStatus, ToolProgressEvent } from '@activepieces/shared'
import { describe, expect, it, vi } from 'vitest'
import { createBatchProgressTracker } from '../../../../../../src/lib/execute/jobs/ee/agent/tools/batch-progress-tracker'
import { taskContext } from '../../../../../../src/lib/execute/jobs/ee/agent/tools/task-context'
import { AgentEventEmitter } from '../../../../../../src/lib/execute/jobs/ee/agent/tools/tool-primitives'

function progress({ toolCallId, completed, done }: { toolCallId: string, completed: number, done: boolean }): ToolProgressEvent & { pieceName: string } {
    return {
        toolCallId,
        pieceName: '@activepieces/piece-hubspot',
        data: { label: 'Create contacts', total: 40, completed, succeeded: completed, failed: 0, done, results: [] },
    }
}

function emitterWith(emitToolProgress: AgentEventEmitter['emitToolProgress']): AgentEventEmitter {
    return {
        emitToolProgress,
        emitActionPreview: () => {},
        emitActionReceipt: () => {},
        emitImageGenerated: () => {},
        emitFileProduced: () => {},
        emitBuildPlan: () => {},
        emitSubagentProgress: () => {},
    }
}

describe('createBatchProgressTracker', () => {
    it('forwards progress without the piece name', () => {
        const forwarded = vi.fn()
        const emitter = createBatchProgressTracker().wrap({ eventEmitter: emitterWith(forwarded) })
        emitter.emitToolProgress(progress({ toolCallId: 'b1', completed: 5, done: false }))
        expect(forwarded.mock.calls[0][0]).not.toHaveProperty('pieceName')
        expect(forwarded.mock.calls[0][0].toolCallId).toBe('b1')
    })

    it('saves the last progress of a batch that never finished, with its own tool call, after the saved parts', () => {
        const tracker = createBatchProgressTracker()
        const emitter = tracker.wrap({ eventEmitter: emitterWith(() => {}) })
        emitter.emitToolProgress(progress({ toolCallId: 'b1', completed: 5, done: false }))
        emitter.emitToolProgress(progress({ toolCallId: 'b1', completed: 22, done: false }))
        const text: PersistedAgentPart = { type: PersistedAgentPartType.TEXT, text: 'Working on it' }
        const parts = tracker.withMissingParts({ uiParts: [text] })
        expect(parts).toHaveLength(3)
        expect(parts[0]).toBe(text)
        expect(parts[1]).toMatchObject({ type: PersistedAgentPartType.TOOL_CALL, toolCallId: 'b1', status: PersistedToolCallStatus.ERROR, input: { pieceName: '@activepieces/piece-hubspot' } })
        expect(parts[2]).toMatchObject({ type: PersistedAgentPartType.BATCH_PROGRESS, toolCallId: 'b1', data: { completed: 22, done: false } })
    })

    it('does not add a second tool call when the step already saved one', () => {
        const tracker = createBatchProgressTracker()
        tracker.wrap({ eventEmitter: emitterWith(() => {}) }).emitToolProgress(progress({ toolCallId: 'b1', completed: 22, done: false }))
        const saved: PersistedAgentPart[] = [{ type: PersistedAgentPartType.TOOL_CALL, toolCallId: 'b1', toolName: 'ap_execute_action', input: {}, status: PersistedToolCallStatus.ERROR }]
        const parts = tracker.withMissingParts({ uiParts: saved })
        expect(parts.map((part) => part.type)).toEqual([PersistedAgentPartType.TOOL_CALL, PersistedAgentPartType.BATCH_PROGRESS])
    })

    it('adds nothing for a finished batch or one already saved with its progress', () => {
        const tracker = createBatchProgressTracker()
        const emitter = tracker.wrap({ eventEmitter: emitterWith(() => {}) })
        emitter.emitToolProgress(progress({ toolCallId: 'finished', completed: 3, done: false }))
        emitter.emitToolProgress(progress({ toolCallId: 'finished', completed: 40, done: true }))
        emitter.emitToolProgress(progress({ toolCallId: 'saved', completed: 3, done: false }))
        const saved: PersistedAgentPart[] = [{ type: PersistedAgentPartType.BATCH_PROGRESS, toolCallId: 'saved', data: {} }]
        expect(tracker.withMissingParts({ uiParts: saved })).toEqual(saved)
    })

    it('ignores a batch run inside a task subagent, which has no top-level card', async () => {
        const tracker = createBatchProgressTracker()
        const emitter = tracker.wrap({ eventEmitter: emitterWith(() => {}) })
        await taskContext.run({ title: 'Import leads', fn: async () => emitter.emitToolProgress(progress({ toolCallId: 'sub', completed: 3, done: false })) })
        expect(tracker.withMissingParts({ uiParts: [] })).toEqual([])
    })

    it('saves the receipt of a tool the step does not turn into one, so its card and title survive a reload', () => {
        const tracker = createBatchProgressTracker()
        const forwarded = vi.fn()
        const emitter = tracker.wrap({ eventEmitter: { ...emitterWith(() => {}), emitActionReceipt: forwarded } })
        const receipt: ActionReceiptEvent = { toolCallId: 'mail', actionDisplayName: 'Send email', title: 'Sent the proposal to Ben', pieceName: 'email', status: 'success', output: { content: [{ type: 'text', text: 'Email sent.' }] }, timestamp: '2026-12-08T10:00:00.000Z' }
        emitter.emitActionReceipt(receipt)
        const toolCall: PersistedAgentPart = { type: PersistedAgentPartType.TOOL_CALL, toolCallId: 'mail', toolName: 'ap_send_email', input: {}, status: PersistedToolCallStatus.COMPLETED }
        expect(forwarded).toHaveBeenCalledWith(receipt)
        expect(tracker.withMissingParts({ uiParts: [toolCall] })).toEqual([toolCall, { type: PersistedAgentPartType.ACTION_RECEIPT, ...receipt }])
    })

    it('keeps the receipt the step already saved', () => {
        const tracker = createBatchProgressTracker()
        tracker.wrap({ eventEmitter: emitterWith(() => {}) }).emitActionReceipt({ toolCallId: 'a1', actionDisplayName: 'Create contact', pieceName: '@activepieces/piece-hubspot', status: 'success', output: null, timestamp: '2026-12-08T10:00:00.000Z' })
        const saved: PersistedAgentPart[] = [{ type: PersistedAgentPartType.ACTION_RECEIPT, toolCallId: 'a1', actionDisplayName: 'Create contact', pieceName: '@activepieces/piece-hubspot', status: 'success', timestamp: '2026-12-08T10:00:00.000Z' }]
        expect(tracker.withMissingParts({ uiParts: saved })).toEqual(saved)
    })
})
