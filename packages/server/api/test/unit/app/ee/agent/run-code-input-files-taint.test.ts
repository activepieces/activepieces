import { AgentRunSource } from '@activepieces/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockMarkTurnAsHavingRead, mockExecuteCrossProjectTool } = vi.hoisted(() => ({
    mockMarkTurnAsHavingRead: vi.fn(),
    mockExecuteCrossProjectTool: vi.fn(),
}))

vi.mock('../../../../../src/app/ee/agent/rpc/rpc-shared', async (importOriginal) => ({
    ...await importOriginal<Record<string, unknown>>(),
    markTurnAsHavingRead: mockMarkTurnAsHavingRead,
}))

vi.mock('../../../../../src/app/ee/agent/tools/agent-tools', () => ({
    executeCrossProjectTool: mockExecuteCrossProjectTool,
}))

const { toolExecutionRpc } = await import('../../../../../src/app/ee/agent/rpc/tool-execution-rpc')

const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } as never

describe('ap_run_code reading saved files', () => {
    beforeEach(() => {
        mockMarkTurnAsHavingRead.mockReset().mockResolvedValue(undefined)
        mockExecuteCrossProjectTool.mockReset().mockResolvedValue({ text: 'ok', producedFiles: [] })
    })

    it('marks the turn as having read data when it loads input files', async () => {
        await run({ code: 'x', inputFileIds: ['file-1'] })

        expect(mockMarkTurnAsHavingRead).toHaveBeenCalledWith({ conversationId: 'conv-1', runId: 'run-1' })
    })

    it('does not mark the turn when it loads no files', async () => {
        await run({ code: 'x' })

        expect(mockMarkTurnAsHavingRead).not.toHaveBeenCalled()
    })
})

function run(toolInput: Record<string, unknown>): Promise<unknown> {
    return toolExecutionRpc(log).executeAgentTool({ toolName: 'ap_run_code', toolInput, platformId: 'platform-1', userId: 'user-1', conversationId: 'conv-1', runId: 'run-1', source: AgentRunSource.CHAT })
}
