import { AgentPromptOverride, AgentRunSource, AgentToolChoices } from '@activepieces/core-execution'
import { ApId, BaseModelSchema, Nullable } from '@activepieces/core-utils'
import { z } from 'zod'
import { formErrors } from '../../form-errors'
import { MAX_AGENT_TEXT_LENGTH } from './agent'

const MAX_FILE_BINARY_SIZE = 10 * 1024 * 1024
const MAX_FILE_BASE64_CHARS = Math.ceil(MAX_FILE_BINARY_SIZE * 4 / 3)

const CHAT_ALLOWED_MIME_TYPES = [
    'image/png', 'image/jpeg', 'image/gif', 'image/webp',
    'text/plain', 'text/csv', 'text/markdown',
    'application/json',
    'application/pdf',
] as const

const SAFE_FILENAME = /^[^\x00-\x1f\r\n]*$/

const AgentMessageFile = z.object({
    name: z.string().min(1).max(255).refine(
        (v) => SAFE_FILENAME.test(v),
        { message: formErrors.invalidFileName },
    ),
    mimeType: z.enum(CHAT_ALLOWED_MIME_TYPES),
    data: z.string().max(MAX_FILE_BASE64_CHARS),
})

export enum PersistedAgentPartType {
    TEXT = 'text',
    REASONING = 'reasoning',
    TOOL_CALL = 'tool-call',
    THINKING_STATUS = 'thinking-status',
    BATCH_PROGRESS = 'batch-progress',
    ACTION_RECEIPT = 'action-receipt',
    SOURCE_URL = 'source-url',
    SOURCE_DOCUMENT = 'source-document',
    IMAGE = 'image',
    FILE = 'file',
    BUILD_PLAN = 'build-plan',
}

export enum PersistedToolCallStatus {
    COMPLETED = 'completed',
    ERROR = 'error',
}

export enum PersistedAgentRole {
    USER = 'user',
    ASSISTANT = 'assistant',
}

const PersistedTextPartSchema = z.object({
    type: z.literal(PersistedAgentPartType.TEXT),
    text: z.string(),
})

const PersistedReasoningPartSchema = z.object({
    type: z.literal(PersistedAgentPartType.REASONING),
    text: z.string(),
})

const PersistedToolCallPartSchema = z.object({
    type: z.literal(PersistedAgentPartType.TOOL_CALL),
    toolCallId: z.string(),
    toolName: z.string(),
    title: z.string().optional(),
    description: z.string().optional(),
    input: z.record(z.string(), z.unknown()),
    output: z.unknown().optional(),
    status: z.enum([PersistedToolCallStatus.COMPLETED, PersistedToolCallStatus.ERROR]),
    errorText: z.string().optional(),
})

const PersistedThinkingStatusPartSchema = z.object({
    type: z.literal(PersistedAgentPartType.THINKING_STATUS),
    text: z.string(),
})

const PersistedBatchProgressPartSchema = z.object({
    type: z.literal(PersistedAgentPartType.BATCH_PROGRESS),
    toolCallId: z.string().optional(),
    data: z.record(z.string(), z.unknown()),
})

const PersistedActionReceiptPartSchema = z.object({
    type: z.literal(PersistedAgentPartType.ACTION_RECEIPT),
    toolCallId: z.string(),
    actionDisplayName: z.string(),
    title: z.string().optional(),
    pieceName: z.string(),
    connectionLabel: z.string().optional(),
    status: z.enum(['success', 'failed']),
    output: z.unknown().optional(),
    errorMessage: z.string().optional(),
    timestamp: z.string(),
})

const PersistedBuildPlanPartSchema = z.object({
    type: z.literal(PersistedAgentPartType.BUILD_PLAN),
    buildId: z.string(),
    data: z.record(z.string(), z.unknown()),
})

const PersistedSourceUrlPartSchema = z.object({
    type: z.literal(PersistedAgentPartType.SOURCE_URL),
    sourceId: z.string(),
    url: z.string(),
    title: z.string().optional(),
})

const PersistedSourceDocumentPartSchema = z.object({
    type: z.literal(PersistedAgentPartType.SOURCE_DOCUMENT),
    sourceId: z.string(),
    mediaType: z.string(),
    title: z.string(),
    filename: z.string().optional(),
})

