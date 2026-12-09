import { ToolProgressEvent } from '@activepieces/shared'
import { describe, expect, it } from 'vitest'
import { executeBatchAction } from '../../../../../../src/lib/execute/jobs/ee/agent/tools/configured-tools'
import { AgentEventEmitter } from '../../../../../../src/lib/execute/jobs/ee/agent/tools/tool-primitives'

function emitterWith(progress: ToolProgressEvent[]): AgentEventEmitter {
    return {
        emitToolProgress: (event) => {
            progress.push(event)
        },
        emitActionPreview: () => {},
        emitActionReceipt: () => {},
        emitImageGenerated: () => {},
        emitFileProduced: () => {},
        emitBuildPlan: () => {},
        emitSubagentProgress: () => {},
    }
}

describe('executeBatchAction on cancel', () => {
    it('starts no new item after the chat turn is cancelled', async () => {
        const abortController = new AbortController()
        const progress: ToolProgressEvent[] = []
        let ran = 0
        const items = Array.from({ length: 30 }, (_, index) => ({ name: `Lead ${index + 1}` }))

        const result = await executeBatchAction({
            executeTool: async () => {
                ran++
                if (ran === 5) {
                    abortController.abort()
                }
                return { content: [{ type: 'text', text: 'Created the contact.' }] }
            },
            eventEmitter: emitterWith(progress),
            toolCallId: 'call_bulk',
            pieceName: '@activepieces/piece-hubspot',
            actionName: 'create_contact',
            items,
            abortSignal: abortController.signal,
        })

        expect(ran).toBe(5)
        expect(progress.at(-1)?.data).toMatchObject({ completed: 5, total: 30, done: false })
        expect(result).toMatchObject({ batchProgress: { completed: 5, done: false } })
        expect(JSON.stringify(result)).toContain('the user stopped it')
        expect(JSON.stringify(result)).not.toContain('consecutive failures')
    })
})
