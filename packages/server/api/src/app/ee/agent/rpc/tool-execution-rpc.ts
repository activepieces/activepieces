import { isDeepStrictEqual } from 'node:util'
import { ActivepiecesAiBilling, ActivepiecesAiConsumerSource, ActivepiecesError, AdminChangeSummary, AiUsageEnvironment, AiUsageOrigin, ErrorCode, isNil, spreadIfDefined, tryCatch } from '@activepieces/core-utils'
import { aiUtils } from '@activepieces/server-utils'
import { AGENT_SELF_EDIT_TOOLS, AGENT_SURFACE_TOOLS, AgentActionOutcome, agentApprovalRules, AgentRunSource, agentToolClassification, ExecuteAgentToolRequest, ExecuteAgentToolResponse, ExecuteFlowToolRequest, ExecuteFlowToolResponse, ExecuteKnowledgeBaseToolRequest, ExecuteKnowledgeBaseToolResponse, ExecutePieceToolRequest, ExecutePieceToolResponse, FlowActionType, flowStructureUtil } from '@activepieces/shared'
import { embed, LanguageModel } from 'ai'
import { FastifyBaseLogger } from 'fastify'
import { agentApprovalGate } from '.././agent-approval-gate'
import { agentHelpers } from '.././agent-helpers'
import { flowStepWatcher } from '.././flow-step-watcher'
import { executeCrossProjectTool } from '.././tools/agent-tools'
import { pieceToolRunner } from '.././tools/piece-tool-runner'
import { aiModelCandidates } from '../../../ai/ai-model-candidates'
import { flowService } from '../../../flows/flow/flow.service'
import { flowRunService } from '../../../flows/flow-run/flow-run-service'
import { rejectedPromiseHandler } from '../../../helper/promise-handler'
import { knowledgeBaseReembedJob } from '../../../knowledge-base/knowledge-base-reembed.job'
import { KNOWLEDGE_BASE_NEEDS_AI_PROVIDER, KnowledgeBaseIndexState, knowledgeBaseService } from '../../../knowledge-base/knowledge-base.service'
import { extractMcpTriggerInput, resolveRunnableFlow, runFlowAsTool } from '../../../mcp/mcp-server-builder'
import { PLATFORM_WRITE_TOOL_NAME, platformAdminWrites } from '../../../mcp/platform-admin/platform-admin-tools'

import { byteLengthOf, CONFIGURED_TOOL_SOURCES, configuredToolConversationOrThrow, ConfiguredToolRun, confinedRunFor, confinesToConversationProject, connectionForConfiguredTool, markTurnAsHavingRead, outcomeOfToolResult, pinConnectionToAgent, recordAgentAction, recordAgentFlowToolUse, turnHasRead } from './rpc-shared'

