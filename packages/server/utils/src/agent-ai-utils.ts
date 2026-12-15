import { ActivepiecesAiBilling, AIProviderName, isNil, isObject, spreadIfDefined, toError } from '@activepieces/core-utils';
import { agentPersistenceUtils, agentReceiptTitle, aiProviderUtils, agentToolClassification, agentToolSkills, PersistedAgentPart, PersistedAgentPartType, PersistedToolCallStatus } from '@activepieces/shared';
import { agentProviderOptions } from './agent-provider-options'
import { AI_TRACE_RUNTIME_CONTEXT, AiTraceContext, aiObservability } from './ai-observability'
import { ModelMessage, TelemetryOptions } from 'ai'
import { createEvlogIntegration } from 'evlog/ai'
import { largeResultUtils, READ_RESULT_TOOL_NAME } from './large-result-utils'
import { modelCatalog } from './model-catalog'
import { wideEvent } from './wide-event'

const MAX_RESPONSE_OUTPUT_TOKENS = 32_000
const UNKNOWN_MODEL_OUTPUT_CEILING: Partial<Record<AIProviderName, number>> = {
    [AIProviderName.COHERE]: 4_000,
}
const TOOL_OUTPUT_CLEARING: ToolOutputClearingConfig = {
    triggerRatio: 0.6,
    keepRecentRatio: 0.25,
    keepRecentMaxChars: 160_000,
    minFreedRatio: 0.1,
    minClearableChars: 600,
    pinnedTools: new Set(['ap_get_piece_props', 'ap_prepare_action', 'ap_load_skill', 'ap_get_tool_schema']),
}
const CHARS_PER_TOKEN_ESTIMATE = 4
const OUTPUT_STATS_CACHE = new WeakMap<object, OutputStats>()
const CLEARED_MARKER_PATTERN = /^\[Earlier \S+ result cleared to save context\./

/**
 * Strips for ALL providers (not just non-thinking ones) because Anthropic rejects
 * a re-sent `thinking` block whose `signature` didn't survive our DB round-trip /
 * compaction / truncation reshaping ("Invalid `signature` in `thinking` block"),
 * and prior-turn reasoning adds nothing the text + tool results don't already carry.
 * In-flight thinking within one streamText call keeps its intact signature and is
 * untouched — this only touches the cross-turn history we assemble.
 */
function stripThinkingBlocks(messages: ModelMessage[], _provider: AIProviderName): ModelMessage[] {
    const hasThinking = messages.some(
        (msg) => msg.role === 'assistant' && Array.isArray(msg.content)
            && (msg.content as Array<Record<string, unknown>>).some(
                (part) => part['type'] === 'reasoning' || part['type'] === 'thinking',
            ),
    )
    if (!hasThinking) return messages

    const stripped = messages
        .map((msg) => {
            if (msg.role !== 'assistant' || !Array.isArray(msg.content)) return msg
            const filtered = (msg.content as Array<Record<string, unknown>>).filter(
                (part) => part['type'] !== 'reasoning' && part['type'] !== 'thinking',
            )
            if (filtered.length === msg.content.length) return msg
            if (filtered.length === 0) return null
            return { ...msg, content: filtered }
        })
        .filter((msg): msg is ModelMessage => msg !== null)
    return keepAtLeastOne({ transformed: stripped })
}

const CONTINUATION_NUDGE: ModelMessage = { role: 'user', content: 'Continue.' }

function keepAtLeastOne({ transformed }: { transformed: ModelMessage[] }): ModelMessage[] {
    return transformed.length === 0 ? [CONTINUATION_NUDGE] : transformed
}

function sanitizeTruncatedAssistantTail(messages: ModelMessage[]): ModelMessage[] {
    const last = messages[messages.length - 1]
    if (!last || last.role !== 'assistant' || !Array.isArray(last.content)) {
        return messages
    }

    const resolvedToolCallIds = new Set(
        messages
            .flatMap((msg) => (msg.role === 'tool' && Array.isArray(msg.content) ? msg.content : []))
            .flatMap((part) => (part.type === 'tool-result' ? [part.toolCallId] : [])),
    )

    const sanitizedParts = last.content.filter((part) => {
        if (part.type === 'reasoning') {
            return false
        }
        if (part.type === 'tool-call') {
            return resolvedToolCallIds.has(part.toolCallId)
        }
        return true
    })

    const head = messages.slice(0, -1)
    if (sanitizedParts.length === 0) {
        return keepAtLeastOne({ transformed: head })
    }
    if (sanitizedParts.length === last.content.length) {
        return messages
    }
    return [...head, { ...last, content: sanitizedParts }]
}

function collectStepMessages(steps: Array<{ response: { messages: ModelMessage[] } }>): ModelMessage[] {
    return steps.flatMap((step) => step.response.messages)
}

function estimateTokenCount({ messages, systemPromptLength }: { messages: ModelMessage[], systemPromptLength: number }): number {
    const { text, attachmentTokens } = textForEstimate(messages)
    return Math.ceil((text.length + systemPromptLength) / CHARS_PER_TOKEN_ESTIMATE) + attachmentTokens
}

function clearStaleToolOutputs({ messages, clearBefore, maxContextTokens, systemPromptLength, config = TOOL_OUTPUT_CLEARING }: {
    messages: ModelMessage[]
    clearBefore: number
    maxContextTokens: number
    systemPromptLength: number
    config?: ToolOutputClearingConfig
}): { messages: ModelMessage[], clearBefore: number } {
    const results = clearableResults({ messages, config })
    const current = withClearedOutputs({ messages, cleared: results.slice(0, clearBefore) })
    if (estimateTokenCount({ messages: current, systemPromptLength }) <= maxContextTokens * config.triggerRatio) {
        return { messages: current, clearBefore }
    }
    const windowChars = maxContextTokens * CHARS_PER_TOKEN_ESTIMATE
    const sizes = results.map((result) => result.size)
    const cut = Math.min(
        newestKeptStart({ sizes, keepChars: Math.min(config.keepRecentMaxChars, windowChars * config.keepRecentRatio) }),
        newestStepStart({ messages, results }),
    )
    const freed = sizes.slice(clearBefore, cut).reduce((sum, size) => sum + size, 0)
    if (freed < windowChars * config.minFreedRatio) {
        return { messages: current, clearBefore }
    }
    return { messages: withClearedOutputs({ messages, cleared: results.slice(0, cut) }), clearBefore: cut }
}

function clearableResults({ messages, config }: { messages: ModelMessage[], config: ToolOutputClearingConfig }): ClearableResult[] {
    const effectiveNames = effectiveToolNamesByCallId(messages)
    return messages.flatMap((message, messageIndex) => {
        if (message.role !== 'tool' || !Array.isArray(message.content)) return []
        return message.content.flatMap((part, partIndex) => {
            if (part.type !== 'tool-result') return []
            const toolName = effectiveNames.get(part.toolCallId) ?? part.toolName
            if (config.pinnedTools.has(toolName) || isClearedMarker(part.output)) return []
            const { size, savedFileId } = outputStatsOf(part.output)
            return size > config.minClearableChars ? [{ key: `${messageIndex}:${partIndex}`, messageIndex, toolName, size, savedFileId }] : []
        })
    })
}

function outputStatsOf(output: unknown): OutputStats {
    if (!isObject(output)) {
        return computeOutputStats(output)
    }
    const cached = OUTPUT_STATS_CACHE.get(output)
    if (!isNil(cached)) {
        return cached
    }
    const stats = computeOutputStats(output)
    OUTPUT_STATS_CACHE.set(output, stats)
    return stats
}

function computeOutputStats(output: unknown): OutputStats {
    const serialized = JSON.stringify(output) ?? ''
    return { size: serialized.length, savedFileId: largeResultUtils.savedFileIdOf(serialized) }
}

function isClearedMarker(output: unknown): boolean {
    return isObject(output) && output['type'] === 'text' && typeof output['value'] === 'string' && CLEARED_MARKER_PATTERN.test(output['value'])
}

function withClearedOutputs({ messages, cleared }: { messages: ModelMessage[], cleared: ClearableResult[] }): ModelMessage[] {
    if (cleared.length === 0) return messages
    const byKey = new Map(cleared.map((result) => [result.key, result]))
    return messages.map((message, messageIndex) => {
        if (message.role !== 'tool' || !Array.isArray(message.content)) return message
        const content = message.content.map((part, partIndex) => {
            const result = byKey.get(`${messageIndex}:${partIndex}`)
            return part.type === 'tool-result' && !isNil(result) ? { ...part, output: { type: 'text' as const, value: clearedMarker(result) } } : part
        })
        return { ...message, content }
    })
}

function newestKeptStart({ sizes, keepChars }: { sizes: number[], keepChars: number }): number {
    let kept = 0
    for (let index = sizes.length - 1; index >= 0; index--) {
        kept += sizes[index]
        if (kept > keepChars) return index + 1
    }
    return 0
}

function newestStepStart({ messages, results }: { messages: ModelMessage[], results: ClearableResult[] }): number {
    const lastToolMessageIndex = messages.reduce((last, message, index) => message.role === 'tool' ? index : last, -1)
    const start = results.findIndex((result) => result.messageIndex === lastToolMessageIndex)
    return start === -1 ? results.length : start
}

function clearedMarker({ toolName, savedFileId }: ClearableResult): string {
    if (isNil(savedFileId)) {
        return `[Earlier ${toolName} result cleared to save context. Call the tool again if you need it.]`
    }
    return `[Earlier ${toolName} result cleared to save context. Its full output is still saved: read it with ${READ_RESULT_TOOL_NAME}({ fileId: "${savedFileId}" }) instead of calling the tool again.]`
}

function effectiveToolNamesByCallId(messages: ModelMessage[]): Map<string, string> {
    return new Map(messages.flatMap((message) => {
        if (message.role !== 'assistant' || !Array.isArray(message.content)) return []
        return message.content
            .filter((part) => part.type === 'tool-call')
            .map((part): [string, string] => [part.toolCallId, agentToolSkills.effectiveToolCall({ toolName: part.toolName, input: part.input }).toolName])
    }))
}

function buildTelemetry({ functionId, billing }: { functionId: string, billing?: ActivepiecesAiBilling }): AgentTelemetry {
    const logger = wideEvent.current()
    const posthog = aiObservability.integration()
    if (isNil(logger) && isNil(posthog)) {
        return {}
    }
    const integrations = [
        ...(isNil(logger) ? [] : [createEvlogIntegration(logger)]),
        ...(isNil(posthog) ? [] : [posthog]),
        ...(globalThis.AI_SDK_TELEMETRY_INTEGRATIONS ?? []),
    ]
    if (isNil(posthog)) {
        return { telemetry: { functionId, integrations } }
    }
    return {
        telemetry: { functionId, integrations, includeRuntimeContext: AI_TRACE_RUNTIME_CONTEXT },
        runtimeContext: aiObservability.runtimeContextOf({ billing, functionId }),
    }
}

function toRecord(value: unknown): Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

type ContentPartLike = {
    type: string
    invalid?: boolean
    error?: unknown
    text?: string
    toolCallId?: string
    toolName?: string
    input?: unknown
    args?: unknown
    output?: unknown
    sourceType?: string
    id?: string
    url?: string
    title?: string
    mediaType?: string
    filename?: string
}

function buildStepParts({ content, rawOutputs }: {
    content: ContentPartLike[]
    rawOutputs?: ReadonlyMap<string, unknown>
}): PersistedAgentPart[] {
    const resultMap = new Map<string, ContentPartLike>()
    for (const part of content) {
        if ((part.type === 'tool-result' || part.type === 'tool-error') && part.toolCallId) {
            resultMap.set(part.toolCallId, part)
        }
    }

    const parts: PersistedAgentPart[] = []
    for (const part of content) {
        switch (part.type) {
            case 'reasoning':
                if (part.text) parts.push({ type: PersistedAgentPartType.REASONING, text: part.text })
                break
            case 'text':
                if (part.text) parts.push({ type: PersistedAgentPartType.TEXT, text: part.text })
                break
            case 'source':
                if (part.sourceType === 'url' && part.url) {
                    parts.push({
                        type: PersistedAgentPartType.SOURCE_URL,
                        sourceId: part.id ?? '',
                        url: part.url,
                        ...spreadIfDefined('title', part.title),
                    })
                }
                else if (part.sourceType === 'document') {
                    parts.push({
                        type: PersistedAgentPartType.SOURCE_DOCUMENT,
                        sourceId: part.id ?? '',
                        mediaType: part.mediaType ?? '',
                        title: part.title ?? '',
                        ...spreadIfDefined('filename', part.filename),
                    })
                }
                break
            case 'tool-call': {
                const effectiveCall = agentToolSkills.effectiveToolCall({ toolName: part.toolName ?? '', input: part.args ?? part.input })
                const toolName = effectiveCall.toolName
                const input = toRecord(effectiveCall.input)
                if (toolName === 'ap_update_thinking_status') {
                    const statusText = typeof input['status'] === 'string' ? input['status'] : ''
                    if (statusText) {
                        parts.push({ type: PersistedAgentPartType.THINKING_STATUS, text: statusText })
                    }
                    break
                }
                const result = part.toolCallId ? resultMap.get(part.toolCallId) : undefined
                const threw = result?.type === 'tool-error'
                const rawOutput = result?.output ? agentPersistenceUtils.unwrapToolOutput(result.output) : undefined
                const cardOutput = (part.toolCallId ? rawOutputs?.get(part.toolCallId) : undefined) ?? rawOutput
                const title = typeof input['title'] === 'string' ? input['title'] : undefined
                const description = typeof input['description'] === 'string' ? input['description'] : undefined
                parts.push({
                    type: PersistedAgentPartType.TOOL_CALL,
                    toolCallId: part.toolCallId ?? '',
                    toolName,
                    ...spreadIfDefined('title', title),
                    ...spreadIfDefined('description', description),
                    input,
                    output: rawOutput,
                    status: result && !threw && part.invalid !== true ? PersistedToolCallStatus.COMPLETED : PersistedToolCallStatus.ERROR,
                    ...spreadIfDefined('errorText', threw && !isNil(result.error) ? toError(result.error).message : undefined),
                })
                if (toolName === 'ap_execute_action' && typeof cardOutput === 'object' && cardOutput !== null && 'batchProgress' in cardOutput) {
                    parts.push({
                        type: PersistedAgentPartType.BATCH_PROGRESS,
                        toolCallId: part.toolCallId ?? '',
                        data: (cardOutput as Record<string, unknown>)['batchProgress'] as Record<string, unknown>,
                    })
                }
                if (toolName === 'ap_set_build_plan') {
                    const buildId = typeof toRecord(cardOutput)['buildId'] === 'string' ? toRecord(cardOutput)['buildId'] : undefined
                    const plan = toRecord(cardOutput)['plan']
                    if (typeof buildId === 'string') {
                        parts.push({
                            type: PersistedAgentPartType.BUILD_PLAN,
                            buildId,
                            data: { ...(isObject(plan) ? plan : input), updatedAt: new Date().toISOString() },
                        })
                    }
                }
                if (toolName === 'ap_generate_image' && result) {
                    const out = typeof cardOutput === 'object' && cardOutput !== null ? cardOutput as Record<string, unknown> : {}
                    const imageUrl = typeof out['url'] === 'string' ? out['url'] : undefined
                    const imageFileId = typeof out['fileId'] === 'string' ? out['fileId'] : undefined
                    if (imageUrl && imageFileId) {
                        parts.push({
                            type: PersistedAgentPartType.IMAGE,
                            toolCallId: part.toolCallId ?? '',
                            fileId: imageFileId,
                            url: imageUrl,
                            mediaType: typeof out['mediaType'] === 'string' ? out['mediaType'] : 'image/png',
                            ...spreadIfDefined('prompt', typeof out['prompt'] === 'string' ? out['prompt'] : undefined),
                            ...spreadIfDefined('model', typeof out['model'] === 'string' ? out['model'] : undefined),
                            ...spreadIfDefined('title', title),
                            timestamp: new Date().toISOString(),
                        })
                    }
                }
                if (toolName === 'ap_run_code' && result) {
                    const out = typeof cardOutput === 'object' && cardOutput !== null ? cardOutput as Record<string, unknown> : {}
                    const producedFiles = Array.isArray(out['producedFiles']) ? out['producedFiles'] : []
                    for (const file of producedFiles) {
                        if (typeof file !== 'object' || file === null) continue
                        const fileRecord = file as Record<string, unknown>
                        const fileUrl = typeof fileRecord['url'] === 'string' ? fileRecord['url'] : undefined
                        const fileId = typeof fileRecord['fileId'] === 'string' ? fileRecord['fileId'] : undefined
                        if (!fileUrl || !fileId) continue
                        parts.push({
                            type: PersistedAgentPartType.FILE,
                            toolCallId: part.toolCallId ?? '',
                            fileId,
                            url: fileUrl,
                            mediaType: typeof fileRecord['mediaType'] === 'string' ? fileRecord['mediaType'] : 'application/octet-stream',
                            fileName: typeof fileRecord['fileName'] === 'string' ? fileRecord['fileName'] : 'file',
                            byteSize: typeof fileRecord['byteSize'] === 'number' ? fileRecord['byteSize'] : 0,
                            ...spreadIfDefined('title', title),
                            timestamp: new Date().toISOString(),
                        })
                    }
                }
                if (toolName === 'ap_execute_action' && result) {
                    const outputRecord = typeof rawOutput === 'object' && rawOutput !== null ? rawOutput as Record<string, unknown> : {}
                    const cardMeta = toRecord(cardOutput)['_meta']
                    const meta = isObject(cardMeta) ? cardMeta : undefined
                    const connectionLabel = typeof meta?.['connectionLabel'] === 'string' ? meta['connectionLabel'] : undefined
                    const firstContentText = Array.isArray(outputRecord['content']) && typeof outputRecord['content'][0]?.['text'] === 'string' ? outputRecord['content'][0]['text'] as string : ''
                    const isAppSuccess = result.type === 'tool-result'
                        && outputRecord['success'] !== false
                        && outputRecord['isError'] !== true
                        && !agentToolClassification.hasFailureTextPrefix(firstContentText)
                        && !firstContentText.includes('cancelled by user')
                    const errorText = !isAppSuccess && firstContentText
                        ? firstContentText
                        : (result.type === 'tool-error' && typeof result.output === 'string' ? result.output : undefined)
                    parts.push({
                        type: PersistedAgentPartType.ACTION_RECEIPT,
                        toolCallId: part.toolCallId ?? '',
                        actionDisplayName: title ?? toolName,
                        ...spreadIfDefined('title', agentReceiptTitle.of(input['resultTitle'])),
                        pieceName: typeof input['pieceName'] === 'string' ? input['pieceName'] : '',
                        ...spreadIfDefined('connectionLabel', connectionLabel),
                        status: isAppSuccess ? 'success' : 'failed',
                        output: rawOutput,
                        ...spreadIfDefined('errorMessage', errorText),
                        timestamp: new Date().toISOString(),
                    })
                }
                break
            }
        }
    }
    return parts
}

const IMAGE_TOKEN_ESTIMATE = 1_600

const MAX_FILE_TOKEN_ESTIMATE = 60_000

const BYTES_PER_FILE_TOKEN = 16

const BASE64_DECODED_RATIO = 0.75

const ATTACHMENT_PLACEHOLDER = '[attachment]'

async function affordableOutputTokens({ provider, modelIds, thinkingBudget }: { provider: AIProviderName, modelIds: (string | undefined)[], thinkingBudget: number }): Promise<number> {
    const catalog = await modelCatalog.load()
    const ceilings = modelIds.map((modelId) => isNil(modelId) ? undefined : catalog.lookup({ provider, modelId })?.maxOutputTokens ?? UNKNOWN_MODEL_OUTPUT_CEILING[provider])
    return clampOutputTokens({ thinkingBudget, ceilings })
}

async function maxContextTokens({ provider, modelId }: { provider: AIProviderName, modelId: string }): Promise<number> {
    const catalog = await modelCatalog.load()
    const providerWindow = aiProviderUtils.getMaxContextTokens({ provider })
    const contextTokens = catalog.lookup({ provider, modelId })?.contextTokens
    return isNil(contextTokens) || contextTokens <= 0 ? providerWindow : Math.min(contextTokens, providerWindow)
}

function clampOutputTokens({ thinkingBudget, ceilings }: { thinkingBudget: number, ceilings: (number | undefined)[] }): number {
    const known = ceilings.filter((ceiling) => !isNil(ceiling))
    return Math.min(thinkingBudget + MAX_RESPONSE_OUTPUT_TOKENS, ...known)
}

function textForEstimate(value: unknown): { text: string, attachmentTokens: number } {
    let attachmentTokens = 0
    const text = JSON.stringify(value, (_key, entry: unknown) => {
        if (!isAttachmentPart(entry)) {
            return entry
        }
        attachmentTokens += attachmentTokenCost(entry)
        return { ...entry, data: ATTACHMENT_PLACEHOLDER, image: undefined }
    }) ?? ''
    return { text, attachmentTokens }
}

function attachmentTokenCost(part: AttachmentPart): number {
    const mediaType = typeof part.mediaType === 'string' ? part.mediaType : typeof part.mimeType === 'string' ? part.mimeType : ''
    if (part.type === 'image' || mediaType.startsWith('image/')) {
        return IMAGE_TOKEN_ESTIMATE
    }
    const payload = part.data ?? part.image
    const encodedLength = typeof payload === 'string' ? payload.length : 0
    const decodedBytes = Math.ceil(encodedLength * BASE64_DECODED_RATIO)
    return Math.min(MAX_FILE_TOKEN_ESTIMATE, Math.max(IMAGE_TOKEN_ESTIMATE, Math.ceil(decodedBytes / BYTES_PER_FILE_TOKEN)))
}

function isAttachmentPart(value: unknown): value is AttachmentPart {
    if (!isObject(value)) {
        return false
    }
    return (value['type'] === 'file' && 'data' in value) || (value['type'] === 'image' && 'image' in value)
}

export const agentAiUtils = {
    textForEstimate,
    affordableOutputTokens,
    maxContextTokens,
    clampOutputTokens,
    stripThinkingBlocks,
    sanitizeTruncatedAssistantTail,
    collectStepMessages,
    estimateTokenCount,
    clearStaleToolOutputs,
    TOOL_OUTPUT_CLEARING,
    ...agentProviderOptions,
    buildTelemetry,
    buildStepParts,
}

export type { ContentPartLike }

type AttachmentPart = {
    type: string
    data?: unknown
    image?: unknown
    mediaType?: unknown
    mimeType?: unknown
}

export type AgentTelemetry = {
    telemetry?: TelemetryOptions<AiTraceContext>
    runtimeContext?: AiTraceContext
}

type ToolOutputClearingConfig = {
    triggerRatio: number
    keepRecentRatio: number
    keepRecentMaxChars: number
    minFreedRatio: number
    minClearableChars: number
    pinnedTools: ReadonlySet<string>
}

type OutputStats = { size: number, savedFileId: string | null }

type ClearableResult = { key: string, messageIndex: number, toolName: string, size: number, savedFileId: string | null }