const PersistedImagePartSchema = z.object({
    type: z.literal(PersistedAgentPartType.IMAGE),
    toolCallId: z.string(),
    fileId: z.string(),
    url: z.string(),
    mediaType: z.string(),
    prompt: z.string().optional(),
    model: z.string().optional(),
    title: z.string().optional(),
    timestamp: z.string(),
})

const PersistedFilePartSchema = z.object({
    type: z.literal(PersistedAgentPartType.FILE),
    toolCallId: z.string(),
    fileId: z.string(),
    url: z.string(),
    mediaType: z.string(),
    fileName: z.string(),
    byteSize: z.number(),
    title: z.string().optional(),
    timestamp: z.string(),
})

const PersistedAgentPartSchema = z.discriminatedUnion('type', [
    PersistedTextPartSchema,
    PersistedReasoningPartSchema,
    PersistedToolCallPartSchema,
    PersistedThinkingStatusPartSchema,
    PersistedBatchProgressPartSchema,
    PersistedActionReceiptPartSchema,
    PersistedBuildPlanPartSchema,
    PersistedSourceUrlPartSchema,
    PersistedSourceDocumentPartSchema,
    PersistedImagePartSchema,
    PersistedFilePartSchema,
])

export const AgentFeedbackReason = z.enum([
    'incorrect_or_incomplete',
    'not_what_i_asked_for',
    'slow_or_buggy',
    'style_or_tone',
    'safety_or_security',
    'other',
])
export type AgentFeedbackReason = z.infer<typeof AgentFeedbackReason>

export const AgentMessageFeedbackSchema = z.object({
    rating: z.enum(['up', 'down']),
    reasons: z.array(AgentFeedbackReason).optional(),
    comment: z.string().max(2000).optional(),
})

export const PersistedAgentMessageSchema = z.object({
    role: z.enum([PersistedAgentRole.USER, PersistedAgentRole.ASSISTANT]),
    parts: z.array(PersistedAgentPartSchema),
    thinkingDurationMs: z.number().optional(),
    toolDurationMs: z.number().optional(),
    feedback: AgentMessageFeedbackSchema.optional(),
    tainted: z.boolean().optional(),
})

export type PersistedAgentPart = z.infer<typeof PersistedAgentPartSchema>
export type PersistedAgentMessage = z.infer<typeof PersistedAgentMessageSchema>
export type AgentMessageFeedback = z.infer<typeof AgentMessageFeedbackSchema>

export enum AgentConversationStatus {
    IDLE = 'IDLE',
    STREAMING = 'STREAMING',
    ERROR = 'ERROR',
}

export { AgentRunSource }

export const AgentRunFlowReference = z.object({
    flowRunId: z.string(),
    flowId: z.string(),
    displayName: z.string(),
})

export const AgentConversation = z.object({
    ...BaseModelSchema,
    platformId: z.string(),
    projectId: Nullable(z.string()),
    userId: z.string(),
    agentId: Nullable(z.string()),
    flowRunId: Nullable(z.string()),
    waitpointId: Nullable(z.string()),
    aiCredits: Nullable(z.number().int()),
    source: z.enum(AgentRunSource),
    title: Nullable(z.string()),
    modelName: Nullable(z.string()),
    modelTierId: Nullable(ApId),
    providerConfigId: Nullable(ApId),
    toolChoices: Nullable(AgentToolChoices),
    status: z.nativeEnum(AgentConversationStatus).default(AgentConversationStatus.IDLE),
    activeRunId: Nullable(z.string()),
    messages: z.array(z.record(z.string(), z.unknown())).default([]),
    uiMessages: z.array(PersistedAgentMessageSchema).nullable().default(null),
    summary: Nullable(z.string()),
    summarizedUpToIndex: Nullable(z.number().int()),
})

export const AgentRunListItem = AgentConversation.extend({
    flow: Nullable(AgentRunFlowReference),
})
export type AgentConversation = z.infer<typeof AgentConversation>
export type AgentRunFlowReference = z.infer<typeof AgentRunFlowReference>
export type AgentRunListItem = z.infer<typeof AgentRunListItem>

