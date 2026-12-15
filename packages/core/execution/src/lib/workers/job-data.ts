
import { z } from 'zod'
import { AiCallContext, AIProviderName, AiStepAction, AiUsageEnvironment, AiUsageOrigin, ApId, ApResourceKind, isNil } from '@activepieces/core-utils'
import { ResumeReason, StreamStepProgress, TriggerHookType, TriggerPayload } from '../engine'
import { ExecutionType } from '../flow-run/execution/execution-output'
import { RunEnvironment } from '../flow-run/flow-run'
import { AiRouterMatchMode, CodeActionSchema, PieceActionSchema } from '../flows/actions/action'
import { FlowVersion } from '../flows/flow-version'
import { FlowTriggerType } from '../flows/triggers/trigger'
import { AppConnectionType, AppConnectionValue, PiecePackage } from '@activepieces/core-piece-types'
import { AgentTool } from '../agents/tools'
import { AgentOutputField } from '../agents'

export const LATEST_JOB_DATA_SCHEMA_VERSION = 10

export const InlineJobPayload = z.object({
    type: z.literal('inline'),
    value: z.any(),
})

export const RefJobPayload = z.object({
    type: z.literal('ref'),
    fileId: z.string(),
})

export const JobPayload = z.discriminatedUnion('type', [InlineJobPayload, RefJobPayload])

export const JOB_PRIORITY = {
    critical: 1,
    high: 2,
    medium: 3,
    low: 4,
    veryLow: 5,
    lowest: 6,
}

const TESTING_EXECUTE_FLOW_PRIORITY: keyof typeof JOB_PRIORITY = 'high'
const ASYNC_EXECUTE_FLOW_PRIORITY: keyof typeof JOB_PRIORITY = 'medium'
const SYNC_EXECUTE_FLOW_PRIORITY: keyof typeof JOB_PRIORITY = 'high'
const FAN_IN_CHILD_EXECUTE_FLOW_PRIORITY: keyof typeof JOB_PRIORITY = 'low'
export const RATE_LIMIT_PRIORITY: keyof typeof JOB_PRIORITY = 'lowest'

function getExecuteFlowPriority(job: ExecuteFlowJobData): keyof typeof JOB_PRIORITY {
    switch (job.environment) {
        case RunEnvironment.TESTING:
            return TESTING_EXECUTE_FLOW_PRIORITY
        case RunEnvironment.PRODUCTION:
            if (!isNil(job.parentWaitpointId)) {
                return FAN_IN_CHILD_EXECUTE_FLOW_PRIORITY
            }
            return isNil(job.workerHandlerId) ? ASYNC_EXECUTE_FLOW_PRIORITY : SYNC_EXECUTE_FLOW_PRIORITY
    }
}

export function getDefaultJobPriority(job: JobData): keyof typeof JOB_PRIORITY {
    switch (job.jobType) {
        case WorkerJobType.EXECUTE_POLLING:
        case WorkerJobType.RENEW_WEBHOOK:
            return 'veryLow'
        case WorkerJobType.EXECUTE_WEBHOOK:
        case WorkerJobType.EVENT_DESTINATION:
        case WorkerJobType.EXECUTE_PERSONALIZATION_RESEARCH:
            return 'medium'
        case WorkerJobType.EXECUTE_FLOW:
            return getExecuteFlowPriority(job)
        case WorkerJobType.EXECUTE_PROPERTY:
        case WorkerJobType.EXECUTE_EXTRACT_PIECE_INFORMATION:
        case WorkerJobType.EXECUTE_VALIDATION:
        case WorkerJobType.EXECUTE_RESOLVE_CONNECTION_IDENTIFIER:
        case WorkerJobType.EXECUTE_TRIGGER_HOOK:
        case WorkerJobType.EXECUTE_TOKEN_REFRESH:
            return 'critical'
        case WorkerJobType.EXECUTE_AGENT_RUN:
        case WorkerJobType.EXECUTE_AI:
        case WorkerJobType.EXECUTE_ACTION:
            return 'high'
    }
}