export const toolExecutionRpc = (log: FastifyBaseLogger) => ({
    async executePieceTool(input: ExecutePieceToolRequest): Promise<ExecutePieceToolResponse> {
        const configuredRun = await configuredToolConversationOrThrow({ conversationId: input.conversationId })
        const { projectId, platformId } = configuredRun
        const model = await pieceToolModel({ configuredRun, input, log })
        const piece = { pieceName: input.piece.pieceName, actionName: input.piece.actionName, ...spreadIfDefined('pieceVersion', input.piece.pieceVersion) }
        const connection = await connectionForConfiguredTool({ piece: input.piece, projectId, platformId, log })
        const { data: resolved, error: resolveError } = await tryCatch(() => pieceToolRunner.resolveInput({
            model,
            piece,
            instruction: input.instruction,
            projectId,
            platformId,
            log,
            ...spreadIfDefined('predefinedInput', input.piece.predefinedInput),
            ...spreadIfDefined('connectionExternalId', connection.externalId),
        }))
        if (!isNil(resolveError) || isNil(resolved)) {
            log.error({ error: resolveError, tool: { name: input.toolName }, piece: { name: input.piece.pieceName, version: input.piece.pieceVersion ?? null }, action: { name: input.piece.actionName } }, '[agentRpc#executePieceTool] Configured action could not be prepared, so nothing was called')
            throw resolveError
        }
        await markTurnAsHavingRead({ conversationId: input.conversationId, ...spreadIfDefined('runId', input.runId) })
        const resolvedInput = pieceToolRunner.withoutCredential(resolved.resolvedInput)
        const flow = isNil(input.flowRunId) ? undefined : await flowOfRun({ flowRunId: input.flowRunId, projectId, log })
        const record = (outcome: AgentActionOutcome): void => recordAgentAction({
            run: configuredRun,
            conversationId: input.conversationId,
            ...spreadIfDefined('flow', flow),
            piece,
            resolvedInput,
            names: { action: resolved.actionDisplayName, piece: resolved.pieceDisplayName },
            ...spreadIfDefined('classification', resolved.classification),
            outcome,
            connection,
            log,
        })
        const { data: run, error: runError } = await tryCatch(() => pieceToolRunner.runResolved({ piece, resolvedInput: resolved.resolvedInput, projectId, log }))
        if (!isNil(runError) || isNil(run)) {
            log.error({ error: runError, tool: { name: input.toolName }, piece: { name: input.piece.pieceName, version: input.piece.pieceVersion ?? null }, action: { name: input.piece.actionName } }, '[agentRpc#executePieceTool] Configured action could not run')
            record(AgentActionOutcome.FAILED)
            throw runError
        }
        const outcome = outcomeOfToolResult(run.result)
        log.info({ conversation: { id: input.conversationId }, tool: { name: input.toolName, input: resolvedInput }, connection: { externalId: connection.externalId ?? null }, piece: { name: input.piece.pieceName }, outcome }, '[agentRpc#executePieceTool] Ran a configured piece action')
        record(outcome)
        return { result: run.result, resolvedInput, actionDisplayName: resolved.actionDisplayName, ...spreadIfDefined('connectionLabel', connection.label) }
    },

    async executeKnowledgeBaseTool(input: ExecuteKnowledgeBaseToolRequest): Promise<ExecuteKnowledgeBaseToolResponse> {
        const conversation = await agentHelpers.conversationRepo().findOneBy({ id: input.conversationId })
        if (isNil(conversation) || !CONFIGURED_TOOL_SOURCES.includes(conversation.source) || isNil(conversation.projectId)) {
            throw new ActivepiecesError({ code: ErrorCode.AUTHORIZATION, params: { message: 'This run is not allowed to search a knowledge base' } })
        }
        await markTurnAsHavingRead({ conversationId: input.conversationId, ...spreadIfDefined('runId', input.runId) })
        const { projectId, platformId } = conversation
        const file = await knowledgeBaseService(log).getFileOrThrow({ projectId, id: input.knowledgeBaseFileId })
        const { data: source, error: sourceError } = await tryCatch(() => knowledgeBaseService(log).embeddingModelFor({
            platformId,
            projectId,
            billing: { source: ActivepiecesAiConsumerSource.CHAT, platformId, projectId, conversationId: input.conversationId, context: { origin: AiUsageOrigin.KNOWLEDGE_BASE, environment: AiUsageEnvironment.PRODUCTION } },
        }))
        if (isNil(source)) {
            const state = await knowledgeBaseService(log).indexStateOf({ projectId, knowledgeBaseFileId: input.knowledgeBaseFileId, embeddedWith: '' })
            if (state === KnowledgeBaseIndexState.NOT_INDEXED) {
                return notIndexedResult({ displayName: file.displayName })
            }
            if (isMissingEmbeddingSource(sourceError)) {
                return noEmbeddingSourceResult({ displayName: file.displayName })
            }
            throw sourceError
        }
        const { embeddedWith } = source
        const { error: backfillError } = await tryCatch(() => knowledgeBaseService(log).embedMissingChunks({
            projectId,
            knowledgeBaseFileId: input.knowledgeBaseFileId,
            embedder: { embeddedWith, embedFn: knowledgeBaseService(log).embedFnOf(source) },
            includeStale: false,
        }))
        if (!isNil(backfillError)) {
            log.warn({ error: backfillError, project: { id: projectId }, knowledgeBaseFile: { id: input.knowledgeBaseFileId } }, '[agentRpc#executeKnowledgeBaseTool] Could not index the file before searching')
        }
        if (await knowledgeBaseService(log).hasStaleChunks({ projectId, knowledgeBaseFileId: input.knowledgeBaseFileId, embeddedWith })) {
            rejectedPromiseHandler(knowledgeBaseReembedJob(log).enqueue({ platformId }), log)
        }
        const indexState = await knowledgeBaseService(log).indexStateOf({ projectId, knowledgeBaseFileId: input.knowledgeBaseFileId, embeddedWith })
        if (indexState === KnowledgeBaseIndexState.REINDEXING) {
            return { result: `"${file.displayName}" is being re-indexed because the embedding model changed, so it cannot be searched yet and you have not read any of it. Tell the user exactly that, and to try again in a few minutes.` }
        }
        if (indexState === KnowledgeBaseIndexState.NOT_INDEXED) {
            log.warn({ conversation: { id: input.conversationId }, project: { id: projectId }, knowledgeBaseFile: { id: input.knowledgeBaseFileId } }, '[agentRpc#executeKnowledgeBaseTool] The file has no searchable text, so the search was not run')
            return notIndexedResult({ displayName: file.displayName })
        }
        const { embedding } = await embed({ model: source.model, value: input.query, providerOptions: source.providerOptions })
        const results = await knowledgeBaseService(log).search({
            projectId,
            knowledgeBaseFileIds: [input.knowledgeBaseFileId],
            queryEmbedding: aiUtils.toStorageEmbedding(embedding),
            limit: KNOWLEDGE_BASE_SEARCH_LIMIT,
            similarityThreshold: KNOWLEDGE_BASE_SIMILARITY_THRESHOLD,
            embeddedWith,
        })
        log.info({ conversation: { id: input.conversationId }, tool: { name: input.toolName }, project: { id: projectId }, resultCount: results.length }, '[agentRpc#executeKnowledgeBaseTool] Ran a knowledge base search')
        if (results.length === 0) {
            return { result: 'No relevant information found.' }
        }
        return {
            result: results.map((result, index) => ({
                rank: index + 1,
                content: result.content,
                relevanceScore: result.score,
            })),
        }
    },

    async executeFlowTool(input: ExecuteFlowToolRequest): Promise<ExecuteFlowToolResponse> {
        const configuredRun = await configuredToolConversationOrThrow({ conversationId: input.conversationId })
        const ranInside = isNil(input.flowRunId) ? undefined : await flowOfRun({ flowRunId: input.flowRunId, projectId: configuredRun.projectId, log })
        const flow = await flowService(log).getOnePopulated({ id: input.flowId, projectId: configuredRun.projectId, ...spreadIfDefined('versionId', input.flowVersionId) })
        if (isNil(flow)) {
            throw new ActivepiecesError({ code: ErrorCode.AUTHORIZATION, params: { message: 'That flow is not in this run\'s project' } })
        }
        await markTurnAsHavingRead({ conversationId: input.conversationId, ...spreadIfDefined('runId', input.runId) })
        const advertised = isNil(input.flowVersionId) ? await resolveRunnableFlow({ flow, projectId: configuredRun.projectId, log }) : flow
        const record = (outcome?: AgentActionOutcome): void => recordAgentFlowToolUse({
            run: configuredRun,
            conversationId: input.conversationId,
            ...spreadIfDefined('flow', ranInside),
            tool: { flowId: flow.id, displayName: advertised.version.displayName },
            outcome,
            log,
        })
        const { data: result, error: runError } = await tryCatch(() => runFlowAsTool({ flow: advertised, properties: extractMcpTriggerInput(advertised).mcpInputs, payload: input.toolInput, returnsResponse: input.returnsResponse, log }))
        if (!isNil(runError)) {
            log.error({ error: runError, conversation: { id: input.conversationId }, tool: { name: input.toolName }, flow: { id: flow.id } }, '[agentRpc#executeFlowTool] A flow tool could not run')
            record(AgentActionOutcome.FAILED)
            throw runError
        }
        const outcome = input.returnsResponse ? outcomeOfToolResult(result) : undefined
        log.info({ conversation: { id: input.conversationId }, tool: { name: input.toolName }, flow: { id: flow.id }, outcome: outcome ?? 'unknown, the flow was queued' }, '[agentRpc#executeFlowTool] Ran a flow tool')
        record(outcome)
        return { result }
    },

    async executeAgentTool(input: ExecuteAgentToolRequest & { confineToConversationProject?: boolean }): Promise<ExecuteAgentToolResponse> {
        const watchedGateTool = WATCHED_FLOW_STEP_TOOLS.includes(input.toolName)
            && typeof input.conversationId === 'string'
            && await flowStepWatcher(log).isWatched({ conversationId: input.conversationId, platformId: input.platformId })
        if (ATTENDED_STATE_TOOLS.includes(input.toolName) && input.source === AgentRunSource.FLOW_STEP && !watchedGateTool) {
            log.error({ tool: { name: input.toolName }, source: input.source }, '[agentRpc#executeAgentTool] Rejected an attended-only tool for an unattended run — the worker should not have called it')
            throw new ActivepiecesError({
                code: ErrorCode.AUTHORIZATION,
                params: { message: `Tool "${input.toolName}" is only available to attended runs` },
            })
        }
        const chatOnlyTool = !ATTENDED_STATE_TOOLS.includes(input.toolName)
            && (input.toolName.startsWith(CHAT_ONLY_TOOL_PREFIX) || OWNER_SCOPED_TOOLS.includes(input.toolName) || UNATTENDED_FORBIDDEN_TOOLS.includes(input.toolName))
        const sourceAllowed = input.source === AgentRunSource.CHAT
            || (SOURCE_EXTRA_TOOLS[input.source]?.includes(input.toolName) ?? false)
        if (chatOnlyTool && !sourceAllowed) {
            log.error({ tool: { name: input.toolName }, source: input.source }, '[agentRpc#executeAgentTool] Rejected a chat-only tool for a non-chat run — the worker should not have called it')
            throw new ActivepiecesError({
                code: ErrorCode.AUTHORIZATION,
                params: { message: `Tool "${input.toolName}" is only available to chat runs` },
            })
        }
        if (agentApprovalRules.ruleFor(input.toolName) === 'whenTaintedOutsideChat') {
            const readAlready = await turnHasRead({ conversationId: input.conversationId ?? '', ...spreadIfDefined('runId', input.runId) })
            const mustBeApproved = agentApprovalRules.shouldAsk({ toolName: input.toolName, context: { source: input.source, tainted: readAlready } })
            const approvedByUser = mustBeApproved && await approvedByHuman({ toolName: input.toolName, toolInput: input.toolInput, conversationId: input.conversationId, runId: input.runId })
            if (mustBeApproved && !approvedByUser) {
                log.warn({ tool: { name: input.toolName }, source: input.source, conversation: { id: input.conversationId } }, '[agentRpc#executeAgentTool] Refused a saved-agent change for a turn that already read something')
                throw new ActivepiecesError({
                    code: ErrorCode.AUTHORIZATION,
                    params: { message: `Tool "${input.toolName}" cannot change a saved agent on a turn that has already read data` },
                })
            }
        }
        if (input.toolName === '__cancel_check') {
            const conversationId = input.toolInput.conversationId
            if (typeof conversationId !== 'string') {
                return { result: false }
            }
            const runId = typeof input.toolInput.runId === 'string' ? input.toolInput.runId : undefined
            const cancel = await agentApprovalGate.getCancel({ conversationId, runId })
            return isNil(cancel) ? { result: false } : { result: true, ...spreadIfDefined('cancelReason', cancel.reason) }
        }
        if (input.toolName === '__approval_wait') {
            const gateId = input.toolInput.gateId
            if (typeof gateId !== 'string') {
                return { result: 'pending' }
            }
            const rawTimeout = input.toolInput.timeoutMs
            const timeoutMs = Math.min(typeof rawTimeout === 'number' ? rawTimeout : MAX_APPROVAL_BLOCK_MS, MAX_APPROVAL_BLOCK_MS)
            const decision = await agentApprovalGate.waitForDecision({ gateId, timeoutMs })
            return { result: decision }
        }
        if (input.toolName === '__store_pending_gate') {
            const { conversationId: convId, runId: gateRunId, gateId, toolName: gateTool, displayName, toolInput: gateInput, taskTitle, adminChange } = input.toolInput
            const parsedAdminChange = AdminChangeSummary.safeParse(adminChange)
            if (typeof convId === 'string' && typeof gateId === 'string' && typeof gateTool === 'string') {
                if (gateTool === PLATFORM_WRITE_TOOL_NAME && !parsedAdminChange.success) {
                    await agentApprovalGate.resolveGate({ gateId, approved: false, log })
                    return { result: { success: true } }
                }
                await agentApprovalGate.storePendingGate({
                    conversationId: convId,
                    gate: {
                        gateId,
                        toolName: gateTool,
                        displayName: typeof displayName === 'string' ? displayName : gateTool,
                        toolInput: typeof gateInput === 'object' && gateInput !== null ? gateInput as Record<string, unknown> : {},
                        ...(typeof gateRunId === 'string' ? { runId: gateRunId } : {}),
                        ...(typeof taskTitle === 'string' ? { taskTitle } : {}),
                        ...(parsedAdminChange.success ? { adminChange: parsedAdminChange.data } : {}),
                    },
                })
            }
            return { result: { success: true } }
        }
        if (input.toolName === '__describe_platform_write') {
            return { result: await platformAdminWrites.describe({ userId: input.userId, toolInput: input.toolInput, log }) }
        }
        if (input.toolName === '__store_selected_connection') {
            const { pieceName, connectionExternalId, label, projectId } = input.toolInput
            if (typeof input.conversationId === 'string' && typeof pieceName === 'string' && typeof connectionExternalId === 'string') {
                await agentApprovalGate.storeSelectedConnection({
                    conversationId: input.conversationId,
                    pieceName,
                    externalId: connectionExternalId,
                    label: typeof label === 'string' ? label : connectionExternalId,
                    projectId: typeof projectId === 'string' ? projectId : '',
                })
                await pinConnectionToAgent({
                    conversationId: input.conversationId,
                    pieceName,
                    externalId: connectionExternalId,
                    platformId: input.platformId,
                    userId: input.userId,
                    log,
                })
            }
            return { result: { success: true } }
        }
        if (input.toolName === '__flow_write_check') {
            const flowId = input.toolInput.flowId
            if (typeof flowId !== 'string' || typeof input.conversationId !== 'string') {
                return { result: { hasWrites: false } }
            }
            const conversation = await agentHelpers.getConversationOrThrow({ id: input.conversationId, platformId: input.platformId, userId: input.userId })
            if (isNil(conversation.projectId)) {
                return { result: { hasWrites: false } }
            }
            const flow = await flowService(log).getOnePopulated({ id: flowId, projectId: conversation.projectId })
            if (isNil(flow)) {
                return { result: { hasWrites: false } }
            }
            const writeSteps = flowStructureUtil.getAllSteps(flow.version.trigger)
                .filter((step) => step.type === FlowActionType.PIECE
                    && typeof step.settings.actionName === 'string'
                    && agentToolClassification.isWriteActionName(step.settings.actionName))
                .map((step) => step.displayName)
            log.info({ flow: { id: flowId }, hasWrites: writeSteps.length > 0, writeStepCount: writeSteps.length }, '[agentRpc#executeAgentTool] Flow write check')
            return { result: { hasWrites: writeSteps.length > 0, flowName: flow.version.displayName, writeSteps } }
        }
        if (input.toolName === '__get_selected_connection') {
            const { pieceName } = input.toolInput
            if (typeof input.conversationId === 'string' && typeof pieceName === 'string') {
                const selected = await agentApprovalGate.getSelectedConnection({ conversationId: input.conversationId, pieceName })
                return { result: selected }
            }
            return { result: null }
        }
        if (input.toolName === '__get_available_connections') {
            const { pieceName } = input.toolInput
            if (typeof input.conversationId === 'string' && typeof pieceName === 'string') {
                const connections = await agentApprovalGate.getAvailableConnections({ conversationId: input.conversationId, pieceName })
                return { result: connections }
            }
            return { result: [] }
        }

        log.debug({ tool: { name: input.toolName, input: input.toolInput } }, '[agentRpc#executeAgentTool] Tool invoke')
        const startedAt = Date.now()
        if (!isNil(input.conversationId) && loadsInputFiles(input)) {
            await markTurnAsHavingRead({ conversationId: input.conversationId, ...spreadIfDefined('runId', input.runId) })
        }
        const confined = confinesToConversationProject({ source: input.source, conversationId: input.conversationId, confineToConversationProject: input.confineToConversationProject })
            ? await confinedRunFor({ conversationId: input.conversationId })
            : null
        const result = await executeCrossProjectTool({
            toolName: input.toolName,
            toolInput: input.toolInput,
            platformId: input.platformId,
            userId: input.userId,
            conversationId: input.conversationId,
            confinedToProjectId: confined?.projectId ?? null,
            ...spreadIfDefined('editableAgentId', confined?.editableAgentId),
            log,
        })
        log.debug({ tool: { name: input.toolName, durationMs: Date.now() - startedAt, output: result }, resultBytes: byteLengthOf(result) }, '[agentRpc#executeAgentTool] Tool finished')
        return { result }
    },

})


