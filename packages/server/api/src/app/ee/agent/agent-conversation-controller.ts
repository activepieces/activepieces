import { ActivepiecesError, apId, connectionTemplate, ErrorCode, isNil, spreadIfDefined, tryCatch } from '@activepieces/core-utils'
import { AgentAbortReason, AgentConversation, AgentConversationStatus, AgentRunSource, AgentToolType, CreateAgentConversationRequest, ImportAgentMemoryRequest, InstructAgentMemoryRequest, MemoryImportNudgeClaimResponse, MemoryImportNudgeResponse, PrincipalType, SendAgentMessageRequest, SERVICE_KEY_SECURITY_OPENAPI, SetAgentMessageFeedbackRequest, UpdateAgentConversationRequest, UpdateAgentMemoryRequest } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { securityAccess } from '../../core/security/authorization/fastify-security'
import { mcpUtils } from '../../mcp/tools/mcp-utils'
import { agentApprovalGate } from './agent-approval-gate'
import { agentConversationService } from './agent-conversation-service'
import { readConversationFile } from './agent-file-utils'
import { agentHelpers } from './agent-helpers'
import { agentMemoryAi } from './agent-memory-ai'
import { agentService } from './agent-service'
import { browserAccess } from './browser/browser-access'
import { flowStepWatcher } from './flow-step-watcher'
import { findConnectionsForPiece } from './tools/agent-tools'

const CHAT_PRINCIPALS = [PrincipalType.USER] as const

// Tools configured before 0.87 stored the pin as a template rather than the bare id.

