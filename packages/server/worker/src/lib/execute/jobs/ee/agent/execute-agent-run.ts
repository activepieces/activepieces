import { ActivepiecesAiBilling, ActivepiecesAiConsumerSource, AdminChangeSummary, AiCallContext, AIProviderName, AiUsageEnvironment, ErrorCode, formatPieceError, isNil, isObject, spreadIfDefined, tryCatch, tryCatchSync } from '@activepieces/core-utils'
import { AGENT_STEP_TEST_TIMEOUT_MS } from '@activepieces/pieces-framework'
import { aiUtils, SaveFullOutput, wideEvent } from '@activepieces/server-utils'
import { AGENT_RUN_USAGE_ORIGIN, AgentAbortReason, AgentBrowserApproval, AgentBrowserPolicy, AgentConfigResponse, AgentEvent, AgentEventType, AgentKnowledgeBaseTool, AgentMcpTool, AgentModelCandidate, AgentOutputField, AgentPhase, AgentPieceTool, AgentResult, AgentRunSource, AgentTool, agentToolSkills, AgentToolType, AiProviderCredentials, apErrorOf, chatBilling, EngineResponseStatus, ExecuteAgentRunJobData, MAX_AGENT_TURN_WALL_CLOCK_MS, PersistedAgentMessage, PersistedAgentMessageSchema, PersistedAgentPart, PersistedAgentPartType, PersistedAgentRole, ResolvedAgentFlowTool, RpcTimeoutError, SaveAgentMessagesRequest, SkillSurface, WorkerJobType } from '@activepieces/shared'
import { createUIMessageStream, isLoopFinished, LanguageModel, ModelMessage, streamText, ToolSet, toUIMessageStream } from 'ai'
import { FireAndForgetJobResult, JobContext, JobHandler, JobResultKind } from '../../../types'
import { toResolvedAiFile } from '../../ai/ai-files'
import { agentAbort } from './agent-abort'
import { agentMcpClient, McpConnection } from './agent-mcp-client'
import { stepResultFrom } from './agent-step-result'
import { agentTitle } from './agent-title'
import { agentToolPolicy } from './agent-tool-policy'
import { agentWorkerTools, GateDecision, TaintState } from './agent-worker-tools'
import { creditLedger } from './credit-ledger'
import { declinedActions } from './declined-actions'
import { classifyAgentRunError, delayWithJitter, drainOf, firstStepUsesFastModel, isTransientFailureText, NO_STEP_CONTENT, runAgentTurn, StreamDrain, trackStepContent, TurnModel } from './run-agent-turn'
import { createBatchProgressTracker } from './tools/batch-progress-tracker'
import { browserRequestGuard } from './tools/browser-request-guard'
import { browserRunMode, BrowserRunMode } from './tools/browser-run-mode'
import { BrowserToolKit, browserTurnNote, prepareBrowserTools } from './tools/browser-tools'
import { displayToolUtils } from './tools/display-tools'
import { taskContext } from './tools/task-context'
import { createTaskSubagentTools, taskTokensOf } from './tools/task-subagent-tools'
import { urlProvenance, UrlProvenance } from './tools/url-provenance'

const BATCH_SIZE = 10
const BATCH_FLUSH_MS = 50
const APPROVAL_TIMEOUT_MS = 5 * 60 * 1_000
const APPROVAL_BLOCK_MS = 50_000
const DISPLAY_TOOL_TIMEOUT_MS = 5 * 60 * 1_000
const HEARTBEAT_INTERVAL_MS = 15_000
const MAIN_RUN_CREDIT_KEY = 'main'
const TEST_DEADLINE_MARGIN_MS = 60_000
const RETRY_MAX_ATTEMPTS = 3
const RETRY_BASE_DELAY_MS = 1_000
// A turn quiet this long with NO tool call and NO reasoning block in flight is REPORTED as idle —
// a monitoring signal for the console. It never aborts the turn (see streamChunksToClient): tool/
// approval waits and extended thinking legitimately hold the stream silent, so those suspend it,
// and genuine unexplained silence is logged once while the turn keeps running.
const STREAM_IDLE_REPORT_MS = 90_000
// Absolute ceiling on a single turn — the only hard stop besides user-cancel, and the backstop
// that reclaims a worker slot if a turn truly wedges (an upstream stream that stays open but silent
// forever). The idle watchdog only REPORTS, never aborts, so a live turn is never killed for being
// quiet — extended thinking and tool waits run as long as they need. Liveness is kept by the 15s
// heartbeat (client + DB `updated`) and the worker's 30s BullMQ lock extension; set generously,
// well beyond any real chat turn, since its sole job is rescuing a stuck turn that lock-renewal
// would otherwise pin to a slot forever.
// Discovery-only eval must not touch the environment: neutralize every side-effecting execute
// tool (raw action runs AND sandboxed code), not just ap_execute_action — otherwise a non-live
// `agent-evals` run could still execute ap_run_code against the developer's project.
const DISCOVERY_ONLY_NEUTRALIZED_TOOLS = new Set(['ap_execute_action', 'ap_run_code'])

// The only chat tools an unattended run keeps: reading the public web needs no one present.
const DELIVERY_MAX_ATTEMPTS = 5