const MAX_APPROVAL_BLOCK_MS = 50_000
const CHAT_ONLY_TOOL_PREFIX = '__'
const OWNER_SCOPED_TOOLS = ['ap_remember']
async function approvedByHuman({ toolName, toolInput, conversationId, runId }: { toolName: string, toolInput: Record<string, unknown>, conversationId?: string, runId?: string }): Promise<boolean> {
    const { [APPROVED_GATE_KEY]: gateId, ...requested } = toolInput
    if (typeof gateId !== 'string') {
        return false
    }
    const decision = await agentApprovalGate.checkDecision({ gateId })
    const approvedThisCall = decision !== 'pending'
        && decision.approved
        && decision.approvedToolName === toolName
        && decision.approvedConversationId === conversationId
        && decision.approvedRunId === runId
        && !isNil(decision.approvedInput)
        && isDeepStrictEqual(decision.approvedInput, requested)
    if (!approvedThisCall) {
        return false
    }
    return agentApprovalGate.consumeApproval({ gateId })
}

const APPROVED_GATE_KEY = 'approvedGateId'
const ATTENDED_STATE_TOOLS = ['__cancel_check', '__approval_wait', '__store_pending_gate', '__store_selected_connection', '__get_selected_connection']
const WATCHED_FLOW_STEP_TOOLS = ['__approval_wait', '__store_pending_gate']
const SOURCE_EXTRA_TOOLS: Partial<Record<AgentRunSource, readonly string[]>> = {
    [AgentRunSource.AGENT_BUILDER]: AGENT_SURFACE_TOOLS,
    [AgentRunSource.AGENT]: AGENT_SELF_EDIT_TOOLS,
}
const UNATTENDED_FORBIDDEN_TOOLS = ['ap_run_code', 'ap_execute_action', 'ap_explore_data', 'ap_list_across_projects', ...AGENT_SURFACE_TOOLS]
const KNOWLEDGE_BASE_SEARCH_LIMIT = 5
const KNOWLEDGE_BASE_SIMILARITY_THRESHOLD = 0.5

