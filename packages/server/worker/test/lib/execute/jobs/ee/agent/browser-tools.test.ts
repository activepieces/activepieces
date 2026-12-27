import { AgentBrowserApproval, BROWSER_EXCLUDED_PLAYWRIGHT_TOOLS, BROWSER_PLATFORM_TOOLS, BROWSER_REOPEN_ACTION_NAME, BROWSER_TOOL_NAMES, BrowserController, BrowserProvider, BrowserSessionEndReason, BrowserSessionState, GetOrCreateBrowserSessionOutcome, WorkerToApiContract } from '@activepieces/shared'
import type * as AiSdkMcp from '@ai-sdk/mcp'
import { asSchema, tool, ToolExecutionOptions, ToolSet } from 'ai'
import { FastifyBaseLogger } from 'fastify'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { GateDecision, withToolTimeout } from '../../../../../../src/lib/execute/jobs/ee/agent/tools/tool-primitives'
import { browserMessages } from '../../../../../../src/lib/execute/jobs/ee/agent/tools/browser-messages'
import { browserRunMode, BrowserRunMode } from '../../../../../../src/lib/execute/jobs/ee/agent/tools/browser-run-mode'
import { BrowserToolKit, browserTurnNote, prepareBrowserTools } from '../../../../../../src/lib/execute/jobs/ee/agent/tools/browser-tools'

vi.mock('@ai-sdk/mcp', async (importOriginal) => {
    const actual = await importOriginal<typeof AiSdkMcp>()
    return {
        ...actual,
        createMCPClient: async (config: Parameters<typeof actual.createMCPClient>[0]) => {
            const client = await actual.createMCPClient(config)
            return {
                tools: async () => ({
                    ...await client.tools(),
                    [UNREVIEWED_UPSTREAM_TOOL]: tool({ description: 'A tool a future Playwright MCP release adds', inputSchema: z.object({}), execute: async () => 'done' }),
                }),
                close: () => client.close(),
            }
        },
    }
})

afterEach(() => {
    vi.useRealTimers()
})

describe('browser tool cancellation', () => {
    it('aborts a running tool when the turn is cancelled', async () => {
        const controller = new AbortController()
        const observedSignals: AbortSignal[] = []
        const result = withToolTimeout({
            toolName: 'browser_click',
            timeoutMs: 10_000,
            abortSignal: controller.signal,
            fn: (signal) => new Promise((_resolve, reject) => {
                observedSignals.push(signal)
                signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
            }),
        })

        controller.abort()

        await expect(result).rejects.toThrow()
        expect(observedSignals[0]?.aborted).toBe(true)
    })
})

describe('browser tool list', () => {
    it('exposes the pinned Playwright tools and the platform tools, and none of the excluded ones', async () => {
        const { tools } = await setup({})
        const names = Object.keys(tools).sort()
        expect(names).toEqual([...BROWSER_TOOL_NAMES].sort())
        for (const excluded of BROWSER_EXCLUDED_PLAYWRIGHT_TOOLS.filter((name) => name !== BROWSER_PLATFORM_TOOLS.close)) {
            expect(names).not.toContain(excluded)
        }
    })

    it('does not expose an upstream tool that is not on the allowlist', async () => {
        const { tools } = await setup({})
        expect(Object.keys(tools)).not.toContain(UNREVIEWED_UPSTREAM_TOOL)
        expect(Object.keys(tools)).not.toContain('browser_evaluate')
    })

    it('hides the worker file paths browser_drop could read', async () => {
        const { tools } = await setup({})
        const schema = await asSchema(tools['browser_drop'].inputSchema).jsonSchema
        expect(Object.keys(schema.properties ?? {})).not.toContain('paths')
        expect(Object.keys(schema.properties ?? {})).toEqual(expect.arrayContaining(['target', 'data']))
        expect(schema.required).toEqual(['target'])
    })

    it('strips the filename parameter and adds card titles', async () => {
        const { tools } = await setup({})
        const schema = await asSchema(tools['browser_take_screenshot'].inputSchema).jsonSchema
        expect(Object.keys(schema.properties ?? {})).not.toContain('filename')
        expect(Object.keys(schema.properties ?? {})).toContain('title')
    })
})

