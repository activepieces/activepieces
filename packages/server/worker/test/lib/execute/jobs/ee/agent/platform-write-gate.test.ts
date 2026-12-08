import { AdminChangeSummary, isObject } from '@activepieces/core-utils'
import { SendAgentEventRequest } from '@activepieces/shared'
import { describe, expect, it, vi } from 'vitest'
import { agentWorkerTools, GateDecision } from '../../../../../../src/lib/execute/jobs/ee/agent/agent-worker-tools'
import { toolHasExecute } from '../../../../../../src/lib/execute/jobs/ee/agent/tools/tool-primitives'

describe('platform admin write gate', () => {
    it('returns the server refusal without asking or writing when the change could never run', async () => {
        const refusal = { content: [{ type: 'text', text: 'HTTP 400\n{"message":"Nothing would change"}' }], isError: true }
        const { execute, write, waitForApproval, sentEvents } = setup({ described: [{ refusal }] })

        expect(await execute()).toEqual(refusal)
        expect(waitForApproval).not.toHaveBeenCalled()
        expect(sentEvents).toEqual([])
        expect(write).not.toHaveBeenCalled()
    })

    it('shows the server summary on the card and keeps it on the result', async () => {
        const { execute, write, sentEvents, storePendingGate } = setup({ described: [{ summary: SUMMARY }] })

        const result = await execute()

        expect(JSON.stringify(sentEvents)).toContain('"adminChange"')
        expect(storePendingGate).toHaveBeenCalledWith(expect.objectContaining({ adminChange: SUMMARY }))
        expect(write).toHaveBeenCalledTimes(1)
        expect(result).toMatchObject({ _meta: { adminChange: SUMMARY } })
    })

    it('does not run a destructive change that changed after the admin was asked', async () => {
        const destructive = { ...SUMMARY, risk: 'destructive' as const }
        const changed = { ...destructive, consequences: [{ key: 'Its 3 projects move to the Default set.' }] }
        const { execute, write } = setup({ described: [{ summary: destructive }, { summary: changed }] })

        const result = await execute()

        expect(write).not.toHaveBeenCalled()
        expect(JSON.stringify(result)).toContain('HTTP 409')
        expect(result).toMatchObject({ isError: true, _meta: { adminChange: destructive } })
    })

    it('still asks, with no summary, when the server cannot describe the change', async () => {
        const { execute, write, waitForApproval } = setup({ described: [new Error('old api')] })

        await execute()

        expect(waitForApproval).toHaveBeenCalledTimes(1)
        expect(write).toHaveBeenCalledTimes(1)
    })
})

function setup({ described, decision = 'approved' }: { described: unknown[], decision?: GateDecision['outcome'] }) {
    const write = vi.fn(async () => ({ content: [{ type: 'text', text: 'HTTP 200\n{}' }] }))
    const waitForApproval = vi.fn(async (): Promise<GateDecision> => ({ outcome: decision }))
    const storePendingGate = vi.fn(async () => undefined)
    const queue = [...described]
    const describePlatformWrite = vi.fn(async () => {
        const next = queue.shift()
        if (next instanceof Error) {
            throw next
        }
        return next
    })
    const sentEvents: SendAgentEventRequest['event'][] = []
    const eventEmitter = agentWorkerTools.createEventEmitter({ sendEvent: async ({ event }) => {
        sentEvents.push(event)
    }, userId: 'user-1', conversationId: 'conv-1' })
    const wrapped = agentWorkerTools.wrapDeleteGate({ mcpTools: { ap_platform_write: { execute: write } }, waitForApproval, storePendingGate, eventEmitter, describePlatformWrite })
    const tool = wrapped['ap_platform_write']
    if (!isObject(tool) || !toolHasExecute(tool)) {
        throw new Error('tool missing')
    }
    const execute = () => tool.execute({ method: 'DELETE', path: '/api/v1/piece-sets/abc' }, { toolCallId: 'call-1', messages: [] })
    return { execute, write, waitForApproval, storePendingGate, sentEvents }
}

const SUMMARY: AdminChangeSummary = {
    v: 1,
    risk: 'access',
    headline: { key: 'Delete the {set} piece set', params: { set: 'Sales' } },
    done: { key: 'Deleted the {set} piece set', params: { set: 'Sales' } },
    verb: { key: 'Delete' },
    consequences: [{ key: 'Its 2 projects move to the Default set.' }],
    warning: false,
    groups: [],
    page: '/platform/pieces/piece-sets',
}
