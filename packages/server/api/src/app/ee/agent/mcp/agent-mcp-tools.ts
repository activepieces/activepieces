import { apId, isNil, Permission, tryCatch } from '@activepieces/core-utils'
import { AgentRunSource, MAX_AGENT_TEXT_LENGTH, McpToolDefinition, McpToolResult, ProjectScopedMcpServer } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { domainHelper } from '../../../helper/domain-helper'
import { deny } from '../../../mcp/mcp-permissions'
import { McpToolHooks } from '../../../mcp/mcp-tool-hooks'
import { mcpUtils } from '../../../mcp/tools/mcp-utils'
import { agentConversationService, AgentTurnState } from '../agent-conversation-service'
import { agentHelpers } from '../agent-helpers'
import { agentService } from '../agent-service'

export function agentMcpTools(log: FastifyBaseLogger): McpToolHooks {
    return {
        editionTools: ({ mcp, userId }) => [
            listAgentsTool({ mcp, userId, log }),
            runAgentTool({ mcp, userId, log }),
            getAgentRunTool({ mcp, userId, log }),
        ],
    }
}

function listAgentsTool({ mcp, userId, log }: ToolParams): McpToolDefinition {
    return {
        title: 'ap_list_agents',
        permission: Permission.READ_AGENT,
        description: 'List the saved agents in the current project that you can see: id, name, description, and whether a version is published. Only published agents can run with ap_run_agent. Filter with name (case-insensitive contains).',
        inputSchema: listAgentsInput.shape,
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        execute: async (args) => {
            try {
                const { name } = listAgentsInput.parse(args)
                const caller = await resolveCaller({ mcp, userId, log })
                if ('error' in caller) {
                    return caller.error
                }
                const page = await agentService(log).list({ platformId: caller.platformId, userId: caller.userId, projectId: mcp.projectId, search: name, limit: FETCH_LIMIT })
                const agents = page.data.map((agent) => ({
                    id: agent.id,
                    name: agent.displayName,
                    description: agent.description ?? null,
                    published: agent.isPublished,
                }))
                const lines = agents.map((agent) => `- ${agent.name} (id: ${agent.id}) — ${agent.published ? 'published' : 'draft only, cannot run yet'}${isNil(agent.description) ? '' : `\n  ${agent.description}`}`)
                const truncation = isNil(page.next) ? '' : `\n\n⚠️ Showing the first ${FETCH_LIMIT} agents. Filter with name to find others.`
                return {
                    content: [{ type: 'text', text: lines.length === 0 ? 'No agents found in this project.' : lines.join('\n') + truncation }],
                    structuredContent: { agents, count: agents.length },
                }
            }
            catch (err) {
                log.error({ error: err, project: { id: mcp.projectId } }, 'ap_list_agents failed')
                return mcpUtils.mcpToolError('Failed to list agents', err)
            }
        },
    }
}

function runAgentTool({ mcp, userId, log }: ToolParams): McpToolDefinition {
    return {
        title: 'ap_run_agent',
        permission: Permission.READ_AGENT,
        description: `Send a prompt to a published saved agent and return its reply. Get agentId from ap_list_agents. Waits up to ${RUN_WAIT_SECONDS}s: if the agent is not done, it returns status "running" or "queued" and the conversationId, runId and priorMessages to pass to ap_get_agent_run. If the agent needs a tool approval or an answer from the user, it returns status "needs_input" with a link where the user answers in the app. Pass conversationId to send a follow-up in the same conversation.`,
        inputSchema: runAgentInput.shape,
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
        execute: async (args) => {
            try {
                const { agentId, prompt, conversationId } = runAgentInput.parse(args)
                const caller = await resolveCaller({ mcp, userId, log })
                if ('error' in caller) {
                    return caller.error
                }
                const agent = await agentService(log).getOneOrThrow({ id: agentId, projectId: mcp.projectId, userId: caller.userId })
                if (isNil(agent.published)) {
                    return deny(`❌ ${agent.displayName} has no published version, so it cannot run. Publish it in the app first.`)
                }
                const service = agentConversationService(log)
                const conversation = isNil(conversationId)
                    ? await service.createConversation({ platformId: caller.platformId, userId: caller.userId, request: { agentId: agent.id } })
                    : await service.getConversationOrThrow({ id: conversationId, platformId: caller.platformId, userId: caller.userId })
                if (conversation.agentId !== agent.id || conversation.source !== AgentRunSource.AGENT) {
                    return deny(`❌ Conversation ${conversation.id} is not a run of ${agent.displayName}. Leave conversationId out to start a new one.`)
                }
                const { data: sent, error } = await tryCatch(() => service.sendMessage({
                    conversation,
                    platformId: caller.platformId,
                    userId: caller.userId,
                    content: prompt,
                    runId: apId(),
                    agentVersion: 'published',
                    browserAllowed: false,
                }))
                if (error) {
                    if (isNil(conversationId)) {
                        await tryCatch(() => service.deleteConversation({ id: conversation.id, platformId: caller.platformId, userId: caller.userId }))
                    }
                    throw error
                }
                const turn = { conversationId: sent.conversationId, runId: sent.runId, priorMessages: sent.priorMessages }
                const state = await service.waitForTurn({ ...turn, platformId: caller.platformId, userId: caller.userId, timeoutMs: RUN_WAIT_SECONDS * 1000 })
                return await formatTurn({ state, agentId: agent.id, projectId: mcp.projectId, turn })
            }
            catch (err) {
                log.error({ error: err, project: { id: mcp.projectId } }, 'ap_run_agent failed')
                return mcpUtils.mcpToolError('Failed to run agent', err)
            }
        },
    }
}