export const executeAgentRunJob: JobHandler<ExecuteAgentRunJobData, FireAndForgetJobResult> = {
    jobType: WorkerJobType.EXECUTE_AGENT_RUN,
    async execute(ctx: JobContext, data: ExecuteAgentRunJobData): Promise<FireAndForgetJobResult> {
        const jobStartedAt = Date.now()
        const { conversationId, runId, projectId, platformId, userId, userMessage, modelName, files, promptOverride, dryRun, discoveryOnly, source: jobSource, flowRunId, waitpointId } = data
        const log = ctx.log.child({ conversation: { id: conversationId }, agentRun: { source: jobSource ?? AgentRunSource.CHAT }, ...spreadIfDefined('run', isNil(runId) ? undefined : { id: runId }) })

        const configuredTools = agentToolPolicy.withValidNames({ tools: data.tools ?? [] })
        const configuredFlowTools = agentToolPolicy.withValidNames({ tools: data.flowTools ?? [], reserved: configuredTools.map((tool) => tool.toolName) })
        const configuredPieceTools = configuredTools.filter(isPieceTool)
        const configuredKnowledgeBaseTools = configuredTools.filter(isKnowledgeBaseTool)
        const reportedTools = [...configuredPieceTools, ...configuredKnowledgeBaseTools]

        const sendEventWithRetry = ({ event }: { event: AgentEvent }) =>
            retryWithBackoff({
                fn: () => ctx.apiClient.sendAgentEvent({ userId, conversationId, runId, event }),
                log,
            })

        const abortController = new AbortController()

        let source = jobSource ?? AgentRunSource.CHAT
        let mcpClient: McpConnection['mcpClient'] = null
        let browserKit: BrowserToolKit | null = null
        let turnWallClockTimer: NodeJS.Timeout | undefined
        let testDeadlineTimer: NodeJS.Timeout | undefined
        let cancelCheckInterval: NodeJS.Timeout | undefined
        let heartbeatInterval: NodeJS.Timeout | undefined
        let runProvider: string | undefined
        let runModelId: string | undefined
        let tierFailureMessage: string | undefined
        let answer: AgentResult | undefined
        let configLoaded = false
        const structured: { output?: Record<string, unknown> } = {}

        let progressSequence = 0
        let warnedOnProgress = false
        const pushProgress = (output: AgentResult) => {
            if (isNil(flowRunId)) {
                return
            }
            progressSequence += 1
            const sequence = progressSequence
            tryCatch(async () => {
                const { error } = await tryCatch(() => ctx.apiClient.updateFlowStepProgress({ conversationId, flowRunId, output, sequence }))
                if (!isNil(error) && !warnedOnProgress) {
                    warnedOnProgress = true
                    log.warn({ error, flowRun: { id: flowRunId } }, '[executeAgentRun] Could not push step progress; the builder timeline may lag')
                }
            }).catch(() => undefined)
        }
        const reportFinal = (output: AgentResult) => pushProgress(output)
        const reportProgress = (uiParts: PersistedAgentPart[]) =>
            pushProgress(stepResultFrom({ prompt: userMessage, uiParts, timestamp: new Date().toISOString(), tools: reportedTools, stillRunning: true }))

        try {
            const config = await ctx.apiClient.getAgentConfig({
                conversationId, runId, platformId, userId, userMessage, modelName, files,
                ...spreadIfDefined('source', jobSource),
                ...spreadIfDefined('messageSource', data.messageSource),
                ...spreadIfDefined('pageContext', data.pageContext),
                ...spreadIfDefined('adminPageContext', data.adminPageContext),
                ...spreadIfDefined('agentId', data.agentId),
                ...spreadIfDefined('flowRunId', flowRunId),
                ...spreadIfDefined('waitpointId', waitpointId),
                ...spreadIfDefined('provider', data.provider),
                ...spreadIfDefined('providerConfigId', data.providerConfigId),
                ...spreadIfDefined('modelTierId', data.modelTierId),
                ...spreadIfDefined('projectId', projectId),
                ...spreadIfDefined('promptOverride', promptOverride),
                ...spreadIfDefined('dryRun', dryRun),
                ...spreadIfDefined('discoveryOnly', discoveryOnly),
            })

            configLoaded = true
            const { credentials } = config
            const { provider } = credentials
            const searchCredentials = config.searchCredentials ?? credentials
            const searchProviderConfigId = isNil(config.searchCredentials) ? config.providerConfigId : config.searchProviderConfigId
            const imageCredentials = config.imageCredentials ?? credentials
            const imageProviderConfigId = isNil(config.imageCredentials) ? config.providerConfigId : config.imageProviderConfigId
            runProvider = provider
            runModelId = config.modelId
            source = config.source
            const aiTools = config.aiTools
            const tavilySearchActive = !dryRun && !isNil(aiTools.webSearch)
            const providerSearchActive = !dryRun
                && !tavilySearchActive
                && aiUtils.supportsWebSearch(searchCredentials.provider)
            const billing: ActivepiecesAiBilling = {
                source: ActivepiecesAiConsumerSource.CHAT,
                platformId,
                projectId: config.projectId ?? projectId ?? null,
                conversationId,
                chat: { userId, turnIndex: config.previousUiMessages.length, tier: config.tier.id },
                context: usageContextOf({ source, data, agentId: data.agentId ?? config.agentId }),
            }
            wideEvent.set({
                ...spreadIfDefined('user', isNil(userId) ? undefined : { id: userId }),
                ...spreadIfDefined('project', isNil(billing.projectId) ? undefined : { id: billing.projectId }),
                agentRun: { source, tierId: config.platformTier?.id ?? config.tier.id, tierModel: config.modelId },
            })
            const metadata: ModelMetadata = { platformId, conversationId, runId, surface: source === AgentRunSource.AGENT || source === AgentRunSource.FLOW_STEP ? 'agent' : 'chat' }
            const model = aiUtils.createModel({
                credentials, modelId: config.modelId,
                metadata,
                billing,
                turnAlreadyCharged: true,
                ...spreadIfDefined('providerConfigId', config.providerConfigId),
            })
            const fastModel = aiUtils.createModel({
                credentials, modelId: config.fastModelId,
                metadata,
                billing,
                turnAlreadyCharged: true,
                ...spreadIfDefined('providerConfigId', config.providerConfigId),
            })
            const turnModels = turnModelsFor({ config, model, billing, metadata })
            const fastTurnModel: TurnModel | undefined = isNil(config.platformTier)
                ? { model: fastModel, provider, modelId: config.fastModelId, thinkingBudget: config.tier.thinkingBudget }
                : isNil(config.fastCandidate) ? undefined : candidateTurnModel({ candidate: config.fastCandidate, billing, metadata })
            let answering: TurnModel = turnModels[0]
            const runKey = (): RunKey => ({ provider: answering.provider, providerConfigId: answering.key?.providerConfigId ?? config.providerConfigId, modelId: answering.modelId })

            log.info({ provider, model: { id: config.modelId }, tier: { id: config.tier.id }, dryRun: dryRun ?? false, tavilySearchActive, providerSearchActive }, '[executeAgentRun] Chat config loaded')

            const batchTracker = createBatchProgressTracker()
            const eventEmitter = batchTracker.wrap({
                eventEmitter: agentWorkerTools.createEventEmitter({
                    sendEvent: (input) => ctx.apiClient.sendAgentEvent({ ...input, runId }),
                    userId,
                    conversationId,
                    log,
                }),
            })

            // dryRun (playground): skip MCP and don't execute tools, so the run has no side effects.
            const connection: McpConnection = dryRun
                ? { mcpClient: null, mcpToolSet: {} }
                : await agentMcpClient.connect({ mcpCredentials: config.mcpCredentials, conversationId, log })
            mcpClient = connection.mcpClient
            const mcpToolSet = connection.mcpToolSet

            const configuredMcpTools = configuredTools.filter(isMcpTool)

            // Absolute backstop: guarantees the turn tears down even if every finer-grained
            // signal misses. Routes through the same abortController as user-cancel and the
            // idle watchdog, so it lands in the existing cancel-save branch (status → IDLE).
            turnWallClockTimer = setTimeout(() => {
                log.error({ conversation: { id: conversationId }, maxTurnMs: MAX_AGENT_TURN_WALL_CLOCK_MS }, 'Chat turn exceeded max wall-clock — aborting')
                agentAbort.abortTurn({ abortController, reason: AgentAbortReason.WALL_CLOCK })
            }, MAX_AGENT_TURN_WALL_CLOCK_MS)

            const testDeadline = source === AgentRunSource.FLOW_STEP && data.environment === AiUsageEnvironment.TESTING
                ? jobStartedAt + AGENT_STEP_TEST_TIMEOUT_MS - TEST_DEADLINE_MARGIN_MS
                : undefined
            testDeadlineTimer = isNil(testDeadline)
                ? undefined
                : setTimeout(() => {
                    log.warn({ conversation: { id: conversationId }, testTimeoutMs: AGENT_STEP_TEST_TIMEOUT_MS }, '[executeAgentRun] Flow step test run reached its deadline — aborting')
                    abortController.abort()
                }, testDeadline - Date.now())

            const checkCancelled = async () => {
                const { data: response } = await tryCatch(() => ctx.apiClient.executeAgentTool({
                    toolName: '__cancel_check', toolInput: { conversationId, runId }, platformId, userId, source,
                }))
                if (response?.result === true) {
                    agentAbort.abortTurn({ abortController, reason: agentAbort.parseReason(response.cancelReason) })
                }
            }

            cancelCheckInterval = source !== AgentRunSource.FLOW_STEP
                ? setInterval(() => {
                    checkCancelled().catch(() => {})
                }, 3_000)
                : undefined

            // Continuous liveness signal for the entire turn — covers long tool/LLM steps and
            // approval waits alike, not just gaps between AI-SDK steps. Refreshes connected
            // clients' last-chunk clock (empty keepalive chunk) AND the server-side `updated`
            // timestamp, so a slow-but-live turn is never reclaimed as stale by either the
            // client stale-check or the server's getConversationOrThrow stale-recovery.
            const sendHeartbeat = () => {
                tryCatch(() => ctx.apiClient.sendAgentEvent({
                    userId, conversationId, runId,
                    event: { type: AgentEventType.CHUNK, data: [] },
                })).catch(() => undefined)
                tryCatch(() => ctx.apiClient.heartbeatAgentConversation({ conversationId, runId })).catch(() => undefined)
            }
            heartbeatInterval = setInterval(sendHeartbeat, HEARTBEAT_INTERVAL_MS)

            const phaseState: { phase: AgentPhase } = { phase: 'discovery' }
            const taintState = agentWorkerTools.createTaintState({ carried: source === AgentRunSource.FLOW_STEP || agentWorkerTools.previousReplyReadData(config.previousUiMessages) })
            if (config.readsData === true) {
                taintState.tainted = true
            }

            const readImage = async (fileId: string) => toResolvedAiFile({
                stored: await ctx.apiClient.readAgentFile({ platformId, conversationId, fileId, ...spreadIfDefined('projectId', projectId ?? undefined) }),
            })
            const imageGenerator = pickImageGenerator({ falApiKey: aiTools.imageGeneration?.apiKey, imageModelId: config.imageModelId, credentials: imageCredentials, providerConfigId: imageProviderConfigId, billing, readImage })
            const egressAllowedSites = source === AgentRunSource.CHAT ? null : browserRequestGuard.confineSites(data.browserAllowedDomains)
            const provenance = urlProvenance.create({
                knownTexts: [userMessage, ...userTextsOf(config.messages), promptOverride?.system ?? '', data.browserPolicy?.startUrl ?? ''],
                allowedSites: egressAllowedSites,
            })
            const guardsEgress = data.browser === true
            const webTools: ToolSet = dryRun ? {} : {
                ...agentWorkerTools.createWebTools({ taintState, allowedSites: egressAllowedSites, strict: guardsEgress }),
                ...(aiTools.webSearch ? agentWorkerTools.createSearchTools({ webSearch: aiTools.webSearch, taintState }) : {}),
                ...(providerSearchActive ? agentWorkerTools.createProviderSearchTools({
                    search: (request) => aiUtils.searchWeb({ ...request, credentials: searchCredentials, modelId: config.searchModelId ?? config.fastModelId, billing, turnAlreadyCharged: true, ...spreadIfDefined('providerConfigId', searchProviderConfigId) }),
                    billedAtCost: searchCredentials.provider === AIProviderName.ACTIVEPIECES,
                    taintState,
                }) : {}),
                ...(aiTools.webScraping ? agentWorkerTools.createScrapeTools({ scraping: aiTools.webScraping, taintState, allowedSites: egressAllowedSites }) : {}),
                ...(imageGenerator && !discoveryOnly ? agentWorkerTools.createImageTools({
                    ...imageGenerator,
                    conversationImages: imagesInConversation(config.previousUiMessages),
                    saveFile: ({ data, mediaType, fileName }) => ctx.apiClient.saveAgentFile({ platformId, conversationId, data, mediaType, ...spreadIfDefined('projectId', projectId ?? undefined), ...spreadIfDefined('fileName', fileName) }),
                    emitImage: eventEmitter.emitImageGenerated,
                }) : {}),
            }

            const browserMode = browserRunMode.modeOf({ source, browser: data.browser === true, denied: data.browserDenied === true, attended: data.attended === true, dryRun: dryRun ?? false, discoveryOnly: discoveryOnly ?? false })
            browserKit = isNil(browserMode)
                ? null
                : await prepareBrowserToolsSafely({
                    ctx, conversationId, platformId, userId, projectId: projectId ?? null, taintState, log, runId, mode: browserMode,
                    deadline: testDeadline,
                    allowedDomains: source === AgentRunSource.CHAT ? undefined : egressAllowedSites ?? data.browserAllowedDomains,
                    policy: data.browserPolicy ?? null,
                    provenance,
                })
            const browserNote = isNil(browserKit) || isNil(browserMode) ? null : await browserTurnNote({ apiClient: ctx.apiClient, conversationId, platformId, userId, mode: browserMode, policy: data.browserPolicy ?? null })
            const contextNotes: ModelMessage[] = [browserNote].flatMap(content => isNil(content) ? [] : [{ role: 'user', content }])

            const allTools = buildToolSet({
                browserKit,
                provenance,
                guardsEgress,
                egressApproval: data.browserPolicy?.approval ?? null,
                runKey,
                knowledgeBaseKey: isNil(config.platformTier) ? { provider, providerConfigId: config.providerConfigId } : {},
                ctx, eventEmitter, log, taintState, mcpToolSet, webTools,
                projects: config.projects, projectId, conversationId, runId, ...spreadIfDefined('flowRunId', flowRunId), platformId, userId, userEmail: config.userEmail,
                dryRun: dryRun ?? false, discoveryOnly: discoveryOnly ?? false,
                emailEnabled: config.emailEnabled,
                agentsAvailable: config.agentsAvailable,
                abortSignal: abortController.signal,
                source,
                attended: data.attended === true,
                configuredPieceTools,
                configuredFlowTools,
                configuredKnowledgeBaseTools,
                structuredOutput: data.structuredOutput ?? [],
                captureStructured: (output) => {
                    structured.output = output
                },
            })

            const saveFullOutput: SaveFullOutput = async ({ json, fileName }) => {
                const saved = await ctx.apiClient.saveAgentFile({ platformId, conversationId, data: Buffer.from(json, 'utf8'), mediaType: 'application/json', fileName, ...spreadIfDefined('projectId', projectId ?? config.projects[0]?.id) })
                return saved.fileId
            }

            const creditsLeftFor = creditLedger.create({
                creditsLeft: (pendingCredits) => ctx.apiClient.agentCreditsLeft({ platformId, conversationId, pendingCredits }),
                messageCredits: chatBilling.creditsForTurn({ provider, toolCalls: [] }).messageCredits,
            })

            const thinkingStartTime = Date.now()

            const autoTitlePromise = agentTitle.generateIfFirstTurn({
                model: fastTurnModel?.model ?? model, userMessage, previousUiMessages: config.previousUiMessages as unknown[], log, conversationId, abortSignal: abortController.signal,
            })

            const turn = await agentMcpClient.withStepMcpTools({
                tools: configuredMcpTools,
                skip: (dryRun ?? false) || (discoveryOnly ?? false),
                log,
                run: (stepMcpToolSet) => {
                    const baseTools = agentWorkerTools.wrapToolsWithUserWaitBarrier({ tools: { ...allTools, ...agentWorkerTools.wrapToolsWithTaint({ tools: stepMcpToolSet, taintState }) } })
                    const taskTools = createTaskSubagentTools({
                        tools: baseTools, guides: config.guides, models: turnModels, researchModels: isNil(fastTurnModel) ? turnModels : [fastTurnModel], tier: config.tier,
                        taskPrompt: config.taskSystemPrompt, creditsLeftFor, eventEmitter, abortSignal: abortController.signal, log, saveFullOutput,
                        beginTask: (input) => ctx.apiClient.beginAgentTask({ platformId, conversationId, ...input }),
                        finishTask: (input) => ctx.apiClient.finishAgentTask({ platformId, conversationId, ...input }),
                    })
                    const mergedTools = { ...baseTools, ...taskTools }
                    const allToolNames = Object.keys(mergedTools)
                    log.info({ toolCount: allToolNames.length, mcpToolCount: Object.keys(mcpToolSet).length, phase: phaseState.phase }, '[executeAgentRun] Tool set assembled')
                    log.debug({ toolNames: allToolNames }, '[executeAgentRun] Tool set details')

                    return runAgentTurn({
                        ...spreadIfDefined('stepCeiling', data.maxSteps),
                        saveFullOutput,
                        creditsLeft: creditsLeftFor(MAIN_RUN_CREDIT_KEY),
                        models: turnModels,
                        fastModel: firstStepUsesFastModel({ source, dryRun, runsASavedAgent: !isNil(data.promptOverride) }) ? fastTurnModel : undefined,
                        onStepModel: (stepModel) => {
                            if (isNil(stepModel.key)) {
                                return
                            }
                            answering = stepModel
                            runProvider = stepModel.provider
                            runModelId = stepModel.modelId
                        },
                        onModelOutcome: ({ turnModel, signal }) => {
                            if (isNil(turnModel.key)) {
                                return
                            }
                            ctx.apiClient.reportAiKeyOutcome({ platformId, providerConfigId: turnModel.key.providerConfigId, signal }).catch(() => undefined)
                        },
                        systemPrompt: config.systemPrompt,
                        messages: [...config.messages as ModelMessage[], ...contextNotes],
                        ...spreadIfDefined('stopWhen', !isNil(browserKit) && browserMode === BrowserRunMode.CHAT ? [isLoopFinished(), browserRunMode.stopOnRequestUser] : undefined),
                        tools: mergedTools,
                        allToolNames,
                        tier: config.tier,
                        phaseState,
                        ...spreadIfDefined('skills', skillsFor({ source, guides: config.guides })),
                        abortSignal: abortController.signal,
                        log,
                        sinks: {
                            drainStream: (result) => streamChunksToClient({
                                result, ctx, userId, conversationId, runId, log,
                                holdErrorChunks: !isNil(config.platformTier),
                                abortSignal: abortController.signal,
                                onStreamIdle: (reason) => {
                                    const fields = { conversation: { id: conversationId }, idleMs: STREAM_IDLE_REPORT_MS, reason }
                                    if (reason === 'idle') {
                                        log.warn(fields, 'Chat stream idle with nothing in flight — turn continues (monitoring signal)')
                                    }
                                    else {
                                        log.info(fields, 'Chat stream quiet while work is in flight — turn continues (monitoring signal)')
                                    }
                                },
                            }),
                            onProgress: ({ uiParts, responseMessages }) => {
                                retryWithBackoff({
                                    fn: () => ctx.apiClient.updateAgentProgress({
                                        conversationId,
                                        runId,
                                        turn: {
                                            baseMessageCount: config.allMessages.length,
                                            messages: responseMessages,
                                            baseUiMessageCount: config.previousUiMessages.length,
                                            uiMessages: [
                                                { role: PersistedAgentRole.ASSISTANT, parts: uiParts, thinkingDurationMs: Date.now() - thinkingStartTime, tainted: taintState.readInThisReply() },
                                            ],
                                        },
                                    }),
                                    maxAttempts: 2,
                                    log,
                                }).catch(() => undefined)
                                reportProgress(uiParts)
                            },
                        },
                    })
                },
            })

            const { uiParts: turnParts, accumulatedResponseMessages, streamError, truncatedAfterRetries, budgetExceeded, creditsExhausted, continuations, usage, totalInputTokens, totalOutputTokens } = turn
            const uiParts = batchTracker.withMissingParts({ uiParts: turnParts })

            if (abortController.signal.aborted) {
                if (streamError) {
                    log.warn({ error: streamError, conversation: { id: conversationId } }, 'Stream error occurred during abort')
                }
                log.info({ conversation: { id: conversationId }, completedSteps: accumulatedResponseMessages.length }, 'Chat agent turn aborted')
                const thinkingDurationMs = Date.now() - thinkingStartTime
                const cancelSavePayload = {
                    conversationId,
                    runId,
                    messages: [...(config.allMessages as ModelMessage[]), ...accumulatedResponseMessages],
                    uiMessages: [
                        ...(config.previousUiMessages as PersistedAgentMessage[]),
                        ...(uiParts.length > 0 ? [{ role: PersistedAgentRole.ASSISTANT, parts: uiParts, thinkingDurationMs, toolDurationMs: turn.toolDurationMs, tainted: taintState.readInThisReply() }] : []),
                    ],
                    ...answeredByOf({ answeredBy: turn.answeredBy }),
                    stopped: true,
                }
                const { error: cancelSaveError } = await tryCatch(() => ctx.apiClient.saveAgentMessages(cancelSavePayload))
                if (cancelSaveError) {
                    log.warn({ error: cancelSaveError, conversation: { id: conversationId } }, 'Cancel save failed, retrying')
                    await new Promise((resolve) => setTimeout(resolve, 1_000))
                    const { error: retryError } = await tryCatch(() => ctx.apiClient.saveAgentMessages(cancelSavePayload))
                    if (retryError) {
                        log.error({ error: retryError, conversation: { id: conversationId } }, 'Cancel save retry also failed')
                    }
                }
                const stoppedResult = stepResultFrom({ prompt: userMessage, uiParts, timestamp: new Date().toISOString(), tools: reportedTools, structuredOutput: structured.output, failure: 'The agent run was stopped before it finished' })
                reportFinal(stoppedResult)
                await releaseFlowStep({ ctx, conversationId, flowRunId, waitpointId, output: stoppedResult, source, log })
                await sendEventWithRetry({
                    event: { type: AgentEventType.FINISHED, data: { conversationId } },
                })
                return { kind: JobResultKind.FIRE_AND_FORGET, status: EngineResponseStatus.OK }
            }

            if (streamError) {
                tierFailureMessage = turn.allModelsFailed && !isNil(config.platformTier)
                    ? `All ${turnModels.length} models in tier ${config.platformTier.name} failed (${turnModels.map((candidate) => candidate.modelId).join(', ')}). Last error: ${apErrorOf(streamError)?.message ?? formatPieceError(streamError).message}`
                    : undefined
                if (uiParts.length > turnParts.length) {
                    await tryCatch(() => ctx.apiClient.updateAgentProgress({
                        conversationId,
                        runId,
                        turn: {
                            baseMessageCount: config.allMessages.length,
                            messages: accumulatedResponseMessages,
                            baseUiMessageCount: config.previousUiMessages.length,
                            uiMessages: [
                                { role: PersistedAgentRole.ASSISTANT, parts: uiParts, thinkingDurationMs: Date.now() - thinkingStartTime, tainted: taintState.readInThisReply() },
                            ],
                        },
                    }))
                }
                throw streamError
            }

            const autoTitle = await autoTitlePromise
            const taskTokens = taskTokensOf({ parts: uiParts })

            log.info({
                conversation: { id: conversationId },
                continuations,
                inputTokens: totalInputTokens,
                outputTokens: totalOutputTokens,
                ...spreadIfDefined('cacheReadTokens', usage?.inputTokenDetails?.cacheReadTokens),
                ...spreadIfDefined('cacheWriteTokens', usage?.inputTokenDetails?.cacheWriteTokens),
                provider: turn.answeredBy.provider,
                model: { id: turn.answeredBy.modelId },
                finishReason: turn.finishReason,
                truncatedAfterRetries,
                taskInputTokens: taskTokens.input,
                taskOutputTokens: taskTokens.output,
            }, 'Chat message completed')

            const thinkingDurationMs = Date.now() - thinkingStartTime
            const savePayload = {
                conversationId,
                runId,
                messages: [...(config.allMessages as ModelMessage[]), ...accumulatedResponseMessages],
                uiMessages: [
                    ...(config.previousUiMessages as PersistedAgentMessage[]),
                    ...(uiParts.length > 0 ? [{ role: PersistedAgentRole.ASSISTANT, parts: uiParts, thinkingDurationMs, toolDurationMs: turn.toolDurationMs, tainted: taintState.readInThisReply() }] : []),
                ],
                ...spreadIfDefined('title', autoTitle),
                ...spreadIfDefined('modelName', isNil(data.modelName) && isNil(config.platformTier) ? config.tier.id : undefined),
                ...answeredByOf({ answeredBy: turn.answeredBy }),
            }
            await retryWithBackoff({ fn: () => ctx.apiClient.saveAgentMessages(savePayload), description: 'Saving the transcript', throwOnExhausted: true, log })

            const missingOutput = (data.structuredOutput ?? []).length > 0 && isNil(structured.output)
            const failure = incompleteReason({ truncatedAfterRetries, budgetExceeded, creditsExhausted, missingOutput })
            answer = stepResultFrom({ prompt: userMessage, uiParts, timestamp: new Date().toISOString(), tools: reportedTools, structuredOutput: structured.output, failure })

            if (autoTitle) {
                await sendEventWithRetry({
                    event: { type: AgentEventType.TITLE_UPDATE, data: { title: autoTitle } },
                })
            }

            if (truncatedAfterRetries) {
                await sendEventWithRetry({
                    event: { type: AgentEventType.ERROR, data: { message: 'The response was cut off because it reached the output limit. Send "continue" to pick up where it left off.' } },
                })
            }

            if (budgetExceeded) {
                await sendEventWithRetry({
                    event: { type: AgentEventType.ERROR, data: { message: 'This turn reached its usage limit and was stopped to prevent runaway cost. Your progress is saved — send a new message to continue.' } },
                })
            }

            if (creditsExhausted) {
                await sendEventWithRetry({
                    event: { type: AgentEventType.ERROR, data: { message: 'You ran out of credits, so this message stopped early. Your progress is saved. Add credits, then send a new message to continue.' } },
                })
            }

            await sendEventWithRetry({
                event: { type: AgentEventType.FINISHED, data: { conversationId } },
            })
        }
        catch (err) {
            if (apErrorOf(err)?.code === ErrorCode.AGENT_RUN_SUPERSEDED) {
                log.info({ conversation: { id: conversationId }, run: { id: runId } }, '[executeAgentRun] Run superseded by a newer message, exiting quietly')
                return { kind: JobResultKind.FIRE_AND_FORGET, status: EngineResponseStatus.OK }
            }
            const configLostToDisconnect = source === AgentRunSource.FLOW_STEP && !configLoaded && err instanceof RpcTimeoutError && err.disconnected
            if (configLostToDisconnect) {
                log.warn({ error: err, conversation: { id: conversationId }, run: { id: runId } }, '[executeAgentRun] Config response lost in transit, leaving the step to the redelivered copy or the stale sweep')
                return { kind: JobResultKind.FIRE_AND_FORGET, status: EngineResponseStatus.OK }
            }
            const errorClass = classifyAgentRunError({ error: err, provider: runProvider })
            log[errorClass === 'internal' ? 'error' : 'warn']({ error: err, conversation: { id: conversationId }, provider: runProvider, model: { id: runModelId }, agentRun: { errorClass, source } }, '[executeAgentRun] Agent job failed')
            const errorMessage = apErrorOf(err)?.message ?? formatPieceError(err).message
            const isCreditError = errorClass === 'credit'
            // "User not found" is OpenRouter refusing a key, and reads like a missing account.
            const clientMessage = !isNil(tierFailureMessage)
                ? tierFailureMessage
                : !isCreditError && isTransientFailureText(errorMessage)
                    ? 'The AI provider is temporarily unavailable. Please try again in a moment.'
                    : isCreditError || isNil(runProvider)
                        ? errorMessage
                        : `${runProvider}${isNil(runModelId) ? '' : ` (${runModelId})`}: ${errorMessage}`
            const failedResult = { ...(answer ?? stepResultFrom({ prompt: userMessage, uiParts: [], timestamp: new Date().toISOString(), tools: reportedTools, structuredOutput: structured.output, failure: clientMessage })), failure: clientMessage }
            reportFinal(failedResult)
            const { error: releaseError } = await tryCatch(() => releaseFlowStep({ ctx, conversationId, flowRunId, waitpointId, output: failedResult, source, log }))
            // Empty arrays here mean "mark this turn ERROR" — they do NOT wipe history. The
            // saveAgentMessages handler's no-shrink guard preserves whatever was persisted
            // incrementally (updateAgentProgress) and only flips status, so an errored turn keeps
            // its prior context instead of resetting the conversation.
            await ctx.apiClient.saveAgentMessages({
                conversationId, runId, messages: [], uiMessages: [],
                failure: { message: clientMessage, ...(configLoaded ? {} : { userMessage }) },
            }).catch(() => {})
            await sendEventWithRetry({
                event: { type: AgentEventType.ERROR, data: { message: clientMessage, ...spreadIfDefined('code', isCreditError ? ErrorCode.QUOTA_EXCEEDED : undefined) } },
            })
            await sendEventWithRetry({
                event: { type: AgentEventType.FINISHED, data: { conversationId } },
            })
            if (errorClass !== 'internal') {
                if (isNil(releaseError)) {
                    return { kind: JobResultKind.FIRE_AND_FORGET, status: EngineResponseStatus.USER_FAILURE }
                }
                throw releaseError
            }
            throw err
        }
        finally {
            clearTimeout(turnWallClockTimer)
            clearTimeout(testDeadlineTimer)
            clearInterval(cancelCheckInterval)
            clearInterval(heartbeatInterval)
            if (mcpClient) {
                await mcpClient.close().catch((closeErr: unknown) => {
                    log.warn({ error: closeErr }, 'Failed to close MCP client')
                })
            }
            if (browserKit) {
                await browserKit.close().catch((closeErr: unknown) => {
                    log.warn({ error: closeErr }, 'Failed to close the browser tools')
                })
            }
        }

        if (!isNil(answer)) {
            reportFinal(answer)
        }
        await releaseFlowStep({ ctx, conversationId, flowRunId, waitpointId, output: answer, source, log })
        return { kind: JobResultKind.FIRE_AND_FORGET, status: EngineResponseStatus.OK }
    },
}