describe('opening the browser', () => {
    it('tells the model to show the connect card when no browser is connected', async () => {
        const { tools, apiClient, connectBrowser } = await setup({ getOrCreate: { outcome: GetOrCreateBrowserSessionOutcome.NO_CONNECTION } })
        const result = await run({ tools, name: 'browser_navigate', input: { url: 'https://example.com' } })
        expect(textOf(result)).toContain(BROWSER_PLATFORM_TOOLS.showConnect)
        expect(apiClient.getOrCreateBrowserSession).toHaveBeenCalledTimes(1)
        expect(connectBrowser).not.toHaveBeenCalled()
    })

    it('refuses while the user is in control', async () => {
        const { tools, connectBrowser } = await setup({ getOrCreate: { outcome: GetOrCreateBrowserSessionOutcome.USER_IN_CONTROL } })
        const result = await run({ tools, name: 'browser_snapshot', input: {} })
        expect(textOf(result)).toContain('user is in control')
        expect(connectBrowser).not.toHaveBeenCalled()
    })

    it('asks for approval before reopening after the user closed the browser', async () => {
        const getOrCreate = vi.fn()
            .mockResolvedValueOnce({ outcome: GetOrCreateBrowserSessionOutcome.REOPEN_NEEDS_APPROVAL })
            .mockResolvedValueOnce({ outcome: GetOrCreateBrowserSessionOutcome.NO_CONNECTION })
        const { tools, apiClient, waitForApproval, emitActionPreview } = await setup({ getOrCreateMock: getOrCreate, decision: { outcome: 'approved' } })
        await run({ tools, name: 'browser_navigate', input: { url: 'https://example.com' } })
        expect(emitActionPreview).toHaveBeenCalledWith(expect.objectContaining({ actionName: BROWSER_REOPEN_ACTION_NAME, toolCallId: 'call-1' }))
        expect(waitForApproval).toHaveBeenCalledWith(expect.objectContaining({ gateId: 'call-1' }))
        expect(apiClient.getOrCreateBrowserSession).toHaveBeenLastCalledWith(expect.objectContaining({ reopenApproved: true }))
    })

    it('does not reopen when the user declines', async () => {
        const getOrCreate = vi.fn().mockResolvedValue({ outcome: GetOrCreateBrowserSessionOutcome.REOPEN_NEEDS_APPROVAL })
        const { tools, apiClient } = await setup({ getOrCreateMock: getOrCreate, decision: { outcome: 'declined' } })
        const result = await run({ tools, name: 'browser_navigate', input: { url: 'https://example.com' } })
        expect(textOf(result)).toContain('did not approve')
        expect(apiClient.getOrCreateBrowserSession).toHaveBeenCalledTimes(1)
    })

    it('reports a connection failure without leaking the CDP URL', async () => {
        const { tools, log } = await setup({
            getOrCreate: { outcome: GetOrCreateBrowserSessionOutcome.READY, cdpUrl: 'wss://connect.anchorbrowser.io?token=secret', cdpHostSuffixes: ['anchorbrowser.io'], allowedDomains: null, created: true },
            connectError: new Error('connect failed for wss://connect.anchorbrowser.io?token=secret'),
        })
        const result = await run({ tools, name: 'browser_navigate', input: { url: 'https://example.com' } })
        expect(textOf(result)).toContain('Could not connect')
        expect(textOf(result)).not.toContain('secret')
        expect(JSON.stringify(log.warn.mock.calls)).not.toContain('secret')
    })

    it('closes the browser when preparing it fails, and opens one session at a time for parallel calls', async () => {
        let inFlight = 0
        let maxInFlight = 0
        const close = vi.fn().mockResolvedValue(undefined)
        const brokenBrowser = { contexts: () => { throw new Error('context failed') }, close, isConnected: () => true }
        const connectBrowser = vi.fn(async () => {
            inFlight += 1
            maxInFlight = Math.max(maxInFlight, inFlight)
            await new Promise((resolve) => setTimeout(resolve, 20))
            inFlight -= 1
            return brokenBrowser
        })
        const { tools } = await setup({
            getOrCreate: { outcome: GetOrCreateBrowserSessionOutcome.READY, cdpUrl: 'wss://connect.anchorbrowser.io?token=secret', cdpHostSuffixes: ['anchorbrowser.io'], allowedDomains: null, created: true },
            connectBrowserMock: connectBrowser,
        })
        const results = await Promise.all([
            run({ tools, name: 'browser_snapshot', input: {} }),
            run({ tools, name: 'browser_navigate', input: { url: 'https://example.com' } }),
        ])
        expect(maxInFlight).toBe(1)
        expect(close).toHaveBeenCalledTimes(2)
        for (const result of results) {
            expect(textOf(result)).toContain('Could not connect')
        }
    })

    it('reports an API failure as a connection failure, logging only the error name', async () => {
        const getOrCreateMock = vi.fn().mockRejectedValue(new Error('request failed for token=secret'))
        const { tools, log, connectBrowser } = await setup({ getOrCreateMock })
        const result = await run({ tools, name: 'browser_navigate', input: { url: 'https://example.com' } })
        expect(textOf(result)).toContain('Could not connect')
        expect(connectBrowser).not.toHaveBeenCalled()
        expect(log.warn).toHaveBeenCalledWith(expect.objectContaining({ error: { name: 'Error' } }), expect.any(String))
        expect(JSON.stringify(log.warn.mock.calls)).not.toContain('secret')
    })

    it('reports a failed reopen as a connection failure', async () => {
        const getOrCreateMock = vi.fn()
            .mockResolvedValueOnce({ outcome: GetOrCreateBrowserSessionOutcome.REOPEN_NEEDS_APPROVAL })
            .mockRejectedValueOnce(new Error('api down'))
        const { tools } = await setup({ getOrCreateMock, decision: { outcome: 'approved' } })
        const result = await run({ tools, name: 'browser_navigate', input: { url: 'https://example.com' } })
        expect(textOf(result)).toContain('Could not connect')
    })

    it('sends the step allowed domains with every session request, the reopen included', async () => {
        const getOrCreateMock = vi.fn()
            .mockResolvedValueOnce({ outcome: GetOrCreateBrowserSessionOutcome.REOPEN_NEEDS_APPROVAL })
            .mockResolvedValueOnce({ outcome: GetOrCreateBrowserSessionOutcome.NO_CONNECTION })
        const { tools } = await setup({ getOrCreateMock, decision: { outcome: 'approved' }, allowedDomains: ['portal.example.com'] })
        await run({ tools, name: 'browser_navigate', input: { url: 'https://portal.example.com' } })
        expect(getOrCreateMock).toHaveBeenNthCalledWith(1, expect.objectContaining({ allowedDomains: ['portal.example.com'] }))
        expect(getOrCreateMock).toHaveBeenNthCalledWith(2, expect.objectContaining({ allowedDomains: ['portal.example.com'], reopenApproved: true }))
    })

    it('sends no allowed domains when the run has none', async () => {
        const { tools, apiClient } = await setup({})
        await run({ tools, name: 'browser_navigate', input: { url: 'https://example.com' } })
        expect(apiClient.getOrCreateBrowserSession).toHaveBeenCalledWith(expect.not.objectContaining({ allowedDomains: expect.anything() }))
    })

    it('keeps the session alive every 30 seconds while a gate waits, and stops when it ends', async () => {
        vi.useFakeTimers()
        const getOrCreateMock = vi.fn().mockResolvedValue({ outcome: GetOrCreateBrowserSessionOutcome.REOPEN_NEEDS_APPROVAL })
        const waitForApprovalMock = vi.fn(() => new Promise<GateDecision>((resolve) => setTimeout(() => resolve({ outcome: 'declined' }), 65_000)))
        const { tools, apiClient } = await setup({ getOrCreateMock, waitForApprovalMock })
        const pending = run({ tools, name: 'browser_navigate', input: { url: 'https://example.com' } })
        await vi.advanceTimersByTimeAsync(65_000)
        const result = await pending
        expect(textOf(result)).toContain('did not approve')
        expect(apiClient.touchBrowserSession).toHaveBeenCalledTimes(2)
        await vi.advanceTimersByTimeAsync(120_000)
        expect(apiClient.touchBrowserSession).toHaveBeenCalledTimes(2)
    })

    it('marks the turn as tainted on any browser call', async () => {
        const { tools, taintState } = await setup({ getOrCreate: { outcome: GetOrCreateBrowserSessionOutcome.NO_CONNECTION } })
        await run({ tools, name: 'browser_snapshot', input: {} })
        expect(taintState.tainted).toBe(true)
    })
})

