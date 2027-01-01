import { ActivepiecesError, AiUsageEnvironment, ErrorCode, isNil, tryCatch } from '@activepieces/core-utils'
import { AgentConversation, AgentRunSource, FlowRunBrowserResponse } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { aiCallContext } from '../../ai/usage/ai-call-context'
import { agentApprovalGate } from './agent-approval-gate'
import { agentConversationService } from './agent-conversation-service'
import { agentHelpers } from './agent-helpers'
import { browserSessionService } from './browser/browser-session-service'
import { browserSessionStore } from './browser/browser-session-store'

export const flowStepWatcher = (log: FastifyBaseLogger) => ({
    async watcherOf({ conversation }: { conversation: Pick<AgentConversation, 'source' | 'flowRunId' | 'projectId'> }): Promise<string | null> {
        if (conversation.source !== AgentRunSource.FLOW_STEP || isNil(conversation.flowRunId) || isNil(conversation.projectId)) {
            return null
        }
        const run = await aiCallContext.runOf({ flowRunId: conversation.flowRunId, projectId: conversation.projectId })
        return run.environment === AiUsageEnvironment.TESTING && !isNil(run.triggeredBy) ? run.triggeredBy : null
    },

    async isWatched({ conversationId, platformId }: { conversationId: string, platformId: string }): Promise<boolean> {
        const conversation = await agentHelpers.conversationRepo().findOneBy({ id: conversationId, platformId, source: AgentRunSource.FLOW_STEP })
        return !isNil(conversation) && !isNil(await this.watcherOf({ conversation }))
    },

    async conversationForViewerOrThrow({ conversationId, principal }: { conversationId: string, principal: Principal }): Promise<AgentConversation> {
        const { data: owned } = await tryCatch(() => agentConversationService(log).getConversationOrThrow({ id: conversationId, platformId: principal.platform.id, userId: principal.id }))
        if (!isNil(owned)) {
            return owned
        }
        const conversation = await agentHelpers.conversationRepo().findOneBy({ id: conversationId, platformId: principal.platform.id, source: AgentRunSource.FLOW_STEP })
        if (!isNil(conversation) && await this.watcherOf({ conversation }) === principal.id) {
            return conversation
        }
        throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityId: conversationId, entityType: 'AgentConversation' } })
    },

    async answerGate({ flowRunId, gateId, approved, principal }: { flowRunId: string, gateId: string, approved: boolean, principal: Principal }): Promise<void> {
        const conversation = await this.watchedConversationOrThrow({ flowRunId, principal })
        const gateConversationId = await agentApprovalGate.conversationIdForGate({ gateId })
        if (gateConversationId !== conversation.id) {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityId: gateId, entityType: 'BrowserGate' } })
        }
        await agentApprovalGate.resolveGate({ gateId, approved, log })
    },

    async watchedConversationOrThrow({ flowRunId, principal }: { flowRunId: string, principal: Principal }): Promise<AgentConversation> {
        const conversationId = await browserSessionStore.getFlowRunPointer(flowRunId)
        const conversation = isNil(conversationId) ? null : await agentHelpers.conversationRepo().findOneBy({ id: conversationId, flowRunId, platformId: principal.platform.id, source: AgentRunSource.FLOW_STEP })
        if (isNil(conversation) || await this.watcherOf({ conversation }) !== principal.id) {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityId: flowRunId, entityType: 'FlowRunBrowser' } })
        }
        return conversation
    },

    async browserForRun({ flowRunId, principal }: { flowRunId: string, principal: Principal }): Promise<FlowRunBrowserResponse> {
        const conversationId = await browserSessionStore.getFlowRunPointer(flowRunId)
        if (isNil(conversationId)) {
            return null
        }
        const conversation = await agentHelpers.conversationRepo().findOneBy({ id: conversationId, flowRunId, platformId: principal.platform.id, source: AgentRunSource.FLOW_STEP })
        if (isNil(conversation) || await this.watcherOf({ conversation }) !== principal.id) {
            return null
        }
        const status = await browserSessionService(log).peekStatus({ conversationId })
        const gates = await agentApprovalGate.getPendingGates({ conversationId })
        const gate = gates.find((candidate) => isNil(candidate.runId) || isNil(conversation.activeRunId) || candidate.runId === conversation.activeRunId)
        return {
            conversationId,
            status,
            gate: isNil(gate) ? null : { gateId: gate.gateId, toolName: gate.toolName, displayName: gate.displayName, toolInput: gate.toolInput },
        }
    },
})

type Principal = {
    id: string
    platform: { id: string }
}
