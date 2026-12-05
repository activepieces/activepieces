import { isNil } from '@activepieces/core-utils'
import { PersistedAgentPart, PersistedAgentPartType, PersistedToolCallStatus, ToolProgressEvent } from '@activepieces/shared'
import { taskContext } from './task-context'
import { AgentEventEmitter } from './tool-primitives'

export function createBatchProgressTracker(): BatchProgressTracker {
    const unfinished = new Map<string, TrackedBatch>()
    return {
        wrap({ eventEmitter }) {
            return {
                ...eventEmitter,
                emitToolProgress({ pieceName, ...event }) {
                    if (isNil(taskContext.currentTitle())) {
                        if (event.data.done) {
                            unfinished.delete(event.toolCallId)
                        }
                        else {
                            unfinished.set(event.toolCallId, { event, pieceName })
                        }
                    }
                    eventEmitter.emitToolProgress(event)
                },
            }
        },
        withUnfinished({ uiParts }) {
            const extra: PersistedAgentPart[] = []
            for (const [toolCallId, { event, pieceName }] of unfinished) {
                const hasBatchPart = uiParts.some((part) => part.type === PersistedAgentPartType.BATCH_PROGRESS && part.toolCallId === toolCallId)
                if (hasBatchPart) continue
                const hasToolCall = uiParts.some((part) => part.type === PersistedAgentPartType.TOOL_CALL && part.toolCallId === toolCallId)
                if (!hasToolCall) {
                    extra.push({
                        type: PersistedAgentPartType.TOOL_CALL,
                        toolCallId,
                        toolName: 'ap_execute_action',
                        input: pieceName ? { pieceName } : {},
                        status: PersistedToolCallStatus.ERROR,
                        errorText: 'The run stopped before the batch finished',
                    })
                }
                extra.push({
                    type: PersistedAgentPartType.BATCH_PROGRESS,
                    toolCallId,
                    data: event.data,
                })
            }
            return [...uiParts, ...extra]
        },
    }
}

type TrackedBatch = { event: ToolProgressEvent, pieceName?: string }

export type BatchProgressTracker = {
    wrap(input: { eventEmitter: AgentEventEmitter }): AgentEventEmitter
    withUnfinished(input: { uiParts: PersistedAgentPart[] }): PersistedAgentPart[]
}
