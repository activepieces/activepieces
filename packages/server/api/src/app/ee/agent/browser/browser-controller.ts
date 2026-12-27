import { ActivepiecesError, ErrorCode, isNil } from '@activepieces/core-utils'
import { AgentAbortReason, agentBrowserUtils, AgentConversation, AgentConversationStatus, AgentRunSource, AnswerBrowserGateRequest, BrowserConnectionForceQuery, BrowserConnectionScope, BrowserSessionEndReason, BrowserViewerMode, ChatBrowserConnection, ConnectBrowserProviderRequest, FlowRunBrowserResponse, GetBrowserConnectionResponse, MintBrowserViewerRequest, PrincipalType, SERVICE_KEY_SECURITY_OPENAPI, UpdateBrowserConnectionSettingsRequest } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { securityAccess } from '../../../core/security/authorization/fastify-security'
import { distributedLock } from '../../../database/redis-connections'
import { agentApprovalGate } from '../agent-approval-gate'
import { agentHelpers } from '../agent-helpers'
import { agentService } from '../agent-service'
import { flowStepWatcher } from '../flow-step-watcher'
import { browserAccess } from './browser-access'
import { browserConnectionService, ConnectionOwner } from './browser-connection-service'
import { browserSessionService } from './browser-session-service'
import { browserProviders } from './providers/browser-providers'

export const browserController: FastifyPluginAsyncZod = async (app) => {

    app.addHook('preHandler', async (request) => {
        if (request.routeOptions.url?.includes('/flow-runs/') === true) {
            return
        }
        await browserAccess.assertAllowed({ principal: request.principal, log: request.log })
    })

    app.get('/browser-connection', UserConnectionRoute, async (request): Promise<GetBrowserConnectionResponse> => {
        return readConnection({ log: request.log, owner: userOwner(request.principal) })
    })

    app.post('/browser-connection', UserConnectRoute, async (request) => {
        return connect({ log: request.log, owner: userOwner(request.principal), request: request.body, force: request.query.force === true })
    })

    app.post('/browser-connection/settings', UserSettingsRoute, async (request) => {
        return browserConnectionService(request.log).updateSettings({ owner: userOwner(request.principal), request: request.body })
    })

    app.delete('/browser-connection', UserDisconnectRoute, async (request, reply) => {
        await disconnect({ log: request.log, owner: userOwner(request.principal), force: request.query.force === true })
        return reply.status(StatusCodes.NO_CONTENT).send()
    })

    app.get('/platform-browser-connection', PlatformConnectionRoute, async (request): Promise<GetBrowserConnectionResponse> => {
        return readConnection({ log: request.log, owner: platformOwner(request.principal) })
    })

    app.post('/platform-browser-connection', PlatformConnectRoute, async (request) => {
        return connect({ log: request.log, owner: platformOwner(request.principal), request: request.body, force: request.query.force === true })
    })

    app.post('/platform-browser-connection/settings', PlatformSettingsRoute, async (request) => {
        return browserConnectionService(request.log).updateSettings({ owner: platformOwner(request.principal), request: request.body })
    })

    app.delete('/platform-browser-connection', PlatformDisconnectRoute, async (request, reply) => {
        await disconnect({ log: request.log, owner: platformOwner(request.principal), force: request.query.force === true })
        return reply.status(StatusCodes.NO_CONTENT).send()
    })

    app.get('/conversations/:id/browser-session', GetSessionRoute, async (request) => {
        await assertConversationOwner({ log: request.log, conversationId: request.params.id, principal: request.principal })
        return browserSessionService(request.log).peekStatus({ conversationId: request.params.id })
    })

    app.delete('/conversations/:id/browser-session', CloseSessionRoute, async (request, reply) => {
        await assertConversationOwner({ log: request.log, conversationId: request.params.id, principal: request.principal })
        await browserSessionService(request.log).close({ conversationId: request.params.id, reason: BrowserSessionEndReason.CLOSED_BY_USER })
        return reply.status(StatusCodes.NO_CONTENT).send()
    })

    app.post('/conversations/:id/browser-session/viewer', MintViewerRoute, async (request) => {
        const conversationId = request.params.id
        const conversation = await assertConversationOwner({ log: request.log, conversationId, principal: request.principal })
        if (request.body.mode === BrowserViewerMode.INTERACTIVE) {
            await assertTakeOverAllowed({ log: request.log, conversation, principal: request.principal })
        }
        return browserSessionService(request.log).mintViewer({
            conversationId,
            mode: request.body.mode,
            onTakeOver: ONE_TURN_SOURCES.includes(conversation.source)
                ? async () => undefined
                : () => cancelActiveTurn({ conversationId, activeRunId: conversation.activeRunId ?? null }),
        })
    })

    app.get('/flow-runs/:flowRunId/browser', FlowRunBrowserRoute, async (request): Promise<FlowRunBrowserResponse> => {
        return flowStepWatcher(request.log).browserForRun({ flowRunId: request.params.flowRunId, principal: request.principal })
    })

    app.post('/flow-runs/:flowRunId/browser/gates/:gateId', AnswerFlowRunGateRoute, async (request, reply) => {
        await flowStepWatcher(request.log).answerGate({ flowRunId: request.params.flowRunId, gateId: request.params.gateId, approved: request.body.approved, principal: request.principal })
        return reply.status(StatusCodes.NO_CONTENT).send()
    })
}