export const agentConversationController: FastifyPluginAsyncZod = async (app) => {

    app.post('/conversations', CreateConversationRoute, async (request, reply) => {
        const conversation = await agentConversationService(request.log).createConversation({
            platformId: request.principal.platform.id,
            userId: request.principal.id,
            request: request.body,
        })
        return reply.status(StatusCodes.CREATED).send(conversation)
    })

    app.get('/conversations', ListConversationsRoute, async (request) => {
        return agentConversationService(request.log).listConversations({
            platformId: request.principal.platform.id,
            userId: request.principal.id,
            cursor: request.query.cursor,
            limit: request.query.limit ?? 20,
            ...spreadIfDefined('agentId', request.query.agentId),
        })
    })

    app.get('/conversations/:id', GetConversationRoute, async (request) => {
        return agentConversationService(request.log).getConversationOrThrow({
            id: request.params.id,
            platformId: request.principal.platform.id,
            userId: request.principal.id,
        })
    })

    app.post('/conversations/:id', UpdateConversationRoute, async (request) => {
        return agentConversationService(request.log).updateConversation({
            id: request.params.id,
            platformId: request.principal.platform.id,
            userId: request.principal.id,
            request: request.body,
        })
    })

    app.delete('/conversations/:id', DeleteConversationRoute, async (request, reply) => {
        await agentConversationService(request.log).deleteConversation({
            id: request.params.id,
            platformId: request.principal.platform.id,
            userId: request.principal.id,
        })
        return reply.status(StatusCodes.NO_CONTENT).send()
    })

    app.get('/conversations/:id/messages', GetMessagesRoute, async (request) => {
        return agentConversationService(request.log).getMessages({
            id: request.params.id,
            platformId: request.principal.platform.id,
            userId: request.principal.id,
        })
    })

    app.post('/conversations/:id/messages/:messageIndex/feedback', SetMessageFeedbackRoute, async (request, reply) => {
        await agentConversationService(request.log).setMessageFeedback({
            id: request.params.id,
            platformId: request.principal.platform.id,
            userId: request.principal.id,
            messageIndex: request.params.messageIndex,
            request: request.body,
        })
        return reply.status(StatusCodes.OK).send({ success: true })
    })

    app.post('/conversations/:id/messages', SendMessageRoute, async (request, reply) => {
        const { content, runId: clientRunId, files } = request.body
        const conversationId = request.params.id
        const userId = request.principal.id
        const platformId = request.principal.platform.id
        const log = request.log.child({ conversation: { id: conversationId }, user: { id: userId }, platform: { id: platformId } })

        log.info({ filesCount: files?.length ?? 0, contentLength: content.length }, '[agentConversationController] Chat message received')

        const conversation = await agentConversationService(log).getConversationOrThrow({
            id: conversationId,
            platformId,
            userId,
        })
        const result = await agentConversationService(log).sendMessage({
            conversation,
            platformId,
            userId,
            content,
            runId: typeof clientRunId === 'string' ? clientRunId : apId(),
            files,
            messageSource: request.body.messageSource,
            pageContext: request.body.pageContext,
            agentVersion: 'draft',
            browserAllowed: await browserAccess.isAllowed({ principal: request.principal, log }),
        })
        return reply.status(StatusCodes.OK).send({ conversationId: result.conversationId, runId: result.runId })
    })

    app.post('/tool-approvals/:gateId', ToolApprovalRoute, async (request, reply) => {
        request.log.info({ gate: { id: request.params.gateId }, approved: request.body.approved }, '[agentConversationController] Tool approval received')
        const gateConversationId = await agentApprovalGate.conversationIdForGate({ gateId: request.params.gateId })
        if (isNil(gateConversationId)) {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityId: request.params.gateId, entityType: 'AgentApprovalGate' } })
        }
        await flowStepWatcher(request.log).conversationForViewerOrThrow({ conversationId: gateConversationId, principal: request.principal })
        await agentApprovalGate.resolveGate({
            gateId: request.params.gateId,
            approved: request.body.approved,
            payload: request.body.payload,
            log: request.log,
        })
        return reply.status(StatusCodes.OK).send({ success: true })
    })

    app.post('/conversations/:id/cancel', CancelConversationRoute, async (request, reply) => {
        const conversationId = request.params.id
        const platformId = request.principal.platform.id
        const userId = request.principal.id
        const log = request.log.child({ conversation: { id: conversationId }, user: { id: userId }, platform: { id: platformId } })
        const conversation = await agentConversationService(log).getConversationOrThrow({ id: conversationId, platformId, userId })
        const activeRunId = conversation.activeRunId
        log.info({ ...spreadIfDefined('activeRunId', activeRunId ?? undefined) }, '[agentConversationController] Cancel requested')
        await agentApprovalGate.requestCancel({ conversationId, runId: activeRunId ?? undefined, reason: AgentAbortReason.USER_CANCEL })
        await agentHelpers.conversationRepo().update(conversationId, {
            status: AgentConversationStatus.IDLE,
        })
        await agentApprovalGate.clearPendingGate({ conversationId })
        return reply.status(StatusCodes.OK).send({ success: true })
    })

    app.get('/conversations/:id/pending-gate', GetPendingGateRoute, async (request, reply) => {
        const conversationId = request.params.id
        const platformId = request.principal.platform.id
        const userId = request.principal.id
        const conversation = await agentConversationService(request.log).getConversationOrThrow({ id: conversationId, platformId, userId })
        const gate = await agentApprovalGate.getActiveGate({ conversationId, activeRunId: conversation.activeRunId ?? null })
        return reply.status(StatusCodes.OK).send(gate)
    })

    app.get('/conversations/:id/pending-gates/:gateId/screenshot', GetGateScreenshotRoute, async (request, reply) => {
        const conversationId = request.params.id
        const platformId = request.principal.platform.id
        const userId = request.principal.id
        await browserAccess.assertAllowed({ principal: request.principal, log: request.log })
        await agentConversationService(request.log).getConversationOrThrow({ id: conversationId, platformId, userId })
        const gate = (await agentApprovalGate.getPendingGates({ conversationId })).find((pending) => pending.gateId === request.params.gateId)
        const fileId = gate?.toolInput['screenshotFileId']
        if (typeof fileId !== 'string') {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityType: 'gate_screenshot', entityId: request.params.gateId } })
        }
        const projects = await agentHelpers.getUserProjects({ platformId, userId, log: request.log })
        const file = await readConversationFile({ platformId, conversationId, userId, accessibleProjectIds: projects.map((project) => project.id), fileId, log: request.log })
        return reply
            .header('content-type', 'image/png')
            .header('cache-control', 'no-store')
            .header('x-content-type-options', 'nosniff')
            .send(file.data)
    })

    app.get('/conversations/:id/connections', GetPickerConnectionsRoute, async (request, reply) => {
        const conversationId = request.params.id
        const platformId = request.principal.platform.id
        const userId = request.principal.id
        const conversation = await agentConversationService(request.log).getConversationOrThrow({ id: conversationId, platformId, userId })
        const pieceName = request.query.pieceName
        const [pinned, allProjects] = await Promise.all([
            pinnedAccounts({ conversation, pieceName, platformId, userId, log: request.log }),
            agentHelpers.getUserProjects({ platformId, userId, log: request.log }),
        ])
        const projects = isNil(pinned) ? allProjects : allProjects.filter((project) => project.id === pinned.projectId)
        const { data: result } = await tryCatch(() => findConnectionsForPiece({ pieceName, projects, platformId, log: request.log }))
        if (isNil(result)) {
            const cached = await agentApprovalGate.getAvailableConnections({ conversationId, pieceName })
            return reply.status(StatusCodes.OK).send(connectionOffer({ connections: cached, pinned }))
        }
        if (!('pickConnection' in result)) {
            return reply.status(StatusCodes.OK).send(connectionOffer({ connections: [], pinned }))
        }
        await agentApprovalGate.storeAvailableConnections({ conversationId, pieceName, connections: result.connections })
        return reply.status(StatusCodes.OK).send(connectionOffer({ connections: result.connections, pinned }))
    })

    app.get('/memory', GetMemoryRoute, async (request) => {
        return agentHelpers.getUserMemory({
            platformId: request.principal.platform.id,
            userId: request.principal.id,
        })
    })

    app.post('/memory', UpdateMemoryRoute, async (request) => {
        return agentHelpers.saveUserMemory({
            platformId: request.principal.platform.id,
            userId: request.principal.id,
            instructions: request.body.instructions,
            memories: request.body.memories,
        })
    })

    app.get('/memory/import-nudge', GetMemoryImportNudgeRoute, async (request): Promise<MemoryImportNudgeResponse> => {
        const eligible = await agentHelpers.memoryImportNudgeEligible({
            platformId: request.principal.platform.id,
            userId: request.principal.id,
        })
        return { eligible }
    })

    app.post('/memory/import-nudge/claim', ClaimMemoryImportNudgeRoute, async (request): Promise<MemoryImportNudgeClaimResponse> => {
        const claimed = await agentHelpers.claimMemoryImportNudge({
            platformId: request.principal.platform.id,
            userId: request.principal.id,
        })
        return { claimed }
    })

    app.post('/memory/import', ImportMemoryRoute, async (request) => {
        const platformId = request.principal.platform.id
        const userId = request.principal.id
        const draft = await agentMemoryAi.extract({ platformId, userId, text: request.body.text, log: request.log })
        const current = await agentHelpers.getUserMemory({ platformId, userId })
        return agentHelpers.saveUserMemory({
            platformId,
            userId,
            memories: { next: [...current.memories, ...draft.memories], base: current.memories },
        })
    })

    app.post('/memory/instruct', InstructMemoryRoute, async (request) => {
        return agentMemoryAi.applyInstruction({
            platformId: request.principal.platform.id,
            userId: request.principal.id,
            instruction: request.body.instruction,
            log: request.log,
        })
    })

}

