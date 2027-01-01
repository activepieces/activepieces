import { ActivepiecesError, apId, ErrorCode, isNil, sanitizeObjectForPostgresql, SeekPage, spreadIfDefined, unique } from '@activepieces/core-utils'
import { AdminPageContext, Agent, AgentAbortReason, AgentBrowserConfig, AgentBrowserPolicy, agentBrowserUtils, AgentConfig, AgentConversation, AgentConversationStatus, AgentHistoryMessage, AgentPageContext, AgentRunFlowReference, AgentRunListItem, AgentRunSource, CreateAgentConversationRequest, LATEST_JOB_DATA_SCHEMA_VERSION, PersistedAgentMessage, PersistedAgentPartType, PersistedAgentRole, PLATFORM_ADMIN_PAGE_KIND, ResourcePageContext, SendAgentMessageRequest, SetAgentMessageFeedbackRequest, UpdateAgentConversationRequest, WorkerJobType } from '@activepieces/shared'
import { ModelMessage } from 'ai'
import { FastifyBaseLogger } from 'fastify'
import { EntityManager, In } from 'typeorm'
import { transaction } from '../../core/db/transaction'
import { databaseConnection } from '../../database/database-connection'
import { FlowRunEntity } from '../../flows/flow-run/flow-run-entity'
import { FlowVersionEntity } from '../../flows/flow-version/flow-version-entity'
import { buildPaginator } from '../../helper/pagination/build-paginator'
import { paginationHelper } from '../../helper/pagination/pagination-utils'
import { Order } from '../../helper/pagination/paginator'
import { assertCreditsAndAppSumoNotExceeded } from '../../platform/billing-provider'
import { jobQueue, JobType } from '../../workers/job-queue/job-queue'
import { agentApprovalGate } from './agent-approval-gate'
import { agentChatModel } from './agent-chat-model'
import { AgentConversationEntity } from './agent-conversation-entity'
import { AgentEntity } from './agent-entity'
import { agentHelpers, EVAL_CONVERSATION_ID_PREFIX, isEvalConversationId } from './agent-helpers'
import { agentModelTier } from './agent-model-tier'
import { agentService } from './agent-service'
import { browserConnectionService } from './browser/browser-connection-service'
import { browserSessionService } from './browser/browser-session-service'
import { agentHistory } from './history/agent-history'
import { agentPrompt } from './prompt/agent-prompt'
import { updateConversationForRun } from './rpc/rpc-shared'

async function flowReferencesFor(runs: AgentConversation[]): Promise<Map<string, AgentRunFlowReference>> {
    const flowRunIds = unique(runs.map((run) => run.flowRunId).filter((id): id is string => !isNil(id)))
    if (flowRunIds.length === 0) {
        return new Map()
    }
    const flowRuns = await databaseConnection().getRepository(FlowRunEntity).find({
        where: { id: In(flowRunIds) },
        select: ['id', 'flowId', 'flowVersionId'],
    })
    const flowVersionIds = unique(flowRuns.map((flowRun) => flowRun.flowVersionId))
    const flowVersions = await databaseConnection().getRepository(FlowVersionEntity).find({
        where: { id: In(flowVersionIds) },
        select: ['id', 'displayName'],
    })
    const displayNameByVersionId = new Map(flowVersions.map((version) => [version.id, version.displayName]))
    return new Map(flowRuns.map((flowRun) => [flowRun.id, {
        flowRunId: flowRun.id,
        flowId: flowRun.flowId,
        displayName: displayNameByVersionId.get(flowRun.flowVersionId) ?? '',
    }]))
}

async function projectStillHoldingAgent({ agentId, authorisedProjectId, entityManager }: { agentId: string, authorisedProjectId: string, entityManager: EntityManager }): Promise<string> {
    const locked = await entityManager.getRepository(AgentEntity)
        .createQueryBuilder('agent')
        .select(['agent.projectId'])
        .setLock('pessimistic_write')
        .where('agent.id = :agentId', { agentId })
        .getOne()
    if (isNil(locked) || locked.projectId !== authorisedProjectId) {
        throw new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: { message: 'That agent has just moved to another project. Open it again to start a new chat.' },
        })
    }
    return locked.projectId
}