export enum WorkerJobType {
    RENEW_WEBHOOK = 'RENEW_WEBHOOK',
    EXECUTE_POLLING = 'EXECUTE_POLLING',
    EXECUTE_WEBHOOK = 'EXECUTE_WEBHOOK',
    EXECUTE_FLOW = 'EXECUTE_FLOW',
    EXECUTE_VALIDATION = 'EXECUTE_VALIDATION',
    EXECUTE_RESOLVE_CONNECTION_IDENTIFIER = 'EXECUTE_RESOLVE_CONNECTION_IDENTIFIER',
    EXECUTE_TRIGGER_HOOK = 'EXECUTE_TRIGGER_HOOK',
    EXECUTE_PROPERTY = 'EXECUTE_PROPERTY',
    EXECUTE_EXTRACT_PIECE_INFORMATION = 'EXECUTE_EXTRACT_PIECE_INFORMATION',
    EVENT_DESTINATION = 'EVENT_DESTINATION',
    EXECUTE_AGENT_RUN = 'EXECUTE_AGENT_RUN',
    EXECUTE_AI = 'EXECUTE_AI',
    EXECUTE_TOKEN_REFRESH = 'EXECUTE_TOKEN_REFRESH',
    EXECUTE_ACTION = 'EXECUTE_ACTION',
    EXECUTE_PERSONALIZATION_RESEARCH = 'EXECUTE_PERSONALIZATION_RESEARCH',
}

export const RenewWebhookJobData = z.object({
    schemaVersion: z.number(),
    projectId: z.string(),
    platformId: z.string(),
    flowVersionId: z.string(),
    flowId: z.string(),
    jobType: z.literal(WorkerJobType.RENEW_WEBHOOK),
})
export type RenewWebhookJobData = z.infer<typeof RenewWebhookJobData>

// Never change without increasing LATEST_JOB_DATA_SCHEMA_VERSION, and adding a migration
export const PollingJobData = z.object({
    projectId: z.string(),
    platformId: z.string(),
    schemaVersion: z.number(),
    flowVersionId: z.string(),
    flowId: z.string(),
    triggerType: z.nativeEnum(FlowTriggerType),
    jobType: z.literal(WorkerJobType.EXECUTE_POLLING),
})
export type PollingJobData = z.infer<typeof PollingJobData>

const ExecuteFlowJobDataCommon = z.object({
    projectId: z.string(),
    platformId: z.string(),
    jobType: z.literal(WorkerJobType.EXECUTE_FLOW),
    environment: z.nativeEnum(RunEnvironment),
    schemaVersion: z.number(),
    flowId: z.string(),
    flowVersionId: z.string(),
    runId: z.string(),
    workerHandlerId: z.union([z.string(), z.null()]).optional(),
    httpRequestId: z.string().optional(),
    payload: JobPayload,
    streamStepProgress: z.nativeEnum(StreamStepProgress),
    stepNameToTest: z.string().optional(),
    sampleData: z.record(z.string(), z.unknown()).optional(),
    logsFileId: z.string(),
    parentWaitpointId: z.string().optional(),
})

export const BeginExecuteFlowJobData = ExecuteFlowJobDataCommon.extend({
    executionType: z.literal(ExecutionType.BEGIN),
    executeTrigger: z.boolean().optional(),
    entryStepName: z.string().optional(),
})
export type BeginExecuteFlowJobData = z.infer<typeof BeginExecuteFlowJobData>

export const ResumeExecuteFlowJobData = ExecuteFlowJobDataCommon.extend({
    executionType: z.literal(ExecutionType.RESUME),
    resumeReason: z.nativeEnum(ResumeReason),
})
export type ResumeExecuteFlowJobData = z.infer<typeof ResumeExecuteFlowJobData>

export const ExecuteFlowJobData = z.discriminatedUnion('executionType', [BeginExecuteFlowJobData, ResumeExecuteFlowJobData])
export type ExecuteFlowJobData = z.infer<typeof ExecuteFlowJobData>

export const WebhookJobData = z.object({
    projectId: z.string(),
    platformId: z.string(),
    schemaVersion: z.number(),
    requestId: z.string(),
    payload: JobPayload,
    runEnvironment: z.nativeEnum(RunEnvironment),
    flowId: z.string(),
    saveSampleData: z.boolean(),
    flowVersionIdToRun: z.string(),
    execute: z.boolean(),
    jobType: z.literal(WorkerJobType.EXECUTE_WEBHOOK),
    parentRunId: z.string().optional(),
    failParentOnFailure: z.boolean().optional(),
    reservedRunId: z.string().optional(),
})
export type WebhookJobData = z.infer<typeof WebhookJobData>