// A saved agent's configured tools carry their pinned auth themselves and never consult the run's
// selection, so any other account offered here would report a switch that never happens.
async function pinnedAccounts({ conversation, pieceName, platformId, userId, log }: {
    conversation: AgentConversation
    pieceName: string
    platformId: string
    userId: string
    log: FastifyBaseLogger
}): Promise<PinnedAccounts | null> {
    const { agentId } = conversation
    if (conversation.source !== AgentRunSource.AGENT || isNil(agentId)) {
        return null
    }
    const agent = await agentService(log).getOneOrThrowByPlatform({ id: agentId, platformId, userId })
    const normalizedPiece = normalizePiece(pieceName)
    const config = agent.draft
    const externalIds = config.tools.flatMap((tool) => {
        if (tool.type !== AgentToolType.PIECE || normalizePiece(tool.pieceMetadata.pieceName) !== normalizedPiece) {
            return []
        }
        const auth = tool.pieceMetadata.predefinedInput?.auth
        const externalId = connectionTemplate.unwrapExternalId(auth)
        return isNil(externalId) ? [] : [externalId]
    })
    return { externalIds, projectId: agent.projectId }
}

// externalId is caller-supplied and its index is not unique, so two projects on one platform can
// carry the same one. The agent's own project has to match or a lookalike row slips through.
function connectionOffer<T extends { externalId: string, projectId: string }>({ connections, pinned }: {
    connections: T[]
    pinned: PinnedAccounts | null
}): { connections: T[], reconnectOnly: boolean, projectId?: string } {
    if (isNil(pinned) || pinned.externalIds.length === 0) {
        return { connections, reconnectOnly: false }
    }
    return {
        connections: connections.filter((connection) => connection.projectId === pinned.projectId && pinned.externalIds.includes(connection.externalId)),
        reconnectOnly: true,
        projectId: pinned.projectId,
    }
}

function normalizePiece(pieceName: string): string {
    return mcpUtils.normalizePieceName(pieceName) ?? pieceName
}

