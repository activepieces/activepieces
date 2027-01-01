import { ActivepiecesError, ErrorCode, isNil, isObject, tryCatch } from '@activepieces/core-utils'
import { AI_TOOL_SERVICES, AiToolService, AiToolServiceConfig, isAiToolService } from '@activepieces/shared'
import { isAxiosError } from 'axios'
import { safeHttp } from './safe-http'

async function search({ tool, query, maxResults, timeoutMs, signal }: SearchRequest): Promise<WebSearchApiResult> {
    const runner = serviceOf({ provider: tool.provider }).runner.search
    if (isNil(runner)) {
        throw serviceError(`${tool.provider} cannot search the web`)
    }
    return runner({ tool, query, maxResults, timeoutMs, signal })
}

async function generateImage({ tool, modelId, prompt, imageSize, timeoutMs, signal }: ImageRequest): Promise<ServiceImage> {
    const runner = serviceOf({ provider: tool.provider }).runner.generateImage
    if (isNil(runner)) {
        throw serviceError(`${tool.provider} cannot make images`)
    }
    return runner({ tool, modelId, prompt, imageSize, timeoutMs, signal })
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

async function searchSearxng({ tool, query, maxResults, timeoutMs, signal }: SearchRequest): Promise<WebSearchApiResult> {
    const config = AiToolServiceConfig.safeParse(tool.config)
    if (!config.success) {
        throw serviceError('SearXNG needs a valid base URL.')
    }
    const baseUrl = config.data.baseUrl.replace(/\/$/, '')
    const { data: response, error } = await tryCatch(() => safeHttp.axios.get<unknown>(`${baseUrl}/search`, {
        params: { q: query, format: 'json' },
        signal,
        timeout: timeoutMs,
        maxContentLength: MAX_RESPONSE_BYTES,
        headers: { ...SEARXNG_HEADERS, ...bearer({ tool }) },
    }))
    if (!isNil(error)) {
        throw searxngError({ error })
    }
    const body = response?.data
    if (!isObject(body) || !Array.isArray(body['results'])) {
        throw serviceError(SEARXNG_JSON_OFF)
    }
    const answers = Array.isArray(body['answers']) ? body['answers'].flatMap(answerText) : []
    return {
        answer: answers.length > 0 ? answers.join('\n') : undefined,
        results: toResults({ raw: body['results'] }).slice(0, maxResults),
    }
}

async function generateFalImage({ tool, modelId, prompt, imageSize, timeoutMs, signal }: ImageRequest): Promise<ServiceImage> {
    const response = await safeHttp.axios.post(`https://fal.run/${modelId}`, {
        prompt,
        ...(isNil(imageSize) ? {} : { image_size: imageSize }),
        num_images: 1,
    }, {
        signal,
        timeout: timeoutMs,
        headers: { Authorization: `Key ${tool.apiKey ?? ''}`, 'Content-Type': 'application/json' },
    })
    const body = isObject(response.data) ? response.data : {}
    const images = Array.isArray(body['images']) ? body['images'] : []
    const first = isObject(images[0]) ? images[0] : {}
    const imageUrl = typeof first['url'] === 'string' ? first['url'] : ''
    if (!imageUrl) {
        throw new Error('The image provider returned no image.')
    }
    const mediaType = typeof first['content_type'] === 'string' ? first['content_type'] : 'image/png'
    const download = await safeHttp.axios.get<ArrayBuffer>(imageUrl, {
        signal,
        timeout: timeoutMs,
        responseType: 'arraybuffer',
        maxContentLength: MAX_IMAGE_BYTES,
        maxBodyLength: MAX_IMAGE_BYTES,
    })
    return { bytes: Buffer.from(download.data), mediaType }
}

function answerText(answer: unknown): string[] {
    if (typeof answer === 'string') {
        return [answer]
    }
    return isObject(answer) && typeof answer['answer'] === 'string' ? [answer['answer']] : []
}

function searxngError({ error }: { error: unknown }): ActivepiecesError {
    const status = isAxiosError(error) ? error.response?.status : undefined
    if (status === 403) {
        return serviceError('SearXNG refused the request. Turn on json under search.formats in its settings.yml, or check the API key if a proxy sits in front of it.')
    }
    if (status === 429) {
        return serviceError(`The SearXNG limiter blocked the request. Add this server's IP to pass_ip in limiter.toml, or turn the limiter off.`)
    }
    return connectionError({ error, name: 'SearXNG' })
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
    const code = isAxiosError(error) ? error.code : undefined
    return serviceError(isNil(code) ? `Could not reach ${name}.` : `Could not reach ${name} (${code}).`)
}

function serviceError(message: string): ActivepiecesError {
    return new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message } }, message)
}

const TEST_TIMEOUT_MS = 15_000
const SEARXNG_JSON_OFF = 'SearXNG did not return JSON. Turn on json under search.formats in its settings.yml.'
const MAX_RESPONSE_BYTES = 5 * 1024 * 1024
const MAX_IMAGE_BYTES = 20 * 1024 * 1024
const SEARXNG_HEADERS = {
    Accept: 'application/json, text/html;q=0.9',
    'Accept-Encoding': 'gzip, deflate',
    'Accept-Language': 'en-US,en;q=0.9',
    'User-Agent': 'Mozilla/5.0 (compatible; Activepieces/1.0)',
}

const RUNNERS: Record<AiToolService, ServiceRunner> = {
    tavily: { search: searchTavily, testConnection: getWithKey({ url: 'https://api.tavily.com/usage' }) },
    firecrawl: { testConnection: getWithKey({ url: 'https://api.firecrawl.dev/v2/team/credit-usage' }) },
    apify: { testConnection: getWithKey({ url: 'https://api.apify.com/v2/users/me' }) },
    fal: { generateImage: generateFalImage },
    searxng: {
        search: searchSearxng,
        testConnection: async ({ tool }) => {
            await searchSearxng({ tool, query: 'activepieces', maxResults: 1, timeoutMs: TEST_TIMEOUT_MS })
        },
    },
}

export const aiToolServices = { search, generateImage, testConnection }

export const FAL_IMAGE_MODELS = [
    { id: 'fal-ai/flux-pro/v1.1', name: 'Flux Pro 1.1' },
    { id: 'fal-ai/ideogram/v3', name: 'Ideogram v3' },
    { id: 'fal-ai/recraft-v3', name: 'Recraft v3' },
    { id: 'fal-ai/flux/dev', name: 'Flux Dev' },
] as const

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

type ImageRequest = {
    tool: AiToolCall
    modelId: string
    prompt: string
    imageSize?: string
    timeoutMs: number
    signal?: AbortSignal
}

export type ServiceImage = { bytes: Buffer, mediaType: string }

type ServiceRunner = {
    search?: (request: SearchRequest) => Promise<WebSearchApiResult>
    generateImage?: (request: ImageRequest) => Promise<ServiceImage>
    testConnection?: (request: { tool: AiToolCall }) => Promise<void>
}
