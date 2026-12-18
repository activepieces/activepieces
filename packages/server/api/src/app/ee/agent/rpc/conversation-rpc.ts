import { ActivepiecesError, ErrorCode, isNil, sanitizeObjectForPostgresql, spreadIfDefined } from '@activepieces/core-utils'
import { AgentConversationStatus, AgentCreditsLeftRequest, AgentProgressTurn, AgentRunSource, FileCompression, FileType, HeartbeatAgentConversationRequest, PersistedAgentPartType, PersistedAgentRole, ReadAgentFileRequest, ReadFlowStepFileResponse, SaveAgentFileRequest, SaveAgentFileResponse, SaveAgentMessagesRequest, UpdateAgentProgressRequest, UpdateProjectContextRequest } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { readConversationFile } from '.././agent-file-utils'
import { agentHelpers } from '.././agent-helpers'
import { agentModelTier } from '.././agent-model-tier'
import { chatAnalyticsTelemetry } from '.././chat-analytics-sync'
import { chatToolBilling } from '.././chat-tool-billing'
import { fileService } from '../../../file/file.service'
import { filesService } from '../../../file/files-service'
import { rejectedPromiseHandler } from '../../../helper/promise-handler'
import { creditsLeftAfter } from '../../../platform/billing-provider'

import { markTurnAsHavingRead, readableProjectIdsFor, updateConversationForRun } from './rpc-shared'


