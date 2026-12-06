import { readFileSync } from 'node:fs'
import path from 'node:path'
import { ActivepiecesAiBilling, ActivepiecesError, AIProviderName, ErrorCode, isNil, unique } from '@activepieces/core-utils'
import { agentAiUtils, largeResultUtils, READ_RESULT_TOOL_NAME } from '@activepieces/server-utils'
import { aiProviderUtils } from '@activepieces/shared'
import { generateText, LanguageModel, ModelMessage } from 'ai'
import { FastifyBaseLogger } from 'fastify'
import { agentPageContextNote } from './prompt/agent-page-context-note'

const COMPACTION_THRESHOLD = 0.7
const RECENT_WINDOW_RATIO = 0.3
const CHARS_PER_TOKEN_ESTIMATE = 4
const MIN_MESSAGES_BEFORE_COMPACTION = 6
const MAX_TOOL_RESULT_CHARS_FOR_SUMMARY = 2_000
const SUMMARY_OUTPUT_RESERVE_TOKENS = 4_000
const COMPACTION_TIMEOUT_MS = 35_000
const MAX_SUMMARY_INPUT_TOKENS_PER_PASS = 32_000

const COMPACTION_SYSTEM_PROMPT = readFileSync(
    path.resolve('packages/server/api/src/assets/prompts/chat-compaction-prompt.md'),
    'utf8',
)

function estimateTokenCount({ messages, summary, summarizedUpToIndex, systemPromptLength }: {
    messages: ModelMessage[]
    summary: string | null
    summarizedUpToIndex: number | null
    systemPromptLength: number
}): number {
    const unsummarized = summary ? messages.slice(summarizedUpToIndex ?? 0) : messages
    const summaryTokens = summary ? tokensIn(JSON.stringify(summaryBlockFor({ summary }))) : 0
    return summaryTokens + messageTokens(unsummarized) + Math.ceil(systemPromptLength / CHARS_PER_TOKEN_ESTIMATE)
}

function contextBudget({ provider, reservedTokens }: { provider: AIProviderName, reservedTokens: number }): number {
    return Math.max(0, aiProviderUtils.getMaxContextTokens({ provider }) - reservedTokens)
}

function recentWindowSizeFor({ messages, targetTokens }: { messages: ModelMessage[], targetTokens: number }): number {
    let tokens = 0
    let size = 0
    for (let i = messages.length - 1; i > 0 && tokens < targetTokens; i--) {
        tokens += messageTokens(messages[i])
        size++
    }
    return Math.min(Math.max(2, size), messages.length - 1)
}

function shouldCompact({ estimatedTokens, provider, messageCount, reservedTokens }: {
    estimatedTokens: number
    provider: AIProviderName
    messageCount: number
    reservedTokens: number
}): boolean {
    if (messageCount < MIN_MESSAGES_BEFORE_COMPACTION) {
        return false
    }
    return estimatedTokens > contextBudget({ provider, reservedTokens }) * COMPACTION_THRESHOLD
}

/**
 * Anthropic requires that every tool_result has a preceding tool_use in the
 * same context, so the cutoff must not split an assistant→tool pair.
 */
function snapToSafeMessageBoundary({ messages, rawCutoff }: {
    messages: ModelMessage[]
    rawCutoff: number
}): number {
    let idx = Math.max(0, Math.min(rawCutoff, messages.length - 1))

    while (idx > 0 && messages[idx].role === 'tool') {
        idx--
    }

    return idx
}