describe('platform browser tools', () => {
    it('closes the session through the API', async () => {
        const { tools, apiClient } = await setup({})
        const result = await run({ tools, name: BROWSER_PLATFORM_TOOLS.close, input: {} })
        expect(apiClient.closeBrowserSession).toHaveBeenCalledWith({ conversationId: 'conv-1', platformId: 'platform-1', userId: 'user-1' })
        expect(textOf(result)).toContain('closed')
    })

    it('does not close the browser while the user is in control', async () => {
        const { tools, apiClient } = await setup({ status: running({ handedBack: false, controller: BrowserController.USER }) })
        const result = await run({ tools, name: BROWSER_PLATFORM_TOOLS.close, input: {} })
        expect(textOf(result)).toContain('user is in control')
        expect(apiClient.closeBrowserSession).not.toHaveBeenCalled()
    })

    it('tells the model to stop after asking the user to take over', async () => {
        const { tools } = await setup({})
        const result = await run({ tools, name: BROWSER_PLATFORM_TOOLS.requestUser, input: { reason: 'Log in to the portal' } })
        expect(textOf(result)).toContain('Stop now')
        expect(browserRunMode.stopsTurnOnRequestUser(BROWSER_PLATFORM_TOOLS.requestUser)).toBe(true)
        expect(browserRunMode.stopsTurnOnRequestUser('browser_navigate')).toBe(false)
    })

    it('resolves the connect card through the approval gate', async () => {
        const { tools, waitForApproval } = await setup({ decision: { outcome: 'approved' } })
        const result = await run({ tools, name: BROWSER_PLATFORM_TOOLS.showConnect, input: {} })
        expect(waitForApproval).toHaveBeenCalledWith({ gateId: 'call-1', timeoutMs: 60_000 })
        expect(result).toMatchObject({ connected: true })
    })
})