async function modelChoiceFrom({ platformId, projectId, request, log }: { platformId: string, projectId: string | null, request: ModelChoiceRequest, log: FastifyBaseLogger }): Promise<ModelChoice> {
    const { modelName, modelTierId, providerConfigId } = request
    if (!isNil(modelTierId)) {
        await agentModelTier(log).assertUsable({ platformId, tierId: modelTierId, scope: isNil(projectId) ? { type: 'platform' } : { type: 'project', projectId } })
        return { modelTierId, modelName: null, providerConfigId: null }
    }
    if (!isNil(providerConfigId)) {
        if (isNil(modelName)) {
            throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: 'A model picked on a key needs its model name' } })
        }
        if (isNil(projectId)) {
            throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: 'A chat needs a project before it can use a model on a key' } })
        }
        await agentChatModel(log).assertOffered({ platformId, projectId, providerConfigId, modelName })
        return { providerConfigId, modelName, modelTierId: null }
    }
    if (!isNil(modelName)) {
        return { modelName, modelTierId: null, providerConfigId: null }
    }
    return {
        ...(modelName === null ? { modelName: null, providerConfigId: null } : {}),
        ...(modelTierId === null ? { modelTierId: null } : {}),
        ...(providerConfigId === null ? { providerConfigId: null } : {}),
    }
}