function answeredByOf({ answeredBy }: { answeredBy: TurnModel }): Pick<SaveAgentMessagesRequest, 'answeredBy'> {
    return { answeredBy: { provider: answeredBy.provider, modelId: answeredBy.modelId } }
}

function usageContextOf({ source, data, agentId }: { source: AgentRunSource, data: ExecuteAgentRunJobData, agentId: string | undefined }): AiCallContext {
    const origin = AGENT_RUN_USAGE_ORIGIN[source]
    const environment = source === AgentRunSource.AGENT_BUILDER ? AiUsageEnvironment.TESTING : data.environment ?? AiUsageEnvironment.PRODUCTION
    return { origin, environment, ...spreadIfDefined('agentId', agentId), ...spreadIfDefined('flowId', data.flowId), ...spreadIfDefined('flowRunId', data.flowRunId) }
}

function turnModelsFor({ config, model, billing, metadata }: { config: AgentConfigResponse, model: LanguageModel, billing: ActivepiecesAiBilling, metadata: ModelMetadata }): [TurnModel, ...TurnModel[]] {
    const single: TurnModel = { model, provider: config.credentials.provider, modelId: config.modelId, thinkingBudget: config.tier.thinkingBudget }
    if (isNil(config.candidates) || config.candidates.length === 0) {
        return [single]
    }
    const [first, ...rest] = config.candidates
    return [
        { ...candidateTurnModel({ candidate: first, billing }), model },
        ...rest.map((candidate) => candidateTurnModel({ candidate, billing, metadata })),
    ]
}

