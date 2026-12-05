import { safeHttp } from '@activepieces/server-utils'
import { ActivepiecesError, AIProviderSuggestedModel, AIProviderTestModelResult, ErrorCode, isNil, OpenAICompatibleProviderConfig, tryCatch } from '@activepieces/shared'
import { z } from 'zod'
import { MODEL_LIST_TIMEOUT_MS } from './ai-provider'

async function suggestModels({ baseUrl, headers }: ModelsRequest): Promise<AIProviderSuggestedModel[]> {
    const url = modelListUrl({ baseUrl })
    const { data, error } = await tryCatch(() => getJson({ url, headers }))
    if (!isNil(error)) {
        throw modelListError({ error, baseUrl, url })
    }
    const parsed = ModelListResponse.safeParse(data)
    if (!parsed.success) {
        throw validationError(`The model list at ${url} is not in the OpenAI format. Check the base URL, or add models by hand.`)
    }
    return parsed.data.data.flatMap((row) => {
        const model = ModelRow.safeParse(row)
        if (!model.success) {
            return []
        }
        return [{
            id: model.data.id,
            ...(isNil(model.data.shutdown_date) ? {} : { shutdownDate: model.data.shutdown_date }),
        }]
    })
}

async function checkConnection({ baseUrl, headers }: ModelsRequest): Promise<void> {
    const { error } = await tryCatch(() => getJson({ url: modelListUrl({ baseUrl }), headers }))
    if (!isNil(error)) {
        throw error
    }
}

async function testModel({ baseUrl, headers, modelId, apiStyle }: TestModelRequest): Promise<AIProviderTestModelResult> {
    const startedAt = performance.now()
    const usesResponses = apiStyle === 'responses'
    const url = `${trimTrailingSlashes({ value: baseUrl })}${usesResponses ? RESPONSES_PATH : CHAT_COMPLETIONS_PATH}`
    const { data: response, error } = await tryCatch(() => safeHttp.axios.request<unknown>({
        method: 'POST',
        url,
        headers,
        data: usesResponses ? responsesBody({ modelId }) : chatBody({ modelId }),
        timeout: MODEL_TEST_TIMEOUT_MS,
        signal: AbortSignal.timeout(MODEL_TEST_TIMEOUT_MS),
        maxContentLength: MAX_RESPONSE_BYTES,
    }))
    const latencyMs = Math.round(performance.now() - startedAt)
    if (!isNil(error)) {
        const statusCode = statusOf({ error })
        return {
            ok: false,
            latencyMs,
            ...(isNil(statusCode) ? {} : { statusCode }),
            message: errorMessageOf({ error }),
        }
    }
    const statusCode = responseStatusOf({ response })
    if (!isNil(statusCode) && (statusCode < 200 || statusCode >= 300)) {
        return {
            ok: false,
            latencyMs,
            statusCode,
            message: messageOfBody({ body: responseBodyOf({ response }) }) ?? `HTTP ${statusCode}`,
        }
    }
    const reply = usesResponses ? responsesReply({ data: responseBodyOf({ response }) }) : chatReply({ data: responseBodyOf({ response }) })
    return {
        ok: true,
        latencyMs,
        ...(isNil(reply) ? {} : { reply }),
    }
}

async function getJson({ url, headers }: { url: string, headers: Record<string, string> }): Promise<unknown> {
    const response = await safeHttp.axios.request<unknown>({
        method: 'GET',
        url,
        headers,
        timeout: MODEL_LIST_TIMEOUT_MS,
        signal: AbortSignal.timeout(MODEL_LIST_TIMEOUT_MS),
        maxContentLength: MAX_RESPONSE_BYTES,
    })
    return response?.data
}

function modelListUrl({ baseUrl }: { baseUrl: string }): string {
    return `${trimTrailingSlashes({ value: baseUrl })}${MODELS_PATH}`
}

function trimTrailingSlashes({ value }: { value: string }): string {
    let end = value.length
    while (end > 0 && value[end - 1] === '/') {
        end--
    }
    return value.slice(0, end)
}

function modelListError({ error, baseUrl, url }: { error: unknown, baseUrl: string, url: string }): ActivepiecesError {
    if (isSsrfBlocked({ error })) {
        return validationError(`Activepieces blocked the request to ${baseUrl} because it points to a private or internal address. Add that IP or CIDR range to AP_SSRF_ALLOW_LIST, or add models by hand.`)
    }
    const statusCode = statusOf({ error })
    if (statusCode === 401 || statusCode === 403) {
        return validationError('The server rejected the API key. Check the key and the API key header.')
    }
    if (statusCode === 404) {
        return validationError(`The server has no model list at ${url}. Check the base URL, or add models by hand.`)
    }
    const detail = error instanceof Error ? error.message : String(error)
    if (isNil(statusCode)) {
        return validationError(`Could not reach the model list at ${url}: ${detail}. Check the base URL, or add models by hand.`)
    }
    return validationError(`The server answered HTTP ${statusCode} for ${url}: ${detail}. Check the base URL, or add models by hand.`)
}

function isSsrfBlocked({ error }: { error: unknown }): boolean {
    return safeHttp.isSsrfFilterError(error)
}