export const CreateAgentConversationRequest = z.object({
    title: z.optional(Nullable(z.string())),
    modelName: z.optional(Nullable(z.string())),
    modelTierId: z.optional(Nullable(ApId)),
    providerConfigId: z.optional(Nullable(ApId)),
    toolChoices: z.optional(Nullable(AgentToolChoices)),
    agentId: z.optional(z.string()),
    builder: z.optional(z.boolean()),
    projectId: z.optional(z.string()),
})
export type CreateAgentConversationRequest = z.infer<typeof CreateAgentConversationRequest>

export const UpdateAgentConversationRequest = z.object({
    title: z.optional(Nullable(z.string())),
    modelName: z.optional(Nullable(z.string())),
    modelTierId: z.optional(Nullable(ApId)),
    providerConfigId: z.optional(Nullable(ApId)),
    toolChoices: z.optional(Nullable(AgentToolChoices)),
})
export type UpdateAgentConversationRequest = z.infer<typeof UpdateAgentConversationRequest>

export const UserMemory = z.object({
    ...BaseModelSchema,
    platformId: z.string(),
    userId: z.string(),
    instructions: Nullable(z.string()),
    memories: z.array(z.string()).default([]),
    importNudgeShownAt: Nullable(z.string()),
})
export type UserMemory = z.infer<typeof UserMemory>

export enum SubagentTaskStatus {
    RUNNING = 'RUNNING',
    DONE = 'DONE',
    BLOCKED = 'BLOCKED',
    FAILED = 'FAILED',
}

export const SubagentTaskArtifact = z.object({
    type: z.string(),
    id: z.string(),
    name: z.string(),
})
export type SubagentTaskArtifact = z.infer<typeof SubagentTaskArtifact>

export const SubagentTask = z.object({
    ...BaseModelSchema,
    platformId: z.string(),
    projectId: Nullable(z.string()),
    conversationId: z.string(),
    title: z.string(),
    status: z.enum(SubagentTaskStatus),
    messages: z.array(z.record(z.string(), z.unknown())).default([]),
    summary: Nullable(z.string()),
    artifacts: z.array(SubagentTaskArtifact).default([]),
})
export type SubagentTask = z.infer<typeof SubagentTask>

export const GetAgentMemoryResponse = z.object({
    instructions: z.string().nullable(),
    memories: z.array(z.string()),
})
export type GetAgentMemoryResponse = z.infer<typeof GetAgentMemoryResponse>

export const MemoryImportNudgeResponse = z.object({
    eligible: z.boolean(),
})
export type MemoryImportNudgeResponse = z.infer<typeof MemoryImportNudgeResponse>

export const MemoryImportNudgeClaimResponse = z.object({
    claimed: z.boolean(),
})
export type MemoryImportNudgeClaimResponse = z.infer<typeof MemoryImportNudgeClaimResponse>

export const UpdateAgentMemoryRequest = z.object({
    instructions: Nullable(z.string()),
    memories: z.optional(z.object({
        next: z.array(z.string()),
        base: z.array(z.string()),
    })),
})
export type UpdateAgentMemoryRequest = z.infer<typeof UpdateAgentMemoryRequest>

export const ImportAgentMemoryRequest = z.object({
    text: z.string(),
})
export type ImportAgentMemoryRequest = z.infer<typeof ImportAgentMemoryRequest>

export const InstructAgentMemoryRequest = z.object({
    instruction: z.string(),
})
export type InstructAgentMemoryRequest = z.infer<typeof InstructAgentMemoryRequest>

export const AgentMessageSource = z.enum(['onboarding'])
export type AgentMessageSource = z.infer<typeof AgentMessageSource>

export const SendAgentMessageRequest = z.object({
    content: z.string().max(MAX_AGENT_TEXT_LENGTH),
    runId: z.string().optional(),
    files: z.array(AgentMessageFile).max(10).optional(),
    messageSource: AgentMessageSource.optional(),
    pageContext: z.unknown().optional(),
}).refine(
    (val) => val.content.length > 0 || (val.files && val.files.length > 0),
    { message: formErrors.messageRequiresContentOrFiles },
)
export type SendAgentMessageRequest = z.infer<typeof SendAgentMessageRequest>

