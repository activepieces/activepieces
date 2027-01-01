import { safeHttp } from '@activepieces/server-utils'
import { ToolExecutionOptions } from 'ai'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createWebTools } from '../../../../../../src/lib/execute/jobs/ee/agent/tools/web-media-tools'

describe('ap_fetch_url', () => {
    afterEach(() => {
        vi.restoreAllMocks()
    })

    it('returns the readable text of an html page without tags, scripts or styles', async () => {
        stubFetch({ html: '<html><head><title>Docs</title><script>track()</script><style>.a{color:red}</style></head><body><p>Hello &amp; welcome</p><p>Second paragraph</p></body></html>' })

        const result = await fetchUrl()

        expect(result.content).toContain('Hello & welcome')
        expect(result.content).toContain('Second paragraph')
        expect(result.content).not.toMatch(/<p>|track\(\)|color:red/)
    })

    it('reads a large html page without blocking the worker', async () => {
        const row = '<tr><td class="c"><a href="/item?id=1&amp;q=2">Item name</a></td><td><span style="color:red">value 123</span></td></tr>\n'
        stubFetch({ html: `<html><body><table>${row.repeat(Math.ceil(LARGE_PAGE_BYTES / row.length))}</table></body></html>` })

        const startedAt = Date.now()
        const result = await fetchUrl()
        const elapsedMs = Date.now() - startedAt

        expect(result.content).toContain('Item name')
        expect(elapsedMs).toBeLessThan(MAX_PARSE_MS)
    }, 120_000)
})

function stubFetch({ html }: { html: string }): void {
    const response = { data: html, headers: { 'content-type': 'text/html; charset=utf-8' } }
    vi.spyOn(safeHttp.axios, 'get').mockResolvedValue(response)
}

async function fetchUrl(): Promise<{ url: string, content: string }> {
    const execute = createWebTools({ taintState: { tainted: false } })['ap_fetch_url'].execute
    if (!execute) {
        throw new Error('ap_fetch_url has no execute')
    }
    const result: unknown = await execute({ url: 'https://example.com/docs' }, EXECUTION_OPTIONS)
    if (!isFetchedPage(result)) {
        throw new Error(`unexpected ap_fetch_url result: ${JSON.stringify(result)}`)
    }
    return result
}

function isFetchedPage(value: unknown): value is { url: string, content: string } {
    return typeof value === 'object' && value !== null && 'content' in value && typeof value.content === 'string'
}

const LARGE_PAGE_BYTES = 200 * 1024
const MAX_PARSE_MS = 2_000
const EXECUTION_OPTIONS: ToolExecutionOptions<undefined> = { toolCallId: 'call-1', messages: [], context: undefined }