export const agentConversationService = (log: FastifyBaseLogger) => ({
    async createConversation({ platformId, userId, request, id }: CreateConversationParams): Promise<AgentConversation> {
        const agent = isNil(request.agentId)
            ? null
            : await agentService(log).getOneOrThrowByPlatform({ id: request.agentId, platformId, userId })
        const builder = request.builder === true
        const builderProjectId = builder
            ? await resolveBuilderProject({ agent, requestedProjectId: request.projectId, platformId, userId, log })
            : null
        const chatProjectId = !builder && isNil(agent) && !isNil(request.projectId)
            ? await reachableProjectOrThrow({ projectId: request.projectId, platformId, userId, log })
            : null
        const modelChoice = await modelChoiceFrom({ platformId, projectId: agent?.projectId ?? builderProjectId ?? chatProjectId, request, log })
        const conversation = await transaction(async (entityManager) => entityManager.getRepository(AgentConversationEntity).save({
            id: id ?? apId(),
            platformId,
            projectId: isNil(agent)
                ? builderProjectId ?? chatProjectId
                : await projectStillHoldingAgent({ agentId: agent.id, authorisedProjectId: agent.projectId, entityManager }),
            userId,
            agentId: agent?.id ?? null,
            source: builder ? AgentRunSource.AGENT_BUILDER : isNil(agent) ? AgentRunSource.CHAT : AgentRunSource.AGENT,
            title: request.title ?? null,
            modelName: modelChoice.modelName ?? null,
            modelTierId: modelChoice.modelTierId ?? null,
            providerConfigId: modelChoice.providerConfigId ?? null,
            messages: [],
        }))
        log.info({ conversation: { id: conversation.id }, platform: { id: platformId }, user: { id: userId } }, '[agentConversationService] Conversation created')
        return conversation
    },

    async listConversations({ platformId, userId, cursor, limit, agentId }: ListConversationsParams): Promise<SeekPage<AgentRunListItem>> {
        const decodedCursor = paginationHelper.decodeCursor(cursor)
        const paginator = buildPaginator({
            entity: AgentConversationEntity,
            query: {
                limit,
                orderBy: [
                    { field: 'created', order: Order.DESC },
                    { field: 'id', order: Order.DESC },
                ],
                afterCursor: decodedCursor.nextCursor,
                beforeCursor: decodedCursor.previousCursor,
            },
        })

        const queryBuilder = agentHelpers.conversationRepo()
            .createQueryBuilder('agent_conversation')
            .select([
                'agent_conversation.id',
                'agent_conversation.created',
                'agent_conversation.updated',
                'agent_conversation.platformId',
                'agent_conversation.projectId',
                'agent_conversation.userId',
                'agent_conversation.title',
                'agent_conversation.modelName',
                'agent_conversation.status',
            ])
            .where({ platformId, userId })
            // Eval conversations are owned by the platform owner; keep them out of the regular list.
            .andWhere('agent_conversation.id NOT LIKE :evalPrefix', { evalPrefix: `${EVAL_CONVERSATION_ID_PREFIX}%` })
        if (isNil(agentId)) {
            queryBuilder.andWhere('agent_conversation.source = :chatSource', { chatSource: AgentRunSource.CHAT })
        }
        else {
            queryBuilder
                .andWhere('agent_conversation.source = :agentSource', { agentSource: AgentRunSource.AGENT })
                .andWhere('agent_conversation."agentId" = :agentId', { agentId })
        }

        const { data, cursor: paginationCursor } = await paginator.paginate(queryBuilder)
        return paginationHelper.createPage(data, paginationCursor)
    },

    async listAgentRuns({ projectId, agentId, cursor, limit }: ListAgentRunsParams): Promise<SeekPage<AgentConversation>> {
        const decodedCursor = paginationHelper.decodeCursor(cursor)
        const paginator = buildPaginator({
            entity: AgentConversationEntity,
            query: {
                limit,
                orderBy: [
                    { field: 'created', order: Order.DESC },
                    { field: 'id', order: Order.DESC },
                ],
                afterCursor: decodedCursor.nextCursor,
                beforeCursor: decodedCursor.previousCursor,
            },
        })

        const queryBuilder = agentHelpers.conversationRepo()
            .createQueryBuilder('agent_conversation')
            .select([
                'agent_conversation.id',
                'agent_conversation.created',
                'agent_conversation.updated',
                'agent_conversation.platformId',
                'agent_conversation.projectId',
                'agent_conversation.agentId',
                'agent_conversation.flowRunId',
                'agent_conversation.aiCredits',
                'agent_conversation.title',
                'agent_conversation.modelName',
                'agent_conversation.status',
            ])
            .where('agent_conversation."projectId" = :projectId', { projectId })
            .andWhere('agent_conversation."agentId" = :agentId', { agentId })
            .andWhere('agent_conversation.source = :flowStepSource', { flowStepSource: AgentRunSource.FLOW_STEP })

        const { data, cursor: paginationCursor } = await paginator.paginate(queryBuilder)
        const flowByRunId = await flowReferencesFor(data)
        const withFlow = data.map((run) => ({
            ...run,
            flow: isNil(run.flowRunId) ? null : flowByRunId.get(run.flowRunId) ?? null,
        }))
        return paginationHelper.createPage(withFlow, paginationCursor)
    },

    async getAgentRunOrThrow({ id, projectId }: { id: string, projectId: string }): Promise<AgentRunListItem & { agentId: string }> {
        const run = await agentHelpers.conversationRepo().findOne({
            where: { id, projectId, source: AgentRunSource.FLOW_STEP },
            select: [
                'id', 'created', 'updated', 'platformId', 'projectId', 'userId',
                'agentId', 'flowRunId', 'aiCredits', 'source', 'title',
                'modelName', 'status', 'activeRunId', 'uiMessages', 'summary',
                'summarizedUpToIndex',
            ],
        })
        if (isNil(run) || isNil(run.agentId)) {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityId: id, entityType: 'AgentConversation' } })
        }
        const flowByRunId = await flowReferencesFor([run])
        return {
            ...run,
            agentId: run.agentId,
            flow: isNil(run.flowRunId) ? null : flowByRunId.get(run.flowRunId) ?? null,
        }
    },

    async getConversationOrThrow({ id, platformId, userId }: ConversationIdentifier): Promise<AgentConversation> {
        // Eval conversations must never be opened or messaged through the regular (non-dry-run) chat
        // path — that would run real tools against a conversation meant to be side-effect-free.
        if (isEvalConversationId(id)) {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityId: id, entityType: 'AgentConversation' } })
        }
        const conversation = await agentHelpers.getConversationOrThrow({ id, platformId, userId, log })
        if (![AgentRunSource.CHAT, AgentRunSource.AGENT, AgentRunSource.AGENT_BUILDER].includes(conversation.source)) {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityId: id, entityType: 'AgentConversation' } })
        }
        return conversation
    },

    async updateConversation({ id, platformId, userId, request }: UpdateConversationParams): Promise<AgentConversation> {
        const conversation = await this.getConversationOrThrow({ id, platformId, userId })
        const updates = {
            ...spreadIfDefined('title', request.title),
            ...await modelChoiceFrom({ platformId, projectId: conversation.projectId ?? null, request, log }),
        }

        if (Object.keys(updates).length > 0) {
            await agentHelpers.conversationRepo().update(conversation.id, updates)
        }
        return { ...conversation, ...updates }
    },

    async deleteConversation({ id, platformId, userId }: ConversationIdentifier): Promise<void> {
        const conversation = await this.getConversationOrThrow({ id, platformId, userId })
        if (conversation.status === AgentConversationStatus.STREAMING) {
            await agentApprovalGate.requestCancel({ conversationId: id, runId: conversation.activeRunId ?? undefined, reason: AgentAbortReason.CONVERSATION_DELETED })
            await agentHelpers.conversationRepo().update(id, {
                status: AgentConversationStatus.IDLE,
            })
        }
        await agentHelpers.conversationRepo().delete(conversation.id)
        log.info({ conversation: { id }, platform: { id: platformId }, user: { id: userId } }, '[agentConversationService] Conversation deleted')
    },

    async getMessages({ id, platformId, userId }: ConversationIdentifier): Promise<{ data: PersistedAgentMessage[] | AgentHistoryMessage[] }> {
        const conversation = await this.getConversationOrThrow({ id, platformId, userId })
        if (conversation.uiMessages) {
            return { data: conversation.uiMessages }
        }
        const messages = agentHistory.reconstruct(conversation.messages as ModelMessage[])
        return { data: messages }
    },

    async setMessageFeedback({ id, platformId, userId, messageIndex, request }: SetMessageFeedbackParams): Promise<void> {
        const conversation = await this.getConversationOrThrow({ id, platformId, userId })
        const target = conversation.uiMessages?.[messageIndex]
        if (isNil(target) || target.role !== PersistedAgentRole.ASSISTANT) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityType: 'AgentMessage', entityId: `${id}#${messageIndex}` },
            })
        }
        // Patch only this message's feedback via atomic jsonb_set, never a full-array rewrite — a
        // concurrent worker append during a STREAMING turn must not be clobbered by a stale snapshot.
        const repo = agentHelpers.conversationRepo()
        const table = repo.metadata.tableName
        const path = `{${messageIndex},feedback}`
        if (isNil(request.rating)) {
            await repo.query(`UPDATE "${table}" SET "uiMessages" = "uiMessages" #- $1::text[] WHERE id = $2`, [path, conversation.id])
        }
        else {
            const reasons = request.reasons?.length ? request.reasons : undefined
            const comment = request.comment?.trim() || undefined
            const feedback = { rating: request.rating, ...spreadIfDefined('reasons', reasons), ...spreadIfDefined('comment', comment) }
            const value = JSON.stringify(sanitizeObjectForPostgresql(feedback))
            await repo.query(`UPDATE "${table}" SET "uiMessages" = jsonb_set("uiMessages", $1::text[], $2::jsonb, true) WHERE id = $3`, [path, value, conversation.id])
        }
        log.info({ conversation: { id }, messageIndex, rating: request.rating }, '[agentConversationService] Message feedback recorded')
    },

    async sendMessage({ conversation, platformId, userId, content, runId, files, messageSource, pageContext, agentVersion, browserAllowed }: SendMessageParams): Promise<{ conversationId: string, runId: string, priorMessages: number }> {
        const conversationId = conversation.id
        await assertAgentMessageRateLimitNotExceeded({ platformId, userId, log })
        const runLog = log.child({ run: { id: runId } })

        const agent = isNil(conversation.agentId)
            ? null
            : await agentService(log).getOneOrThrowByPlatform({ id: conversation.agentId, platformId, userId })
        const agentConfig = isNil(agent) ? null : configForVersion({ agent, agentVersion })
        const isBuilder = conversation.source === AgentRunSource.AGENT_BUILDER
        const runsOnAgentModel = !isNil(agentConfig) && !isBuilder
        const runTierId = runsOnAgentModel ? agentConfig.modelTierId ?? null : conversation.modelTierId ?? null
        if (runsOnAgentModel && isNil(runTierId) && (isNil(agentConfig.provider) || isNil(agentConfig.modelName))) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: 'Pick a model for this agent before talking to it' },
            })
        }

        const runProjectId = agentHelpers.selectRunProject({
            conversationProjectId: conversation.projectId ?? null,
            projects: await agentHelpers.getUserProjects({ platformId, userId, log }),
        })
        const runScope = agentHelpers.runScopeOrThrow({ projectId: runProjectId })
        if (runsOnAgentModel) {
            await agentHelpers.assertRunProviderConfigured({
                platformId,
                log,
                scope: runScope,
                modelTierId: runTierId,
                ...spreadIfDefined('provider', agentConfig.provider ?? undefined),
                ...spreadIfDefined('providerConfigId', agentConfig.providerConfigId ?? undefined),
            })
        }
        else {
            await agentChatModel(log).assertRunnable({ platformId, conversation, scope: runScope })
        }
        await assertCreditsAndAppSumoNotExceeded({ platformId, log })

        const carriesConfiguredTools = !isNil(agentConfig) && !isBuilder
        const flowTools = carriesConfiguredTools
            ? await agentHelpers.resolveFlowTools({ projectId: runScope.projectId, tools: agentConfig.tools, log: runLog })
            : []

        const { preemptedRunId, wasStreaming, priorMessages } = await agentHelpers.claimConversationForRun({ conversationId, runId })

        if (wasStreaming) {
            log.info({ ...spreadIfDefined('preemptedRunId', preemptedRunId ?? undefined) }, '[agentConversationService] Cancelling in-flight run before new message')
            await agentApprovalGate.requestCancel({ conversationId, runId: preemptedRunId ?? undefined, reason: AgentAbortReason.PREEMPTED })
            const stillOwned = await updateConversationForRun({
                conversationId,
                runId,
                updates: { status: AgentConversationStatus.IDLE },
            })
            if (stillOwned) {
                await agentApprovalGate.clearPendingGate({ conversationId })
            }
        }

        await browserSessionService(runLog).handBackIfUserInControl({ conversationId })
        const browserUsable = browserAllowed && await browserConnectionService(runLog).hasConnection({ platformId, userId })

        await jobQueue(runLog).add({
            id: apId(),
            type: JobType.ONE_TIME,
            data: {
                schemaVersion: LATEST_JOB_DATA_SCHEMA_VERSION,
                jobType: WorkerJobType.EXECUTE_AGENT_RUN,
                conversationId,
                runId,
                projectId: conversation.projectId ?? null,
                platformId,
                userId,
                userMessage: content,
                modelName: conversation.modelName ?? null,
                files,
                flowTools,
                ...spreadIfDefined('source', conversation.source === AgentRunSource.CHAT ? undefined : conversation.source),
                ...spreadIfDefined('messageSource', messageSource),
                ...pageContextFieldsForRun({ pageContext, runProjectId, log: runLog }),
                ...(isBuilder ? { promptOverride: { system: agentPrompt.buildBuilderSystemPrompt({ agent }) } } : {}),
                ...(carriesConfiguredTools ? agentHelpers.jobFieldsFromConfig({ config: agentConfig }) : {}),
                ...savedAgentBrowserFields({ source: conversation.source, browser: agentBrowserUtils.resolve(agentConfig?.browser) }),
                ...(browserUsable ? {} : { browserDenied: true }),
            },
        })
        runLog.info({ job: { type: WorkerJobType.EXECUTE_AGENT_RUN } }, '[agentConversationService] Enqueued chat agent job')

        return { conversationId, runId, priorMessages }
    },

    async readTurn(params: ReadTurnParams): Promise<AgentTurnState> {
        const state = await readTurnOnce({ ...params, log })
        if (state.status !== 'ended') {
            return state
        }
        await new Promise((resolve) => setTimeout(resolve, TURN_POLL_INTERVAL_MS))
        return readTurnOnce({ ...params, log })
    },

    async waitForTurn({ timeoutMs, ...params }: ReadTurnParams & { timeoutMs: number }): Promise<AgentTurnState> {
        const deadline = Date.now() + timeoutMs
        let state = await this.readTurn(params)
        while (UNSETTLED_TURN_STATES.includes(state.status) && Date.now() < deadline) {
            await new Promise((resolve) => setTimeout(resolve, TURN_POLL_INTERVAL_MS))
            state = await this.readTurn(params)
        }
        return state
    },

})

