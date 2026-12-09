import { largeResultUtils, MAX_TOOL_RESULT_CHARS } from '@activepieces/server-utils'
import { tool, ToolExecutionOptions, ToolSet } from 'ai'
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { boundToolOutputs } from '../../../../../../src/lib/execute/jobs/ee/agent/run-agent-turn'

describe('boundToolOutputs', () => {
    it('cuts at the chat limit and saves the full output when the turn offers ap_read_result', async () => {
        const saveFullOutput = vi.fn().mockResolvedValue('file_1')
        const bounded = boundToolOutputs({ tools: { ...toolSet, ap_read_result: echoTool }, saveFullOutput, onCut: () => undefined })

        const output = await bounded['ap_fetch'].execute?.({}, OPTIONS)

        expect(JSON.stringify(output).length).toBeLessThanOrEqual(MAX_TOOL_RESULT_CHARS)
        expect(saveFullOutput).toHaveBeenCalledTimes(1)
        expect(largeResultUtils.savedFileIdOf(output)).toBe('file_1')
    })

    it('still cuts at the chat limit but saves nothing when the turn has no ap_read_result', async () => {
        const saveFullOutput = vi.fn().mockResolvedValue('file_1')
        const bounded = boundToolOutputs({ tools: toolSet, saveFullOutput, onCut: () => undefined })

        const output = await bounded['ap_fetch'].execute?.({}, OPTIONS)

        expect(JSON.stringify(output).length).toBeLessThanOrEqual(MAX_TOOL_RESULT_CHARS)
        expect(JSON.stringify(output)).toContain('Not saved')
        expect(saveFullOutput).not.toHaveBeenCalled()
    })

    it('never cuts or saves a full ap_read_result page', async () => {
        const saveFullOutput = vi.fn().mockResolvedValue('file_1')
        const page = 'x'.repeat(READER_PAGE_BYTES)
        const bounded = boundToolOutputs({ tools: { ap_read_result: tool({ description: 'read', inputSchema: z.object({}), execute: async () => page }) }, saveFullOutput, onCut: () => undefined })

        const output = await bounded['ap_read_result'].execute?.({}, OPTIONS)

        expect(output).toBe(page)
        expect(saveFullOutput).not.toHaveBeenCalled()
    })

    it('hands back the uncut output of a cut result under its call id', async () => {
        const cuts: Array<{ toolCallId: string, rawOutput: unknown }> = []
        const bounded = boundToolOutputs({ tools: { ...toolSet, ap_read_result: echoTool }, saveFullOutput: undefined, onCut: (cut) => cuts.push(cut) })

        await bounded['ap_fetch'].execute?.({}, OPTIONS)
        await bounded['ap_read_result'].execute?.({}, OPTIONS)

        expect(cuts).toEqual([{ toolCallId: 'call-1', rawOutput: BIG_RESULT }])
    })
})

const BIG_RESULT = { text: 'x'.repeat(60_000), producedFiles: [{ fileId: 'file_1', url: `https://example.com/${'u'.repeat(300)}` }] }

const READER_PAGE_BYTES = 24 * 1024

const OPTIONS: ToolExecutionOptions = { toolCallId: 'call-1', messages: [] }

const echoTool = tool({ description: 'echo', inputSchema: z.object({}), execute: async () => ({ text: 'ok' }) })

const toolSet: ToolSet = {
    ap_fetch: tool({ description: 'fetch', inputSchema: z.object({}), execute: async () => BIG_RESULT }),
}