function candidateTurnModel({ candidate, billing, metadata }: { candidate: AgentModelCandidate, billing: ActivepiecesAiBilling, metadata?: ModelMetadata }): TurnModel {
    return {
        model: aiUtils.createModel({ credentials: candidate, modelId: candidate.modelId, billing, turnAlreadyCharged: true, providerConfigId: candidate.providerConfigId, ...spreadIfDefined('metadata', metadata) }),
        provider: candidate.provider,
        modelId: candidate.modelId,
        thinkingBudget: candidate.thinkingBudget,
        key: { providerConfigId: candidate.providerConfigId, status: candidate.status },
    }
}

function incompleteReason({ truncatedAfterRetries, budgetExceeded, creditsExhausted, missingOutput }: { truncatedAfterRetries: boolean, budgetExceeded: boolean, creditsExhausted: boolean, missingOutput: boolean }): string | undefined {
    if (truncatedAfterRetries) {
        return 'The response reached the output limit before the agent finished'
    }
    if (budgetExceeded) {
        return 'The run reached its usage limit and was stopped'
    }
    if (creditsExhausted) {
        return 'The run ran out of credits and was stopped'
    }
    if (missingOutput) {
        return 'The agent finished without reporting its output fields'
    }
    return undefined
}


async function releaseFlowStep({ ctx, conversationId, flowRunId, waitpointId, output, source, log }: {
    ctx: JobContext
    conversationId: string
    flowRunId?: string
    waitpointId?: string
    output: unknown
    source: AgentRunSource
    log: JobContext['log']
}): Promise<void> {
    if (isNil(flowRunId) || isNil(waitpointId)) {
        if (source === AgentRunSource.FLOW_STEP) {
            log.error({ flowRun: isNil(flowRunId) ? undefined : { id: flowRunId }, waitpoint: isNil(waitpointId) ? undefined : { id: waitpointId } }, '[executeAgentRun] Flow-step run has nothing to release; the flow will stay paused')
        }
        return
    }
    await retryWithBackoff({
        fn: () => ctx.apiClient.resumeFlowStep({ conversationId, flowRunId, waitpointId, output }),
        maxAttempts: DELIVERY_MAX_ATTEMPTS,
        description: 'Handing the result back to the flow',
        throwOnExhausted: true,
        log: log.child({ flowRun: { id: flowRunId }, waitpoint: { id: waitpointId } }),
    })
}