async function readTurnOnce({ conversationId, platformId, userId, runId, priorMessages, log }: ReadTurnParams & { log: FastifyBaseLogger }): Promise<AgentTurnState> {
    const conversation = await agentHelpers.getConversationOrThrow({ id: conversationId, platformId, userId, log })
    if (conversation.activeRunId !== runId) {
        return await agentHelpers.hasRunStarted({ conversationId, runId }) ? { status: 'superseded' } : { status: 'not_found' }
    }
    if (conversation.status === AgentConversationStatus.STREAMING) {
        const gate = await agentApprovalGate.getActiveGate({ conversationId, activeRunId: runId })
        return isNil(gate) ? { status: 'running' } : { status: 'needs_input', gate: { toolName: gate.toolName, displayName: gate.displayName, toolInput: gate.toolInput } }
    }
    if (conversation.status === AgentConversationStatus.ERROR) {
        return { status: 'error', message: 'The agent run failed' }
    }
    const turnMessages = (conversation.uiMessages ?? []).slice(priorMessages)
    const reply = turnMessages.filter((message) => message.role === PersistedAgentRole.ASSISTANT).at(-1)
    if (!isNil(reply)) {
        return { status: 'done', reply: textOf(reply) }
    }
    return turnMessages.length > 0 || await agentHelpers.hasRunStarted({ conversationId, runId }) ? { status: 'ended' } : { status: 'queued' }
}

