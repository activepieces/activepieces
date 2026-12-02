import { ActivepiecesError, ErrorCode, isNil, isObject, tryCatch } from '@activepieces/core-utils'
import { AI_TOOL_SERVICES, AiToolService, isAiToolService } from '@activepieces/shared'
import { isAxiosError } from 'axios'
import { safeHttp } from './safe-http'

async function search({ tool, query, maxResults, timeoutMs, signal }: SearchRequest): Promise<WebSearchApiResult> {
    const runner = serviceOf({ provider: tool.provider }).runner.search
    if (isNil(runner)) {
        throw serviceError(`${tool.provider} cannot search the web`)
    }
    return runner({ tool, query, maxResults, timeoutMs, signal })
}

async function testConnection({ tool }: { tool: AiToolCall }): Promise<void> {
    const { name, runner: { testConnection: test } } = serviceOf({ provider: tool.provider })
    if (isNil(test)) {
        return
    }
    const { error } = await tryCatch(() => test({ tool }))
    if (!isNil(error)) {
        throw connectionError({ error, name })
    }
}

function serviceOf({ provider }: { provider: string }): { name: string, runner: ServiceRunner } {
    if (!isAiToolService(provider)) {
        throw serviceError(`Unknown AI tool service: ${provider}`)
    }
    return { name: AI_TOOL_SERVICES[provider].name, runner: RUNNERS[provider] }
}

async function searchTavily({ tool, query, maxResults, timeoutMs, signal }: SearchRequest): Promise<WebSearchApiResult> {
    const response = await safeHttp.axios.post('https://api.tavily.com/search', {
        query,
        max_results: maxResults,
        include_answer: true,
        search_depth: 'basic',
    }, {
        signal,
        timeout: timeoutMs,
        headers: { ...bearer({ tool }), 'Content-Type': 'application/json' },
    })
    const body = isObject(response.data) ? response.data : {}
    return {
        answer: typeof body['answer'] === 'string' ? body['answer'] : undefined,
        results: toResults({ raw: body['results'] }),
    }
}

function getWithKey({ url }: { url: string }): (request: { tool: AiToolCall }) => Promise<void> {
    return async ({ tool }) => {
        const { error } = await tryCatch(() => safeHttp.axios.get(url, { timeout: TEST_TIMEOUT_MS, headers: bearer({ tool }) }))
        const keyRejected = isAxiosError(error) && (error.response?.status === 401 || error.response?.status === 403)
        if (keyRejected) {
            throw error
        }
    }
}

function bearer({ tool }: { tool: AiToolCall }): Record<string, string> {
    return isNil(tool.apiKey) || tool.apiKey === '' ? {} : { Authorization: `Bearer ${tool.apiKey}` }
}

function toResults({ raw }: { raw: unknown }): WebSearchApiResult['results'] {
    const rows = Array.isArray(raw) ? raw : []
    return rows.map((row) => {
        const item = isObject(row) ? row : {}
        return {
            title: typeof item['title'] === 'string' ? item['title'] : '',
            url: typeof item['url'] === 'string' ? item['url'] : '',
            content: typeof item['content'] === 'string' ? item['content'] : '',
        }
    })
}

function connectionError({ error, name }: { error: unknown, name: string }): ActivepiecesError {
    if (error instanceof ActivepiecesError) {
        return error
    }
    if (safeHttp.isSsrfFilterError(error)) {
        return serviceError(`The request to ${name} was blocked because it points to a private or internal address. Add that IP or CIDR range to AP_SSRF_ALLOW_LIST on the app and the worker.`)
    }
    const status = isAxiosError(error) ? error.response?.status : undefined
    if (status === 401 || status === 403) {
        return serviceError(`${name} rejected the API key.`)
    }
    const detail = error instanceof Error ? error.message : String(error)
    return serviceError(`Could not reach ${name}: ${detail}`)
}

function serviceError(message: string): ActivepiecesError {
    return new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message } })
}

const TEST_TIMEOUT_MS = 15_000

const RUNNERS: Record<AiToolService, ServiceRunner> = {
    tavily: { search: searchTavily, testConnection: getWithKey({ url: 'https://api.tavily.com/usage' }) },
    firecrawl: { testConnection: getWithKey({ url: 'https://api.firecrawl.dev/v2/team/credit-usage' }) },
    apify: { testConnection: getWithKey({ url: 'https://api.apify.com/v2/users/me' }) },
    fal: {},
}

export const aiToolServices = { search, testConnection }

export type AiToolCall = {
    provider: string
    apiKey?: string
    config?: Record<string, unknown>
}

export type WebSearchApiResult = {
    answer?: string
    results: { title: string, url: string, content: string }[]
}

type SearchRequest = {
    tool: AiToolCall
    query: string
    maxResults: number
    timeoutMs: number
    signal?: AbortSignal
}

type ServiceRunner = {
    search?: (request: SearchRequest) => Promise<WebSearchApiResult>
    testConnection?: (request: { tool: AiToolCall }) => Promise<void>
}
