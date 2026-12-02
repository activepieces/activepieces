import { AgentRunSource, FileType } from '@activepieces/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockGetFile, mockGetData, mockFindConversation, mockGetUserProjects, mockMarkTurnAsHavingRead, mockCheckPermission } = vi.hoisted(() => ({
    mockCheckPermission: vi.fn(),
    mockGetFile: vi.fn(),
    mockGetData: vi.fn(),
    mockFindConversation: vi.fn(),
    mockGetUserProjects: vi.fn(),
    mockMarkTurnAsHavingRead: vi.fn(),
}))

vi.mock('../../../../../src/app/file/file.service', () => ({
    fileService: () => ({ getFileOrThrow: mockGetFile, getDataOrThrow: mockGetData }),
}))

vi.mock('../../../../../src/app/ee/agent/agent-helpers', () => ({
    isEvalConversationId: (id: string) => id.startsWith('evalconv'),
    agentHelpers: {
        conversationRepo: () => ({ findOneBy: mockFindConversation }),
        getUserProjects: mockGetUserProjects,
    },
}))

vi.mock('../../../../../src/app/mcp/mcp-permissions', () => ({
    resolvePermissionChecker: async () => ({ check: mockCheckPermission }),
}))

vi.mock('../../../../../src/app/ee/agent/rpc/rpc-shared', async (importOriginal) => ({
    ...await importOriginal<Record<string, unknown>>(),
    markTurnAsHavingRead: mockMarkTurnAsHavingRead,
}))

const { conversationRpc } = await import('../../../../../src/app/ee/agent/rpc/conversation-rpc')

const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } as never

describe('readAgentFile', () => {
    beforeEach(() => {
        mockGetFile.mockReset().mockResolvedValue(fileRecord({}))
        mockGetData.mockReset().mockResolvedValue({ data: Buffer.from('png'), fileName: 'cat.png', metadata: { mimetype: 'image/png', conversationId: 'conv-1' } })
        mockFindConversation.mockReset().mockResolvedValue({ id: 'conv-1', userId: 'user-1', source: AgentRunSource.CHAT, projectId: 'project-1' })
        mockGetUserProjects.mockReset().mockResolvedValue([{ id: 'project-1' }])
        mockMarkTurnAsHavingRead.mockReset().mockResolvedValue(undefined)
        mockCheckPermission.mockReset().mockReturnValue(null)
    })

    it('marks the turn as having read data when the worker reads a saved result for a run', async () => {
        await conversationRpc(log).readAgentFile({ platformId: 'platform-1', conversationId: 'conv-1', fileId: 'file-1', markReadForRunId: 'run-1' })

        expect(mockMarkTurnAsHavingRead).toHaveBeenCalledWith({ conversationId: 'conv-1', runId: 'run-1' })
    })

    it('lets a chat read a run log from any project its user can read runs in', async () => {
        mockGetUserProjects.mockResolvedValue([{ id: 'project-1' }, { id: 'project-2' }])
        mockGetFile.mockResolvedValue(fileRecord({ type: FileType.FLOW_RUN_LOG_SLICE, projectId: 'project-2', conversationId: null }))

        await expect(read()).resolves.toBeDefined()
    })

    it.each([AgentRunSource.FLOW_STEP, AgentRunSource.AGENT, AgentRunSource.AGENT_BUILDER])('confines a %s run to its own project', async (source) => {
        mockFindConversation.mockResolvedValue({ id: 'conv-1', userId: 'user-1', source, projectId: 'project-1' })
        mockGetUserProjects.mockResolvedValue([{ id: 'project-1' }, { id: 'project-2' }])
        mockGetFile.mockResolvedValue(fileRecord({ type: FileType.FLOW_RUN_LOG_SLICE, projectId: 'project-2', conversationId: null }))

        await expect(read()).rejects.toThrow()
    })

    it('confines an eval chat to its own project', async () => {
        mockFindConversation.mockResolvedValue({ id: 'evalconv-1', userId: 'user-1', source: AgentRunSource.CHAT, projectId: 'project-1' })
        mockGetUserProjects.mockResolvedValue([{ id: 'project-1' }, { id: 'project-2' }])
        mockGetFile.mockResolvedValue(fileRecord({ type: FileType.FLOW_RUN_LOG_SLICE, projectId: 'project-2', conversationId: null }))

        await expect(read()).rejects.toThrow()
        expect(mockGetData).not.toHaveBeenCalled()
    })

    it('does not mark the turn when no run is given', async () => {
        await read()

        expect(mockMarkTurnAsHavingRead).not.toHaveBeenCalled()
    })

    it('returns a file saved in this conversation, in a project the user can access', async () => {
        const file = await read()

        expect(mockGetUserProjects).toHaveBeenCalledWith(expect.objectContaining({ platformId: 'platform-1', userId: 'user-1' }))
        expect(file).toEqual({ data: Buffer.from('png'), mimeType: 'image/png', fileName: 'cat.png' })
    })

    it('refuses a file from another conversation', async () => {
        mockGetFile.mockResolvedValue(fileRecord({ conversationId: 'conv-2' }))

        await expect(read()).rejects.toThrow()
        expect(mockGetData).not.toHaveBeenCalled()
    })

    it('refuses a file with no conversation recorded', async () => {
        mockGetFile.mockResolvedValue(fileRecord({ conversationId: null }))

        await expect(read()).rejects.toThrow()
    })

    it('refuses a file in a project the user can no longer access', async () => {
        mockGetUserProjects.mockResolvedValue([{ id: 'project-2' }])

        await expect(read()).rejects.toThrow()
        expect(mockGetData).not.toHaveBeenCalled()
    })

    it('refuses a file on another platform', async () => {
        mockGetFile.mockResolvedValue(fileRecord({ platformId: 'platform-2' }))

        await expect(read()).rejects.toThrow()
    })

    it('returns a run step output file in a project the user can access', async () => {
        mockGetFile.mockResolvedValue(fileRecord({ conversationId: null, type: FileType.FLOW_RUN_LOG_SLICE }))

        await read()

        expect(mockGetData).toHaveBeenCalledWith(expect.objectContaining({ fileId: 'file-1', type: FileType.FLOW_RUN_LOG_SLICE }))
    })

    it('refuses a run step output file when the user cannot read runs in its project', async () => {
        mockGetFile.mockResolvedValue(fileRecord({ conversationId: null, type: FileType.FLOW_RUN_LOG_SLICE }))
        mockCheckPermission.mockReturnValue({ content: [{ type: 'text', text: 'denied' }] })

        await expect(read()).rejects.toThrow()
        expect(mockGetData).not.toHaveBeenCalled()
    })

    it('refuses a run step output file in a project the user can no longer access', async () => {
        mockGetFile.mockResolvedValue(fileRecord({ conversationId: null, type: FileType.FLOW_RUN_LOG_SLICE }))
        mockGetUserProjects.mockResolvedValue([{ id: 'project-2' }])

        await expect(read()).rejects.toThrow()
        expect(mockGetData).not.toHaveBeenCalled()
    })
})

function read(): ReturnType<ReturnType<typeof conversationRpc>['readAgentFile']> {
    return conversationRpc(log).readAgentFile({ platformId: 'platform-1', conversationId: 'conv-1', fileId: 'file-1' })
}

function fileRecord({ conversationId = 'conv-1', platformId = 'platform-1', projectId = 'project-1', type = FileType.FLOW_STEP_FILE }: { conversationId?: string | null, platformId?: string, projectId?: string, type?: FileType }): Record<string, unknown> {
    return { id: 'file-1', type, platformId, projectId, metadata: { mimetype: 'image/png', conversationId } }
}