function pageContextFieldsForRun({ pageContext, runProjectId, log }: { pageContext: unknown, runProjectId: string | null, log: FastifyBaseLogger }): { pageContext?: ResourcePageContext, adminPageContext?: AdminPageContext } {
    if (isNil(pageContext)) {
        return {}
    }
    const parsed = AgentPageContext.safeParse(pageContext)
    if (!parsed.success) {
        log.debug({ pageContext: { invalidFields: parsed.error.issues.map((issue) => issue.path.map(String).join('.')) } }, '[agentConversationService] Page context dropped: it does not match the schema')
        return {}
    }
    if (parsed.data.kind === PLATFORM_ADMIN_PAGE_KIND) {
        return { adminPageContext: parsed.data }
    }
    if (parsed.data.projectId !== runProjectId) {
        log.debug({ project: { id: runProjectId } }, '[agentConversationService] Page context dropped: it names another project than the run')
        return {}
    }
    return { pageContext: parsed.data }
}

async function assertAgentMessageRateLimitNotExceeded({ platformId, userId, log }: { platformId: string, userId: string, log: FastifyBaseLogger }): Promise<void> {
    const { allowed, count } = await agentHelpers.incrementAndCheckLimit({
        key: `chat-message-rate:${platformId}:${userId}`,
        limit: CHAT_MESSAGES_PER_WINDOW,
        ttlSeconds: CHAT_MESSAGE_RATE_WINDOW_SECONDS,
    })
    if (!allowed) {
        log.warn({ user: { id: userId }, count }, '[agentConversationService] Chat message rate limit exceeded')
        throw new ActivepiecesError({
            code: ErrorCode.CHAT_MESSAGE_LIMIT_EXCEEDED,
            params: { limit: CHAT_MESSAGES_PER_WINDOW, windowSeconds: CHAT_MESSAGE_RATE_WINDOW_SECONDS },
        })
    }
}