async function readConnection({ log, owner }: { log: FastifyBaseLogger, owner: ConnectionOwner }): Promise<GetBrowserConnectionResponse> {
    const connections = browserConnectionService(log)
    const connection = await connections.get(owner)
    const platformConnection = owner.scope === BrowserConnectionScope.PLATFORM ? connection : await connections.get({ scope: BrowserConnectionScope.PLATFORM, platformId: owner.platformId })
    return {
        connection,
        platformConnected: !isNil(platformConnection),
        providers: browserProviders.info(),
    }
}

async function connect({ log, owner, request, force }: { log: FastifyBaseLogger, owner: ConnectionOwner, request: ConnectBrowserProviderRequest, force: boolean }): Promise<ChatBrowserConnection> {
    const connections = browserConnectionService(log)
    await connections.validateKey({ provider: request.provider, apiKey: request.apiKey })
    return withConnectionLock({ log, owner, fn: async () => {
        const existing = await connections.getOwnWithKey(owner)
        if (!isNil(existing)) {
            await browserSessionService(log).endAllForConnection({ resolved: existing, force })
        }
        return connections.upsert({ owner, request })
    } })
}

async function disconnect({ log, owner, force }: { log: FastifyBaseLogger, owner: ConnectionOwner, force: boolean }): Promise<void> {
    const connections = browserConnectionService(log)
    await withConnectionLock({ log, owner, fn: async () => {
        const existing = await connections.getOwnWithKey(owner)
        if (isNil(existing)) {
            return
        }
        await browserSessionService(log).endAllForConnection({ resolved: existing, force })
        await connections.delete(owner)
    } })
}

async function withConnectionLock<T>({ log, owner, fn }: { log: FastifyBaseLogger, owner: ConnectionOwner, fn: () => Promise<T> }): Promise<T> {
    const ownerKey = owner.scope === BrowserConnectionScope.USER ? `${owner.platformId}:user:${owner.userId}` : `${owner.platformId}:platform`
    return distributedLock(log).runExclusive({ key: `browser-connection:v1:lock:${ownerKey}`, timeoutInSeconds: CONNECTION_LOCK_TIMEOUT_SECONDS, fn })
}

async function assertConversationOwner({ log, conversationId, principal }: { log: FastifyBaseLogger, conversationId: string, principal: { id: string, platform: { id: string } } }): Promise<AgentConversation> {
    return flowStepWatcher(log).conversationForViewerOrThrow({ conversationId, principal })
}

async function assertTakeOverAllowed({ log, conversation, principal }: { log: FastifyBaseLogger, conversation: AgentConversation, principal: { id: string, platform: { id: string } } }): Promise<void> {
    if (isNil(conversation.agentId)) {
        return
    }
    if (conversation.source === AgentRunSource.AGENT) {
        const agent = await agentService(log).getOneOrThrowByPlatform({ id: conversation.agentId, platformId: principal.platform.id, userId: principal.id })
        assertHandOffAllowed({ browser: agent.draft?.browser })
        return
    }
    if (conversation.source === AgentRunSource.FLOW_STEP) {
        const agent = isNil(conversation.projectId) ? null : await agentService(log).getOneInProjectOrThrow({ id: conversation.agentId, projectId: conversation.projectId })
        if (isNil(agent?.published)) {
            throw takeOverRefused()
        }
        assertHandOffAllowed({ browser: agent.published.browser })
    }
}