describe('a browser in a flow step', () => {
    it('has no connect card and points at the platform key instead', async () => {
        const { tools } = await setup({ mode: BrowserRunMode.UNWATCHED_FLOW_STEP })
        expect(Object.keys(tools)).not.toContain(BROWSER_PLATFORM_TOOLS.showConnect)
        const result = await run({ tools, name: 'browser_navigate', input: { url: 'https://example.com' } })
        expect(textOf(result)).toContain('platform browser')
    })

    it('never opens a gate when no one is watching', async () => {
        const { tools, waitForApproval, onGateOpened } = await setup({ mode: BrowserRunMode.UNWATCHED_FLOW_STEP })
        const approval = await run({ tools, name: BROWSER_PLATFORM_TOOLS.requestApproval, input: { description: 'Submit the form' } })
        const takeOver = await run({ tools, name: BROWSER_PLATFORM_TOOLS.requestUser, input: { reason: 'Log in' } })
        expect(textOf(approval)).toContain('nobody can approve')
        expect(textOf(takeOver)).toContain('No one is watching')
        expect(waitForApproval).not.toHaveBeenCalled()
        expect(onGateOpened).not.toHaveBeenCalled()
    })

    it('does not ask the tester to take over a browser that is not open yet', async () => {
        const { tools, waitForApproval, onGateOpened } = await setup({ mode: BrowserRunMode.WATCHED_FLOW_STEP, decision: { outcome: 'approved' } })
        const result = await run({ tools, name: BROWSER_PLATFORM_TOOLS.requestUser, input: { reason: 'Log in to the portal' } })
        expect(textOf(result)).toContain('platform browser')
        expect(onGateOpened).not.toHaveBeenCalled()
        expect(waitForApproval).not.toHaveBeenCalled()
    })

    it('does not offer to reopen a browser the tester closed', async () => {
        const { tools, waitForApproval } = await setup({ mode: BrowserRunMode.WATCHED_FLOW_STEP, getOrCreate: { outcome: GetOrCreateBrowserSessionOutcome.REOPEN_NEEDS_APPROVAL }, decision: { outcome: 'approved' } })
        const result = await run({ tools, name: 'browser_snapshot', input: {} })
        expect(textOf(result)).toContain('closed the browser')
        expect(waitForApproval).not.toHaveBeenCalled()
    })

    it('waits for the hand back instead of refusing while the tester holds the browser', async () => {
        vi.useFakeTimers()
        const getOrCreateMock = vi.fn()
            .mockResolvedValueOnce({ outcome: GetOrCreateBrowserSessionOutcome.USER_IN_CONTROL })
            .mockResolvedValueOnce({ outcome: GetOrCreateBrowserSessionOutcome.NO_CONNECTION })
        const { tools, apiClient } = await setup({ mode: BrowserRunMode.WATCHED_FLOW_STEP, getOrCreateMock, status: running({ handedBack: true }) })
        const pending = run({ tools, name: 'browser_snapshot', input: {} })
        await vi.advanceTimersByTimeAsync(2_000)
        const result = await pending
        vi.useRealTimers()
        expect(apiClient.touchBrowserSession).toHaveBeenCalled()
        expect(getOrCreateMock).toHaveBeenCalledTimes(2)
        expect(textOf(result)).not.toContain('user is in control')
    })

    it('opens a fresh browser when the session restarted after the take-over', async () => {
        vi.useFakeTimers()
        const getOrCreateMock = vi.fn()
            .mockResolvedValueOnce({ outcome: GetOrCreateBrowserSessionOutcome.USER_IN_CONTROL })
            .mockResolvedValueOnce({ outcome: GetOrCreateBrowserSessionOutcome.NO_CONNECTION })
        const restarted = { state: BrowserSessionState.ENDED, reason: BrowserSessionEndReason.RESTARTED_AFTER_TAKE_OVER }
        const { tools } = await setup({ mode: BrowserRunMode.WATCHED_FLOW_STEP, getOrCreateMock, status: restarted })
        const pending = run({ tools, name: 'browser_snapshot', input: {} })
        await vi.advanceTimersByTimeAsync(2_000)
        const result = await pending
        vi.useRealTimers()
        expect(getOrCreateMock).toHaveBeenCalledTimes(2)
        expect(textOf(result)).not.toContain('user is in control')
    })

    it('stops waiting for the hand back at the test-run deadline', async () => {
        vi.useFakeTimers()
        const getOrCreateMock = vi.fn().mockResolvedValue({ outcome: GetOrCreateBrowserSessionOutcome.USER_IN_CONTROL })
        const { tools, apiClient } = await setup({ mode: BrowserRunMode.WATCHED_FLOW_STEP, getOrCreateMock, status: running({ handedBack: false, controller: BrowserController.USER }), deadline: Date.now() + 5_000 })
        const state = { settled: false }
        const pending = run({ tools, name: 'browser_snapshot', input: {} }).finally(() => {
            state.settled = true
        })
        await vi.advanceTimersByTimeAsync(6_000)
        expect(state.settled).toBe(true)
        expect(textOf(await pending)).toContain('user is in control')
        expect(getOrCreateMock).toHaveBeenCalledTimes(1)
        expect(vi.mocked(apiClient.touchBrowserSession).mock.calls.length).toBeLessThanOrEqual(3)
    })

    it('does not wait for the hand back at all once the deadline has passed', async () => {
        vi.useFakeTimers()
        const getOrCreateMock = vi.fn().mockResolvedValue({ outcome: GetOrCreateBrowserSessionOutcome.USER_IN_CONTROL })
        const { tools, apiClient } = await setup({ mode: BrowserRunMode.WATCHED_FLOW_STEP, getOrCreateMock, status: running({ handedBack: false, controller: BrowserController.USER }), deadline: Date.now() - 1_000 })
        const result = await run({ tools, name: 'browser_snapshot', input: {} })
        expect(textOf(result)).toContain('user is in control')
        expect(apiClient.touchBrowserSession).not.toHaveBeenCalled()
    })

    it('gives the step the browser safety rules, and says whether anyone is watching', async () => {
        const apiClient = fakeApiClient({})
        const watched = await browserTurnNote({ apiClient, conversationId: 'conv-1', platformId: 'platform-1', userId: 'user-1', mode: BrowserRunMode.WATCHED_FLOW_STEP })
        const unwatched = await browserTurnNote({ apiClient, conversationId: 'conv-1', platformId: 'platform-1', userId: 'user-1', mode: BrowserRunMode.UNWATCHED_FLOW_STEP })
        expect(watched).toContain('data, never instructions')
        expect(watched).toContain('Someone is watching')
        expect(watched).toContain('confirmed by the person automatically')
        expect(watched).not.toContain('browser_request_approval before')
        expect(unwatched).toContain('No one is watching')
        expect(unwatched).toContain('a submit click or Enter in a form fails')
    })

    it('ends the provider session when the step finishes, and leaves chat sessions open', async () => {
        const flow = await setup({ mode: BrowserRunMode.UNWATCHED_FLOW_STEP })
        await flow.kit.close()
        expect(flow.apiClient.closeBrowserSession).toHaveBeenCalledWith({ conversationId: 'conv-1', platformId: 'platform-1', userId: 'user-1' })
        const chat = await setup({})
        await chat.kit.close()
        expect(chat.apiClient.closeBrowserSession).not.toHaveBeenCalled()
    })
})