function savedAgentBrowserFields({ source, browser }: { source: AgentRunSource, browser: AgentBrowserConfig | null }): { browser?: true, browserAllowedDomains?: string[], browserPolicy?: AgentBrowserPolicy } {
    if (source !== AgentRunSource.AGENT || isNil(browser)) {
        return {}
    }
    return { browser: true, browserAllowedDomains: browser.allowedSites, browserPolicy: agentBrowserUtils.policyOf(browser) }
}

function configForVersion({ agent, agentVersion }: { agent: Agent, agentVersion: AgentVersion }): AgentConfig {
    if (agentVersion === 'draft') {
        return agent.draft
    }
    if (isNil(agent.published)) {
        throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: `${agent.displayName} is not published yet, so it cannot run` } })
    }
    return agent.published
}

function textOf(message: PersistedAgentMessage): string {
    return message.parts.flatMap((part) => part.type === PersistedAgentPartType.TEXT ? [part.text] : []).join('\n').trim()
}

type CreateConversationParams = {
    platformId: string
    userId: string
    request: CreateAgentConversationRequest
    id?: string
}

type ListAgentRunsParams = {
    projectId: string
    agentId: string
    cursor?: string
    limit: number
}

type ListConversationsParams = {
    platformId: string
    userId: string
    cursor?: string
    limit: number
    agentId?: string
}

