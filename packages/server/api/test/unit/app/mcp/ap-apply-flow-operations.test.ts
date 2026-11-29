import { FlowTriggerType, McpToolDefinition, McpToolResult } from '@activepieces/shared'
import { describe, expect, it } from 'vitest'
import { applyFlowOperations } from '../../../../src/app/mcp/tools/ap-apply-flow-operations'

const tool = (execute: () => Promise<McpToolResult>): McpToolDefinition => ({ title: 'fake', description: 'fake', inputSchema: {}, execute })
const ok = tool(async () => ({ content: [{ type: 'text', text: '✅ Done' }] }))
const failing = tool(async () => ({ content: [{ type: 'text', text: '❌ Step not found' }], isError: true }))

const run = ({ updateStep, markers }: { updateStep: McpToolDefinition, markers: Array<string | null> }) => {
    const reads = [...markers]
    return applyFlowOperations.applyInOrder({
        flowId: 'flow',
        operations: [{ type: 'add_step' }, { type: 'update_step' }],
        toolsByType: { add_step: ok, update_step: updateStep, delete_step: ok, update_trigger: ok, add_branch: ok, update_branch: ok, delete_branch: ok },
        disabledTools: [],
        loadTrigger: async () => ({ type: FlowTriggerType.EMPTY, name: 'trigger', displayName: 'Trigger', valid: true, lastUpdatedDate: '', settings: {} }),
        readMarker: async () => reads.shift() ?? null,
        initialMarker: 'v0',
        publishedWarning: '',
    })
}

describe('applyFlowOperations.applyInOrder', () => {
    it('stops and reports the applied operations when the draft cannot be read before the next one', async () => {
        const outcome = await run({ updateStep: ok, markers: ['v0', 'v1', null] })
        expect(outcome).toMatchObject({ stoppedAt: 1, failure: null, draftUnreadable: true, marker: 'v1' })
        expect(outcome.applied.map((operation) => operation.index)).toEqual([0])
    })

    it('stops when the draft could not be read after the previous operation saved', async () => {
        const outcome = await run({ updateStep: ok, markers: ['v0', null, 'v1'] })
        expect(outcome).toMatchObject({ stoppedAt: 1, failure: null, draftUnreadable: true })
        expect(outcome.applied.map((operation) => operation.index)).toEqual([0])
    })

    it('reports the failed operation with an unknown marker when the draft cannot be read after it', async () => {
        const outcome = await run({ updateStep: failing, markers: ['v0', 'v1', 'v1', null] })
        expect(outcome).toMatchObject({ stoppedAt: null, marker: null, failure: { index: 1, type: 'update_step', reason: 'Step not found', ran: true } })
        expect(outcome.applied.map((operation) => operation.index)).toEqual([0])
    })

    it('applies every operation when the draft only changes through them', async () => {
        const outcome = await run({ updateStep: ok, markers: ['v0', 'v1', 'v1', 'v2'] })
        expect(outcome).toMatchObject({ stoppedAt: null, failure: null, marker: 'v2', draftUnreadable: false })
        expect(outcome.applied).toHaveLength(2)
    })
})
