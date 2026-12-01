import { MAX_TOOL_RESULT_CHARS } from '@activepieces/server-utils'
import { tool, ToolExecutionOptions, ToolSet } from 'ai'
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { agentWorkerTools } from '../../../../../../src/lib/execute/jobs/ee/agent/agent-worker-tools'
import { boundToolOutputs } from '../../../../../../src/lib/execute/jobs/ee/agent/run-agent-turn'

describe('boundToolOutputs', () => {
    it('cuts at the chat limit and saves the full output when the turn can read it with ap_run_code', async () => {
        const saveFullOutput = vi.fn().mockResolvedValue('file_1')
        const bounded = boundToolOutputs({ tools: { ...toolSet, ap_run_code: echoTool }, saveFullOutput, onCut: () => undefined })

        const output = await bounded['ap_fetch'].execute?.({}, OPTIONS)

        expect(JSON.stringify(output).length).toBeLessThanOrEqual(MAX_TOOL_RESULT_CHARS)
        expect(saveFullOutput).toHaveBeenCalledTimes(1)
    })

    it('keeps the old limit and saves nothing when the turn has no ap_run_code to read a saved file', async () => {
        const saveFullOutput = vi.fn().mockResolvedValue('file_1')
        const bounded = boundToolOutputs({ tools: toolSet, saveFullOutput, onCut: () => undefined })

        expect(await bounded['ap_fetch'].execute?.({}, OPTIONS)).toEqual(BIG_RESULT)
        expect(saveFullOutput).not.toHaveBeenCalled()
    })

    it('saves nothing for a user who cannot run code, since ap_run_code is not offered to read the file back', async () => {
        const saveFullOutput = vi.fn().mockResolvedValue('file_1')
        const viewerTools = agentWorkerTools.createCrossProjectTools({
            executeTool: async () => ({ text: 'ok' }),
            eventEmitter: agentWorkerTools.createEventEmitter({ sendEvent: async () => undefined, userId: 'user-1', conversationId: 'conversation-1' }),
            waitForApproval: async () => ({ outcome: 'approved' }),
            taintState: { tainted: false },
            runCodeAvailable: false,
        })
        const bounded = boundToolOutputs({ tools: { ...viewerTools, ...toolSet }, saveFullOutput, onCut: () => undefined })

        expect(Object.hasOwn(bounded, 'ap_run_code')).toBe(false)
        expect(await bounded['ap_fetch'].execute?.({}, OPTIONS)).toEqual(BIG_RESULT)
        expect(saveFullOutput).not.toHaveBeenCalled()
    })

    it('follows the current project: no save while it cannot run code there, saves once switched to one where it can', async () => {
        const saveFullOutput = vi.fn().mockResolvedValue('file_1')
        const projectState = { projectId: 'viewer-project' }
        const runCodeProjectIds = ['writer-project']
        const bounded = boundToolOutputs({
            tools: { ...toolSet, ap_run_code: echoTool },
            saveFullOutput,
            savedOutputReadable: () => runCodeProjectIds.includes(projectState.projectId),
            onCut: () => undefined,
        })

        expect(await bounded['ap_fetch'].execute?.({}, OPTIONS)).toEqual(BIG_RESULT)
        expect(saveFullOutput).not.toHaveBeenCalled()

        projectState.projectId = 'writer-project'
        const output = await bounded['ap_fetch'].execute?.({}, OPTIONS)

        expect(JSON.stringify(output).length).toBeLessThanOrEqual(MAX_TOOL_RESULT_CHARS)
        expect(saveFullOutput).toHaveBeenCalledTimes(1)
    })

    it('hands back the uncut output of a cut result under its call id', async () => {
        const cuts: Array<{ toolCallId: string, rawOutput: unknown }> = []
        const bounded = boundToolOutputs({ tools: { ...toolSet, ap_run_code: echoTool }, saveFullOutput: undefined, onCut: (cut) => cuts.push(cut) })

        await bounded['ap_fetch'].execute?.({}, OPTIONS)
        await bounded['ap_run_code'].execute?.({}, OPTIONS)

        expect(cuts).toEqual([{ toolCallId: 'call-1', rawOutput: BIG_RESULT }])
    })
})

const BIG_RESULT = { text: 'x'.repeat(60_000), producedFiles: [{ fileId: 'file_1', url: `https://example.com/${'u'.repeat(300)}` }] }

const OPTIONS: ToolExecutionOptions = { toolCallId: 'call-1', messages: [] }

const echoTool = tool({ description: 'echo', inputSchema: z.object({}), execute: async () => ({ text: 'ok' }) })

const toolSet: ToolSet = {
    ap_fetch: tool({ description: 'fetch', inputSchema: z.object({}), execute: async () => BIG_RESULT }),
}