export const SetAgentMessageFeedbackRequest = z.object({
    rating: z.enum(['up', 'down']).nullable(),
    reasons: z.array(AgentFeedbackReason).max(AgentFeedbackReason.options.length).optional(),
    comment: z.string().max(2000).optional(),
})
export type SetAgentMessageFeedbackRequest = z.infer<typeof SetAgentMessageFeedbackRequest>

export const SimulateAgentRequest = z.object({
    platformId: z.string(),
    userMessage: z.string().min(1).max(MAX_AGENT_TEXT_LENGTH).optional(),
    userMessages: z.array(z.string().min(1).max(MAX_AGENT_TEXT_LENGTH)).min(1).optional(),
    promptOverride: AgentPromptOverride.optional(),
}).refine(
    (val) => val.userMessage !== undefined || (val.userMessages !== undefined && val.userMessages.length > 0),
    { message: formErrors.messageRequiresContentOrFiles },
)
export type SimulateAgentRequest = z.infer<typeof SimulateAgentRequest>

export type AgentHistoryToolCall = {
    toolCallId: string
    title: string
    status: string
    input?: Record<string, unknown>
    output?: string
}

export type AgentHistoryMessage = {
    role: 'user' | 'assistant'
    content: string
    toolCalls?: AgentHistoryToolCall[]
    thoughts?: string
}

export type AgentToolOutputs = {
    ap_set_session_title: { success: boolean }
    ap_select_project: { success: boolean, message?: string, error?: string }
    ap_list_across_projects: { content: { type: string, text: string }[] }
    ap_execute_action:
    | { noAuthRequired: true, piece: string }
    | { needsConnection: true, piece: string, displayName: string }
    | { pickConnection: true, piece: string, displayName: string, connections: ConnectionOption[] }
    | { success: boolean, error?: string, output?: unknown }
    ap_show_connection_required: { displayed: boolean }
    ap_show_connection_picker: { displayed: boolean }
    ap_show_project_picker: { displayed: boolean }
    ap_show_questions: { displayed: boolean }
    ap_show_quick_replies: { displayed: boolean }
    ap_show_showcase: { displayed: boolean }
    ap_update_thinking_status: { success: boolean }
}

export type ConnectionOption = {
    label: string
    project: string
    externalId: string
    projectId: string
    status: string
}

export type AgentToolName = keyof AgentToolOutputs

function unwrapToolOutput(output: unknown): unknown {
    if (typeof output !== 'object' || output === null) return output
    if (!('type' in output) || !('value' in output)) return output
    const record = output as Record<string, unknown>
    if (record['type'] === 'json') {
        return record['value']
    }
    return output
}

export const agentPersistenceUtils = {
    unwrapToolOutput,
}

export type BatchItemResult = {
    index: number
    success: boolean
    output?: unknown
    error?: string
}

export type BatchProgressData = {
    label: string
    total: number
    completed: number
    succeeded: number
    failed: number
    done: boolean
    results: BatchItemResult[]
}

export type AgentAllowedMimeType = typeof CHAT_ALLOWED_MIME_TYPES[number]
export { CHAT_ALLOWED_MIME_TYPES }

export * from './agent'
export { agentReceiptTitle } from './receipt-title'
export { agentToolClassification, MISSING_AUTH_INPUT_TEXT } from './tool-classification'
export { agentApprovalRules, type AgentApprovalContext, type AgentApprovalRule } from './approval-rules'
export { CHAT_CREDITS_PER_TOOL_CALL, chatBilling, type ChatToolCall, type TurnCredits } from './chat-billing'
export { AGENT_SELF_EDIT_TOOLS, AGENT_SURFACE_TOOLS, agentToolPhases, type AgentPhase } from './tool-phases'
export { AGENT_SKILLS, agentToolSkills, CARD_TITLE_KEYS, LAZY_TOOL_NAME, GET_TOOL_SCHEMA_NAME, LOAD_SKILL_NAME, MAX_CORE_TOOLS, PLATFORM_ADMIN_SKILL_NAME, SKILLS_NOTE_HEADING, type AgentSkill, type SkillSurface } from './tool-skills'
export { chatVisibility, type ResolveChatEnabledParams } from './chat-visibility'
export * from './chat-personalization'