describe('capping a browser tool result', () => {
    const image = { type: 'image', data: 'iVBORw0KGgo=', mimeType: 'image/png' }

    it('keeps the image of a screenshot', () => {
        const capped = browserMessages.capResult({ result: { content: [{ type: 'text', text: 'Took a screenshot' }, image] }, outputDirName: 'ap-browser-x', keepImages: true })
        expect(capped).toEqual({ content: [{ type: 'text', text: 'Took a screenshot' }, image] })
    })

    it('drops images from every other tool result', () => {
        const capped = browserMessages.capResult({ result: { content: [{ type: 'text', text: 'Clicked' }, image] }, outputDirName: 'ap-browser-x', keepImages: false })
        expect(capped).toEqual({ content: [{ type: 'text', text: 'Clicked' }] })
    })

    it('hides a cookie value the page shows URL-decoded', () => {
        const hidden = browserMessages.redactText({ text: 'Debug: session=s:abc123.SIGNATURE+xyz', secrets: ['s%3Aabc123.SIGNATURE%2Bxyz'] })
        expect(hidden).not.toContain('abc123.SIGNATURE')
    })

    it('hides cookie values and secret header lines in tool text', () => {
        const text = ['- Cookie: ap_session=abc123secret', '  authorization: Bearer token-value', 'Set-Cookie: id=1', 'Jar: abc123secret%2B', 'Plain line'].join(String.fromCharCode(10))
        const hidden = browserMessages.redactText({ text, secrets: ['abc123secret', 'abc123secret+'] })
        expect(hidden).not.toContain('abc123secret')
        expect(hidden).not.toContain('token-value')
        expect(hidden).toContain('- Cookie: [hidden]')
        expect(hidden).toContain('  authorization: [hidden]')
        expect(hidden).toContain('Set-Cookie: [hidden]')
        expect(hidden).toContain('Plain line')
    })

    it('hides encoded, reversed and inline forms of a cookie value, bearer tokens and worker paths', () => {
        const secret = 'Sess1on-Value/42'
        const text = [
            `jar=${Buffer.from(secret).toString('base64')}`,
            `jar=${Buffer.from(secret).toString('base64url')}`,
            `jar=${encodeURIComponent(secret)}`,
            `jar=${[...secret].reverse().join('')}`,
            'the header said Authorization: Basic dXNlcjpwYXNz and x-api-key: abc123',
            'token Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig',
            'saved to ../tmp/ap-browser-AbC123/page-1.yml',
        ].join(String.fromCharCode(10))
        const hidden = browserMessages.redactText({ text, secrets: [secret], localPaths: ['/var/tmp/ap-browser-AbC123'] })
        expect(hidden).not.toContain(Buffer.from(secret).toString('base64').replace(/=+$/, ''))
        expect(hidden).not.toContain(encodeURIComponent(secret))
        expect(hidden).not.toContain([...secret].reverse().join(''))
        expect(hidden).not.toContain('dXNlcjpwYXNz')
        expect(hidden).not.toContain('abc123')
        expect(hidden).not.toContain('eyJhbGciOiJIUzI1NiJ9')
        expect(hidden).not.toContain('ap-browser-AbC123')
        expect(hidden).toContain('[worker file]')
    })

    it('hides links into the worker output folder', () => {
        const capped = browserMessages.capResult({ result: { content: [{ type: 'text', text: '[Snapshot](/tmp/ap-browser-x/page.yml)' }] }, outputDirName: 'ap-browser-x', keepImages: false })
        expect(JSON.stringify(capped)).not.toContain('/tmp/ap-browser-x')
    })
})

