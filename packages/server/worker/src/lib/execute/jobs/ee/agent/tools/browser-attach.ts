import { isNil, tryCatch } from '@activepieces/core-utils'
import { browserSessionUtils } from '@activepieces/shared'
import { createMCPClient } from '@ai-sdk/mcp'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { createConnection } from '@playwright/mcp'
import { Tool } from 'ai'
import { Browser, BrowserContext, CDPSession, chromium, Page } from 'playwright-core'
import type { Protocol } from 'playwright-core/types/protocol'
import { browserRequestGuard, HeldWrite, RequestVerdict } from './browser-request-guard'

async function connectOverCdp({ cdpUrl, cdpHostSuffixes }: CdpTarget): Promise<Browser> {
    if (!browserSessionUtils.isCdpUrlAllowed({ cdpUrl, hostSuffixes: cdpHostSuffixes })) {
        throw new Error('The browser address is not on the provider\'s declared hosts')
    }
    return chromium.connectOverCDP(cdpUrl, { timeout: CDP_CONNECT_TIMEOUT_MS })
}

async function attach({ browser, outputDir, allowedDomains, holdWrite }: { browser: Browser, outputDir: string, allowedDomains: string[] | null, holdWrite: HoldWrite | null }): Promise<LiveBrowser> {
    const sites = isNil(allowedDomains) || allowedDomains.length === 0 ? null : allowedDomains
    const browserSession = await browser.newBrowserCDPSession()
    await tryCatch(() => browserSession.send('Browser.setDownloadBehavior', { behavior: 'deny' }))
    const context = browser.contexts()[0] ?? await browser.newContext({ acceptDownloads: false })
    const heldRequests = await interceptBrowserRequests({ session: browserSession, context, allowedDomains: sites, holdWrite })
    await prepareContext({ context, allowedDomains: sites })
    const { client, tools } = await openPlaywrightClient({ outputDir, context })
    return { browser, context, client, tools, failHeldRequests: heldRequests.failAll }
}

async function listPlaywrightTools({ outputDir }: { outputDir: string }): Promise<Record<string, Tool>> {
    const { client, tools } = await openPlaywrightClient({ outputDir, context: null })
    await tryCatch(() => client.close())
    return tools
}

async function prepareContext({ context, allowedDomains }: { context: BrowserContext, allowedDomains: string[] | null }): Promise<void> {
    await context.addInitScript({ content: PAGE_GUARD_SCRIPT })
    context.on('page', (page) => {
        keepMainFrameNavigable({ page })
        const opener = context.pages().find((candidate) => candidate !== page)
        if (isNil(opener)) {
            return
        }
        foldPopupIntoOpener({ page, opener }).catch(() => undefined)
    })
    context.pages().forEach((page) => keepMainFrameNavigable({ page }))
    if (!isNil(allowedDomains)) {
        await context.route('**/*', async (route) => {
            const request = route.request()
            if (request.isNavigationRequest() && !browserSessionUtils.isHostAllowed({ url: request.url(), allowedDomains })) {
                await route.abort('blockedbyclient')
                return
            }
            await route.fallback()
        })
    }
    if (context.pages().length === 0) {
        await context.newPage()
    }
}

async function interceptBrowserRequests({ session, context, allowedDomains, holdWrite }: { session: CDPSession, context: BrowserContext, allowedDomains: string[] | null, holdWrite: HoldWrite | null }): Promise<HeldRequests> {
    const state: { held: ReadonlySet<string>, stopped: boolean } = { held: new Set(), stopped: false }
    session.on('Fetch.requestPaused', (event) => {
        const method = event.request.method.toUpperCase()
        const pageUrl = context.pages().find((page) => !page.isClosed())?.url() ?? ''
        const verdict = browserRequestGuard.verdictFor({ request: { url: event.request.url, method, resourceType: event.resourceType }, pageUrl, allowedDomains, holdsWrites: !isNil(holdWrite) })
        const held = verdict === 'hold' && !isNil(holdWrite)
        if (held) {
            state.held = new Set([...state.held, event.requestId])
        }
        const decision = held && state.stopped ? Promise.resolve(false) : decide({ verdict, holdWrite, write: () => heldWriteOf({ event, method }) })
        decision
            .catch(() => false)
            .then((proceed) => {
                if (held && !state.held.has(event.requestId)) {
                    return undefined
                }
                state.held = new Set([...state.held].filter((requestId) => requestId !== event.requestId))
                return proceed
                    ? session.send('Fetch.continueRequest', { requestId: event.requestId })
                    : session.send('Fetch.failRequest', { requestId: event.requestId, errorReason: 'BlockedByClient' })
            })
            .catch(() => undefined)
    })
    await session.send('Fetch.enable', { patterns: INTERCEPTED_PATTERNS })
    return {
        failAll: async () => {
            state.stopped = true
            const pending = [...state.held]
            state.held = new Set()
            await Promise.all(pending.map((requestId) => session.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => undefined)))
        },
    }
}