function notIndexedResult({ displayName }: { displayName: string }): ExecuteKnowledgeBaseToolResponse {
    return { result: `"${displayName}" is attached but could not be indexed, so its text cannot be searched and you have not read any of it. Tell the user exactly that, and that uploading the file again will say why it cannot be indexed. Do not say the file does not contain what they asked for.` }
}

function noEmbeddingSourceResult({ displayName }: { displayName: string }): ExecuteKnowledgeBaseToolResponse {
    return { result: `"${displayName}" cannot be searched because no embedding model is set up, so you have not read any of it. Tell the user exactly that, and that a platform admin can pick an embedding model in AI Center, under Capabilities, Embeddings. Do not call it a technical error, and do not say the file does not contain what they asked for.` }
}

function isMissingEmbeddingSource(error: unknown): boolean {
    return error instanceof ActivepiecesError && error.error.code === ErrorCode.VALIDATION && error.error.params.message === KNOWLEDGE_BASE_NEEDS_AI_PROVIDER
}

function loadsInputFiles({ toolName, toolInput }: ExecuteAgentToolRequest): boolean {
    return toolName === 'ap_run_code' && Array.isArray(toolInput['inputFileIds']) && toolInput['inputFileIds'].length > 0
}

async function pieceToolModel({ configuredRun, input, log }: { configuredRun: ConfiguredToolRun, input: ExecutePieceToolRequest, log: FastifyBaseLogger }): Promise<LanguageModel> {
    const { projectId, platformId, modelTierId } = configuredRun
    const billing: ActivepiecesAiBilling = {
        source: ActivepiecesAiConsumerSource.CHAT,
        platformId,
        projectId,
        conversationId: input.conversationId,
        context: await agentHelpers.usageContextOf({ source: configuredRun.source, projectId, agentId: configuredRun.agent?.id, flowRunId: input.flowRunId, userId: configuredRun.userId }),
    }
    const granted = isNil(modelTierId) || isNil(input.providerConfigId)
        ? null
        : await aiModelCandidates(log).grantedEntryConfig({ platformId, tierId: modelTierId, configId: input.providerConfigId, modelId: input.modelId, scope: { type: 'project', projectId } })
    if (!isNil(granted)) {
        return aiUtils.createModel({ credentials: granted, modelId: input.modelId, platformId, providerConfigId: granted.configId, billing, usageOnly: true })
    }
    return agentHelpers.resolveFastModel({ platformId, surface: agentHelpers.surfaceOf({ source: configuredRun.source }), scope: { type: 'project', projectId }, billing, log, ...spreadIfDefined('provider', input.provider), ...spreadIfDefined('providerConfigId', input.providerConfigId), fallbackModelId: input.modelId })
}

async function flowOfRun({ flowRunId, projectId, log }: { flowRunId: string, projectId: string, log: FastifyBaseLogger }): Promise<{ id: string, runId: string } | undefined> {
    const { data: flowRun, error } = await tryCatch(() => flowRunService(log).getOneOrThrow({ id: flowRunId, projectId }))
    if (isNil(flowRun)) {
        log.warn({ error, flowRun: { id: flowRunId }, project: { id: projectId } }, '[agentRpc#executePieceTool] Could not name the flow run behind this action; the audit event ships without it and every webhook-flow destination is dropped')
        return undefined
    }
    return { id: flowRun.flowId, runId: flowRun.id }
}