function assertHandOffAllowed({ browser }: { browser: Parameters<typeof agentBrowserUtils.resolve>[0] }): void {
    if (agentBrowserUtils.resolve(browser)?.handOff.allowed === false) {
        throw takeOverRefused()
    }
}

function takeOverRefused(): ActivepiecesError {
    return new ActivepiecesError({ code: ErrorCode.AUTHORIZATION, params: { message: 'This agent does not let people take over its browser.' } })
}

async function cancelActiveTurn({ conversationId, activeRunId }: { conversationId: string, activeRunId: string | null }): Promise<void> {
    await Promise.all([
        agentApprovalGate.requestCancel({ conversationId, reason: AgentAbortReason.USER_CANCEL }),
        ...(isNil(activeRunId) ? [] : [agentApprovalGate.requestCancel({ conversationId, runId: activeRunId, reason: AgentAbortReason.USER_CANCEL })]),
    ])
    await agentHelpers.conversationRepo().update(conversationId, { status: AgentConversationStatus.IDLE })
    await agentApprovalGate.clearPendingGate({ conversationId })
}

function userOwner(principal: { id: string, platform: { id: string } }): ConnectionOwner {
    return { scope: BrowserConnectionScope.USER, platformId: principal.platform.id, userId: principal.id }
}

function platformOwner(principal: { platform: { id: string } }): ConnectionOwner {
    return { scope: BrowserConnectionScope.PLATFORM, platformId: principal.platform.id }
}

const USER_PRINCIPALS = [PrincipalType.USER] as const
const ONE_TURN_SOURCES = [AgentRunSource.FLOW_STEP]
const CONNECTION_LOCK_TIMEOUT_SECONDS = 120
const CONVERSATION_PARAMS = z.object({ id: z.string() })
const FLOW_RUN_PARAMS = z.object({ flowRunId: z.string() })
const FLOW_RUN_GATE_PARAMS = z.object({ flowRunId: z.string(), gateId: z.string() })

const userRoute = { config: { security: securityAccess.publicPlatform(USER_PRINCIPALS) } }
const adminRoute = { config: { security: securityAccess.platformAdminOnly(USER_PRINCIPALS), mcp: { deny: true } } }
const tags = ['agent']
const security = [SERVICE_KEY_SECURITY_OPENAPI]

const UserConnectionRoute = { ...userRoute, schema: { tags, security } }
const UserConnectRoute = { ...userRoute, schema: { tags, security, body: ConnectBrowserProviderRequest, querystring: BrowserConnectionForceQuery } }
const UserSettingsRoute = { ...userRoute, schema: { tags, security, body: UpdateBrowserConnectionSettingsRequest } }
const UserDisconnectRoute = { ...userRoute, schema: { tags, security, querystring: BrowserConnectionForceQuery } }
const PlatformConnectionRoute = { ...adminRoute, schema: { tags, security } }
const PlatformConnectRoute = { ...adminRoute, schema: { tags, security, body: ConnectBrowserProviderRequest, querystring: BrowserConnectionForceQuery } }
const PlatformSettingsRoute = { ...adminRoute, schema: { tags, security, body: UpdateBrowserConnectionSettingsRequest } }
const PlatformDisconnectRoute = { ...adminRoute, schema: { tags, security, querystring: BrowserConnectionForceQuery } }
const GetSessionRoute = { ...userRoute, schema: { tags, security, params: CONVERSATION_PARAMS } }
const CloseSessionRoute = { ...userRoute, schema: { tags, security, params: CONVERSATION_PARAMS } }
const MintViewerRoute = { ...userRoute, schema: { tags, security, params: CONVERSATION_PARAMS, body: MintBrowserViewerRequest } }
const AnswerFlowRunGateRoute = { ...userRoute, schema: { tags, security, params: FLOW_RUN_GATE_PARAMS, body: AnswerBrowserGateRequest } }
const FlowRunBrowserRoute = { ...userRoute, schema: { tags, security, params: FLOW_RUN_PARAMS, response: { [StatusCodes.OK]: FlowRunBrowserResponse } } }