export const ExecuteValidateAuthJobData = z.object({
    jobType: z.literal(WorkerJobType.EXECUTE_VALIDATION),
    projectId: z.string().optional(),
    platformId: z.string(),
    piece: PiecePackage,
    schemaVersion: z.number(),
    connectionValue: z.unknown(),
    requestId: z.string(),
    webserverId: z.string(),
})
export type ExecuteValidateAuthJobData = z.infer<typeof ExecuteValidateAuthJobData>

export const ExecuteResolveConnectionIdentifierJobData = z.object({
    jobType: z.literal(WorkerJobType.EXECUTE_RESOLVE_CONNECTION_IDENTIFIER),
    projectId: z.string().optional(),
    platformId: z.string(),
    piece: PiecePackage,
    schemaVersion: z.number(),
    connectionValue: z.custom<AppConnectionValue>(),
    connectionType: z.enum(AppConnectionType),
    requestId: z.string(),
    webserverId: z.string(),
})
export type ExecuteResolveConnectionIdentifierJobData = z.infer<typeof ExecuteResolveConnectionIdentifierJobData>

export const ExecuteTokenRefreshJobData = z.object({
    jobType: z.literal(WorkerJobType.EXECUTE_TOKEN_REFRESH),
    projectId: z.string().optional(),
    platformId: z.string(),
    piece: PiecePackage,
    schemaVersion: z.number(),
    connectionValue: z.custom<AppConnectionValue>(),
    requestId: z.string(),
    webserverId: z.string(),
})
export type ExecuteTokenRefreshJobData = z.infer<typeof ExecuteTokenRefreshJobData>

export const ExecuteTriggerHookJobData = z.object({
    jobType: z.literal(WorkerJobType.EXECUTE_TRIGGER_HOOK),
    platformId: z.string(),
    projectId: z.string(),
    schemaVersion: z.number(),
    flowId: z.string(),
    flowVersionId: z.string(),
    test: z.boolean(),
    hookType: z.nativeEnum(TriggerHookType),
    triggerPayload: TriggerPayload.optional(),
    isRepublish: z.boolean().optional(),
    requestId: z.string(),
    webserverId: z.string(),
})
export type ExecuteTriggerHookJobData = z.infer<typeof ExecuteTriggerHookJobData>

export const ExecutePropertyJobData = z.object({
    jobType: z.literal(WorkerJobType.EXECUTE_PROPERTY),
    projectId: z.string(),
    platformId: z.string(),
    schemaVersion: z.number(),
    flowVersion: FlowVersion.optional(),
    propertyName: z.string(),
    piece: PiecePackage,
    actionOrTriggerName: z.string(),
    input: z.record(z.string(), z.unknown()),
    sampleData: z.record(z.string(), z.unknown()),
    searchValue: z.string().optional(),
    requestId: z.string(),
    webserverId: z.string(),
})
export type ExecutePropertyJobData = z.infer<typeof ExecutePropertyJobData>

export const ExecuteExtractPieceMetadataJobData = z.object({
    schemaVersion: z.number(),
    jobType: z.literal(WorkerJobType.EXECUTE_EXTRACT_PIECE_INFORMATION),
    projectId: z.undefined(),
    platformId: z.string(),
    piece: PiecePackage,
    requestId: z.string(),
    webserverId: z.string(),
})
export type ExecuteExtractPieceMetadataJobData = z.infer<typeof ExecuteExtractPieceMetadataJobData>

export const ActionRunStep = z.discriminatedUnion('type', [PieceActionSchema, CodeActionSchema])
export type ActionRunStep = z.infer<typeof ActionRunStep>

export const ExecuteActionJobData = z.object({
    jobType: z.literal(WorkerJobType.EXECUTE_ACTION),
    projectId: z.string(),
    platformId: z.string(),
    schemaVersion: z.number(),
    step: ActionRunStep,
    piece: z.optional(PiecePackage),
    expiresAt: z.number(),
    requestId: z.string(),
    webserverId: z.string(),
})
export type ExecuteActionJobData = z.infer<typeof ExecuteActionJobData>