function skillsFor({ source, guides }: { source: AgentRunSource, guides: Record<string, string> }): { surface: SkillSurface, guides: Record<string, string> } | undefined {
    const surface = agentToolSkills.surfaceFor({ source })
    return isNil(surface) ? undefined : { surface, guides }
}

function isPieceTool(tool: AgentTool): tool is AgentPieceTool {
    return tool.type === AgentToolType.PIECE
}

function isMcpTool(tool: AgentTool): tool is AgentMcpTool {
    return tool.type === AgentToolType.MCP
}

function isKnowledgeBaseTool(tool: AgentTool): tool is AgentKnowledgeBaseTool {
    return tool.type === AgentToolType.KNOWLEDGE_BASE
}

function imagesInConversation(uiMessages: unknown[]): { fileId: string, description: string }[] {
    return uiMessages.flatMap((message) => PersistedAgentMessageSchema.safeParse(message).data?.parts ?? [])
        .flatMap((part) => part.type === PersistedAgentPartType.IMAGE ? [{ fileId: part.fileId, description: part.prompt ?? part.title ?? 'image' }] : [])
}

function pickImageGenerator({ falApiKey, imageModelId, credentials, providerConfigId, billing, readImage }: {
    falApiKey: string | undefined
    imageModelId: string | undefined
    credentials: AiProviderCredentials
    providerConfigId: string | undefined
    billing: ActivepiecesAiBilling
    readImage: ImageToolParams['readImage']
}): Pick<ImageToolParams, 'generate' | 'billedAtCost' | 'readImage'> | undefined {
    if (!isNil(falApiKey)) {
        return { generate: agentWorkerTools.falImageGenerator({ apiKey: falApiKey }), billedAtCost: false }
    }
    if (isNil(imageModelId)) {
        return undefined
    }
    return {
        generate: agentWorkerTools.providerImageGenerator({ credentials, providerConfigId, modelId: imageModelId, billing }),
        billedAtCost: credentials.provider === AIProviderName.ACTIVEPIECES,
        readImage,
    }
}

