import { createServer, IncomingMessage, Server } from 'node:http'
import { apLogger } from '@activepieces/server-utils'
import { AiToolProvider } from '@activepieces/shared'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
    process.env['AP_SSRF_ALLOW_LIST'] = '127.0.0.1/32'
})

import { agentWorkerTools } from '../../../../../../src/lib/execute/jobs/ee/agent/agent-worker-tools'
import { webResearch } from '../../../../../../src/lib/execute/jobs/ee/agent/personalization-sources'

let server: Server
let baseUrl: string
let received: IncomingMessage[] = []

beforeAll(async () => {
    server = createServer((request, response) => {
        received.push(request)
        const url = new URL(request.url ?? '/', 'http://127.0.0.1')
        if (url.pathname === '/json-off/search') {
            response.writeHead(403).end()
            return
        }
        response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
            answers: ['Activepieces is open source.'],
            results: [{ title: `Result for ${url.searchParams.get('q')}`, url: 'https://www.activepieces.com', content: 'Automation' }],
        }))
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    baseUrl = `http://127.0.0.1:${typeof address === 'object' && address !== null ? address.port : 0}`
})

afterAll(async () => {
    await new Promise((resolve) => server.close(resolve))
})

beforeEach(() => {
    received = []
})

describe('SearXNG over real HTTP', () => {
    it('ap_web_search returns SearXNG results and taints the turn', async () => {
        const taintState = { tainted: false }
        const tools = agentWorkerTools.createSearchTools({ webSearch: { provider: AiToolProvider.SEARXNG, config: { baseUrl } }, taintState })

        const result = await tools.ap_web_search.execute?.({ query: 'activepieces' }, { toolCallId: 'call-1', messages: [] })

        expect(result).toEqual({
            query: 'activepieces',
            answer: 'Activepieces is open source.',
            results: [{ title: 'Result for activepieces', url: 'https://www.activepieces.com', content: 'Automation' }],
        })
        expect(taintState.tainted).toBe(true)
        expect(received[0].url).toBe('/search?q=activepieces&format=json')
        expect(received[0].headers.authorization).toBeUndefined()
    })

    it('sends the optional key as a Bearer header', async () => {
        const tools = agentWorkerTools.createSearchTools({ webSearch: { provider: AiToolProvider.SEARXNG, apiKey: 'proxy-key', config: { baseUrl } }, taintState: { tainted: false } })

        await tools.ap_web_search.execute?.({ query: 'activepieces' }, { toolCallId: 'call-1', messages: [] })

        expect(received[0].headers.authorization).toBe('Bearer proxy-key')
    })

    it('tells the model how to fix a SearXNG with JSON turned off', async () => {
        const tools = agentWorkerTools.createSearchTools({ webSearch: { provider: AiToolProvider.SEARXNG, config: { baseUrl: `${baseUrl}/json-off` } }, taintState: { tainted: false } })

        const result = await tools.ap_web_search.execute?.({ query: 'activepieces' }, { toolCallId: 'call-1', messages: [] })

        expect(JSON.stringify(result)).toContain('Turn on json under search.formats')
        expect(JSON.stringify(result)).not.toContain('127.0.0.1')
    })

    it('blocks a private address that is not allowed', async () => {
        const tools = agentWorkerTools.createSearchTools({ webSearch: { provider: AiToolProvider.SEARXNG, config: { baseUrl: 'http://10.255.255.1:8080' } }, taintState: { tainted: false } })

        const result = await tools.ap_web_search.execute?.({ query: 'activepieces' }, { toolCallId: 'call-1', messages: [] })

        expect(JSON.stringify(result)).toContain('AP_SSRF_ALLOW_LIST')
        expect(received).toHaveLength(0)
    })

    it('personalization research reads every query through SearXNG', async () => {
        const blocks = await webResearch({
            webSearch: { provider: AiToolProvider.SEARXNG, config: { baseUrl } },
            queries: [{ query: 'acme pricing', focus: 'company' }, { query: 'acme news', focus: 'company' }],
            log: apLogger.create(),
        })

        expect(blocks.map((block) => block.block)).toEqual([
            '--- SEARCH: acme pricing ---\nActivepieces is open source.\nResult for acme pricing: Automation',
            '--- SEARCH: acme news ---\nActivepieces is open source.\nResult for acme news: Automation',
        ])
        expect(received).toHaveLength(2)
    })
})