export const UserInteractionJobData = z.union([
    ExecuteValidateAuthJobData,
    ExecuteResolveConnectionIdentifierJobData,
    ExecuteTokenRefreshJobData,
    ExecuteTriggerHookJobData,
    ExecutePropertyJobData,
    ExecuteExtractPieceMetadataJobData,
    ExecuteActionJobData,
])
export type UserInteractionJobData = z.infer<typeof UserInteractionJobData>

export const UserInteractionJobDataWithoutWatchingInformation = z.union([
    ExecuteValidateAuthJobData.omit({ schemaVersion: true, requestId: true, webserverId: true }),
    ExecuteResolveConnectionIdentifierJobData.omit({ schemaVersion: true, requestId: true, webserverId: true }),
    ExecuteTokenRefreshJobData.omit({ schemaVersion: true, requestId: true, webserverId: true }),
    ExecuteTriggerHookJobData.omit({ schemaVersion: true, requestId: true, webserverId: true }),
    ExecutePropertyJobData.omit({ schemaVersion: true, requestId: true, webserverId: true }),
    ExecuteExtractPieceMetadataJobData.omit({ schemaVersion: true, requestId: true, webserverId: true }),
    ExecuteActionJobData.omit({ schemaVersion: true, requestId: true, webserverId: true }),
])
export type UserInteractionJobDataWithoutWatchingInformation = z.infer<typeof UserInteractionJobDataWithoutWatchingInformation>

export enum AgentRunSource {
    CHAT = 'CHAT',
    FLOW_STEP = 'FLOW_STEP',
    AGENT = 'AGENT',
    AGENT_BUILDER = 'AGENT_BUILDER',
}

export const AGENT_RUN_USAGE_ORIGIN: Record<AgentRunSource, AiUsageOrigin> = {
    [AgentRunSource.CHAT]: AiUsageOrigin.CHAT,
    [AgentRunSource.FLOW_STEP]: AiUsageOrigin.FLOW_AGENT_STEP,
    [AgentRunSource.AGENT]: AiUsageOrigin.AGENT,
    [AgentRunSource.AGENT_BUILDER]: AiUsageOrigin.AGENT_BUILDER,
}

export const AgentPromptOverride = z.object({
    system: z.string().optional(),
    projectSelected: z.string().optional(),
    noProject: z.string().optional(),
    guides: z.record(z.string(), z.string()).optional(),
})
export type AgentPromptOverride = z.infer<typeof AgentPromptOverride>

export const ResourcePageContext = z.object({
    kind: z.enum(ApResourceKind),
    id: ApId,
    projectId: ApId,
    label: z.string().max(200).optional(),
    stepName: z.string().max(128).optional(),
})
export type ResourcePageContext = z.infer<typeof ResourcePageContext>

export const PLATFORM_ADMIN_PAGE_KIND = 'platform-admin'

export const AdminPageContext = z.object({
    kind: z.literal(PLATFORM_ADMIN_PAGE_KIND),
    doc: z.string().max(100).optional(),
})
export type AdminPageContext = z.infer<typeof AdminPageContext>

export const PROJECT_PAGE_KIND = 'project-page'

export enum ProjectPage {
    RUNS = 'runs',
    RUN = 'run',
    FLOWS = 'flows',
    AUTOMATIONS = 'automations',
    CONNECTIONS = 'connections',
    VARIABLES = 'variables',
    TABLES = 'tables',
    AGENTS = 'agents',
    AGENT = 'agent',
    AGENT_RUNS = 'agent-runs',
    SETTINGS = 'settings',
    RELEASES = 'releases',
    RELEASE = 'release',
    APPROVALS = 'approvals',
    ACCOUNT_SETTINGS = 'account-settings',
}

export const ProjectPageFilters = z.object({
    status: z.array(z.string().regex(/^[A-Z_]{1,40}$/)).max(10).optional(),
    flowId: z.array(ApId).max(10).optional(),
    pieceName: z.array(z.string().regex(/^(@[a-z0-9][a-z0-9-._]*\/)?[a-z0-9][a-z0-9-._]*$/).max(214)).max(10).optional(),
    createdAfter: z.iso.datetime().optional(),
    createdBefore: z.iso.datetime().optional(),
})
export type ProjectPageFilters = z.infer<typeof ProjectPageFilters>