export const conversationRpc = (log: FastifyBaseLogger) => ({
    async saveAgentFile(input: SaveAgentFileRequest): Promise<SaveAgentFileResponse> {
        const conversation = await agentHelpers.conversationRepo().findOneBy({
            id: input.conversationId,
            platformId: input.platformId,
        })
        const projectId = conversation?.projectId ?? input.projectId
        const file = await fileService(log).save({
            projectId,
            platformId: input.platformId,
            data: input.data,
            size: input.data.length,
            type: FileType.FLOW_STEP_FILE,
            fileName: input.fileName,
            compression: FileCompression.NONE,
            metadata: { mimetype: input.mediaType, conversationId: input.conversationId },
        })
        const url = await filesService.constructReadUrl({
            fileId: file.id,
            fileType: file.type,
            platformId: input.platformId,
        })
        return { fileId: file.id, url }
    },

    async readAgentFile(input: ReadAgentFileRequest): Promise<ReadFlowStepFileResponse> {
        const conversation = await agentHelpers.conversationRepo().findOneBy({ id: input.conversationId, platformId: input.platformId })
        if (isNil(conversation)) {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityType: 'conversation', entityId: input.conversationId } })
        }
        const projects = await agentHelpers.getUserProjects({ platformId: input.platformId, userId: conversation.userId, log })
        const accessibleProjectIds = readableProjectIdsFor({ conversation, projectIds: projects.map((project) => project.id) })
        const file = await readConversationFile({ platformId: input.platformId, conversationId: input.conversationId, userId: conversation.userId, accessibleProjectIds, fileId: input.fileId, log })
        if (!isNil(input.markReadForRunId)) {
            await markTurnAsHavingRead({ conversationId: input.conversationId, runId: input.markReadForRunId })
        }
        return {
            data: file.data,
            ...spreadIfDefined('mimeType', file.metadata?.['mimetype']),
            ...spreadIfDefined('fileName', file.fileName),
        }
    },

    async saveAgentMessages(input: SaveAgentMessagesRequest): Promise<void> {
        const incomingMessageCount = incomingMessageCountOf({ input })
        const isSuccessfulCompletion = incomingMessageCount > 0
        const updates: Record<string, unknown> = {
            status: isSuccessfulCompletion ? AgentConversationStatus.IDLE : AgentConversationStatus.ERROR,
        }

        // No-shrink guard against silent context loss. The LLM history only ever grows within a
        // conversation, so a final/abort/error save whose `messages` are FEWER than what's already
        // persisted means the turn's work was dropped before the save payload was built (an
        // aborted/errored turn whose completed steps never reached the accumulator, or the
        // error-path's empty `{messages:[],uiMessages:[]}` call). Refuse to overwrite content in
        // that case — keep the richer history that updateAgentProgress persisted incrementally. The
        // status still reflects success/error so the UI is correct; only the destructive content
        // overwrite is suppressed. (uiMessages tracks messages, so we gate both on the same check.)
        const stored = await agentHelpers.conversationRepo().findOneBy({ id: input.conversationId })
        const storedMessageCount = stored?.messages.length ?? 0
        const wouldShrinkHistory = incomingMessageCount < storedMessageCount
        const persistContent = isSuccessfulCompletion && !wouldShrinkHistory
        const turnParameters = persistContent && !isNil(input.turn) ? turnParametersOf({ turn: input.turn }) : null

        if (persistContent) {
            Object.assign(updates, isNil(input.turn)
                ? { messages: input.messages, uiMessages: sanitizeObjectForPostgresql(input.uiMessages ?? []) }
                : TURN_UPDATES)
            if (input.title) updates.title = input.title
            if (input.modelName && isNil(stored?.modelTierId) && isNil(stored?.providerConfigId)) updates.modelName = input.modelName
        }
        const failureAppend = isNil(input.failure) ? null : failureAppendFor({ stored: stored?.uiMessages ?? [], failure: input.failure })
        if (!isNil(failureAppend)) {
            updates.uiMessages = () => 'coalesce("uiMessages", \'[]\'::jsonb) || :failureUiMessages::jsonb'
            if (failureAppend.modelMessages.length > 0) {
                updates.messages = () => 'coalesce("messages", \'[]\'::jsonb) || :failureModelMessages::jsonb'
            }
        }
        if (wouldShrinkHistory) {
            log.warn({
                conversation: { id: input.conversationId },
                run: { id: input.runId },
                incomingMessageCount,
                storedMessageCount,
            }, '[agentRpc#saveAgentMessages] Refused shrinking save — kept incrementally-persisted history')
        }

        const saveLanded = await updateConversationForRun({
            conversationId: input.conversationId,
            runId: input.runId,
            updates,
            ...spreadIfDefined('parameters', isNil(failureAppend) && isNil(turnParameters) ? undefined : {
                ...turnParameters,
                ...(isNil(failureAppend) ? {} : {
                    failureUiMessages: JSON.stringify(sanitizeObjectForPostgresql(failureAppend.uiMessages)),
                    failureModelMessages: JSON.stringify(sanitizeObjectForPostgresql(failureAppend.modelMessages)),
                }),
            }),
        })
        if (!saveLanded) {
            log.warn({ conversation: { id: input.conversationId }, run: { id: input.runId } }, 'saveAgentMessages: no row updated — conversation deleted or superseded by a newer run; skipping analytics and usage tracking')
        }
        log.info({
            conversation: { id: input.conversationId },
            messageCount: incomingMessageCount,
            uiMessageCount: isNil(input.turn) ? input.uiMessages?.length ?? 0 : input.turn.baseUiMessageCount + input.turn.uiMessages.length,
            contentPersisted: persistContent,
            status: updates.status,
            titlePresent: !isNil(input.title),
        }, '[agentRpc#saveAgentMessages] Conversation persisted')

        if (saveLanded && isSuccessfulCompletion) {
            const conversation = await agentHelpers.conversationRepo().findOneBy({ id: input.conversationId })
            if (conversation) {
                chatAnalyticsTelemetry(log).sendConversationUpdate({ conversation })
                rejectedPromiseHandler(chatToolBilling.chargeForLatestTurn({ conversation, runId: input.runId, log, ...spreadIfDefined('answeredBy', input.answeredBy) }), log)
            }
        }
    },

    async updateAgentProgress(input: UpdateAgentProgressRequest): Promise<void> {
        if (!isNil(input.turn)) {
            await updateConversationForRun({
                conversationId: input.conversationId,
                runId: input.runId,
                updates: TURN_UPDATES,
                parameters: turnParametersOf({ turn: input.turn }),
                onlyWhileStreaming: true,
            })
            log.debug({ conversation: { id: input.conversationId }, baseMessageCount: input.turn.baseMessageCount, turnMessageCount: input.turn.messages.length }, '[agentRpc#updateAgentProgress] Turn progress persisted')
            return
        }
        if (isNil(input.uiMessages)) {
            return
        }
        const updates: Record<string, unknown> = {
            uiMessages: JSON.parse(JSON.stringify(input.uiMessages)),
        }
        if (!isNil(input.messages)) {
            updates.messages = input.messages
        }
        await updateConversationForRun({ conversationId: input.conversationId, runId: input.runId, updates, onlyWhileStreaming: true })
        log.debug({ conversation: { id: input.conversationId }, uiMessageCount: input.uiMessages.length, messageCount: input.messages?.length }, '[agentRpc#updateAgentProgress] Progress persisted')
    },

    async agentCreditsLeft(input: AgentCreditsLeftRequest): Promise<number | null> {
        return creditsLeftAfter({ platformId: input.platformId, pendingCredits: input.pendingCredits, log })
    },

    async heartbeatAgentConversation(input: HeartbeatAgentConversationRequest): Promise<void> {
        // Liveness signal: bump `updated` only while STREAMING so stale-recovery in
        // getConversationOrThrow doesn't flip a genuinely-working long turn to IDLE. Gate on the
        // owning run so a superseded run can't keep a row it no longer owns alive.
        const builder = agentHelpers.conversationRepo()
            .createQueryBuilder()
            .update()
            .set({ updated: () => 'now()' })
            .where('id = :id AND status = :streaming', { id: input.conversationId, streaming: AgentConversationStatus.STREAMING })
        if (!isNil(input.runId)) {
            builder.andWhere('("activeRunId" IS NULL OR "activeRunId" = :runId)', { runId: input.runId })
        }
        await builder.execute()
    },

    async updateProjectContext(input: UpdateProjectContextRequest): Promise<void> {
        const conversation = await agentHelpers.conversationRepo().findOneBy({ id: input.conversationId })
        if (conversation?.source === AgentRunSource.FLOW_STEP && input.projectId !== conversation.projectId) {
            log.error({ conversation: { id: input.conversationId }, project: { id: input.projectId } }, '[agentRpc#updateProjectContext] Refused a project switch on a flow-step run')
            throw new ActivepiecesError({
                code: ErrorCode.AUTHORIZATION,
                params: { message: 'A flow-step agent run cannot move to another project' },
            })
        }
        if (!isNil(conversation) && !isNil(conversation.modelTierId)) {
            await agentModelTier(log).assertProjectSwitchKeepsTier({
                platformId: conversation.platformId,
                tierId: conversation.modelTierId,
                fromProjectId: conversation.projectId ?? null,
                toProjectId: input.projectId,
            })
        }
        if (!isNil(conversation) && isNil(conversation.modelTierId)) {
            await agentHelpers.assertProjectSwitchKeepsKey({
                platformId: conversation.platformId,
                fromProjectId: conversation.projectId ?? null,
                toProjectId: input.projectId,
                ...spreadIfDefined('provider', input.provider),
                ...spreadIfDefined('providerConfigId', input.providerConfigId),
                log,
            })
        }
        await updateConversationForRun({ conversationId: input.conversationId, runId: input.runId, updates: { projectId: input.projectId } })
        log.info({ conversation: { id: input.conversationId }, project: input.projectId ? { id: input.projectId } : undefined }, '[agentRpc#updateProjectContext] Project context updated')
    },

})

