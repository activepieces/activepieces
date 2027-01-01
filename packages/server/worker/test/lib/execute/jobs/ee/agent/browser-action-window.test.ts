import { BROWSER_PLATFORM_TOOLS, BrowserController, BrowserProvider, BrowserSessionState, BrowserSessionStatus, GetOrCreateBrowserSessionOutcome, GetOrCreateBrowserSessionResponse, WorkerToApiContract } from '@activepieces/shared'
import { ToolExecutionOptions, ToolSet } from 'ai'
import { FastifyBaseLogger } from 'fastify'
import { Browser } from 'playwright-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { browserAttach, HoldWrite, LiveBrowser } from '../../../../../../src/lib/execute/jobs/ee/agent/tools/browser-attach'
import { browserMessages } from '../../../../../../src/lib/execute/jobs/ee/agent/tools/browser-messages'
import { BrowserRunMode } from '../../../../../../src/lib/execute/jobs/ee/agent/tools/browser-run-mode'
import { BrowserToolKit, prepareBrowserTools } from '../../../../../../src/lib/execute/jobs/ee/agent/tools/browser-tools'
import { GateDecision } from '../../../../../../src/lib/execute/jobs/ee/agent/tools/tool-primitives'

afterEach(() => {
    vi.restoreAllMocks()
})

describe('page writes during parallel browser calls', () => {
    it('runs state-changing calls one at a time, so a write is carded under the call that caused it', async () => {
        const h = await harness({ navigateMs: 3_000 })
        const navigate = h.call({ name: 'browser_navigate', input: { url: 'https://portal.example/orders' }, toolCallId: 'call-nav' })
        await sleep(100)
        const hover = h.call({ name: 'browser_hover', input: { element: 'menu', target: 'e1' }, toolCallId: 'call-hover' })
        await sleep(100)
        const proceeded = await h.holdWrite()(write({ url: 'https://portal.example/api/save' }))
        const [navResult, hoverResult] = await Promise.all([navigate, hover])
        expect(proceeded).toBe(false)
        expect(h.waitForApproval).toHaveBeenCalledTimes(1)
        expect(h.waitForApproval.mock.calls[0]?.[0].gateId).toContain('call-nav')
        expect(JSON.stringify(navResult)).toContain('/api/save')
        expect(JSON.stringify(hoverResult)).not.toContain('/api/save')
    }, 20_000)

    it('still holds a write late in a slow call after a parallel call has finished', async () => {
        const h = await harness({ navigateMs: 4_000 })
        const navigate = h.call({ name: 'browser_navigate', input: { url: 'https://portal.example/orders' }, toolCallId: 'call-nav' })
        const snapshot = h.call({ name: 'browser_snapshot', input: {}, toolCallId: 'call-snapshot' })
        await snapshot
        await sleep(2_000)
        const proceeded = await h.holdWrite()(write({ url: 'https://portal.example/api/save' }))
        await navigate
        expect(proceeded).toBe(false)
        expect(h.waitForApproval).toHaveBeenCalledTimes(1)
    }, 20_000)
})