async function compactMessages({ messages, existingSummary, summarizedUpToIndex, provider, reservedTokens, model, summarizer, log, billing, deadline = startDeadline() }: {
    messages: ModelMessage[]
    existingSummary: string | null
    summarizedUpToIndex: number | null
    provider: AIProviderName
    reservedTokens: number
    model: LanguageModel
    summarizer: { provider: AIProviderName, modelId: string }
    log: FastifyBaseLogger
    billing?: ActivepiecesAiBilling
    deadline?: AbortSignal
}): Promise<{ summary: string, summarizedUpToIndex: number }> {
    const recentWindowSize = recentWindowSizeFor({
        messages,
        targetTokens: contextBudget({ provider, reservedTokens }) * RECENT_WINDOW_RATIO,
    })
    const rawCutoff = messages.length - recentWindowSize
    const windowCutoffIndex = snapToSafeMessageBoundary({ messages, rawCutoff })

    const startIndex = summarizedUpToIndex ?? 0
    if (windowCutoffIndex <= startIndex) {
        return { summary: existingSummary ?? '', summarizedUpToIndex: startIndex }
    }
    const { end: newCutoffIndex, texts } = cutoffForOnePass({ messages, startIndex, windowCutoffIndex })
    const messagesToSummarize = messages.slice(startIndex, newCutoffIndex)

    let contentToSummarize = ''
    if (existingSummary) {
        contentToSummarize += `Previous conversation summary:\n${existingSummary}\n\nNew messages since last summary:\n`
    }

    const summaryInputTokens = Math.min(
        contextBudget({ provider, reservedTokens: SUMMARY_OUTPUT_RESERVE_TOKENS }) * COMPACTION_THRESHOLD,
        MAX_SUMMARY_INPUT_TOKENS_PER_PASS,
    )
        - tokensIn(COMPACTION_SYSTEM_PROMPT)
        - tokensIn(contentToSummarize)
    const perMessageTokens = fairShareCap({ lengths: texts.map(tokensIn), budget: summaryInputTokens })
    messagesToSummarize.forEach((msg, i) => {
        const content = truncateToTokens({ text: texts[i], maxTokens: perMessageTokens })
        if (content) {
            contentToSummarize += `[${msg.role}]: ${content}\n`
        }
    })

    log.info({
        totalMessages: messages.length,
        messagesToSummarize: messagesToSummarize.length,
        newCutoffIndex,
        windowCutoffIndex,
        recentWindowSize,
        hadExistingSummary: !!existingSummary,
    }, 'Compacting chat messages')

    const { text } = await generateText({
        model,
        instructions: COMPACTION_SYSTEM_PROMPT,
        ...agentAiUtils.buildTelemetry({ functionId: 'agent-compaction', billing }),
        prompt: contentToSummarize,
        providerOptions: agentAiUtils.buildProviderOptions({ provider: summarizer.provider, thinkingBudget: 0, modelId: summarizer.modelId, disableThinking: true }),
        maxOutputTokens: SUMMARY_OUTPUT_RESERVE_TOKENS,
        abortSignal: deadline,
    })

    return { summary: withSavedFiles({ summary: text, messages: messagesToSummarize }), summarizedUpToIndex: newCutoffIndex }
}

function withSavedFiles({ summary, messages }: { summary: string, messages: ModelMessage[] }): string {
    const saved = unique(messages.flatMap(savedFilesIn))
    if (saved.length === 0) {
        return summary
    }
    return `${summary}\n- Saved tool results, still readable with ${READ_RESULT_TOOL_NAME}: ${saved.join('; ')}`
}

function savedFilesIn(message: ModelMessage): string[] {
    if (message.role !== 'tool' || !Array.isArray(message.content)) return []
    return message.content.flatMap((part) => {
        if (part.type !== 'tool-result') return []
        const fileId = largeResultUtils.savedFileIdOf(part.output)
        return isNil(fileId) ? [] : [`file ${fileId} (${part.toolName} result)`]
    })
}

function startDeadline(): AbortSignal {
    return AbortSignal.timeout(COMPACTION_TIMEOUT_MS)
}

function cutoffForOnePass({ messages, startIndex, windowCutoffIndex }: {
    messages: ModelMessage[]
    startIndex: number
    windowCutoffIndex: number
}): { end: number, texts: string[] } {
    let tokens = 0
    let end = startIndex
    const texts: string[] = []
    while (end < windowCutoffIndex) {
        const text = extractTextContent(messages[end])
        const next = tokensIn(text)
        if (end > startIndex && tokens + next > MAX_SUMMARY_INPUT_TOKENS_PER_PASS && messages[end].role !== 'tool') {
            break
        }
        texts.push(text)
        tokens += next
        end++
    }
    return { end, texts }
}