function incomingMessageCountOf({ input }: { input: SaveAgentMessagesRequest }): number {
    return isNil(input.turn)
        ? input.messages?.length ?? 0
        : input.turn.baseMessageCount + input.turn.messages.length
}

function turnParametersOf({ turn }: { turn: AgentProgressTurn }): Record<string, unknown> {
    return {
        baseMessageCount: turn.baseMessageCount,
        turnMessages: JSON.stringify(sanitizeObjectForPostgresql(turn.messages)),
        baseUiMessageCount: turn.baseUiMessageCount,
        turnUiMessages: JSON.stringify(sanitizeObjectForPostgresql(turn.uiMessages)),
    }
}

function replaceTurnSql({ column, baseParam, turnParam }: { column: string, baseParam: string, turnParam: string }): string {
    return `CASE WHEN jsonb_array_length(${column}) >= :${baseParam}::int
        THEN jsonb_path_query_array(${column}, '$[0 to $last]', jsonb_build_object('last', :${baseParam}::int - 1)) || :${turnParam}::jsonb
        ELSE ${column} END`
}

function isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && !isNil(value)
}

function failureAppendFor({ stored, failure }: { stored: unknown[], failure: { message: string, userMessage?: string } }): FailureAppend {
    const lastStored = stored.at(-1)
    const endsWithThisUserMessage = isObject(lastStored) && lastStored.role === PersistedAgentRole.USER
    const restoresUserTurn = !isNil(failure.userMessage) && !endsWithThisUserMessage
    const userTurn = restoresUserTurn
        ? [{ role: PersistedAgentRole.USER, parts: [{ type: PersistedAgentPartType.TEXT, text: failure.userMessage }] }]
        : []
    const failureReply = { role: PersistedAgentRole.ASSISTANT, parts: [{ type: PersistedAgentPartType.TEXT, text: failure.message }] }
    return {
        uiMessages: [...userTurn, failureReply],
        modelMessages: restoresUserTurn ? [{ role: 'user', content: failure.userMessage }] : [],
    }
}

const TURN_UPDATES = {
    messages: () => replaceTurnSql({ column: '"messages"', baseParam: 'baseMessageCount', turnParam: 'turnMessages' }),
    uiMessages: () => replaceTurnSql({ column: 'coalesce("uiMessages", \'[]\'::jsonb)', baseParam: 'baseUiMessageCount', turnParam: 'turnUiMessages' }),
}

type FailureAppend = {
    uiMessages: unknown[]
    modelMessages: unknown[]
}