export const ProjectPageContext = z.object({
    kind: z.literal(PROJECT_PAGE_KIND),
    page: z.enum(ProjectPage),
    projectId: z.optional(ApId),
    id: z.optional(ApId),
    stepName: z.string().max(128).optional(),
    filters: ProjectPageFilters.optional(),
})
export type ProjectPageContext = z.infer<typeof ProjectPageContext>

export const AgentPageContext = z.union([ResourcePageContext, AdminPageContext, ProjectPageContext])
export type AgentPageContext = z.infer<typeof AgentPageContext>

export const ResolvedAgentFlowTool = z.object({
    toolName: z.string(),
    flowId: z.string(),
    flowVersionId: z.string().optional(),
    description: z.string(),
    inputSchema: z.record(z.string(), z.unknown()),
    returnsResponse: z.boolean(),
})
export type ResolvedAgentFlowTool = z.infer<typeof ResolvedAgentFlowTool>

export const ExecuteAgentRunJobData = z.object({
    schemaVersion: z.number(),
    jobType: z.literal(WorkerJobType.EXECUTE_AGENT_RUN),
    conversationId: z.string(),
    runId: z.string().optional(),
    projectId: z.string().nullable(),
    platformId: z.string(),
    userId: z.string(),
    userMessage: z.string(),
    source: z.enum(AgentRunSource).optional(),
    messageSource: z.enum(['onboarding']).optional(),
    pageContext: ResourcePageContext.optional(),
    adminPageContext: AdminPageContext.optional(),
    projectPageContext: ProjectPageContext.optional(),
    agentId: z.string().optional(),
    flowId: z.string().optional(),
    flowRunId: z.string().optional(),
    environment: z.enum(AiUsageEnvironment).optional(),
    waitpointId: z.string().optional(),
    tools: z.array(AgentTool).optional(),
    flowTools: z.array(ResolvedAgentFlowTool).optional(),
    structuredOutput: z.array(AgentOutputField).optional(),
    maxSteps: z.number().int().positive().optional(),
    provider: z.enum(AIProviderName).optional(),
    providerConfigId: z.string().optional(),
    modelName: z.string().nullable(),
    modelTierId: z.string().optional(),
    files: z.array(z.object({
        name: z.string(),
        mimeType: z.string(),
        data: z.string(),
    })).optional(),
    promptOverride: AgentPromptOverride.optional(),
    dryRun: z.boolean().optional(),
    // Measurement mode: run real discovery (research/get-props/resolve/reads) but neutralize
    // ap_execute_action and auto-resolve approval gates, so the eval harness can measure how the
    // agent navigates to a runnable call with zero side effects and no approval stalls.
    discoveryOnly: z.boolean().optional(),
})
export type ExecuteAgentRunJobData = z.infer<typeof ExecuteAgentRunJobData>

export const ExecutePersonalizationResearchJobData = z.object({
    schemaVersion: z.number(),
    jobType: z.literal(WorkerJobType.EXECUTE_PERSONALIZATION_RESEARCH),
    platformId: z.string(),
    projectId: z.string().nullable(),
    userId: z.string(),
    scope: z.enum(['company', 'user']),
    website: z.string().nullable(),
    companyText: z.string().nullable(),
    role: z.string().nullable(),
    prefillOnly: z.boolean(),
    researchToken: z.string().nullable(),
})
export type ExecutePersonalizationResearchJobData = z.infer<typeof ExecutePersonalizationResearchJobData>
export type PersonalizationScope = ExecutePersonalizationResearchJobData['scope']

export const EventDestinationJobData = z.object({
    schemaVersion: z.number(),
    platformId: z.string(),
    projectId: z.string().optional(),
    webhookId: z.string(),
    webhookUrl: z.string(),
    payload: z.unknown(), // EE audit-event schema stays in @activepieces/shared; engine does not need it
    contentType: z.enum(['application/json', 'application/x-protobuf']).optional(),
    hasHeaders: z.boolean().optional(),
    jobType: z.literal(WorkerJobType.EVENT_DESTINATION),
})

export type EventDestinationJobData = z.infer<typeof EventDestinationJobData>

export const AiStepWebSearchOptions = z.object({
    maxUses: z.number().optional(),
    includeSources: z.boolean().optional(),
    userLocationCity: z.string().optional(),
    userLocationRegion: z.string().optional(),
    userLocationCountry: z.string().optional(),
    userLocationTimezone: z.string().optional(),
    allowedDomains: z.array(z.object({ domain: z.string() })).optional(),
    blockedDomains: z.array(z.object({ domain: z.string() })).optional(),
    searchContextSize: z.enum(['low', 'medium', 'high']).optional().catch(undefined),
})
export type AiStepWebSearchOptions = z.infer<typeof AiStepWebSearchOptions>