function buildCompactedPayload({ messages, summary, summarizedUpToIndex, provider, reservedTokens }: {
    messages: ModelMessage[]
    summary: string | null
    summarizedUpToIndex: number | null
    provider: AIProviderName
    reservedTokens: number
}): ModelMessage[] {
    const recentMessages = summary ? messages.slice(summarizedUpToIndex ?? 0) : messages
    const summaryBlock = summary ? summaryBlockFor({ summary }) : ''

    const budget = contextBudget({ provider, reservedTokens })
    const threshold = budget * COMPACTION_THRESHOLD
    const recentTokens = recentMessages.map((m) => messageTokens(m))

    let runningTokens = tokensIn(JSON.stringify(summaryBlock)) + recentTokens.reduce((a, b) => a + b, 0)
    let startIdx = 0

    while (
        startIdx < recentMessages.length - 1
        && (runningTokens > threshold || recentMessages[startIdx].role === 'tool')
    ) {
        runningTokens -= recentTokens[startIdx]
        startIdx++
    }

    if (runningTokens > budget) {
        throw new ActivepiecesError({
            code: ErrorCode.CHAT_CONTEXT_LIMIT_EXCEEDED,
            params: {},
        })
    }

    const trimmedRecent = recentMessages.slice(startIdx)
    const omittedNote = startIdx > 0 ? `[${startIdx} earlier messages were left out to fit the context window]` : ''
    const summaryText = [omittedNote, summaryBlock].filter(Boolean).join('\n')
    if (!summaryText) {
        return trimmedRecent
    }

    // Anthropic rejects consecutive same-role messages, so merge the summary
    // into the first message when it is already a 'user' turn.
    const finalPayload: ModelMessage[] = trimmedRecent[0]?.role === 'user'
        ? [
            {
                ...trimmedRecent[0],
                content: typeof trimmedRecent[0].content === 'string'
                    ? `${summaryText}\n\n${trimmedRecent[0].content}`
                    : [{ type: 'text' as const, text: summaryText }, ...trimmedRecent[0].content],
            },
            ...trimmedRecent.slice(1),
        ]
        : [{ role: 'user', content: summaryText }, ...trimmedRecent]

    return finalPayload
}

function summaryBlockFor({ summary }: { summary: string }): string {
    return `[Previous conversation summary]\n${summary}\n[End of summary — conversation continues below]`
}

function fairShareCap({ lengths, budget }: { lengths: number[], budget: number }): number {
    const ascending = [...lengths].sort((a, b) => a - b)
    let remaining = budget
    for (let i = 0; i < ascending.length; i++) {
        const share = Math.floor(remaining / (ascending.length - i))
        if (ascending[i] > share) {
            return Math.max(0, share)
        }
        remaining -= ascending[i]
    }
    return Number.POSITIVE_INFINITY
}

function messageTokens(value: unknown): number {
    const { text, attachmentTokens } = agentAiUtils.textForEstimate(value)
    return tokensIn(text) + attachmentTokens
}

function tokenCost(codePoint: string): number {
    return codePoint.charCodeAt(0) < 128 ? 1 / CHARS_PER_TOKEN_ESTIMATE : 1
}

function tokensIn(text: string): number {
    let tokens = 0
    for (const codePoint of text) {
        tokens += tokenCost(codePoint)
    }
    return Math.ceil(tokens)
}

function truncateToTokens({ text, maxTokens }: { text: string, maxTokens: number }): string {
    if (tokensIn(text) <= maxTokens) return text
    const codePoints = [...text]
    let used = 0
    let kept = 0
    while (kept < codePoints.length && used + tokenCost(codePoints[kept]) <= maxTokens) {
        used += tokenCost(codePoints[kept])
        kept++
    }
    return `${codePoints.slice(0, kept).join('')}…[truncated ${codePoints.length - kept} chars]`
}

function truncateForSummary({ output, limit }: { output: string, limit: number }): string {
    const codePoints = [...output]
    if (codePoints.length <= limit) return output
    return `${codePoints.slice(0, limit).join('')}…[truncated ${codePoints.length - limit} chars]`
}

function extractTextContent(message: ModelMessage): string {
    if (typeof message.content === 'string') return message.content
    if (!Array.isArray(message.content)) return ''
    let text = ''
    for (const part of message.content) {
        if (typeof part === 'string') {
            text += part
        }
        else if (typeof part === 'object' && part !== null && 'type' in part) {
            if (part.type === 'text' && 'text' in part) {
                text += agentPageContextNote.isNote(part) ? '' : String(part.text)
            }
            else if (part.type === 'tool-call' && 'toolName' in part) {
                text += `[Tool call: ${String(part.toolName)}]`
            }
            else if (part.type === 'tool-result' && 'output' in part) {
                const output = typeof part.output === 'string' ? part.output : JSON.stringify(part.output)
                const fileId = largeResultUtils.savedFileIdOf(part.output)
                text += `[Tool result: ${truncateForSummary({ output, limit: MAX_TOOL_RESULT_CHARS_FOR_SUMMARY })}]${isNil(fileId) ? '' : ` [Full output saved as file ${fileId}]`}`
            }
        }
    }
    return text
}

export const agentCompaction = {
    estimateTokenCount,
    shouldCompact,
    compactMessages,
    buildCompactedPayload,
    startDeadline,
}
