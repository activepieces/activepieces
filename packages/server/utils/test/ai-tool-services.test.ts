import { ActivepiecesError } from '@activepieces/core-utils'
import { AiToolProvider } from '@activepieces/shared'
import { AxiosError, AxiosHeaders } from 'axios'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { aiToolServices } from '../src/ai-tool-services'
import { safeHttp } from '../src/safe-http'

describe('aiToolServices.testConnection', () => {
    afterEach(() => {
        vi.restoreAllMocks()
    })

    it.each([
        [AiToolProvider.TAVILY, 'https://api.tavily.com/usage'],
        [AiToolProvider.FIRECRAWL, 'https://api.firecrawl.dev/v2/team/credit-usage'],
        [AiToolProvider.APIFY, 'https://api.apify.com/v2/users/me'],
    ])('checks the %s key on its free account endpoint', async (provider, url) => {
        const get = vi.spyOn(safeHttp.axios, 'get').mockResolvedValue({ data: {} })

        await aiToolServices.testConnection({ tool: { provider, apiKey: 'key-1' } })

        expect(get).toHaveBeenCalledWith(url, expect.objectContaining({ headers: { Authorization: 'Bearer key-1' } }))
    })

    it('makes no call for fal.ai, which has no free check', async () => {
        const get = vi.spyOn(safeHttp.axios, 'get')

        await aiToolServices.testConnection({ tool: { provider: AiToolProvider.FAL, apiKey: 'key-1' } })

        expect(get).not.toHaveBeenCalled()
    })

    it('says the service rejected the key on 401', async () => {
        vi.spyOn(safeHttp.axios, 'get').mockRejectedValue(httpError({ status: 401 }))

        expect(await errorMessageOf(aiToolServices.testConnection({ tool: { provider: AiToolProvider.TAVILY, apiKey: 'bad' } }))).toBe('Tavily rejected the API key.')
    })

    it.each([503, 429])('saves the key when the service answers %s', async (status) => {
        vi.spyOn(safeHttp.axios, 'get').mockRejectedValue(httpError({ status }))

        await expect(aiToolServices.testConnection({ tool: { provider: AiToolProvider.APIFY, apiKey: 'key-1' } })).resolves.toBeUndefined()
    })

    it('saves the key when the service cannot be reached', async () => {
        vi.spyOn(safeHttp.axios, 'get').mockRejectedValue(new AxiosError('timeout', 'ECONNABORTED'))

        await expect(aiToolServices.testConnection({ tool: { provider: AiToolProvider.FIRECRAWL, apiKey: 'key-1' } })).resolves.toBeUndefined()
    })

    it('refuses a provider it does not know', async () => {
        expect(await errorMessageOf(aiToolServices.testConnection({ tool: { provider: 'brave', apiKey: 'key-1' } }))).toBe('Unknown AI tool service: brave')
    })
})

describe('aiToolServices.search', () => {
    afterEach(() => {
        vi.restoreAllMocks()
    })

    it('maps a Tavily answer and results', async () => {
        const post = vi.spyOn(safeHttp.axios, 'post').mockResolvedValue({
            data: { answer: 'Open source.', results: [{ title: 'Home', url: 'https://www.activepieces.com', content: 'Automation', score: 1 }] },
        })

        const result = await aiToolServices.search({ tool: { provider: AiToolProvider.TAVILY, apiKey: 'key-1' }, query: 'activepieces', maxResults: 5, timeoutMs: 1_000 })

        expect(post).toHaveBeenCalledWith('https://api.tavily.com/search', expect.objectContaining({ query: 'activepieces', max_results: 5 }), expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer key-1' }) }))
        expect(result).toEqual({ answer: 'Open source.', results: [{ title: 'Home', url: 'https://www.activepieces.com', content: 'Automation' }] })
    })

    it('refuses a service that does not search', async () => {
        expect(await errorMessageOf(aiToolServices.search({ tool: { provider: AiToolProvider.FIRECRAWL, apiKey: 'key-1' }, query: 'q', maxResults: 1, timeoutMs: 1_000 }))).toBe('firecrawl cannot search the web')
    })

    it('never falls back to Tavily for a provider it does not know', async () => {
        const post = vi.spyOn(safeHttp.axios, 'post')

        expect(await errorMessageOf(aiToolServices.search({ tool: { provider: 'brave', apiKey: 'key-1' }, query: 'q', maxResults: 1, timeoutMs: 1_000 }))).toBe('Unknown AI tool service: brave')
        expect(post).not.toHaveBeenCalled()
    })
})

function httpError({ status }: { status: number }): AxiosError {
    return new AxiosError('failed', String(status), undefined, undefined, {
        status,
        statusText: '',
        data: '',
        headers: {},
        config: { headers: new AxiosHeaders() },
    })
}

async function errorMessageOf(promise: Promise<unknown>): Promise<string> {
    const error = await promise.then(() => undefined, (e: unknown) => e)
    expect(error).toBeInstanceOf(ActivepiecesError)
    return error instanceof ActivepiecesError && error.error.code === 'VALIDATION' ? error.error.params.message : ''
}