export const AiStepWebSearch = z.object({
    enabled: z.boolean(),
    options: AiStepWebSearchOptions.optional(),
})
export type AiStepWebSearch = z.infer<typeof AiStepWebSearch>

export const AiStepFile = z.object({
    fileId: z.string(),
    mimeType: z.string().optional(),
    filename: z.string().optional(),
})
export type AiStepFile = z.infer<typeof AiStepFile>

export const AiStepSchema = z.object({
    mode: z.enum(['simple', 'advanced']),
    fields: z.unknown(),
})
export type AiStepSchema = z.infer<typeof AiStepSchema>

const AiStepJobBase = z.object({
    schemaVersion: z.number(),
    jobType: z.literal(WorkerJobType.EXECUTE_AI),
    requestId: z.string(),
    projectId: z.string(),
    platformId: z.string(),
    flowId: z.string(),
    flowRunId: z.string(),
    waitpointId: z.string().optional(),
    webserverId: z.string().optional(),
    provider: z.enum(AIProviderName),
    providerConfigId: z.string().optional(),
    modelId: z.string(),
    modelTierId: z.string().optional(),
    prompt: z.string().optional(),
    maxOutputTokens: z.number().optional(),
    temperature: z.number().optional(),
    webSearch: AiStepWebSearch.optional(),
    callContext: AiCallContext.optional(),
})

export const AskAiJobData = AiStepJobBase.extend({
    action: z.literal(AiStepAction.ASK_AI),
    conversation: z.array(z.record(z.string(), z.unknown())).optional(),
})
export type AskAiJobData = z.infer<typeof AskAiJobData>

export const SummarizeTextJobData = AiStepJobBase.extend({
    action: z.literal(AiStepAction.SUMMARIZE_TEXT),
    text: z.string().optional(),
})
export type SummarizeTextJobData = z.infer<typeof SummarizeTextJobData>

export const ClassifyTextJobData = AiStepJobBase.extend({
    action: z.literal(AiStepAction.CLASSIFY_TEXT),
    text: z.string().optional(),
    categories: z.array(z.string()).optional(),
})
export type ClassifyTextJobData = z.infer<typeof ClassifyTextJobData>

export const ExtractStructuredDataJobData = AiStepJobBase.extend({
    action: z.literal(AiStepAction.EXTRACT_STRUCTURED_DATA),
    text: z.string().optional(),
    files: z.array(AiStepFile).optional(),
    schema: AiStepSchema.optional(),
})
export type ExtractStructuredDataJobData = z.infer<typeof ExtractStructuredDataJobData>

export const GenerateImageJobData = AiStepJobBase.extend({
    action: z.literal(AiStepAction.GENERATE_IMAGE),
    files: z.array(AiStepFile).optional(),
    advancedOptions: z.record(z.string(), z.unknown()).optional(),
})
export type GenerateImageJobData = z.infer<typeof GenerateImageJobData>

export const RouteJobData = AiStepJobBase.extend({
    action: z.literal(AiStepAction.ROUTE),
    state: z.string(),
    question: z.string(),
    options: z.record(z.string(), z.string()),
    matchMode: z.enum(AiRouterMatchMode),
})
export type RouteJobData = z.infer<typeof RouteJobData>

export const ExecuteAiJobData = z.discriminatedUnion('action', [
    AskAiJobData,
    SummarizeTextJobData,
    ClassifyTextJobData,
    ExtractStructuredDataJobData,
    GenerateImageJobData,
    RouteJobData,
])
export type ExecuteAiJobData = z.infer<typeof ExecuteAiJobData>

export const JobData = z.union([
    PollingJobData,
    RenewWebhookJobData,
    ExecuteFlowJobData,
    WebhookJobData,
    UserInteractionJobData,
    EventDestinationJobData,
    ExecuteAgentRunJobData,
    ExecuteAiJobData,
    ExecutePersonalizationResearchJobData,
])
export type JobData = z.infer<typeof JobData>
export type JobPayload = z.infer<typeof JobPayload>