describe('closing the write window', () => {
    it('settles a card opened while an earlier card was open before the result returns, and reports its decline', async () => {
        const first = deferred<GateDecision>()
        const second = deferred<GateDecision>()
        const h = await harness({ navigateMs: 0, decisions: [first.promise, second.promise] })
        const returned = { done: false }
        const navigate = h.call({ name: 'browser_navigate', input: { url: 'https://portal.example/orders' }, toolCallId: 'call-nav' }).then((result) => {
            returned.done = true
            return result
        })
        await sleep(200)
        const firstWrite = h.holdWrite()(write({ url: 'https://portal.example/api/one' }))
        await sleep(1_800)
        const secondWrite = h.holdWrite()(write({ url: 'https://portal.example/api/two' }))
        await sleep(200)
        first.resolve({ outcome: 'approved' })
        expect(await firstWrite).toBe(true)
        await sleep(2_000)
        expect(returned.done).toBe(false)
        second.resolve({ outcome: 'declined' })
        expect(await secondWrite).toBe(false)
        expect(JSON.stringify(await navigate)).toContain('/api/two')
    }, 20_000)

    it('tells the model about a write whose card could not be shown', async () => {
        const h = await harness({ navigateMs: 500 })
        h.waitForApproval.mockRejectedValueOnce(new Error('gate store unavailable'))
        const navigate = h.call({ name: 'browser_navigate', input: { url: 'https://portal.example/orders' }, toolCallId: 'call-nav' })
        await sleep(100)
        const proceeded = await h.holdWrite()(write({ url: 'https://portal.example/api/save' }))
        expect(proceeded).toBe(false)
        expect(JSON.stringify(await navigate)).toContain('/api/save')
    }, 20_000)

    it('fails the held requests and settles an open card when the browser disconnects', async () => {
        const h = await harness({ navigateMs: 0, decisions: [new Promise<GateDecision>(() => undefined)] })
        const navigate = h.call({ name: 'browser_navigate', input: { url: 'https://portal.example/orders' }, toolCallId: 'call-nav' })
        await sleep(100)
        const held = h.holdWrite()(write({ url: 'https://portal.example/api/save' }))
        await sleep(100)
        await h.kit.close()
        expect(await held).toBe(false)
        expect(h.failHeldRequests).toHaveBeenCalledTimes(1)
        expect(h.failHeldRequests.mock.invocationCallOrder[0]).toBeLessThan(h.browserClose.mock.invocationCallOrder[0] ?? 0)
        expect(JSON.stringify(await navigate)).toContain('/api/save')
    }, 20_000)
})

describe('when the person takes over a watched run', () => {
    it('lets go of the open card and stops carding writes, so the person\'s own saves go through', async () => {
        const h = await harness({ navigateMs: 15_000, mode: BrowserRunMode.WATCHED_FLOW_STEP, decisions: [new Promise<GateDecision>(() => undefined)] })
        const navigate = h.call({ name: 'browser_navigate', input: { url: 'https://portal.example/orders' }, toolCallId: 'call-nav' })
        await sleep(100)
        const agentWrite = h.holdWrite()(write({ url: 'https://portal.example/api/agent-save' }))
        await sleep(100)
        h.touch.mockResolvedValue({ ...RUNNING, controller: BrowserController.USER })
        expect(await agentWrite).toBe(false)
        expect(await h.holdWrite()(write({ url: 'https://portal.example/api/person-save' }))).toBe(true)
        expect(h.waitForApproval).toHaveBeenCalledTimes(1)
        expect(JSON.stringify(await navigate)).not.toContain('person-save')
    }, 20_000)
})

describe('when the person takes over while an approval is open', () => {
    it('stops waiting for the card and tells the agent the person took over', async () => {
        const h = await harness({ navigateMs: 0, mode: BrowserRunMode.WATCHED_FLOW_STEP, decisions: [new Promise<GateDecision>(() => undefined)] })
        const asked = h.call({ name: BROWSER_PLATFORM_TOOLS.requestApproval, input: { description: 'Send the quote to the supplier' }, toolCallId: 'call-approval' })
        await sleep(100)
        h.touch.mockResolvedValue({ ...RUNNING, controller: BrowserController.USER })
        const result = await Promise.race([asked, sleep(6_000).then(() => 'still waiting')])
        expect(JSON.stringify(result)).toContain(browserMessages.TAKEN_OVER_DURING_APPROVAL_MESSAGE.slice(0, 40))
        expect(h.waitForApproval).toHaveBeenCalledTimes(1)
    }, 20_000)
})