function validationError(message: string): ActivepiecesError {
    return new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message } })
}

function responseStatusOf({ response }: { response: unknown }): number | undefined {
    if (!(typeof response === 'object' && response !== null && 'status' in response)) {
        return undefined
    }
    return typeof response.status === 'number' ? response.status : undefined
}

function responseBodyOf({ response }: { response: unknown }): unknown {
    if (!(typeof response === 'object' && response !== null && 'data' in response)) {
        return undefined
    }
    return response.data
}

function statusOf({ error }: { error: unknown }): number | undefined {
    if (!(typeof error === 'object' && error !== null && 'response' in error)) {
        return undefined
    }
    const response = error.response
    if (!(typeof response === 'object' && response !== null && 'status' in response)) {
        return undefined
    }
    return typeof response.status === 'number' ? response.status : undefined
}

function responseDataOf({ error }: { error: unknown }): unknown {
    if (!(typeof error === 'object' && error !== null && 'response' in error)) {
        return undefined
    }
    const response = error.response
    if (!(typeof response === 'object' && response !== null && 'data' in response)) {
        return undefined
    }
    return response.data
}

function errorMessageOf({ error }: { error: unknown }): string {
    const bodyMessage = messageOfBody({ body: responseDataOf({ error }) })
    if (!isNil(bodyMessage)) {
        return bodyMessage
    }
    return error instanceof Error ? error.message : String(error)
}

function messageOfBody({ body }: { body: unknown }): string | undefined {
    if (typeof body === 'string') {
        return body.trim().length === 0 ? undefined : body
    }
    if (!(typeof body === 'object' && body !== null)) {
        return undefined
    }
    if ('error' in body) {
        const error = body.error
        if (typeof error === 'string') {
            return error
        }
        if (typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string') {
            return error.message
        }
    }
    if ('message' in body && typeof body.message === 'string') {
        return body.message
    }
    return undefined
}

function chatReply({ data }: { data: unknown }): string | undefined {
    const parsed = ChatResponse.safeParse(data)
    if (!parsed.success) {
        return undefined
    }
    const choice = parsed.data.choices?.[0]
    const content = choice?.message?.content
    if (typeof content === 'string') {
        return textOrUndefined({ text: content })
    }
    if (Array.isArray(content)) {
        const text = content.flatMap((part) => typeof part.text === 'string' ? [part.text] : []).join('')
        return textOrUndefined({ text })
    }
    return textOrUndefined({ text: choice?.text })
}

function responsesReply({ data }: { data: unknown }): string | undefined {
    const parsed = ResponsesResponse.safeParse(data)
    if (!parsed.success) {
        return undefined
    }
    const outputText = textOrUndefined({ text: parsed.data.output_text })
    if (!isNil(outputText)) {
        return outputText
    }
    const text = (parsed.data.output ?? [])
        .flatMap((item) => item.content ?? [])
        .flatMap((part) => typeof part.text === 'string' ? [part.text] : [])
        .join('')
    return textOrUndefined({ text })
}

function textOrUndefined({ text }: { text: string | null | undefined }): string | undefined {
    if (isNil(text)) {
        return undefined
    }
    const trimmed = text.trim()
    return trimmed.length === 0 ? undefined : trimmed
}

function chatBody({ modelId }: { modelId: string }): Record<string, unknown> {
    return {
        model: modelId,
        messages: [{ role: 'user', content: TEST_PROMPT }],
        max_tokens: TEST_MAX_TOKENS,
    }
}

function responsesBody({ modelId }: { modelId: string }): Record<string, unknown> {
    return {
        model: modelId,
        input: TEST_PROMPT,
        max_output_tokens: TEST_MAX_TOKENS,
        store: false,
    }
}

const MODELS_PATH = '/models'
const CHAT_COMPLETIONS_PATH = '/chat/completions'
const RESPONSES_PATH = '/responses'
const TEST_PROMPT = 'Reply with the word OK.'
const TEST_MAX_TOKENS = 16
const MODEL_TEST_TIMEOUT_MS = 30_000
const MAX_RESPONSE_BYTES = 5 * 1024 * 1024

const ModelRow = z.object({
    id: z.string(),
    shutdown_date: z.string().nullish(),
})

const ModelListResponse = z.object({
    data: z.array(z.unknown()),
})

const ChatContentPart = z.object({
    text: z.string().nullish(),
})

const ChatResponse = z.object({
    choices: z.array(z.object({
        message: z.object({
            content: z.union([z.string(), z.array(ChatContentPart)]).nullish(),
        }).nullish(),
        text: z.string().nullish(),
    })).nullish(),
})

const ResponsesContentPart = z.object({
    text: z.string().nullish(),
})

const ResponsesResponse = z.object({
    output_text: z.string().nullish(),
    output: z.array(z.object({
        content: z.array(ResponsesContentPart).nullish(),
    })).nullish(),
})

export const openAiCompatibleModels = { suggestModels, checkConnection, testModel }

type ModelsRequest = {
    baseUrl: string
    headers: Record<string, string>
}

type TestModelRequest = {
    baseUrl: string
    headers: Record<string, string>
    modelId: string
    apiStyle: OpenAICompatibleProviderConfig['apiStyle']
}