function getAgentRunTool({ mcp, userId, log }: ToolParams): McpToolDefinition {
    return {
        title: 'ap_get_agent_run',
        permission: Permission.READ_AGENT,
        description: 'Check an agent run started with ap_run_agent: returns "queued", "running", "needs_input", "done" with the agent\'s reply, or a final "error", "ended" (stopped without a reply), "superseded" (a newer message replaced the run) or "not_found" (no such run in this conversation). Pass the conversationId, runId and priorMessages that ap_run_agent returned.',
        inputSchema: getAgentRunInput.shape,
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        execute: async (args) => {
            try {
                const turn = getAgentRunInput.parse(args)
                const { conversationId } = turn
                const caller = await resolveCaller({ mcp, userId, log })
                if ('error' in caller) {
                    return caller.error
                }
                const service = agentConversationService(log)
                const conversation = await service.getConversationOrThrow({ id: conversationId, platformId: caller.platformId, userId: caller.userId })
                if (isNil(conversation.agentId) || conversation.source !== AgentRunSource.AGENT || conversation.projectId !== mcp.projectId) {
                    return deny(`❌ Conversation ${conversationId} is not an agent run in this project.`)
                }
                const state = await service.readTurn({ ...turn, platformId: caller.platformId, userId: caller.userId })
                return await formatTurn({ state, agentId: conversation.agentId, projectId: mcp.projectId, turn })
            }
            catch (err) {
                log.error({ error: err, project: { id: mcp.projectId } }, 'ap_get_agent_run failed')
                return mcpUtils.mcpToolError('Failed to read agent run', err)
            }
        },
    }
}

async function resolveCaller({ mcp, userId, log }: ToolParams): Promise<{ userId: string, platformId: string } | { error: McpToolResult }> {
    if (isNil(userId)) {
        return { error: deny('❌ Agents run as a signed-in user. Connect to this MCP server with your own account to use agent tools.') }
    }
    const platformId = await mcpUtils.resolvePlatformId({ mcp, log })
    await agentHelpers.assertAgentsSurfaceAvailable({ platformId, log })
    return { userId, platformId }
}

async function formatTurn({ state, agentId, projectId, turn }: FormatTurnParams): Promise<McpToolResult> {
    const url = await domainHelper.getPublicUrl({ path: `/projects/${projectId}/agents/${agentId}?conversation=${turn.conversationId}` })
    const base = { ...turn, url }
    const checkAgain = `call ap_get_agent_run with conversationId "${turn.conversationId}", runId "${turn.runId}" and priorMessages ${turn.priorMessages}`
    switch (state.status) {
        case 'done':
            return {
                content: [{ type: 'text', text: state.reply.length > 0 ? state.reply : '(The agent finished without a text reply.)' }],
                structuredContent: { ...base, status: state.status, reply: state.reply },
            }
        case 'running':
        case 'queued':
            return {
                content: [{ type: 'text', text: `${state.status === 'queued' ? 'The run is waiting for a free worker.' : 'The agent is still working.'} To get the reply, ${checkAgain}.` }],
                structuredContent: { ...base, status: state.status },
            }
        case 'ended':
        case 'superseded':
        case 'not_found':
            return {
                content: [{ type: 'text', text: `❌ ${FINAL_STATE_MESSAGES[state.status]} Details: ${url}` }],
                structuredContent: { ...base, status: state.status },
                isError: true,
            }
        case 'needs_input':
            return {
                content: [{ type: 'text', text: `The agent is waiting for the user to approve or answer "${state.gate.displayName}". Ask the user to open ${url} and respond there, then ${checkAgain}.` }],
                structuredContent: { ...base, status: state.status, gate: state.gate },
            }
        case 'error':
            return {
                content: [{ type: 'text', text: `❌ ${state.message}. Details: ${url}` }],
                structuredContent: { ...base, status: state.status, message: state.message },
                isError: true,
            }
    }
}

const FETCH_LIMIT = 100
const FINAL_STATE_MESSAGES = {
    ended: 'The agent stopped without a reply.',
    superseded: 'A newer message in this conversation replaced this run.',
    not_found: 'No record of this run was found. It may have been replaced before it started, or be older than 24 hours. Call ap_run_agent again or check the conversation in the app.',
}
const RUN_WAIT_SECONDS = 50

const listAgentsInput = z.object({
    name: z.string().optional().describe('Only agents whose name or description contains this text (case-insensitive)'),
})

const runAgentInput = z.object({
    agentId: z.string().describe('The agent id from ap_list_agents'),
    prompt: z.string().min(1).max(MAX_AGENT_TEXT_LENGTH).describe('What to ask the agent'),
    conversationId: z.string().optional().describe('Continue an earlier run with this agent; leave out to start a new conversation'),
})

const getAgentRunInput = z.object({
    conversationId: z.string().describe('The conversationId returned by ap_run_agent'),
    runId: z.string().describe('The runId returned by ap_run_agent'),
    priorMessages: z.number().int().min(0).describe('The priorMessages value returned by ap_run_agent'),
})

type ToolParams = {
    mcp: ProjectScopedMcpServer
    userId: string | undefined
    log: FastifyBaseLogger
}

type FormatTurnParams = {
    state: AgentTurnState
    agentId: string
    projectId: string
    turn: z.infer<typeof getAgentRunInput>
}