function buildToolSet({ browserKit, provenance, guardsEgress, egressApproval, ctx, eventEmitter, log, taintState, mcpToolSet, webTools, projects, projectId, conversationId, flowRunId, runId, platformId, userId, userEmail, dryRun, discoveryOnly, emailEnabled, agentsAvailable, abortSignal, source, attended, runKey, knowledgeBaseKey, configuredPieceTools, configuredFlowTools, configuredKnowledgeBaseTools, structuredOutput, captureStructured }: {
    browserKit: BrowserToolKit | null
    provenance: UrlProvenance
    guardsEgress: boolean
    egressApproval: AgentBrowserApproval | null
    ctx: JobContext
    runKey: () => RunKey
    knowledgeBaseKey: { provider?: AIProviderName, providerConfigId?: string }
    eventEmitter: ReturnType<typeof agentWorkerTools.createEventEmitter>
    log: JobContext['log']
    taintState: TaintState
    mcpToolSet: Record<string, unknown>
    webTools: ToolSet
    projects: Array<{ id: string, displayName: string, type: string }>
    projectId: string | null
    conversationId: string
    flowRunId?: string
    runId?: string
    platformId: string
    userId: string
    userEmail: string
    dryRun: boolean
    discoveryOnly: boolean
    emailEnabled: boolean
    agentsAvailable: boolean
    abortSignal: AbortSignal
    configuredPieceTools: AgentPieceTool[]
    configuredFlowTools: ResolvedAgentFlowTool[]
    configuredKnowledgeBaseTools: AgentKnowledgeBaseTool[]
    structuredOutput: AgentOutputField[]
    captureStructured: (output: Record<string, unknown>) => void
    source: AgentRunSource
    attended: boolean
}): ToolSet {
    const declines = declinedActions.create({ eventEmitter })
    const toolEventEmitter = declines.eventEmitter
    const brokenConnectors = new Set<string>()

    const executeCrossProjectTool = async (toolName: string, toolInput: Record<string, unknown>) => {
        if (dryRun) {
            return { preview: true, message: `Tool "${toolName}" was not executed (prompt playground preview).` }
        }
        // Discovery-only eval: real discovery/reads still run, but neutralize the side-effecting
        // execute so we can measure how the agent reaches a runnable call without firing it.
        if (discoveryOnly && DISCOVERY_ONLY_NEUTRALIZED_TOOLS.has(toolName)) {
            return { content: [{ type: 'text', text: `🧪 Discovery-only run — ${toolName} was not executed. The agent reached a runnable call.` }] }
        }
        const response = await ctx.apiClient.executeAgentTool({ toolName, toolInput, platformId, userId, source, conversationId, ...spreadIfDefined('runId', runId) })
        return response.result
    }

    const waitForApproval = async ({ gateId, timeoutMs }: { gateId: string, timeoutMs?: number }): Promise<GateDecision> => {
        if (source === AgentRunSource.FLOW_STEP) {
            return { outcome: 'declined' }
        }
        // Auto-resolve in dry-run (playground) and discovery-only (eval): there's no UI to click
        // approve, so a real wait would stall the entire turn for APPROVAL_TIMEOUT_MS.
        if (dryRun || discoveryOnly) {
            return { outcome: 'approved' }
        }
        return pollForDecision({ gateId, timeoutMs })
    }

    const pollForDecision = async ({ gateId, timeoutMs }: { gateId: string, timeoutMs?: number }): Promise<GateDecision> => {
        if (declines.isDeclined(gateId)) {
            return { outcome: 'declined' }
        }
        const deadline = Date.now() + (timeoutMs ?? APPROVAL_TIMEOUT_MS)
        while (Date.now() < deadline) {
            // A preempted/cancelled turn must stop waiting immediately instead of
            // holding the gate for up to APPROVAL_TIMEOUT_MS — frees the MCP client
            // and lets the turn tear down promptly.
            if (abortSignal.aborted) {
                return { outcome: 'aborted' }
            }
            const remainingMs = deadline - Date.now()
            if (remainingMs <= 0) break
            const blockMs = Math.min(remainingMs, APPROVAL_BLOCK_MS)
            const { data: response, error } = await tryCatch(() => Promise.race([
                ctx.apiClient.executeAgentTool({
                    toolName: '__approval_wait', toolInput: { gateId, timeoutMs: blockMs }, platformId, userId, source, conversationId,
                }),
                waitForAbort(abortSignal).then(() => ({ result: 'aborted' as const })),
            ]))
            if (abortSignal.aborted || response?.result === 'aborted') {
                return { outcome: 'aborted' }
            }
            if (error) {
                log.warn({ error, gateId }, 'Approval wait RPC failed, retrying')
                await new Promise((resolve) => setTimeout(resolve, 1_000))
                continue
            }
            if (response.result !== 'pending') {
                const decision = response.result as { approved: boolean, payload?: Record<string, unknown> }
                declines.recordDecision({ gateId, approved: decision.approved })
                return { outcome: decision.approved ? 'approved' : 'declined', payload: decision.payload }
            }
        }
        return { outcome: 'timeout' }
    }

    // Restore the conversation's already-chosen project so a continued turn doesn't
    // lose context and re-hit "No project selected"; otherwise default to the user's first
    // project (getAgentConfig persists the same default) so the agent never starts project-less.
    const persistedProjectId = !isNil(projectId) && projects.some((p) => p.id === projectId) ? projectId : null
    const projectState: { projectId: string | null } = { projectId: persistedProjectId ?? projects[0]?.id ?? null }
    // Once the user picks a connection for a piece, that pick is authoritative for the rest of
    // the turn — injected as `auth` into piece-introspection tools so the model can't resolve
    // props/dropdowns against a guessed externalId. Keyed by normalized piece name.
    const selectedConnectionByPiece = new Map<string, string>()
    const actionProgressGuard = agentWorkerTools.createProgressGuard()
    const localTools = agentWorkerTools.createLocalTools({
        onSetProjectContext: async (projectId) => {
            const { error } = await tryCatch(() => ctx.apiClient.updateProjectContext({ conversationId, runId, projectId, provider: runKey().provider, providerConfigId: runKey().providerConfigId }))
            if (!isNil(error)) {
                log.warn({ error, conversation: { id: conversationId }, project: projectId ? { id: projectId } : undefined }, '[executeAgentRun] Refused a project switch')
                return { success: false, error: 'Could not switch to that project on this chat — the model this chat runs on is not available there. Start a new chat in that project instead.' }
            }
            projectState.projectId = projectId
            return { success: true }
        },
        projects,
    })
    const storePendingGate = async ({ gateId, toolName: gateTool, displayName, toolInput: gateInput, adminChange }: {
        gateId: string
        toolName: string
        displayName: string
        toolInput: Record<string, unknown>
        adminChange?: AdminChangeSummary
    }) => {
        await tryCatch(() => ctx.apiClient.executeAgentTool({
            toolName: '__store_pending_gate',
            toolInput: { conversationId, runId, gateId, toolName: gateTool, displayName, toolInput: gateInput, ...spreadIfDefined('taskTitle', taskContext.currentTitle()), ...spreadIfDefined('adminChange', adminChange) },
            platformId, userId, source, conversationId,
        }))
    }

    const isDeclaredReadOnly = async ({ pieceName, actionName }: { pieceName: string, actionName: string }): Promise<boolean | undefined> => {
        const { result } = await ctx.apiClient.executeAgentTool({ toolName: '__action_read_only', toolInput: { pieceName, actionName }, platformId, userId, source, conversationId })
        return typeof result === 'boolean' ? result : undefined
    }

    const actionRequiresAuth = async ({ pieceName, actionName }: { pieceName: string, actionName: string }): Promise<boolean | undefined> => {
        const { result } = await ctx.apiClient.executeAgentTool({ toolName: '__action_requires_auth', toolInput: { pieceName, actionName }, platformId, userId, source, conversationId })
        return typeof result === 'boolean' ? result : undefined
    }

    const piecesTheAuthorGaveAnAccount = new Set(source !== AgentRunSource.AGENT ? [] : configuredPieceTools
        .filter((tool) => !isNil(tool.pieceMetadata.predefinedInput?.auth))
        .map((tool) => tool.pieceMetadata.pieceName))
    const displayTools = agentWorkerTools.createDisplayTools({
        waitForApproval,
        displayToolTimeoutMs: DISPLAY_TOOL_TIMEOUT_MS,
        accountAlreadyChosenFor: (pieceName) => piecesTheAuthorGaveAnAccount.has(pieceName),
        connectionChosenEarlierFor: async (pieceName) => {
            const inThisRun = selectedConnectionByPiece.get(pieceName)
            if (!isNil(inThisRun)) {
                return { externalId: inThisRun, label: inThisRun }
            }
            const { data: stored } = await tryCatch(() => ctx.apiClient.executeAgentTool({
                toolName: '__get_selected_connection',
                toolInput: { pieceName },
                platformId, userId, source, conversationId,
            }))
            const selected = stored?.result
            if (!isObject(selected) || typeof selected['externalId'] !== 'string') {
                return null
            }
            const externalId = selected['externalId']
            const label = selected['label']
            selectedConnectionByPiece.set(pieceName, externalId)
            actionProgressGuard.connectionPicked({ pieceName })
            return { externalId, label: typeof label === 'string' ? label : externalId }
        },
        pieceNeedsNoConnection: async (pieceName) => {
            const discovered = await executeCrossProjectTool('ap_discover_action_auth', { pieceName })
            return isObject(discovered) && discovered['noAuthRequired'] === true
        },
        autoPickedConnectionFor: !discoveryOnly ? undefined : async (pieceName) => {
            await tryCatch(() => executeCrossProjectTool('ap_discover_action_auth', { pieceName }))
            const { data: available } = await tryCatch(() => ctx.apiClient.executeAgentTool({
                toolName: '__get_available_connections',
                toolInput: { pieceName },
                platformId, userId, source, conversationId,
            }))
            return displayToolUtils.preselectedConnection({ stored: available?.result })
        },
        onConnectionSelected: async ({ pieceName, connectionExternalId, label, projectId: connProjectId }) => {
            selectedConnectionByPiece.set(pieceName, connectionExternalId)
            actionProgressGuard.connectionPicked({ pieceName })
            await tryCatch(() => ctx.apiClient.executeAgentTool({
                toolName: '__store_selected_connection',
                toolInput: { pieceName, connectionExternalId, label, projectId: connProjectId },
                platformId, userId, source, conversationId,
            }))
        },
        onConnectorReconnected: (connectorUuid) => brokenConnectors.delete(connectorUuid),
        onGateOpened: storePendingGate,
    })
    const crossProjectTools = agentWorkerTools.createCrossProjectTools({ executeTool: executeCrossProjectTool, eventEmitter: toolEventEmitter, waitForApproval, onGateOpened: storePendingGate, isDeclaredReadOnly, actionRequiresAuth, taintState, progressGuard: actionProgressGuard })
    const agentSurfaceTools = agentsAvailable && !dryRun && !discoveryOnly
        ? agentWorkerTools.createAgentSurfaceTools({ executeTool: executeCrossProjectTool, source, taintState, eventEmitter: toolEventEmitter, waitForApproval, onGateOpened: storePendingGate })
        : {}
    const thinkingTools = agentWorkerTools.createThinkingTools()
    const resultTools = agentWorkerTools.createResultTools({
        readFile: async (fileId) => (await ctx.apiClient.readAgentFile({ platformId, conversationId, fileId, ...spreadIfDefined('markReadForRunId', runId) })).data,
        taintState,
    })
    const buildPlanTools = agentWorkerTools.createBuildPlanTools({
        eventEmitter: toolEventEmitter,
        getProjectId: () => projectState.projectId,
    })
    const timedMcpTools = agentMcpClient.withToolTimeouts({
        mcpToolSet,
        brokenConnectors,
        taintState,
        getSelectedAuth: ({ pieceName }) => selectedConnectionByPiece.get(pieceName),
        onToolResult: buildPlanTools.onFlowToolResult,
    })
    const mcpTools = agentWorkerTools.wrapTestFlowGate({
        mcpTools: agentWorkerTools.wrapDeleteGate({
            mcpTools: agentWorkerTools.neutralizeDiscoveryWrites({ mcpTools: buildPlanTools.withPlanStepIds(timedMcpTools), discoveryOnly }), waitForApproval, storePendingGate, eventEmitter: toolEventEmitter,
            describePlatformWrite: async (toolInput) => (await ctx.apiClient.executeAgentTool({ toolName: '__describe_platform_write', toolInput, platformId, userId, source, conversationId })).result,
        }),
        checkFlowWrites: async (flowId) => {
            const response = await ctx.apiClient.executeAgentTool({ toolName: '__flow_write_check', toolInput: { flowId }, platformId, userId, source, conversationId })
            return response.result
        },
        waitForApproval,
        storePendingGate,
        eventEmitter: toolEventEmitter,
        log,
    })
    const emailTools = emailEnabled && !dryRun && !discoveryOnly
        ? agentWorkerTools.createEmailTools({
            sendEmail: ({ to, subject, body, gateId }) => ctx.apiClient.sendAgentEmail({ conversationId, runId, platformId, userId, to, subject, body, gateId }),
            eventEmitter: toolEventEmitter,
            userEmail,
            waitForApproval,
            onGateOpened: storePendingGate,
        })
        : {}

    // Listed, not subtracted. Everything else in the chat set assumes someone is reading and can
    // answer, and an agent that asks an empty room reads the silence as a refusal and stops.
    const configuredTools = agentWorkerTools.createConfiguredPieceTools({
        tools: dryRun || discoveryOnly ? [] : configuredPieceTools,
        runPieceTool: ({ toolName, instruction, piece }) => ctx.apiClient.executePieceTool({ conversationId, ...spreadIfDefined('runId', runId), toolName, instruction, piece, ...runKey(), ...spreadIfDefined('flowRunId', flowRunId) }),
        taintState,
        eventEmitter: toolEventEmitter,
        log,
    })
    const configuredFlowToolSet = agentWorkerTools.createConfiguredFlowTools({
        taintState,
        tools: dryRun || discoveryOnly ? [] : configuredFlowTools,
        runFlowTool: ({ toolName, flowId, flowVersionId, returnsResponse, toolInput }) => ctx.apiClient.executeFlowTool({ conversationId, ...spreadIfDefined('runId', runId), ...spreadIfDefined('flowRunId', flowRunId), toolName, flowId, ...spreadIfDefined('flowVersionId', flowVersionId), toolInput, returnsResponse }),
        log,
    })
    const knowledgeBaseTools = agentWorkerTools.createConfiguredKnowledgeBaseTools({
        taintState,
        tools: dryRun || discoveryOnly ? [] : configuredKnowledgeBaseTools,
        runKnowledgeBaseTool: ({ toolName, knowledgeBaseFileId, query }) => ctx.apiClient.executeKnowledgeBaseTool({ conversationId, ...spreadIfDefined('runId', runId), toolName, knowledgeBaseFileId, query, ...spreadIfDefined('provider', knowledgeBaseKey.provider), ...spreadIfDefined('providerConfigId', knowledgeBaseKey.providerConfigId) }),
        log,
    })
    const completionTool = structuredOutput.length === 0
        ? {}
        : agentWorkerTools.createStructuredOutputTool({ fields: structuredOutput, capture: captureStructured })
    return agentToolPolicy.selectToolsForSource({
        source,
        groups: {
            local: localTools,
            result: resultTools,
            display: displayTools,
            crossProject: crossProjectTools,
            web: !guardsEgress ? webTools : agentWorkerTools.wrapWebEgress({
                tools: webTools,
                provenance,
                gate: {
                    canAsk: egressApproval !== AgentBrowserApproval.NEVER && (source !== AgentRunSource.FLOW_STEP || attended),
                    eventEmitter: toolEventEmitter,
                    waitForApproval: source === AgentRunSource.FLOW_STEP && attended ? pollForDecision : waitForApproval,
                    onGateOpened: storePendingGate,
                },
                pageLinks: async () => isNil(browserKit) ? { url: null, links: [] } : browserKit.pageAddresses(),
                emitWarning: (warning) => toolEventEmitter.emitUntrustedContent?.(warning),
            }),
            thinking: thinkingTools,
            buildPlan: buildPlanTools.tools,
            email: emailTools,
            agentSurface: agentSurfaceTools,
            mcp: mcpTools as ToolSet,
            configuredPiece: configuredTools,
            configuredFlow: configuredFlowToolSet,
            knowledgeBase: knowledgeBaseTools,
            completion: completionTool,
            browser: isNil(browserKit) ? {} : browserKit.createTools({ eventEmitter: toolEventEmitter, waitForApproval: source === AgentRunSource.FLOW_STEP && attended ? pollForDecision : waitForApproval, onGateOpened: storePendingGate, displayToolTimeoutMs: DISPLAY_TOOL_TIMEOUT_MS }),
        },
    })
}

