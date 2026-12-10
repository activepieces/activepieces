import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { AIProviderName, apId, Permission, RoleType } from '@activepieces/core-utils'
import { AgentConversationStatus, AgentIcon, AgentRunSource, AgentVisibility, ColorName, DefaultProjectRole, ExecuteAgentRunJobData, McpToolDefinition, PersistedAgentPartType, PersistedAgentRole, WorkerJobType } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { afterAll, afterEach, beforeAll, describe, expect, it, Mock, vi } from 'vitest'
import { resolveMcpPermissionChecker } from '../../../../src/app/mcp/mcp-permissions'
import { mcpServerService } from '../../../../src/app/mcp/mcp-service'
import { activepiecesTools } from '../../../../src/app/mcp/tools'
import { distributedStore } from '../../../../src/app/database/redis-connections'
import * as jobQueueModule from '../../../../src/app/workers/job-queue/job-queue'
import { db } from '../../../helpers/db'
import { createMockProjectRole, mockAndSaveAIProvider } from '../../../helpers/mocks'
import { createMemberContext, createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance

const originalJobQueue = jobQueueModule.jobQueue

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

afterEach(() => {
    vi.restoreAllMocks()
})

describe('agent MCP tools', () => {
    it('lists only the agents the caller can see, marking drafts', async () => {
        const { ctx, tierId } = await setup()
        const published = await createAgent({ ctx, tierId, displayName: 'Support bot' })
        await ctx.post(`/v1/agents/${published.id}/publish`)
        await createAgent({ ctx, tierId, displayName: 'Draft bot' })
        await createAgent({ ctx, tierId, displayName: 'Secret bot', visibility: AgentVisibility.RESTRICTED })
        const editor = await createMemberContext(app, ctx, { projectRole: DefaultProjectRole.EDITOR })

        const result = await callTool({ ctx: editor, projectId: ctx.project.id, name: 'ap_list_agents', args: {} })
        const agents = (result.structuredContent?.agents ?? []) as { name: string, published: boolean }[]

        expect(agents.map((agent) => [agent.name, agent.published]).sort()).toEqual([['Draft bot', false], ['Support bot', true]])
    })

    it('refuses to run an agent that has no published version', async () => {
        const { ctx, tierId, add } = await setup()
        const draft = await createAgent({ ctx, tierId, displayName: 'Draft bot' })

        const result = await callTool({ ctx, projectId: ctx.project.id, name: 'ap_run_agent', args: { agentId: draft.id, prompt: 'hello' } })

        expect(result.isError).toBe(true)
        expect(result.content[0].text).toContain('no published version')
        expect(queuedRuns({ add })).toEqual([])
    })

    it('runs the published config, not the draft, and returns the reply', async () => {
        const { ctx, tierId, add } = await setup()
        add.mockImplementation(async ({ data }: { data: ExecuteAgentRunJobData }) => db.update('agent_conversation', data.conversationId, {
            status: AgentConversationStatus.IDLE,
            uiMessages: [
                { role: PersistedAgentRole.USER, parts: [{ type: PersistedAgentPartType.TEXT, text: data.userMessage }] },
                { role: PersistedAgentRole.ASSISTANT, parts: [{ type: PersistedAgentPartType.TEXT, text: 'Hi from the agent' }] },
            ],
        }))
        const agent = await createAgent({ ctx, tierId, displayName: 'Support bot', instructions: 'Published instructions.' })
        await ctx.post(`/v1/agents/${agent.id}/publish`)
        await ctx.post(`/v1/agents/${agent.id}`, { draft: agentDraft({ tierId, instructions: 'Unpublished edit.' }), goLive: false })

        const result = await callTool({ ctx, projectId: ctx.project.id, name: 'ap_run_agent', args: { agentId: agent.id, prompt: 'hello' } })

        const [job] = queuedRuns({ add })
        expect(job.promptOverride?.system).toBe('Published instructions.')
        expect(result.structuredContent).toEqual(expect.objectContaining({ status: 'done', reply: 'Hi from the agent', conversationId: job.conversationId }))
        const conversation = await db.findOneByOrFail<{ userId: string, agentId: string }>('agent_conversation', { id: job.conversationId })
        expect(conversation).toEqual(expect.objectContaining({ userId: ctx.user.id, agentId: agent.id }))
    })

    it('does not report a follow-up as failed because the previous turn failed', async () => {
        const { ctx, tierId, add } = await setup()
        const agent = await createAgent({ ctx, tierId, displayName: 'Support bot' })
        await ctx.post(`/v1/agents/${agent.id}/publish`)
        const conversation = (await ctx.post('/v1/agents/conversations', { agentId: agent.id })).json()
        await db.update('agent_conversation', conversation.id, { status: AgentConversationStatus.ERROR })
        add.mockImplementation(async ({ data }: { data: ExecuteAgentRunJobData }) => {
            setTimeout(() => {
                db.update('agent_conversation', data.conversationId, {
                    status: AgentConversationStatus.IDLE,
                    uiMessages: [{ role: PersistedAgentRole.ASSISTANT, parts: [{ type: PersistedAgentPartType.TEXT, text: 'Recovered' }] }],
                }).catch(() => undefined)
            }, 1500)
        })

        const result = await callTool({ ctx, projectId: ctx.project.id, name: 'ap_run_agent', args: { agentId: agent.id, conversationId: conversation.id, prompt: 'try again' } })

        expect(result.structuredContent).toEqual(expect.objectContaining({ status: 'done', reply: 'Recovered' }))
    })

    it.each([
        ['superseded', 'a newer message took over the conversation', async ({ conversationId, runId }: ExecuteAgentRunJobData) => {
            await distributedStore.put(`agent-run-started:${conversationId}:${runId}`, true, 60)
            await db.update('agent_conversation', conversationId, { activeRunId: apId() })
        }],
        ['ended', 'the run stopped without a reply', ({ conversationId, runId }: ExecuteAgentRunJobData) => distributedStore.put(`agent-run-started:${conversationId}:${runId}`, true, 60)],
        ['ended', 'the worker died mid-run', async ({ conversationId, runId }: ExecuteAgentRunJobData) => {
            await distributedStore.put(`agent-run-started:${conversationId}:${runId}`, true, 60)
            await db.update('agent_conversation', conversationId, { status: AgentConversationStatus.STREAMING, updated: new Date(Date.now() - 10 * 60 * 1000).toISOString() })
        }],
    ])('settles as %s when %s instead of waiting forever', async (status, _, worker) => {
        const { ctx, tierId, add } = await setup()
        const agent = await createAgent({ ctx, tierId, displayName: 'Support bot' })
        await ctx.post(`/v1/agents/${agent.id}/publish`)
        add.mockImplementation(async ({ data }: { data: ExecuteAgentRunJobData }) => worker(data))

        const startedAt = Date.now()
        const result = await callTool({ ctx, projectId: ctx.project.id, name: 'ap_run_agent', args: { agentId: agent.id, prompt: 'hello' } })

        expect(result.structuredContent).toEqual(expect.objectContaining({ status }))
        expect(Date.now() - startedAt).toBeLessThan(10 * 1000)
    })

    it('refuses to run or read an agent builder conversation', async () => {
        const { ctx, tierId, add } = await setup()
        const agent = await createAgent({ ctx, tierId, displayName: 'Support bot' })
        await ctx.post(`/v1/agents/${agent.id}/publish`)
        const conversation = (await ctx.post('/v1/agents/conversations', { agentId: agent.id })).json()
        await db.update('agent_conversation', conversation.id, { source: AgentRunSource.AGENT_BUILDER })

        const ran = await callTool({ ctx, projectId: ctx.project.id, name: 'ap_run_agent', args: { agentId: agent.id, conversationId: conversation.id, prompt: 'hello' } })
        const read = await callTool({ ctx, projectId: ctx.project.id, name: 'ap_get_agent_run', args: { conversationId: conversation.id, runId: apId(), priorMessages: 0 } })

        expect([ran.isError, read.isError]).toEqual([true, true])
        expect(queuedRuns({ add })).toEqual([])
    })

    it('reports a made-up runId as not found, not superseded', async () => {
        const { ctx, tierId } = await setup()
        const agent = await createAgent({ ctx, tierId, displayName: 'Support bot' })
        await ctx.post(`/v1/agents/${agent.id}/publish`)
        const conversation = (await ctx.post('/v1/agents/conversations', { agentId: agent.id })).json()

        const result = await callTool({ ctx, projectId: ctx.project.id, name: 'ap_get_agent_run', args: { conversationId: conversation.id, runId: apId(), priorMessages: 0 } })

        expect(result.structuredContent).toEqual(expect.objectContaining({ status: 'not_found' }))
    })

    it('removes the new conversation when the run cannot start', async () => {
        const { ctx, tierId, add } = await setup()
        const agent = await createAgent({ ctx, tierId, displayName: 'Support bot' })
        await ctx.post(`/v1/agents/${agent.id}/publish`)
        add.mockRejectedValue(new Error('queue down'))

        const result = await callTool({ ctx, projectId: ctx.project.id, name: 'ap_run_agent', args: { agentId: agent.id, prompt: 'hello' } })

        expect(result.isError).toBe(true)
        expect(await db.findBy('agent_conversation', { agentId: agent.id })).toEqual([])
    })

    it('offers the agent tools to external MCP clients but not to the in-app chat', async () => {
        const { ctx } = await setup()

        const external = await listServerTools({ ctx, isInAppChat: false })
        const inAppChat = await listServerTools({ ctx, isInAppChat: true })

        expect(external).toEqual(expect.arrayContaining(AGENT_TOOL_NAMES))
        expect(inAppChat.filter((name) => AGENT_TOOL_NAMES.includes(name))).toEqual([])
    })

    it('denies every agent tool to a role without READ_AGENT', async () => {
        const { ctx, tierId, add } = await setup()
        const agent = await createAgent({ ctx, tierId, displayName: 'Support bot' })
        await ctx.post(`/v1/agents/${agent.id}/publish`)
        const role = createMockProjectRole({ platformId: ctx.platform.id, name: `mcp-only-${apId()}`, type: RoleType.CUSTOM, permissions: [Permission.READ_MCP] })
        await db.save('project_role', role)
        const member = await createMemberContext(app, ctx, { projectRole: role.name })

        const listed = await callTool({ ctx: member, projectId: ctx.project.id, name: 'ap_list_agents', args: {} })
        const ran = await callTool({ ctx: member, projectId: ctx.project.id, name: 'ap_run_agent', args: { agentId: agent.id, prompt: 'hello' } })

        expect([listed.isError, ran.isError]).toEqual([true, true])
        expect(ran.content[0].text).toContain(Permission.READ_AGENT)
        expect(queuedRuns({ add })).toEqual([])
    })
})

async function setup(): Promise<{ ctx: TestContext, tierId: string, add: Mock }> {
    const ctx = await createTestContext(app, { plan: { agentsEnabled: true, chatEnabled: true, aiProvidersEnabled: true } })
    const key = await mockAndSaveAIProvider({ platformId: ctx.platform.id, provider: AIProviderName.OPENAI })
    const tier = (await ctx.post('/v1/platform-model-tiers', { name: 'Expert', emoji: '🧠', description: null, entries: [{ configId: key.id, modelId: 'gpt-4o' }] })).json()
    const add = vi.fn()
    vi.spyOn(jobQueueModule, 'jobQueue').mockImplementation((log) => ({ ...originalJobQueue(log), add }))
    return { ctx, tierId: tier.id, add }
}

function agentDraft({ tierId, instructions = 'Help the user.' }: { tierId: string, instructions?: string }): Record<string, unknown> {
    return { instructions, provider: null, modelName: null, modelTierId: tierId, maxSteps: 5, tools: [], structuredOutput: [] }
}

async function createAgent({ ctx, tierId, displayName, instructions, visibility }: { ctx: TestContext, tierId: string, displayName: string, instructions?: string, visibility?: AgentVisibility }): Promise<{ id: string }> {
    const response = await ctx.post('/v1/agents', {
        projectId: ctx.project.id,
        displayName,
        icon: AgentIcon.SPARKLES,
        color: ColorName.PURPLE,
        draft: agentDraft({ tierId, instructions }),
        ...(visibility ? { visibility } : {}),
    })
    expect(response.statusCode).toBe(StatusCodes.CREATED)
    return response.json()
}

async function callTool({ ctx, projectId, name, args }: { ctx: TestContext, projectId: string, name: string, args: Record<string, unknown> }): ReturnType<McpToolDefinition['execute']> {
    const mcp = await mcpServerService(app.log).getByProjectId(projectId)
    const tool = activepiecesTools({ ...mcp, projectId }, ctx.user.id, app.log).find((candidate) => candidate.title === name)
    if (!tool) {
        throw new Error(`${name} is not registered`)
    }
    const checker = await resolveMcpPermissionChecker({ userId: ctx.user.id, projectId, log: app.log })
    const execute = checker.wrapExecute({ execute: tool.execute, permission: tool.permission, toolTitle: name })
    return execute(args)
}

async function listServerTools({ ctx, isInAppChat }: { ctx: TestContext, isInAppChat: boolean }): Promise<string[]> {
    const mcp = await mcpServerService(app.log).getPopulatedByProjectId(ctx.project.id)
    const server = await mcpServerService(app.log).buildServer({ mcp, userId: ctx.user.id, platformId: ctx.platform.id, clientId: apId(), isInAppChat })
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
    const client = new Client({ name: 'agent-tools-test', version: '1.0.0' })
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])
    const { tools } = await client.listTools()
    await client.close()
    return tools.map((tool) => tool.name)
}

function queuedRuns({ add }: { add: Mock }): ExecuteAgentRunJobData[] {
    return add.mock.calls.map(([call]) => call.data).filter((data) => data.jobType === WorkerJobType.EXECUTE_AGENT_RUN)
}

const AGENT_TOOL_NAMES = ['ap_list_agents', 'ap_run_agent', 'ap_get_agent_run']
