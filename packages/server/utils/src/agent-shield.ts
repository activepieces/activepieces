import { createHmac } from 'node:crypto'
import { isNil, parseToJsonIfPossible, tryCatch } from '@activepieces/core-utils'
import { ShieldEvaluation, shieldEngine, ShieldHit, shieldLlm, shieldPolicy, ShieldRule, ShieldStage, ShieldToolCall, ShieldVault, shieldVault } from '@activepieces/core-guardrails'
import { JSONValue, LanguageModelV4CallOptions, LanguageModelV4Content, LanguageModelV4Message, LanguageModelV4StreamPart, LanguageModelV4ToolResultOutput } from '@ai-sdk/provider'
import { generateText, LanguageModel, wrapLanguageModel } from 'ai'

async function evaluate({ rules, stage, text, toolCall, model }: EvaluateParams): Promise<ModelEvaluation> {
    const deterministic = shieldEngine.evaluate({ rules, stage, text, ...(isNil(toolCall) ? {} : { toolCall }) })
    if (deterministic.pendingModelRuleIds.length === 0) {
        return { evaluation: deterministic, modelChecked: false, modelError: null }
    }
    const request = shieldLlm.buildRequest({ rules, stage, text: classifierSafeText(text) })
    if (isNil(request) || isNil(model)) {
        return { evaluation: shieldEngine.applyModelScores({ evaluation: deterministic, rules, text, scores: {} }), modelChecked: false, modelError: isNil(model) ? 'NO_MODEL' : null }
    }
    const { data, error } = await tryCatch(() => generateText({ model, instructions: `${request.system}\nAnswer with JSON only: {"results":[{"ruleId":"...","score":0.0,"reason":"..."}]}`, prompt: request.prompt, temperature: 0 }))
    if (!isNil(error) || isNil(data)) {
        return { evaluation: shieldEngine.applyModelScores({ evaluation: deterministic, rules, text, scores: {} }), modelChecked: false, modelError: error?.message ?? 'NO_RESPONSE' }
    }
    const scores = shieldLlm.parseResponse({ response: jsonObjectIn(data.text), ruleIds: request.ruleIds })
    const modelFailed = Object.keys(scores).length === 0
    return {
        evaluation: shieldEngine.applyModelScores({ evaluation: deterministic, rules, text, scores }),
        modelChecked: !modelFailed,
        modelError: modelFailed ? 'UNPARSEABLE_RESPONSE' : null,
    }
}

function classifierSafeText(text: string): string {
    return shieldVault.create().tokenize({ text, rules: shieldPolicy.modelBoundaryFloor() }).text
}

function contentHash({ text, platformId }: { text: string, platformId: string }): string {
    return createHmac('sha256', platformId).update(text).digest('hex')
}

function protectModel({ model, rules, vault, onHits, maskedLabels }: ProtectModelParams): LanguageModel {
    const boundaryRules = shieldPolicy.effective({ platformRules: shieldPolicy.modelBoundaryFloor(), projectRules: shieldEngine.activeRules({ rules, stage: ShieldStage.MODEL_IO }) })
    if (typeof model === 'string') {
        return model
    }
    const tokenize = (text: string): string => {
        const result = vault.tokenize({ text, rules: boundaryRules })
        if (result.hits.length > 0) {
            onHits(result.hits)
        }
        return result.text
    }
    return wrapLanguageModel({
        model,
        middleware: {
            transformParams: async ({ params }) => tokenizeParams({ params, tokenize }),
            wrapGenerate: async ({ doGenerate }) => {
                const result = await doGenerate()
                return { ...result, content: result.content.map((part) => detokenizeContent({ part, vault, maskedLabels })) }
            },
            wrapStream: async ({ doStream }) => {
                const { stream, ...rest } = await doStream()
                return { ...rest, stream: stream.pipeThrough(detokenizeStream({ vault, maskedLabels })) }
            },
        },
    })
}

function tokenizeParams({ params, tokenize }: { params: LanguageModelV4CallOptions, tokenize: (text: string) => string }): LanguageModelV4CallOptions {
    return { ...params, prompt: params.prompt.map((message) => tokenizeMessage({ message, tokenize })) }
}

function tokenizeMessage({ message, tokenize }: { message: LanguageModelV4Message, tokenize: (text: string) => string }): LanguageModelV4Message {
    switch (message.role) {
        case 'system':
            return { ...message, content: tokenize(message.content) }
        case 'user':
            return { ...message, content: message.content.map((part) => (part.type === 'text' ? { ...part, text: tokenize(part.text) } : part)) }
        case 'assistant':
            return {
                ...message,
                content: message.content.map((part) => {
                    switch (part.type) {
                        case 'text':
                        case 'reasoning':
                            return { ...part, text: tokenize(part.text) }
                        case 'tool-call':
                            return { ...part, input: shieldEngine.mapStrings({ value: part.input, map: tokenize }) }
                        case 'tool-result':
                            return { ...part, output: tokenizeToolOutput({ output: part.output, tokenize }) }
                        default:
                            return part
                    }
                }),
            }
        case 'tool':
            return { ...message, content: message.content.map((part) => (part.type === 'tool-result' ? { ...part, output: tokenizeToolOutput({ output: part.output, tokenize }) } : part)) }
    }
}