function userTextsOf(messages: unknown): string[] {
    if (!Array.isArray(messages)) {
        return []
    }
    return messages.flatMap((message: unknown) => {
        if (typeof message !== 'object' || message === null || !('role' in message) || message.role !== 'user' || !('content' in message)) {
            return []
        }
        const content: unknown = message.content
        if (typeof content === 'string') {
            return [content]
        }
        return Array.isArray(content) ? content.flatMap((part: unknown) => typeof part === 'object' && part !== null && 'text' in part && typeof part.text === 'string' ? [part.text] : []) : []
    })
}

async function prepareBrowserToolsSafely({ ctx, conversationId, platformId, userId, projectId, taintState, log, runId, mode, deadline, allowedDomains, policy, provenance }: {
    ctx: JobContext
    conversationId: string
    platformId: string
    userId: string
    projectId: string | null
    taintState: TaintState
    log: JobContext['log']
    runId: string | undefined
    mode: BrowserRunMode
    deadline: number | undefined
    allowedDomains: string[] | undefined
    policy: AgentBrowserPolicy | null
    provenance: UrlProvenance
}): Promise<BrowserToolKit | null> {
    const { data: kit, error } = await tryCatch(() => prepareBrowserTools({
        apiClient: ctx.apiClient, conversationId, platformId, userId, projectId, taintState, log, mode, policy, provenance,
        ...spreadIfDefined('runId', runId),
        ...spreadIfDefined('deadline', deadline),
        ...spreadIfDefined('allowedDomains', allowedDomains),
    }))
    if (isNil(kit)) {
        log.warn({ conversation: { id: conversationId }, error: { name: error?.name ?? 'unknown' } }, '[executeAgentRun] Browser tools unavailable for this turn')
        return null
    }
    return kit
}