const CreateConversationRoute = {
    config: {
        security: securityAccess.publicPlatform(CHAT_PRINCIPALS),
    },
    schema: {
        tags: ['agent'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        body: CreateAgentConversationRequest,
    },
}

const ListConversationsRoute = {
    config: {
        security: securityAccess.publicPlatform(CHAT_PRINCIPALS),
    },
    schema: {
        tags: ['agent'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        querystring: z.object({
            cursor: z.string().optional(),
            limit: z.coerce.number().int().min(1).max(100).default(20).optional(),
            agentId: z.string().optional(),
        }),
    },
}

const CONVERSATION_PARAMS = z.object({ id: z.string() })

const GetConversationRoute = {
    config: {
        security: securityAccess.publicPlatform(CHAT_PRINCIPALS),
    },
    schema: {
        tags: ['agent'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        params: CONVERSATION_PARAMS,
    },
}

const UpdateConversationRoute = {
    config: {
        security: securityAccess.publicPlatform(CHAT_PRINCIPALS),
    },
    schema: {
        tags: ['agent'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        params: CONVERSATION_PARAMS,
        body: UpdateAgentConversationRequest,
    },
}

const DeleteConversationRoute = {
    config: {
        security: securityAccess.publicPlatform(CHAT_PRINCIPALS),
    },
    schema: {
        tags: ['agent'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        params: CONVERSATION_PARAMS,
    },
}

const GetMessagesRoute = {
    config: {
        security: securityAccess.publicPlatform(CHAT_PRINCIPALS),
    },
    schema: {
        tags: ['agent'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        params: CONVERSATION_PARAMS,
    },
}

const SetMessageFeedbackRoute = {
    config: {
        security: securityAccess.publicPlatform(CHAT_PRINCIPALS),
    },
    schema: {
        tags: ['agent'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        params: z.object({ id: z.string(), messageIndex: z.coerce.number().int().min(0) }),
        body: SetAgentMessageFeedbackRequest,
    },
}

const SendMessageRoute = {
    config: {
        security: securityAccess.publicPlatform(CHAT_PRINCIPALS),
    },
    schema: {
        tags: ['agent'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        params: CONVERSATION_PARAMS,
        body: SendAgentMessageRequest,
    },
}

const ToolApprovalRoute = {
    config: {
        security: securityAccess.publicPlatform(CHAT_PRINCIPALS),
    },
    schema: {
        tags: ['agent'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        params: z.object({ gateId: z.string() }),
        body: z.object({ approved: z.boolean(), payload: z.record(z.string(), z.unknown()).optional() }),
    },
}

const GetPendingGateRoute = {
    config: {
        security: securityAccess.publicPlatform(CHAT_PRINCIPALS),
    },
    schema: {
        tags: ['agent'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        params: CONVERSATION_PARAMS,
    },
}

const GetGateScreenshotRoute = {
    config: {
        security: securityAccess.publicPlatform(CHAT_PRINCIPALS),
    },
    schema: {
        tags: ['agent'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        params: z.object({ id: z.string(), gateId: z.string() }),
    },
}

const GetPickerConnectionsRoute = {
    config: {
        security: securityAccess.publicPlatform(CHAT_PRINCIPALS),
    },
    schema: {
        tags: ['agent'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        params: CONVERSATION_PARAMS,
        querystring: z.object({ pieceName: z.string() }),
    },
}

const GetMemoryRoute = {
    config: {
        security: securityAccess.publicPlatform(CHAT_PRINCIPALS),
    },
    schema: {
        tags: ['agent'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const UpdateMemoryRoute = {
    config: {
        security: securityAccess.publicPlatform(CHAT_PRINCIPALS),
    },
    schema: {
        tags: ['agent'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        body: UpdateAgentMemoryRequest,
    },
}

const GetMemoryImportNudgeRoute = {
    config: {
        security: securityAccess.publicPlatform(CHAT_PRINCIPALS),
    },
    schema: {
        tags: ['agent'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        response: {
            [StatusCodes.OK]: MemoryImportNudgeResponse,
        },
    },
}

const ClaimMemoryImportNudgeRoute = {
    config: {
        security: securityAccess.publicPlatform(CHAT_PRINCIPALS),
    },
    schema: {
        tags: ['agent'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        response: {
            [StatusCodes.OK]: MemoryImportNudgeClaimResponse,
        },
    },
}

const ImportMemoryRoute = {
    config: {
        security: securityAccess.publicPlatform(CHAT_PRINCIPALS),
    },
    schema: {
        tags: ['agent'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        body: ImportAgentMemoryRequest,
    },
}

const InstructMemoryRoute = {
    config: {
        security: securityAccess.publicPlatform(CHAT_PRINCIPALS),
    },
    schema: {
        tags: ['agent'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        body: InstructAgentMemoryRequest,
    },
}

const CancelConversationRoute = {
    config: {
        security: securityAccess.publicPlatform(CHAT_PRINCIPALS),
    },
    schema: {
        tags: ['agent'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        params: CONVERSATION_PARAMS,
    },
}

type PinnedAccounts = {
    externalIds: string[]
    projectId: string
}