describe('closing the kit while a browser is opening', () => {
    it('closes a flow-step session the API created after the kit closed, and never connects to it', async () => {
        const session = deferred<void>()
        const h = await harness({ navigateMs: 0, mode: BrowserRunMode.UNWATCHED_FLOW_STEP, sessionGate: session.promise })
        const pending = h.call({ name: 'browser_snapshot', input: {}, toolCallId: 'call-1' })
        await sleep(50)
        await h.kit.close()
        session.resolve()
        expect(JSON.stringify(await pending)).toContain(browserMessages.CONNECT_FAILED_MESSAGE)
        expect(h.connectBrowser).not.toHaveBeenCalled()
        expect(h.apiClient.closeBrowserSession).toHaveBeenCalledTimes(2)
    })

    it('closes a browser that finished connecting after the kit closed', async () => {
        const connected = deferred<void>()
        const h = await harness({ navigateMs: 0, connectGate: connected.promise })
        const pending = h.call({ name: 'browser_snapshot', input: {}, toolCallId: 'call-1' })
        await sleep(50)
        await h.kit.close()
        connected.resolve()
        expect(JSON.stringify(await pending)).toContain(browserMessages.CONNECT_FAILED_MESSAGE)
        expect(h.attach).not.toHaveBeenCalled()
        expect(h.browserClose).toHaveBeenCalledTimes(1)
    })
})

describe('when the session API cannot be reached', () => {
    it('answers with a browser message instead of a raw error, and does not close the browser', async () => {
        const h = await harness({ navigateMs: 0 })
        await h.call({ name: 'browser_snapshot', input: {}, toolCallId: 'call-1' })
        h.touch.mockRejectedValue(new Error('rpc timed out for wss://secret'))
        const snapshot = await h.call({ name: 'browser_snapshot', input: {}, toolCallId: 'call-2' })
        const closed = await h.call({ name: 'browser_close', input: {}, toolCallId: 'call-3' })
        expect(snapshot).toEqual(browserMessages.textResult(browserMessages.SESSION_UNREACHABLE_MESSAGE))
        expect(closed).toEqual(browserMessages.textResult(browserMessages.SESSION_UNREACHABLE_MESSAGE))
        expect(h.apiClient.closeBrowserSession).not.toHaveBeenCalled()
        expect(h.browserClose).not.toHaveBeenCalled()
    })
})

async function harness({ navigateMs, decisions = [], mode = BrowserRunMode.CHAT, sessionGate = Promise.resolve(), connectGate = Promise.resolve() }: { navigateMs: number, decisions?: Promise<GateDecision>[], mode?: BrowserRunMode, sessionGate?: Promise<void>, connectGate?: Promise<void> }): Promise<Harness> {
    const captured: { holdWrite: HoldWrite | null } = { holdWrite: null }
    const tools = {
        browser_navigate: { execute: async () => {
            await sleep(navigateMs)
            return { content: [{ type: 'text', text: 'navigated' }] }
        } },
        browser_hover: { execute: async () => ({ content: [{ type: 'text', text: 'hovered' }] }) },
        browser_snapshot: { execute: async () => ({ content: [{ type: 'text', text: 'snapshot' }] }) },
    }
    const browserClose = vi.fn(async () => undefined)
    const failHeldRequests = vi.fn(async () => undefined)
    const browser = fakeBrowser({ close: browserClose })
    vi.spyOn(browserAttach, 'listPlaywrightTools').mockResolvedValue(tools)
    const attach = vi.spyOn(browserAttach, 'attach').mockImplementation(async ({ holdWrite }) => {
        captured.holdWrite = holdWrite
        return fakeLive({ browser, tools, failHeldRequests })
    })
    const touch = vi.fn(async (): Promise<BrowserSessionStatus> => RUNNING)
    const apiClient = {
        getOrCreateBrowserSession: vi.fn(async (): Promise<GetOrCreateBrowserSessionResponse> => {
            await sessionGate
            return { outcome: GetOrCreateBrowserSessionOutcome.READY, cdpUrl: 'wss://x.anchorbrowser.io', cdpHostSuffixes: ['anchorbrowser.io'], allowedDomains: null, created: false }
        }),
        touchBrowserSession: touch,
        closeBrowserSession: vi.fn(async () => undefined),
        saveAgentFile: vi.fn(async () => ({ fileId: 'f', url: 'https://files/f' })),
    }
    const connectBrowser = vi.fn(async (): Promise<Browser> => {
        await connectGate
        return browser
    })
    const kit = await prepareBrowserTools({
        apiClient: workerApi(apiClient), conversationId: 'c', platformId: 'p', userId: 'u', projectId: null, taintState: { tainted: false }, log: silentLog(), mode, connectBrowser,
    })
    const queued = [...decisions]
    const waitForApproval = vi.fn(async (_params: { gateId: string }): Promise<GateDecision> => queued.shift() ?? { outcome: 'declined' })
    const toolSet: ToolSet = kit.createTools({
        eventEmitter: { emitToolProgress: vi.fn(), emitActionPreview: vi.fn(), emitActionReceipt: vi.fn(), emitImageGenerated: vi.fn(), emitFileProduced: vi.fn(), emitBuildPlan: vi.fn(), emitSubagentProgress: vi.fn() },
        waitForApproval,
        displayToolTimeoutMs: 5_000,
    })
    return {
        kit, apiClient, touch, attach, connectBrowser, browserClose, failHeldRequests, waitForApproval,
        holdWrite: () => {
            if (captured.holdWrite === null) {
                throw new Error('attach was not called yet')
            }
            return captured.holdWrite
        },
        call: async ({ name, input, toolCallId }) => {
            const options: ToolExecutionOptions<undefined> = { toolCallId, messages: [], context: undefined }
            return toolSet[name]?.execute?.(input, options)
        },
    }
}