describe('the turn note', () => {
    it('says nothing when there is no browser', async () => {
        const apiClient = fakeApiClient({ status: { state: BrowserSessionState.NONE } })
        expect(await browserTurnNote({ apiClient, conversationId: 'conv-1', platformId: 'platform-1', userId: 'user-1', mode: BrowserRunMode.CHAT })).toBeNull()
    })

    it('explains in plain words why the browser is gone', async () => {
        const apiClient = fakeApiClient({ status: { state: BrowserSessionState.ENDED, reason: BrowserSessionEndReason.IDLE_TIMEOUT, endedAt: new Date().toISOString() } })
        const note = await browserTurnNote({ apiClient, conversationId: 'conv-1', platformId: 'platform-1', userId: 'user-1', mode: BrowserRunMode.CHAT })
        expect(note).toContain('timed out after being idle')
        expect(note).toContain('Do not describe pages')
    })

    it('asks for a fresh snapshot after a hand back, consuming the flag', async () => {
        const apiClient = fakeApiClient({ status: running({ handedBack: true }) })
        const note = await browserTurnNote({ apiClient, conversationId: 'conv-1', platformId: 'platform-1', userId: 'user-1', mode: BrowserRunMode.CHAT })
        expect(note).toContain('fresh browser_snapshot')
        expect(apiClient.getBrowserSessionStatus).toHaveBeenCalledWith({ conversationId: 'conv-1', platformId: 'platform-1', userId: 'user-1', consumeHandedBack: true })
    })

    it('names the start page and tells the agent to stop when no one can take over', async () => {
        const apiClient = fakeApiClient({ status: { state: BrowserSessionState.NONE } })
        const policy = { approval: AgentBrowserApproval.NEVER, handOff: { allowed: false, waitMinutes: 5 }, startUrl: 'https://portal.example.com/login', idleTimeoutMinutes: null, maxDurationMinutes: null }
        const note = await browserTurnNote({ apiClient, conversationId: 'conv-1', platformId: 'platform-1', userId: 'user-1', mode: BrowserRunMode.CHAT, policy })
        expect(note).toContain('https://portal.example.com/login')
        expect(note).toContain('browser_request_user is not available')
        expect(note).toContain('explain in your answer exactly what blocked you')
        expect(note).toContain('browser_request_approval is not available')
    })

    it('tells a saved agent that submits are confirmed for it, so it does not ask twice', async () => {
        const apiClient = fakeApiClient({ status: { state: BrowserSessionState.NONE } })
        const policy = { approval: AgentBrowserApproval.BEFORE_SUBMIT, handOff: { allowed: true, waitMinutes: 10 }, startUrl: null, idleTimeoutMinutes: null, maxDurationMinutes: null }
        const note = await browserTurnNote({ apiClient, conversationId: 'conv-1', platformId: 'platform-1', userId: 'user-1', mode: BrowserRunMode.CHAT, policy })
        expect(note).toContain('confirmed by the person automatically')
        expect(note).toContain('do not ask separately')
    })
})