async function streamChunksToClient({ result, ctx, userId, conversationId, runId, log, abortSignal, onStreamIdle, holdErrorChunks }: {
    result: ReturnType<typeof streamText>
    ctx: JobContext
    userId: string
    conversationId: string
    runId?: string
    log: JobContext['log']
    abortSignal: AbortSignal
    onStreamIdle: (reason: 'idle' | 'tool' | 'reasoning') => void
    holdErrorChunks: boolean
}): Promise<StreamDrain> {
    let chunkBuffer: unknown[] = []
    let stepContent = NO_STEP_CONTENT
    let flushTimer: ReturnType<typeof setTimeout> | null = null

    const flushChunks = async () => {
        if (chunkBuffer.length === 0) return
        const batch = chunkBuffer
        chunkBuffer = []
        log.debug({ chunkCount: batch.length }, 'Flushing chat chunk batch to client')
        await retryWithBackoff({
            fn: () => ctx.apiClient.sendAgentEvent({
                userId, conversationId, runId,
                event: { type: AgentEventType.CHUNK, data: batch },
            }),
            maxAttempts: 2,
            log,
        })
    }

    const uiStream = createUIMessageStream({
        execute: ({ writer: streamWriter }) => {
            streamWriter.merge(toUIMessageStream({ stream: result.stream, sendSources: true }))
        },
    })

    // Idle reporter (monitoring signal, NOT a kill): on every STREAM_IDLE_REPORT_MS of stream
    // silence it reports once and keeps watching, so a turn that has gone quiet ALWAYS produces a
    // signal — whether the silence is expected (a tool call or reasoning block in flight) or
    // unexplained. Reporting on the in-flight paths too is what surfaces a stream that wedges
    // mid-tool or mid-reasoning; otherwise that turn is invisible until the wall-clock backstop.
    // It never aborts — the turn's only hard stop is the wall-clock backstop at the top of this
    // file — and the reason lets the caller log unexplained silence louder than expected quiet.
    let pendingToolCalls = 0
    let reasoningInFlight = false
    let idleTimer: ReturnType<typeof setTimeout> | null = null
    const armIdleReporter = () => {
        if (idleTimer) clearTimeout(idleTimer)
        idleTimer = setTimeout(() => {
            onStreamIdle(pendingToolCalls > 0 ? 'tool' : reasoningInFlight ? 'reasoning' : 'idle')
            armIdleReporter()
        }, STREAM_IDLE_REPORT_MS)
    }

    const heldLazyToolStarts = new Map<string, Record<string, unknown>>()
    const reader = uiStream.getReader()
    const abortRace = waitForAbort(abortSignal).then(() => 'aborted' as const)
    armIdleReporter()
    try {
        while (true) {
            const next = await Promise.race([reader.read(), abortRace])
            if (next === 'aborted') break
            const { done, value: chunk } = next
            if (done) break
            armIdleReporter()
            const unwrapped = agentWorkerTools.unwrapLazyToolChunk({ chunk, heldStarts: heldLazyToolStarts })
            if (unwrapped.hold) {
                heldLazyToolStarts.set(unwrapped.hold.callId, unwrapped.hold.chunk)
            }
            if (unwrapped.release) {
                heldLazyToolStarts.delete(unwrapped.release)
            }
            const chunkType = isObject(chunk) && typeof chunk['type'] === 'string' ? chunk['type'] : undefined
            if (chunkType === 'tool-input-available') {
                pendingToolCalls++
            }
            else if (chunkType === 'tool-output-available' || chunkType === 'tool-output-error' || chunkType === 'tool-output-denied') {
                pendingToolCalls = Math.max(0, pendingToolCalls - 1)
            }
            else if (chunkType === 'reasoning-start') {
                reasoningInFlight = true
            }
            else if (chunkType === 'reasoning-end') {
                reasoningInFlight = false
            }
            stepContent = trackStepContent({ state: stepContent, chunkType })
            if (holdErrorChunks && chunkType === 'error') {
                continue
            }
            chunkBuffer.push(...unwrapped.emit)
            if (chunkBuffer.length >= BATCH_SIZE) {
                if (flushTimer) {
                    clearTimeout(flushTimer)
                    flushTimer = null
                }
                await flushChunks()
            }
            else if (!flushTimer) {
                flushTimer = setTimeout(() => {
                    flushTimer = null
                    flushChunks().catch((err: unknown) => {
                        log.error({ error: err, conversation: { id: conversationId } }, 'Failed to flush chat chunk batch')
                    })
                }, BATCH_FLUSH_MS)
            }
        }
    }
    finally {
        if (idleTimer) clearTimeout(idleTimer)
        // Breaking on abort can leave an outstanding reader.read(); cancel() settles it so
        // releaseLock() doesn't throw "still has outstanding read() calls".
        await tryCatch(() => reader.cancel())
        tryCatchSync(() => reader.releaseLock())
    }
    if (flushTimer) clearTimeout(flushTimer)
    await flushChunks()
    return drainOf({ state: stepContent })
}

function waitForAbort(signal: AbortSignal): Promise<void> {
    if (signal.aborted) {
        return Promise.resolve()
    }
    return new Promise<void>((resolve) => {
        signal.addEventListener('abort', () => resolve(), { once: true })
    })
}

async function retryWithBackoff({ fn, maxAttempts = RETRY_MAX_ATTEMPTS, description = 'Operation', throwOnExhausted = false, log }: {
    fn: () => Promise<unknown>
    maxAttempts?: number
    description?: string
    throwOnExhausted?: boolean
    log?: { warn: (obj: Record<string, unknown>, msg: string) => void }
}): Promise<void> {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        const { error } = await tryCatch(fn)
        if (!error) return
        if (attempt === maxAttempts) {
            log?.warn({ error, attempt }, `[executeAgentRun] ${description} failed after every attempt`)
            if (throwOnExhausted) {
                throw error
            }
            return
        }
        await delayWithJitter(RETRY_BASE_DELAY_MS * Math.pow(2, attempt - 1))
    }
}

type ImageToolParams = Parameters<typeof agentWorkerTools.createImageTools>[0]

type ModelMetadata = Parameters<typeof aiUtils.createModel>[0]['metadata']

type RunKey = {
    provider: AIProviderName
    providerConfigId: string
    modelId: string
}