function fakeBrowser({ close }: { close: () => Promise<void> }): Browser {
    const partial: Partial<Browser> = { isConnected: () => true, close }
    return partial as Browser
}

function fakeLive({ browser, tools, failHeldRequests }: { browser: Browser, tools: LiveBrowser['tools'], failHeldRequests: () => Promise<void> }): LiveBrowser {
    const context: Partial<LiveBrowser['context']> = { pages: () => [], cookies: async () => [] }
    const client: Partial<LiveBrowser['client']> = { close: async () => undefined }
    return { browser, context: context as LiveBrowser['context'], client: client as LiveBrowser['client'], tools, failHeldRequests }
}

function workerApi(client: Partial<WorkerToApiContract>): WorkerToApiContract {
    return new Proxy(client, { get: (target, property: string) => target[property as keyof WorkerToApiContract] ?? vi.fn() }) as WorkerToApiContract
}

function write({ url }: { url: string }): Parameters<HoldWrite>[0] {
    return { method: 'POST', url, resourceType: 'Fetch', bodyHash: 'hash', bodySummary: '4 characters of data' }
}

function deferred<T>(): { promise: Promise<T>, resolve: (value: T) => void } {
    const handle: { resolve: (value: T) => void } = { resolve: () => undefined }
    const promise = new Promise<T>((resolve) => {
        handle.resolve = resolve
    })
    return { promise, resolve: (value) => handle.resolve(value) }
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms))
}

function silentLog(): FastifyBaseLogger {
    const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), child: () => log }
    return log as unknown as FastifyBaseLogger
}

const RUNNING: BrowserSessionStatus = { state: BrowserSessionState.RUNNING, provider: BrowserProvider.ANCHOR, controller: BrowserController.AGENT, handedBack: false, readOnlyPreview: true, idleDeadline: null, maxDeadline: null }

type Harness = {
    kit: BrowserToolKit
    apiClient: { closeBrowserSession: ReturnType<typeof vi.fn> }
    touch: ReturnType<typeof vi.fn>
    attach: ReturnType<typeof vi.spyOn>
    connectBrowser: ReturnType<typeof vi.fn>
    browserClose: ReturnType<typeof vi.fn>
    failHeldRequests: ReturnType<typeof vi.fn>
    waitForApproval: ReturnType<typeof vi.fn>
    holdWrite: () => HoldWrite
    call: (params: { name: string, input: Record<string, unknown>, toolCallId: string }) => Promise<unknown>
}