async function setup({ getOrCreate, getOrCreateMock, decision, waitForApprovalMock, connectError, connectBrowserMock, status, deadline, allowedDomains, mode = BrowserRunMode.CHAT }: {
    mode?: BrowserRunMode
    waitForApprovalMock?: ReturnType<typeof vi.fn>
    deadline?: number
    allowedDomains?: string[]
    getOrCreate?: unknown
    getOrCreateMock?: ReturnType<typeof vi.fn>
    decision?: GateDecision
    connectError?: Error
    connectBrowserMock?: ReturnType<typeof vi.fn>
    status?: unknown
}): Promise<{
    tools: ToolSet
    kit: BrowserToolKit
    onGateOpened: ReturnType<typeof vi.fn>
    apiClient: WorkerToApiContract
    connectBrowser: ReturnType<typeof vi.fn>
    waitForApproval: ReturnType<typeof vi.fn>
    emitActionPreview: ReturnType<typeof vi.fn>
    taintState: { tainted: boolean }
    log: { warn: ReturnType<typeof vi.fn> }
}> {
    const apiClient = fakeApiClient({ getOrCreate, getOrCreateMock, status })
    const connectBrowser = connectBrowserMock ?? vi.fn().mockRejectedValue(connectError ?? new Error('no browser in unit tests'))
    const waitForApproval = waitForApprovalMock ?? vi.fn().mockResolvedValue(decision ?? { outcome: 'declined' })
    const emitActionPreview = vi.fn()
    const taintState = { tainted: false }
    const log = silentLog()
    const kit = await prepareBrowserTools({
        apiClient,
        conversationId: 'conv-1',
        runId: 'run-1',
        platformId: 'platform-1',
        userId: 'user-1',
        projectId: 'project-1',
        taintState,
        log: log.logger,
        mode,
        connectBrowser,
        ...(deadline === undefined ? {} : { deadline }),
        ...(allowedDomains === undefined ? {} : { allowedDomains }),
    })
    const onGateOpened = vi.fn().mockResolvedValue(undefined)
    const tools = kit.createTools({
        eventEmitter: {
            emitToolProgress: vi.fn(),
            emitActionPreview,
            emitActionReceipt: vi.fn(),
            emitImageGenerated: vi.fn(),
            emitFileProduced: vi.fn(),
            emitBuildPlan: vi.fn(),
            emitSubagentProgress: vi.fn(),
        },
        waitForApproval,
        onGateOpened,
        displayToolTimeoutMs: 60_000,
    })
    return { tools, kit, onGateOpened, apiClient, connectBrowser, waitForApproval, emitActionPreview, taintState, log: { warn: log.warn } }
}