function tokenizeToolOutput({ output, tokenize }: { output: LanguageModelV4ToolResultOutput, tokenize: (text: string) => string }): LanguageModelV4ToolResultOutput {
    switch (output.type) {
        case 'text':
        case 'error-text':
            return { ...output, value: tokenize(output.value) }
        case 'json':
        case 'error-json':
            return { ...output, value: jsonMap({ value: output.value, map: tokenize }) }
        case 'content':
            return { ...output, value: output.value.map((part) => (part.type === 'text' ? { ...part, text: tokenize(part.text) } : part)) }
        default:
            return output
    }
}

function detokenizeContent({ part, vault, maskedLabels }: { part: LanguageModelV4Content, vault: ShieldVault, maskedLabels: string[] }): LanguageModelV4Content {
    switch (part.type) {
        case 'text':
        case 'reasoning':
            return { ...part, text: vault.reveal({ text: part.text, maskedLabels }) }
        case 'tool-call':
            return { ...part, input: vault.detokenizeJson(part.input) }
        default:
            return part
    }
}

function detokenizeStream({ vault, maskedLabels }: { vault: ShieldVault, maskedLabels: string[] }): TransformStream<LanguageModelV4StreamPart, LanguageModelV4StreamPart> {
    const pending = new Map<string, string>()
    const release = ({ id, delta, final, masked }: { id: string, delta: string, final: boolean, masked: boolean }): string => {
        const buffered = `${pending.get(id) ?? ''}${delta}`
        const cut = final ? buffered.length : partialTokenStart(buffered)
        pending.set(id, buffered.slice(cut))
        const released = buffered.slice(0, cut)
        return masked ? vault.reveal({ text: released, maskedLabels }) : vault.detokenizeJson(released)
    }
    return new TransformStream({
        transform: (chunk, controller) => {
            switch (chunk.type) {
                case 'text-delta':
                case 'reasoning-delta':
                case 'tool-input-delta': {
                    const delta = release({ id: chunk.id, delta: chunk.delta, final: false, masked: chunk.type !== 'tool-input-delta' })
                    if (delta.length > 0) {
                        controller.enqueue({ ...chunk, delta })
                    }
                    return
                }
                case 'text-end':
                case 'reasoning-end':
                case 'tool-input-end': {
                    const rest = release({ id: chunk.id, delta: '', final: true, masked: chunk.type !== 'tool-input-end' })
                    if (rest.length > 0) {
                        controller.enqueue(flushPart({ chunk, delta: rest }))
                    }
                    controller.enqueue(chunk)
                    return
                }
                case 'tool-call':
                    controller.enqueue({ ...chunk, input: vault.detokenizeJson(chunk.input) })
                    return
                default:
                    controller.enqueue(chunk)
            }
        },
    })
}

function flushPart({ chunk, delta }: { chunk: Extract<LanguageModelV4StreamPart, { type: 'text-end' | 'reasoning-end' | 'tool-input-end' }>, delta: string }): LanguageModelV4StreamPart {
    switch (chunk.type) {
        case 'text-end':
            return { type: 'text-delta', id: chunk.id, delta }
        case 'reasoning-end':
            return { type: 'reasoning-delta', id: chunk.id, delta }
        case 'tool-input-end':
            return { type: 'tool-input-delta', id: chunk.id, delta }
    }
}

function partialTokenStart(text: string): number {
    const open = text.lastIndexOf('<')
    if (open === -1 || text.length - open > MAX_TOKEN_LENGTH) {
        return text.length
    }
    return /^<[A-Z0-9_]*$/.test(text.slice(open)) ? open : text.length
}

function jsonMap({ value, map }: { value: JSONValue, map: (text: string) => string }): JSONValue {
    if (typeof value === 'string') {
        return map(value)
    }
    if (Array.isArray(value)) {
        return value.map((item) => jsonMap({ value: item, map }))
    }
    if (value !== null && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, item === undefined ? item : jsonMap({ value: item, map })]))
    }
    return value
}

function jsonObjectIn(text: string): unknown {
    const start = text.indexOf('{')
    const end = text.lastIndexOf('}')
    return start === -1 || end <= start ? null : parseToJsonIfPossible(text.slice(start, end + 1))
}

const MAX_TOKEN_LENGTH = 40

export const agentShield = { evaluate, protectModel, contentHash, classifierSafeText }

type EvaluateParams = {
    rules: ShieldRule[]
    stage: ShieldStage
    text: string
    toolCall?: ShieldToolCall
    model: LanguageModel | null
}
type ModelEvaluation = {
    evaluation: ShieldEvaluation
    modelChecked: boolean
    modelError: string | null
}
type ProtectModelParams = {
    model: LanguageModel
    rules: ShieldRule[]
    vault: ShieldVault
    onHits: (hits: ShieldHit[]) => void
    maskedLabels: string[]
}