async function decide({ verdict, holdWrite, write }: { verdict: RequestVerdict, holdWrite: HoldWrite | null, write: () => HeldWrite }): Promise<boolean> {
    if (verdict === 'continue') {
        return true
    }
    if (verdict === 'block' || isNil(holdWrite)) {
        return false
    }
    return holdWrite(write())
}

function heldWriteOf({ event, method }: { event: Protocol.Fetch.requestPausedPayload, method: string }): HeldWrite {
    const body = browserRequestGuard.bodyOf({ postData: event.request.postData, postDataEntries: event.request.postDataEntries, hasPostData: event.request.hasPostData })
    return { method, url: event.request.url, resourceType: event.resourceType, bodyHash: browserRequestGuard.bodyHash(body), bodySummary: browserRequestGuard.summarizeBody(body) }
}

function keepMainFrameNavigable({ page }: { page: Page }): void {
    page.on('framenavigated', (frame) => {
        if (frame !== page.mainFrame() || browserRequestGuard.isNavigableUrl(frame.url())) {
            return
        }
        page.goto('about:blank').catch(() => undefined)
    })
}

async function foldPopupIntoOpener({ page, opener }: { page: Page, opener: Page }): Promise<void> {
    await tryCatch(() => page.waitForLoadState('domcontentloaded', { timeout: POPUP_LOAD_TIMEOUT_MS }))
    const url = page.url()
    await tryCatch(() => page.close())
    if (url !== 'about:blank' && !url.startsWith('chrome-error:') && browserRequestGuard.isNavigableUrl(url)) {
        await opener.goto(url)
    }
}

async function openPlaywrightClient({ outputDir, context }: { outputDir: string, context: BrowserContext | null }): Promise<{ client: McpClient, tools: Record<string, Tool> }> {
    const server = await createConnection({ ...PLAYWRIGHT_CONFIG, outputDir }, async () => {
        if (isNil(context)) {
            throw new Error('No browser is open')
        }
        return context
    })
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
    await server.connect(serverTransport)
    const client = await createMCPClient({ transport: clientTransport })
    const tools: Record<string, Tool> = await client.tools()
    return { client, tools }
}

const CDP_CONNECT_TIMEOUT_MS = 30_000
const INTERCEPTED_PATTERNS: Protocol.Fetch.RequestPattern[] = (['Document', 'XHR', 'Fetch', 'Ping', 'Other', 'EventSource'] satisfies Protocol.Network.ResourceType[]).map((resourceType) => ({ urlPattern: '*', resourceType, requestStage: 'Request' }))
const POPUP_LOAD_TIMEOUT_MS = 10_000
const PLAYWRIGHT_CONFIG: PlaywrightConfig = {
    webmcp: false,
    codegen: 'none',
    imageResponses: 'allow',
    console: { level: 'warning' },
}
const PAGE_GUARD_SCRIPT = `(() => {
    if (navigator.serviceWorker) {
        const blocked = () => Promise.reject(new DOMException('Service workers are turned off in this browser', 'SecurityError'))
        try { Object.defineProperty(navigator.serviceWorker, 'register', { value: blocked, configurable: false }) } catch (error) { navigator.serviceWorker.register = blocked }
        navigator.serviceWorker.getRegistrations().then((registrations) => registrations.forEach((registration) => registration.unregister())).catch(() => undefined)
    }
    window.open = function (url) {
        if (url) { window.location.href = String(url) }
        return window
    }
    document.addEventListener('click', (event) => {
        const target = event.target
        const anchor = target && typeof target.closest === 'function' ? target.closest('a[target]') : null
        if (anchor) { anchor.removeAttribute('target') }
    }, true)
})()`

type McpClient = Awaited<ReturnType<typeof createMCPClient>>

type HeldRequests = {
    failAll: () => Promise<void>
}

type PlaywrightConfig = NonNullable<Parameters<typeof createConnection>[0]>

export const browserAttach = {
    connectOverCdp,
    attach,
    listPlaywrightTools,
}

export type HoldWrite = (write: HeldWrite) => Promise<boolean>

export type CdpTarget = {
    cdpUrl: string
    cdpHostSuffixes: string[]
}

export type LiveBrowser = {
    browser: Browser
    context: BrowserContext
    client: McpClient
    tools: Record<string, Tool>
    failHeldRequests: () => Promise<void>
}