async function resolveBuilderProject({ agent, requestedProjectId, platformId, userId, log }: {
    agent: Agent | null
    requestedProjectId?: string
    platformId: string
    userId: string
    log: FastifyBaseLogger
}): Promise<string> {
    if (!isNil(agent)) {
        return agent.projectId
    }
    if (isNil(requestedProjectId)) {
        throw new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: { message: 'A builder conversation needs either an agentId to change or a projectId to build in' },
        })
    }
    return reachableProjectOrThrow({ projectId: requestedProjectId, platformId, userId, log })
}

async function reachableProjectOrThrow({ projectId, platformId, userId, log }: { projectId: string, platformId: string, userId: string, log: FastifyBaseLogger }): Promise<string> {
    const projects = await agentHelpers.getUserProjects({ platformId, userId, log })
    if (!projects.some((project) => project.id === projectId)) {
        throw new ActivepiecesError({
            code: ErrorCode.ENTITY_NOT_FOUND,
            params: { entityId: projectId, entityType: 'Project' },
        })
    }
    return projectId
}

type ConversationIdentifier = {
    id: string
    platformId: string
    userId: string
}

type UpdateConversationParams = ConversationIdentifier & {
    request: UpdateAgentConversationRequest
}

type SetMessageFeedbackParams = ConversationIdentifier & {
    messageIndex: number
    request: SetAgentMessageFeedbackRequest
}

type ModelChoice = {
    modelName?: string | null
    modelTierId?: string | null
    providerConfigId?: string | null
}

type ModelChoiceRequest = Pick<UpdateAgentConversationRequest, 'modelName' | 'modelTierId' | 'providerConfigId'>

type SendMessageParams = Pick<SendAgentMessageRequest, 'content' | 'files' | 'messageSource' | 'pageContext'> & {
    conversation: AgentConversation
    platformId: string
    userId: string
    runId: string
    agentVersion: AgentVersion
    browserAllowed: boolean
}

type ReadTurnParams = {
    conversationId: string
    platformId: string
    userId: string
    runId: string
    priorMessages: number
}

const CHAT_MESSAGES_PER_WINDOW = 40
const CHAT_MESSAGE_RATE_WINDOW_SECONDS = 10 * 60
const TURN_POLL_INTERVAL_MS = 1000
const UNSETTLED_TURN_STATES: AgentTurnState['status'][] = ['running', 'queued']

export type AgentVersion = 'draft' | 'published'

export type AgentTurnState =
    | { status: 'done', reply: string }
    | { status: 'running' | 'queued' | 'ended' | 'superseded' | 'not_found' }
    | { status: 'error', message: string }
    | { status: 'needs_input', gate: { toolName: string, displayName: string, toolInput: Record<string, unknown> } }