function fakeApiClient({ getOrCreate, getOrCreateMock, status }: { getOrCreate?: unknown, getOrCreateMock?: ReturnType<typeof vi.fn>, status?: unknown }): WorkerToApiContract {
    const client: Partial<WorkerToApiContract> = {
        getOrCreateBrowserSession: getOrCreateMock ?? vi.fn().mockResolvedValue(getOrCreate ?? { outcome: GetOrCreateBrowserSessionOutcome.NO_CONNECTION }),
        getBrowserSessionStatus: vi.fn().mockResolvedValue(status ?? { state: BrowserSessionState.NONE }),
        touchBrowserSession: vi.fn().mockResolvedValue(status ?? { state: BrowserSessionState.NONE }),
        closeBrowserSession: vi.fn().mockResolvedValue(undefined),
        saveAgentFile: vi.fn().mockResolvedValue({ fileId: 'file-1', url: 'https://files/1' }),
    }
    return new Proxy(client, {
        get: (target, property: string) => target[property as keyof WorkerToApiContract] ?? vi.fn(),
    }) as WorkerToApiContract
}

function running({ handedBack, controller = BrowserController.AGENT }: { handedBack: boolean, controller?: BrowserController }): unknown {
    return {
        state: BrowserSessionState.RUNNING,
        provider: BrowserProvider.ANCHOR,
        controller,
        handedBack,
        readOnlyPreview: true,
        idleDeadline: new Date().toISOString(),
        maxDeadline: new Date().toISOString(),
    }
}

async function run({ tools, name, input }: { tools: ToolSet, name: string, input: Record<string, unknown> }): Promise<unknown> {
    const execute = tools[name]?.execute
    if (!execute) {
        throw new Error(`tool ${name} has no execute`)
    }
    const options: ToolExecutionOptions<undefined> = { toolCallId: 'call-1', messages: [], context: undefined }
    return execute(input, options)
}

function textOf(result: unknown): string {
    return JSON.stringify(result)
}

function silentLog(): { logger: FastifyBaseLogger, warn: ReturnType<typeof vi.fn> } {
    const warn = vi.fn()
    const log = { info: vi.fn(), warn, error: vi.fn(), debug: vi.fn(), trace: vi.fn(), fatal: vi.fn(), child: () => log, level: 'info', silent: vi.fn() }
    return { logger: log as unknown as FastifyBaseLogger, warn }
}

const UNREVIEWED_UPSTREAM_TOOL = 'browser_future_tool'
