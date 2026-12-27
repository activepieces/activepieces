import { BROWSER_EXCLUDED_PLAYWRIGHT_TOOLS, BROWSER_PLAYWRIGHT_TOOL_NAMES } from '@activepieces/shared'
import { createMCPClient } from '@ai-sdk/mcp'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { createConnection } from '@playwright/mcp'
import { asSchema } from 'ai'
import { describe, expect, it } from 'vitest'

describe('pinned Playwright MCP tool contract', () => {
    it('matches the reviewed tool names and input schemas', async () => {
        const tools = await listPinnedTools()
        const contract = Object.fromEntries(await Promise.all(Object.keys(tools).sort().map(async (name) => [name, {
            description: tools[name].description ?? '',
            inputSchema: await asSchema(tools[name].inputSchema).jsonSchema,
        }])))
        await expect(JSON.stringify(contract, null, 2) + '\n').toMatchFileSnapshot('./browser-playwright-tools.contract.json')
    })

    it('has every allowlisted tool upstream, and every other upstream tool on the reviewed exclusion list', async () => {
        const upstream = Object.keys(await listPinnedTools())
        expect(upstream).toEqual(expect.arrayContaining([...BROWSER_PLAYWRIGHT_TOOL_NAMES]))
        const notAllowed = upstream.filter((name) => !BROWSER_PLAYWRIGHT_TOOL_NAMES.includes(name))
        expect(BROWSER_EXCLUDED_PLAYWRIGHT_TOOLS).toEqual(expect.arrayContaining(notAllowed))
    })

    it('keeps the tools that run page script, touch worker files or return request headers and cookies off the allowlist', () => {
        for (const name of ['browser_evaluate', 'browser_run_code_unsafe', 'browser_file_upload', 'browser_network_request', 'browser_network_requests']) {
            expect(BROWSER_PLAYWRIGHT_TOOL_NAMES).not.toContain(name)
            expect(BROWSER_EXCLUDED_PLAYWRIGHT_TOOLS).toContain(name)
        }
    })
})

async function listPinnedTools(): ReturnType<Awaited<ReturnType<typeof createMCPClient>>['tools']> {
    const server = await createConnection({ webmcp: false, codegen: 'none' }, async () => {
        throw new Error('No browser in the contract test')
    })
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
    await server.connect(serverTransport)
    const client = await createMCPClient({ transport: clientTransport })
    const tools = await client.tools()
    await client.close()
    return tools
}
