import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { isNil, spreadIfDefined, tryCatch } from '@activepieces/core-utils'
import { AgentBrowserApproval, AgentBrowserPolicy, agentGateIds, BROWSER_PLATFORM_TOOLS, BROWSER_PLAYWRIGHT_TOOL_NAMES, BROWSER_REOPEN_ACTION_NAME, BrowserController, BrowserSessionEndReason, BrowserSessionState, BrowserSessionStatus, GetOrCreateBrowserSessionOutcome, GetOrCreateBrowserSessionResponse, WorkerToApiContract } from '@activepieces/shared'
import { asSchema, jsonSchema, JSONSchema7, tool, Tool, ToolExecutionOptions, ToolSet } from 'ai'
import { Mutex } from 'async-mutex'
import { FastifyBaseLogger } from 'fastify'
import { Browser, BrowserContext, Page } from 'playwright-core'
import { z } from 'zod'
import { browserActionGate } from './browser-action-gate'
import { browserAttach, CdpTarget, LiveBrowser } from './browser-attach'
import { browserMessages, TextResult } from './browser-messages'
import { ApprovedWrite, browserRequestGuard, HeldWrite } from './browser-request-guard'
import { browserRunMode, BrowserRunMode } from './browser-run-mode'
import { AgentEventEmitter, cardTitleFields, GateDecision, gateNoResponseMessage, TaintState, withToolTimeout } from './tool-primitives'
import { untrustedContent } from './untrusted-content'
import { UrlProvenance } from './url-provenance'

export async function prepareBrowserTools(params: PrepareBrowserToolsParams): Promise<BrowserToolKit> {
    const { apiClient, conversationId, runId, platformId, userId, projectId, taintState, log, mode, deadline, allowedDomains } = params
    const policy = params.policy ?? null
    const provenance = params.provenance ?? null
    const approval = policy?.approval ?? AgentBrowserApproval.BEFORE_SUBMIT
    const connectBrowser = params.connectBrowser ?? browserAttach.connectOverCdp
    const outputDir = await mkdtemp(join(tmpdir(), 'ap-browser-'))
    const listed = await tryCatch(() => browserAttach.listPlaywrightTools({ outputDir }))
    if (isNil(listed.data)) {
        await tryCatch(() => rm(outputDir, { recursive: true, force: true }))
        throw listed.error
    }
    const playwrightTools = listed.data
    let live: LiveBrowser | null = null
    let actionWindow: ActionWindow | null = null
    let connection = new AbortController()
    let closed = false
    const readinessLock = new Mutex()
    const actionLock = new Mutex()

    async function holdWrite(write: HeldWrite): Promise<boolean> {
        const current = actionWindow
        if (isNil(current)) {
            return true
        }
        if (current.approved.some((approved) => browserRequestGuard.matchesApproval({ approval: approved, write }))) {
            current.lastDecidedAt = Date.now()
            current.decidedCount += 1
            return true
        }
        if (!isNil(current.presetRefusal)) {
            current.refused = [...current.refused, { write, reason: current.presetRefusal }]
            return false
        }
        const asked = current.queue.then(() => current.askAbout(write))
        const markDecided = (): void => {
            current.lastDecidedAt = Date.now()
            current.decidedCount += 1
        }
        current.queue = asked.then(markDecided, markDecided)
        return asked
    }

    async function disconnect(): Promise<void> {
        const current = live
        live = null
        connection.abort()
        connection = new AbortController()
        if (isNil(current)) {
            return
        }
        await tryCatch(() => current.failHeldRequests())
        await tryCatch(() => current.client.close())
        await tryCatch(() => current.browser.close())
    }

    async function closeOpened({ browser, attached }: { browser: Browser, attached: LiveBrowser | null }): Promise<Readiness> {
        if (!isNil(attached)) {
            await tryCatch(() => attached.failHeldRequests())
            await tryCatch(() => attached.client.close())
        }
        await tryCatch(() => browser.close())
        return { ready: false, message: browserMessages.CONNECT_FAILED_MESSAGE }
    }

    function waitBudgetMs(): number {
        const cap = isNil(policy) ? USER_CONTROL_WAIT_MS : Math.min(MAX_USER_CONTROL_WAIT_MS, policy.handOff.waitMinutes * 60_000)
        return isNil(deadline) ? cap : Math.max(0, Math.min(cap, deadline - Date.now()))
    }

    async function requestSession({ reopenApproved }: { reopenApproved: boolean }): Promise<GetOrCreateBrowserSessionResponse | null> {
        if (closed) {
            return null
        }
        const { data, error } = await tryCatch(() => apiClient.getOrCreateBrowserSession({
            conversationId, platformId, userId, runId,
            ...(reopenApproved ? { reopenApproved } : {}),
            ...spreadIfDefined('allowedDomains', allowedDomains),
            ...spreadIfDefined('idleTimeoutMinutes', policy?.idleTimeoutMinutes ?? undefined),
            ...spreadIfDefined('maxDurationMinutes', policy?.maxDurationMinutes ?? undefined),
        }))
        if (isNil(data)) {
            log.warn({ conversation: { id: conversationId }, error: { name: error?.name ?? 'unknown' } }, '[browserTools] Could not get a browser session')
            return null
        }
        if (closed) {
            if (mode !== BrowserRunMode.CHAT && data.outcome === GetOrCreateBrowserSessionOutcome.READY) {
                await tryCatch(() => apiClient.closeBrowserSession({ conversationId, platformId, userId }))
            }
            return null
        }
        return data
    }

    async function sessionStatus(): Promise<BrowserSessionStatus | null> {
        const { data, error } = await tryCatch(() => apiClient.touchBrowserSession({ conversationId, platformId, userId }))
        if (isNil(data)) {
            log.warn({ conversation: { id: conversationId }, error: { name: error?.name ?? 'unknown' } }, '[browserTools] Could not read the browser session')
        }
        return data
    }

    function createTools({ eventEmitter, waitForApproval, onGateOpened, displayToolTimeoutMs }: BrowserToolDeps): ToolSet {
        const reopenGatedCalls = new Set<string>()
        async function requestGate({ toolCallId, gateId = toolCallId, actionName, displayName, input, timeoutMs }: { toolCallId: string, gateId?: string, actionName: string, displayName: string, input: Record<string, unknown>, timeoutMs?: number }): Promise<GateDecision> {
            eventEmitter.emitActionPreview({ toolCallId, ...(gateId === toolCallId ? {} : { gateId }), pieceName: BROWSER_PIECE_NAME, actionName, actionDisplayName: displayName, input, isBatch: false })
            if (!isNil(onGateOpened)) {
                await tryCatch(() => onGateOpened({ gateId, toolName: actionName, displayName, toolInput: input }))
            }
            const keepAlive = setInterval(() => {
                tryCatch(() => apiClient.touchBrowserSession({ conversationId, platformId, userId })).catch(() => undefined)
            }, GATE_KEEP_ALIVE_MS)
            try {
                return await waitForApproval({ gateId, ...(isNil(timeoutMs) ? {} : { timeoutMs }) })
            }
            finally {
                clearInterval(keepAlive)
            }
        }

        async function openSession({ toolCallId, abortSignal }: ReadinessRequest): Promise<Readiness> {
            const requested = await requestSession({ reopenApproved: false })
            const first = requested?.outcome === GetOrCreateBrowserSessionOutcome.USER_IN_CONTROL && browserRunMode.waitsForUser(mode) && await waitForAgentControl({ abortSignal })
                ? await requestSession({ reopenApproved: false })
                : requested
            if (isNil(first)) {
                return { ready: false, message: browserMessages.CONNECT_FAILED_MESSAGE }
            }
            if (first.outcome !== GetOrCreateBrowserSessionOutcome.REOPEN_NEEDS_APPROVAL) {
                return connect({ response: first })
            }
            if (mode !== BrowserRunMode.CHAT) {
                return { ready: false, message: browserMessages.FLOW_STEP_CLOSED_MESSAGE }
            }
            reopenGatedCalls.add(toolCallId)
            const decision = await requestGate({ toolCallId, actionName: BROWSER_REOPEN_ACTION_NAME, displayName: 'Open a new browser session', input: {} })
            if (decision.outcome !== 'approved') {
                return { ready: false, message: browserMessages.REOPEN_DECLINED_MESSAGE }
            }
            const reopened = await requestSession({ reopenApproved: true })
            return isNil(reopened) ? { ready: false, message: browserMessages.CONNECT_FAILED_MESSAGE } : connect({ response: reopened })
        }

        async function connect({ response }: { response: GetOrCreateBrowserSessionResponse }): Promise<Readiness> {
            if (response.outcome !== GetOrCreateBrowserSessionOutcome.READY) {
                return { ready: false, message: browserMessages.unavailableMessage({ response, mode }) }
            }
            const { data: browser, error } = await tryCatch(() => connectBrowser({ cdpUrl: response.cdpUrl, cdpHostSuffixes: response.cdpHostSuffixes }))
            if (isNil(browser)) {
                log.warn({ conversation: { id: conversationId }, error: { name: error?.name ?? 'unknown' } }, '[browserTools] Could not connect to the browser')
                return { ready: false, message: browserMessages.CONNECT_FAILED_MESSAGE }
            }
            if (closed) {
                return closeOpened({ browser, attached: null })
            }
            const { data: attached, error: attachError } = await tryCatch(() => browserAttach.attach({
                browser,
                outputDir,
                allowedDomains: allowedDomains ?? response.allowedDomains,
                holdWrite: approval === AgentBrowserApproval.NEVER ? null : holdWrite,
            }))
            if (isNil(attached)) {
                log.warn({ conversation: { id: conversationId }, error: { name: attachError?.name ?? 'unknown' } }, '[browserTools] Could not prepare the browser')
                await tryCatch(() => browser.close())
                return { ready: false, message: browserMessages.CONNECT_FAILED_MESSAGE }
            }
            if (closed) {
                return closeOpened({ browser, attached })
            }
            live = attached
            if (response.created && !isNil(policy?.startUrl)) {
                await openStartPage({ context: attached.context, startUrl: policy.startUrl })
            }
            return { ready: true, live: attached }
        }

        async function approveAction({ toolCallId, name, args, live: current }: { toolCallId: string, name: string, args: Record<string, unknown>, live: LiveBrowser }): Promise<ActionClearance> {
            const untraced = name === NAVIGATE_TOOL_NAME && !await isTraced({ url: typeof args['url'] === 'string' ? args['url'] : '', live: current })
            if (untraced && (approval === AgentBrowserApproval.NEVER || mode === BrowserRunMode.UNWATCHED_FLOW_STEP)) {
                return { kind: 'refused', result: browserMessages.textResult(browserMessages.UNTRACED_ADDRESS_REFUSED_MESSAGE) }
            }
            const reviewed = await browserActionGate.review({ approval, name, args, page: current.context.pages()[0] })
            const actionReview = untraced ? { ...reviewed, gated: true, description: browserMessages.untracedAddressDescription(typeof args['url'] === 'string' ? args['url'] : '') } : reviewed
            const cleared: ActionClearance = { kind: 'cleared', askedPerson: false, approvedWrites: [], trigger: actionReview.trigger }
            if (!actionReview.gated) {
                return cleared
            }
            if (mode === BrowserRunMode.UNWATCHED_FLOW_STEP) {
                return { kind: 'refused', result: browserMessages.errorResult(browserMessages.UNWATCHED_SUBMIT_MESSAGE) }
            }
            if (reopenGatedCalls.has(toolCallId)) {
                return { kind: 'refused', result: browserMessages.textResult(browserMessages.REOPENED_RETRY_MESSAGE) }
            }
            const decision = await askPerson({ toolCallId, gateId: toolCallId, context: current.context, description: actionReview.description })
            if (decision.outcome !== 'approved') {
                return { kind: 'refused', result: browserMessages.textResult(browserMessages.actionDeclinedMessage(decision)) }
            }
            const status = await sessionStatus()
            if (isNil(status)) {
                return { kind: 'refused', result: browserMessages.textResult(browserMessages.SESSION_UNREACHABLE_MESSAGE) }
            }
            if (status.state !== BrowserSessionState.RUNNING || status.controller !== BrowserController.AGENT) {
                return { kind: 'refused', result: browserMessages.textResult(browserMessages.TAKEN_OVER_DURING_APPROVAL_MESSAGE) }
            }
            const displayed = actionReview.displayedWrite
            return { ...cleared, askedPerson: true, approvedWrites: isNil(displayed) ? [] : [{ method: displayed.method, url: displayed.url, bodyHash: null, anyBody: true }] }
        }

        async function isTraced({ url, live: current }: { url: string, live: LiveBrowser }): Promise<boolean> {
            if (isNil(provenance)) {
                return true
            }
            const page = await addressesOn({ context: current.context })
            return provenance.isTraced({ url, pageLinks: page.links, pageUrl: page.url })
        }

        async function askPerson({ toolCallId, gateId, context, description }: { toolCallId: string, gateId: string, context: BrowserContext, description: string }): Promise<GateDecision> {
            const screenshot = await saveScreenshot({ context })
            return requestGate({
                toolCallId,
                gateId,
                actionName: BROWSER_PLATFORM_TOOLS.requestApproval,
                displayName: 'Approve browser action',
                input: {
                    description: await withoutCookieValues({ text: description, context }),
                    ...(isNil(screenshot) ? {} : { screenshotFileId: screenshot.fileId, screenshotUrl: screenshot.url }),
                },
            })
        }

        function openActionWindow({ toolCallId, name, clearance, context, handedOver }: { toolCallId: string, name: string, clearance: Extract<ActionClearance, { kind: 'cleared' }>, context: BrowserContext, handedOver: AbortSignal }): ActionWindow | null {
            if (approval === AgentBrowserApproval.NEVER || !browserActionGate.watchesWrites(name)) {
                return null
            }
            const disconnected = AbortSignal.any([connection.signal, handedOver])
            const actionState: ActionWindow = {
                approved: clearance.approvedWrites,
                presetRefusal: refusalWithoutAsking({ toolCallId }),
                refused: [],
                queue: Promise.resolve(),
                cardsShown: clearance.askedPerson ? 1 : 0,
                lastDecidedAt: 0,
                decidedCount: 0,
                askAbout: async (write) => {
                    if (actionState.approved.some((approved) => browserRequestGuard.matchesApproval({ approval: approved, write }))) {
                        return true
                    }
                    const gateId = agentGateIds.cardGateId({ toolCallId, index: actionState.cardsShown })
                    actionState.cardsShown += 1
                    const description = browserActionGate.describeWrite({ method: write.method, url: write.url, bodySummary: write.bodySummary, trigger: clearance.trigger })
                    const { data: decision } = await tryCatch(() => untilDisconnected({ ask: () => askPerson({ toolCallId, gateId, context, description }), signal: disconnected }))
                    if (decision?.outcome === 'approved') {
                        actionState.approved = [...actionState.approved, { method: write.method, url: write.url, bodyHash: write.bodyHash, anyBody: false }]
                        return true
                    }
                    actionState.refused = [...actionState.refused, { write, reason: decision?.outcome === 'timeout' ? 'timeout' : 'declined' }]
                    return false
                },
            }
            return actionState
        }

        function refusalWithoutAsking({ toolCallId }: { toolCallId: string }): WriteRefusalReason | null {
            if (mode === BrowserRunMode.UNWATCHED_FLOW_STEP) {
                return 'unwatched'
            }
            return reopenGatedCalls.has(toolCallId) ? 'reopened' : null
        }

        async function closeActionWindow({ current }: { current: ActionWindow | null }): Promise<TextResult | null> {
            if (isNil(current)) {
                return null
            }
            await settleWindow({ current, since: Date.now() })
            if (actionWindow === current) {
                actionWindow = null
            }
            if (current.refused.length === 0) {
                return null
            }
            if (current.refused.some((refusal) => refusal.reason === 'unwatched')) {
                return browserMessages.errorResult(browserMessages.UNWATCHED_SAVE_MESSAGE)
            }
            if (current.refused.some((refusal) => refusal.reason === 'reopened')) {
                return browserMessages.textResult(browserMessages.REOPENED_RETRY_MESSAGE)
            }
            return browserMessages.textResult(browserMessages.changeDeclinedMessage({
                blocked: current.refused.map(({ write }) => `${write.method} ${write.url}`),
                timedOut: current.refused.some((refusal) => refusal.reason === 'timeout'),
            }))
        }

        async function ensureReady({ toolCallId, abortSignal }: ReadinessRequest): Promise<Readiness> {
            return readinessLock.runExclusive(() => checkReady({ toolCallId, abortSignal }))
        }

        async function checkReady({ toolCallId, abortSignal }: ReadinessRequest): Promise<Readiness> {
            if (isNil(live)) {
                return openSession({ toolCallId, abortSignal })
            }
            const status = await sessionStatus()
            if (isNil(status)) {
                return { ready: false, message: browserMessages.SESSION_UNREACHABLE_MESSAGE }
            }
            if (isRestartedAfterTakeOver(status)) {
                await disconnect()
                return openSession({ toolCallId, abortSignal })
            }
            if (status.state !== BrowserSessionState.RUNNING) {
                await disconnect()
                return { ready: false, message: browserMessages.endedMessage(status) }
            }
            if (status.controller === BrowserController.USER) {
                const handedBack = browserRunMode.waitsForUser(mode) && await waitForAgentControl({ abortSignal })
                if (handedBack) {
                    await disconnect()
                    return openSession({ toolCallId, abortSignal })
                }
                const { data: after } = await tryCatch(() => apiClient.touchBrowserSession({ conversationId, platformId, userId }))
                if (!isNil(after) && after.state !== BrowserSessionState.RUNNING) {
                    await disconnect()
                    return { ready: false, message: browserMessages.endedMessage(after) }
                }
                return { ready: false, message: browserMessages.USER_IN_CONTROL_MESSAGE }
            }
            if (!live.browser.isConnected()) {
                await disconnect()
                return openSession({ toolCallId, abortSignal })
            }
            return { ready: true, live }
        }

        function watchForTakeOver({ abortSignal, onTakeOver }: { abortSignal: AbortSignal | undefined, onTakeOver: () => void }): TakeOverWatch {
            const controller = new AbortController()
            const state = { tookOver: false, stopped: false }
            const onTurnAbort = (): void => controller.abort()
            if (abortSignal?.aborted === true) {
                controller.abort()
            }
            abortSignal?.addEventListener('abort', onTurnAbort, { once: true })
            const poll = async (): Promise<void> => {
                while (!state.stopped && !controller.signal.aborted) {
                    await sleep(USER_CONTROL_POLL_MS)
                    if (state.stopped) {
                        return
                    }
                    const { data: status } = await tryCatch(() => apiClient.touchBrowserSession({ conversationId, platformId, userId }))
                    if (status?.state === BrowserSessionState.RUNNING && status.controller === BrowserController.USER) {
                        state.tookOver = true
                        onTakeOver()
                        controller.abort()
                    }
                }
            }
            poll().catch(() => undefined)
            return {
                signal: controller.signal,
                tookOver: () => state.tookOver,
                stop: () => {
                    state.stopped = true
                    abortSignal?.removeEventListener('abort', onTurnAbort)
                },
            }
        }

        async function waitForAgentControl({ abortSignal }: { abortSignal: AbortSignal | undefined }): Promise<boolean> {
            const waitUntil = Date.now() + waitBudgetMs()
            while (Date.now() < waitUntil && abortSignal?.aborted !== true) {
                await sleep(USER_CONTROL_POLL_MS)
                const { data: status } = await tryCatch(() => apiClient.touchBrowserSession({ conversationId, platformId, userId }))
                if (isNil(status)) {
                    continue
                }
                if (status.state !== BrowserSessionState.RUNNING) {
                    return isRestartedAfterTakeOver(status)
                }
                if (status.controller === BrowserController.AGENT) {
                    return true
                }
            }
            return false
        }

        function wrapPlaywrightTool({ name, original }: { name: string, original: Tool }): Tool {
            return tool({
                description: original.description ?? name,
                inputSchema: jsonSchema(async (): Promise<JSONSchema7> => {
                    const base = await asSchema(original.inputSchema).jsonSchema
                    const titles = await CARD_TITLE_SCHEMA.jsonSchema
                    const properties = omitKeys({ value: base.properties ?? {}, keys: STRIPPED_INPUT_KEYS })
                    const required = base.required?.filter((key) => !STRIPPED_INPUT_KEYS.includes(key))
                    return { ...base, properties: { ...titles.properties, ...properties }, ...(isNil(required) ? {} : { required }) }
                }),
                toModelOutput: original.toModelOutput,
                execute: async (input: unknown, options: ToolExecutionOptions<undefined>) => {
                    taintState.tainted = true
                    return browserActionGate.watchesWrites(name)
                        ? actionLock.runExclusive(() => runPlaywrightTool({ name, input, options }))
                        : runPlaywrightTool({ name, input, options })
                },
            })
        }

        async function runPlaywrightTool({ name, input, options }: { name: string, input: unknown, options: ToolExecutionOptions<undefined> }): Promise<unknown> {
            const readiness = await ensureReady({ toolCallId: options.toolCallId, abortSignal: options.abortSignal })
            if (!readiness.ready) {
                return browserMessages.textResult(readiness.message)
            }
            const target = readiness.live.tools[name]
            if (isNil(target) || isNil(target.execute)) {
                return browserMessages.textResult(`The browser tool ${name} is not available.`)
            }
            const execute = target.execute
            const args = isRecord(input) ? omitKeys({ value: input, keys: STRIPPED_INPUT_KEYS }) : {}
            if (name === NAVIGATE_TOOL_NAME && !browserRequestGuard.isNavigableUrl(typeof args['url'] === 'string' ? args['url'] : '')) {
                return browserMessages.textResult(browserMessages.NOT_NAVIGABLE_MESSAGE)
            }
            const clearance = await approveAction({ toolCallId: options.toolCallId, name, args, live: readiness.live })
            if (clearance.kind === 'refused') {
                return clearance.result
            }
            const handOver = new AbortController()
            const opened = openActionWindow({ toolCallId: options.toolCallId, name, clearance, context: readiness.live.context, handedOver: handOver.signal })
            actionWindow = opened ?? actionWindow
            const takeOverWatch = browserRunMode.waitsForUser(mode)
                ? watchForTakeOver({
                    abortSignal: options.abortSignal,
                    onTakeOver: () => {
                        handOver.abort()
                        if (!isNil(opened) && actionWindow === opened) {
                            actionWindow = null
                        }
                    },
                })
                : null
            const { data, error } = await tryCatch(() => withToolTimeout({
                fn: (signal) => Promise.resolve(execute(args, { ...options, abortSignal: signal })),
                timeoutMs: BROWSER_TOOL_TIMEOUT_MS,
                toolName: name,
                abortSignal: takeOverWatch?.signal ?? options.abortSignal,
            }))
            const heldWrites = await closeActionWindow({ current: opened }).finally(() => takeOverWatch?.stop())
            if (!isNil(heldWrites)) {
                return heldWrites
            }
            if (takeOverWatch?.tookOver() === true) {
                return browserMessages.textResult(browserMessages.TAKEN_OVER_MESSAGE)
            }
            if (!isNil(error)) {
                if (!readiness.live.browser.isConnected()) {
                    await disconnect()
                    return browserMessages.textResult(browserMessages.CONNECTION_DROPPED_MESSAGE)
                }
                return browserMessages.textResult(browserMessages.TOOL_FAILED_MESSAGE)
            }
            const settled = browserActionGate.isReadOnly(name) ? data : await withCurrentPage({ result: data, live: readiness.live, options })
            await rememberPageLinks({ context: readiness.live.context })
            const capped = browserMessages.capResult({ result: settled, outputDirName: basename(outputDir), keepImages: name === SCREENSHOT_TOOL_NAME })
            const { data: cookies } = await tryCatch(() => readiness.live.context.cookies())
            const redacted = browserMessages.redactSecrets({ result: capped, secrets: cookieSecrets({ cookies: cookies ?? [] }), localPaths: [outputDir, basename(outputDir)] })
            return warnAboutInjection({ result: redacted, toolCallId: options.toolCallId, toolName: name, url: readiness.live.context.pages()[0]?.url() ?? null })
        }

        async function rememberPageLinks({ context }: { context: BrowserContext }): Promise<void> {
            if (isNil(provenance)) {
                return
            }
            const page = await addressesOn({ context })
            provenance.rememberLinks(isNil(page.url) ? page.links : [...page.links, page.url])
        }

        function warnAboutInjection({ result, toolCallId, toolName, url }: { result: unknown, toolCallId: string, toolName: string, url: string | null }): unknown {
            const text = untrustedContent.textOfResult(result)
            const signals = untrustedContent.injectionSignals(text)
            if (signals.length === 0) {
                return result
            }
            eventEmitter.emitUntrustedContent?.({ toolCallId, toolName, url, host: untrustedContent.hostOf(url), signals, excerpt: untrustedContent.excerptAround({ text, signal: signals[0] }) })
            return browserMessages.withNote({ result, note: untrustedContent.warningNote({ signals, characters: text.length }) })
        }

        const wrapped: ToolSet = Object.fromEntries(
            BROWSER_PLAYWRIGHT_TOOL_NAMES
                .filter((name) => name in playwrightTools)
                .map((name) => [name, wrapPlaywrightTool({ name, original: playwrightTools[name] })]),
        )

        const requestUserTool = tool({
            description: mode === BrowserRunMode.CHAT
                ? 'Ask the user to take over the live browser and finish a task themselves, such as a payment or a judgment call, all the way to the end. This ends your turn: after calling it, stop and wait. When they hand it back the browser restarts for safety, so nothing done during the take-over carries over. Do not use it for a login, CAPTCHA or one-time code: those would be lost; stop and tell the user instead.'
                : 'Ask the person watching this run to take over the live browser and finish a task themselves, such as a payment or a judgment call, all the way to the end. It waits until they hand the browser back; the browser then restarts for safety, so nothing done during the take-over carries over. Do not use it for a login, CAPTCHA or one-time code: those would be lost; stop and say what needs a person instead.',
            inputSchema: z.object({
                ...cardTitleFields,
                reason: z.string().min(1).max(500).describe('What the user needs to do in the browser, in one short sentence.'),
            }),
            execute: async ({ reason }, options) => {
                if (mode === BrowserRunMode.CHAT) {
                    return browserMessages.textResult(`The user was asked to take over the browser: ${reason}. Stop now and wait for them to hand it back. Do not call more browser tools in this turn.`)
                }
                if (mode === BrowserRunMode.UNWATCHED_FLOW_STEP) {
                    return browserMessages.textResult(browserMessages.UNWATCHED_REQUEST_USER_MESSAGE)
                }
                const readiness = await ensureReady({ toolCallId: options.toolCallId, abortSignal: options.abortSignal })
                if (!readiness.ready) {
                    return browserMessages.textResult(readiness.message)
                }
                const decision = await requestGate({ toolCallId: options.toolCallId, actionName: BROWSER_PLATFORM_TOOLS.requestUser, displayName: 'Take over the browser', input: { reason }, timeoutMs: waitBudgetMs() })
                return browserMessages.textResult(browserMessages.handBackMessage(decision))
            },
        })

        const showConnectTool = tool({
            description: 'Show a card that lets the user connect a browser provider. Call it only after a browser tool said no browser is connected, then retry that browser tool once the user connects.',
            inputSchema: z.object({ ...cardTitleFields }),
            execute: async (_input, options) => {
                if (!isNil(onGateOpened)) {
                    await tryCatch(() => onGateOpened({ gateId: options.toolCallId, toolName: BROWSER_PLATFORM_TOOLS.showConnect, displayName: 'Connect a browser', toolInput: {} }))
                }
                const decision = await waitForApproval({ gateId: options.toolCallId, timeoutMs: displayToolTimeoutMs })
                if (decision.outcome === 'approved') {
                    return { connected: true, message: 'A browser is connected. Retry the browser tool now.' }
                }
                if (decision.outcome === 'timeout') {
                    return { timedOut: true, message: gateNoResponseMessage('browser connection card') }
                }
                return { dismissed: true, message: 'The user did not connect a browser. Do not retry browser tools. Tell the user the task needs a connected browser.' }
            },
        })

        const requestApprovalTool = tool({
            description: 'Ask the user to confirm a risky step in the live browser that is not a form submit. Submit clicks and Enter in a form are confirmed automatically, so do not call this for them. Shows the user your description and a screenshot of the current page, and waits for their answer.',
            inputSchema: z.object({
                ...cardTitleFields,
                description: z.string().min(1).max(2000).describe('Exactly what you will submit and where, in plain words, with the key values.'),
            }),
            execute: async ({ description }, options) => {
                if (mode === BrowserRunMode.UNWATCHED_FLOW_STEP) {
                    return browserMessages.textResult(browserMessages.UNWATCHED_APPROVAL_MESSAGE)
                }
                const readiness = await ensureReady({ toolCallId: options.toolCallId, abortSignal: options.abortSignal })
                if (!readiness.ready) {
                    return browserMessages.textResult(readiness.message)
                }
                const screenshot = await saveScreenshot({ context: readiness.live.context })
                const takeOverWatch = browserRunMode.waitsForUser(mode) ? watchForTakeOver({ abortSignal: options.abortSignal, onTakeOver: () => undefined }) : null
                try {
                    const decision = await untilDisconnected({
                        ask: () => requestGate({
                            toolCallId: options.toolCallId,
                            actionName: BROWSER_PLATFORM_TOOLS.requestApproval,
                            displayName: 'Approve browser action',
                            input: { description, ...(isNil(screenshot) ? {} : { screenshotFileId: screenshot.fileId, screenshotUrl: screenshot.url }) },
                        }),
                        signal: takeOverWatch?.signal ?? connection.signal,
                    })
                    return takeOverWatch?.tookOver() === true
                        ? browserMessages.textResult(browserMessages.TAKEN_OVER_DURING_APPROVAL_MESSAGE)
                        : browserMessages.textResult(browserMessages.approvalMessage(decision))
                }
                finally {
                    takeOverWatch?.stop()
                }
            },
        })

        const platformTools: ToolSet = {
            [BROWSER_PLATFORM_TOOLS.close]: tool({
                description: 'Close the live browser and end its session. Use it when the user is done with the browser or asks you to close it. Do not close it between steps of a task.',
                inputSchema: z.object({ ...cardTitleFields }),
                execute: async () => actionLock.runExclusive(async () => {
                    const status = await sessionStatus()
                    if (isNil(status)) {
                        return browserMessages.textResult(browserMessages.SESSION_UNREACHABLE_MESSAGE)
                    }
                    if (status.state === BrowserSessionState.RUNNING && status.controller === BrowserController.USER) {
                        return browserMessages.textResult(browserMessages.USER_IN_CONTROL_MESSAGE)
                    }
                    await disconnect()
                    await apiClient.closeBrowserSession({ conversationId, platformId, userId })
                    return browserMessages.textResult('The browser is closed.')
                }),
            }),
            ...(policy?.handOff.allowed === false ? {} : { [BROWSER_PLATFORM_TOOLS.requestUser]: requestUserTool }),
            ...(approval === AgentBrowserApproval.NEVER ? {} : { [BROWSER_PLATFORM_TOOLS.requestApproval]: requestApprovalTool }),
            ...(mode === BrowserRunMode.CHAT ? { [BROWSER_PLATFORM_TOOLS.showConnect]: showConnectTool } : {}),
        }

        async function saveScreenshot({ context }: { context: BrowserContext }): Promise<{ fileId: string, url: string } | null> {
            const page = context.pages().find((candidate) => !candidate.isClosed())
            if (isNil(page)) {
                return null
            }
            const bytes = await captureScreenshot({ context, page })
            if (isNil(bytes)) {
                log.warn({ conversation: { id: conversationId } }, '[browserTools] Could not capture the approval screenshot')
                return null
            }
            const { data: saved, error } = await tryCatch(() => apiClient.saveAgentFile({
                platformId,
                conversationId,
                data: bytes,
                mediaType: 'image/png',
                fileName: 'browser-approval.png',
                linkTtlSeconds: SCREENSHOT_LINK_TTL_SECONDS,
                ...(isNil(projectId) ? {} : { projectId }),
            }))
            if (isNil(saved)) {
                log.warn({ conversation: { id: conversationId }, error: { name: error?.name ?? 'unknown' } }, '[browserTools] Could not save the approval screenshot')
                return null
            }
            return { fileId: saved.fileId, url: saved.url }
        }

        return { ...wrapped, ...platformTools }
    }

    return {
        createTools,
        pageAddresses: async () => isNil(live) ? { url: null, links: [] } : addressesOn({ context: live.context }),
        close: async () => {
            closed = true
            await disconnect()
            if (mode !== BrowserRunMode.CHAT) {
                await tryCatch(() => apiClient.closeBrowserSession({ conversationId, platformId, userId }))
            }
            await tryCatch(() => rm(outputDir, { recursive: true, force: true }))
        },
    }
}

export async function browserTurnNote({ apiClient, conversationId, platformId, userId, mode, policy }: { apiClient: WorkerToApiContract, conversationId: string, platformId: string, userId: string, mode: BrowserRunMode, policy?: AgentBrowserPolicy | null }): Promise<string | null> {
    const notes = [await sessionNote({ apiClient, conversationId, platformId, userId, mode, policy: policy ?? null }), isNil(policy) ? null : browserMessages.policyNote(policy)].filter((note): note is string => !isNil(note))
    return notes.length === 0 ? null : notes.join('\n\n')
}

async function sessionNote({ apiClient, conversationId, platformId, userId, mode, policy }: { apiClient: WorkerToApiContract, conversationId: string, platformId: string, userId: string, mode: BrowserRunMode, policy: AgentBrowserPolicy | null }): Promise<string | null> {
    if (mode !== BrowserRunMode.CHAT) {
        return browserMessages.flowStepBrowserNote({ watched: mode === BrowserRunMode.WATCHED_FLOW_STEP, policy })
    }
    const { data: status } = await tryCatch(() => apiClient.getBrowserSessionStatus({ conversationId, platformId, userId, consumeHandedBack: true }))
    if (isNil(status) || status.state === BrowserSessionState.NONE) {
        return null
    }
    if (status.state === BrowserSessionState.ENDED) {
        return `[system note — not from the user] The live browser from earlier in this chat is gone: ${browserMessages.END_REASON_TEXT[status.reason]}. Do not describe pages from it. If the task still needs a browser, a browser tool call opens a new one.`
    }
    if (status.controller === BrowserController.USER) {
        return '[system note — not from the user] The user is in control of the live browser right now. Browser tools will refuse until they hand it back.'
    }
    if (status.handedBack) {
        return '[system note — not from the user] The user just handed the live browser back to you. The page may have changed: take a fresh browser_snapshot before acting.'
    }
    return null
}

async function captureScreenshot({ context, page }: { context: BrowserContext, page: Page }): Promise<Buffer | null> {
    const { data: bytes } = await tryCatch(() => page.screenshot({ type: 'png', timeout: SCREENSHOT_TIMEOUT_MS, animations: 'disabled' }))
    if (!isNil(bytes)) {
        return bytes
    }
    const { data: captured } = await tryCatch(async () => {
        const session = await context.newCDPSession(page)
        return session.send('Page.captureScreenshot', { format: 'png' })
    })
    return isNil(captured) ? null : Buffer.from(captured.data, 'base64')
}

async function addressesOn({ context }: { context: BrowserContext }): Promise<{ url: string | null, links: string[] }> {
    const page = context.pages().find((candidate) => !candidate.isClosed())
    if (isNil(page)) {
        return { url: null, links: [] }
    }
    const { data } = await tryCatch(() => page.evaluate(PAGE_ADDRESSES_EXPRESSION))
    const links = Array.isArray(data) ? data.filter((link): link is string => typeof link === 'string') : []
    return { url: page.url(), links }
}

async function withCurrentPage({ result, live, options }: { result: unknown, live: LiveBrowser, options: ToolExecutionOptions<undefined> }): Promise<unknown> {
    const page = live.context.pages().find((candidate) => !candidate.isClosed())
    if (isNil(page)) {
        return result
    }
    await tryCatch(() => page.waitForLoadState('domcontentloaded', { timeout: SETTLE_TIMEOUT_MS }))
    const reported = PAGE_URL_LINE.exec(JSON.stringify(result))?.[1]
    const snapshot = live.tools[SNAPSHOT_TOOL_NAME]?.execute
    if (isNil(reported) || reported === page.url() || isNil(snapshot)) {
        return result
    }
    const { data: fresh } = await tryCatch(() => Promise.resolve(snapshot({}, options)))
    return isNil(fresh) ? result : browserMessages.withNote({ result: fresh, note: browserMessages.PAGE_CHANGED_NOTE })
}

async function withoutCookieValues({ text, context }: { text: string, context: BrowserContext }): Promise<string> {
    const { data: cookies } = await tryCatch(() => context.cookies())
    return browserMessages.redactText({ text, secrets: cookieSecrets({ cookies: cookies ?? [] }) })
}

function cookieSecrets({ cookies }: { cookies: readonly { value: string }[] }): string[] {
    return cookies.map((cookie) => cookie.value).filter((value) => value.length >= MIN_HIDDEN_COOKIE_LENGTH)
}

async function openStartPage({ context, startUrl }: { context: BrowserContext, startUrl: string }): Promise<void> {
    await tryCatch(async () => {
        const page = context.pages()[0] ?? await context.newPage()
        await page.goto(startUrl, { timeout: START_PAGE_TIMEOUT_MS })
    })
}

async function settleWindow({ current, since }: { current: ActionWindow, since: number }): Promise<void> {
    if (current.decidedCount >= MAX_HELD_WRITES_PER_ACTION) {
        await current.queue
        return
    }
    const quietUntil = Math.max(since, current.lastDecidedAt) + SITE_WRITE_WINDOW_AFTER_MS
    if (Date.now() < quietUntil) {
        await sleep(quietUntil - Date.now())
        return settleWindow({ current, since })
    }
    const queued = current.queue
    await queued
    if (current.queue !== queued || Math.max(since, current.lastDecidedAt) + SITE_WRITE_WINDOW_AFTER_MS > Date.now()) {
        return settleWindow({ current, since })
    }
}

async function untilDisconnected({ ask, signal }: { ask: () => Promise<GateDecision>, signal: AbortSignal }): Promise<GateDecision> {
    if (signal.aborted) {
        return { outcome: 'aborted' }
    }
    const listener: { onAbort: () => void } = { onAbort: () => undefined }
    const aborted = new Promise<GateDecision>((resolve) => {
        listener.onAbort = () => resolve({ outcome: 'aborted' })
        signal.addEventListener('abort', listener.onAbort, { once: true })
    })
    try {
        return await Promise.race([ask(), aborted])
    }
    finally {
        signal.removeEventListener('abort', listener.onAbort)
    }
}

async function sleep(ms: number): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, ms))
}

function omitKeys<T>({ value, keys }: { value: Record<string, T>, keys: readonly string[] }): Record<string, T> {
    return Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)))
}

function isRestartedAfterTakeOver(status: BrowserSessionStatus): boolean {
    return status.state === BrowserSessionState.ENDED && status.reason === BrowserSessionEndReason.RESTARTED_AFTER_TAKE_OVER
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const BROWSER_PIECE_NAME = 'browser'
const BROWSER_TOOL_TIMEOUT_MS = 2 * 60 * 1000
const USER_CONTROL_WAIT_MS = 10 * 60 * 1000
const MAX_USER_CONTROL_WAIT_MS = 15 * 60 * 1000
const USER_CONTROL_POLL_MS = 2_000
const GATE_KEEP_ALIVE_MS = 30_000
const START_PAGE_TIMEOUT_MS = 30_000
const SITE_WRITE_WINDOW_AFTER_MS = 1_500
const MAX_HELD_WRITES_PER_ACTION = 10
const SCREENSHOT_TIMEOUT_MS = 5_000
const MIN_HIDDEN_COOKIE_LENGTH = 6
const SCREENSHOT_TOOL_NAME = 'browser_take_screenshot'
const SCREENSHOT_LINK_TTL_SECONDS = 30 * 60
const SNAPSHOT_TOOL_NAME = 'browser_snapshot'
const NAVIGATE_TOOL_NAME = 'browser_navigate'
const SETTLE_TIMEOUT_MS = 5_000
const PAGE_ADDRESSES_EXPRESSION = '[...Array.from(document.querySelectorAll(\'a[href], area[href]\')).map((link) => link.href), ...Array.from(document.forms).map((form) => form.action)].slice(0, 2000)'
const PAGE_URL_LINE = /Page URL: ([^\s\\"]+)/
const CARD_TITLE_SCHEMA = asSchema(z.object(cardTitleFields))
const STRIPPED_INPUT_KEYS: readonly string[] = ['filename', 'paths', ...Object.keys(cardTitleFields)]

type WriteRefusalReason = 'declined' | 'timeout' | 'unwatched' | 'reopened'

type ActionWindow = {
    approved: ApprovedWrite[]
    presetRefusal: WriteRefusalReason | null
    refused: { write: HeldWrite, reason: WriteRefusalReason }[]
    queue: Promise<void>
    cardsShown: number
    lastDecidedAt: number
    decidedCount: number
    askAbout: (write: HeldWrite) => Promise<boolean>
}

type ActionClearance =
    | { kind: 'refused', result: TextResult }
    | { kind: 'cleared', askedPerson: boolean, approvedWrites: ApprovedWrite[], trigger: string | null }

type TakeOverWatch = {
    signal: AbortSignal
    tookOver: () => boolean
    stop: () => void
}

type Readiness =
    | { ready: true, live: LiveBrowser }
    | { ready: false, message: string }

type ReadinessRequest = {
    toolCallId: string
    abortSignal: AbortSignal | undefined
}

export type PrepareBrowserToolsParams = {
    apiClient: WorkerToApiContract
    conversationId: string
    runId?: string
    platformId: string
    userId: string
    projectId: string | null
    taintState: TaintState
    log: FastifyBaseLogger
    mode: BrowserRunMode
    deadline?: number
    allowedDomains?: string[]
    policy?: AgentBrowserPolicy | null
    provenance?: UrlProvenance | null
    connectBrowser?: (params: CdpTarget) => Promise<Browser>
}

export type BrowserToolDeps = {
    eventEmitter: AgentEventEmitter
    waitForApproval: (params: { gateId: string, timeoutMs?: number }) => Promise<GateDecision>
    onGateOpened?: (params: { gateId: string, toolName: string, displayName: string, toolInput: Record<string, unknown> }) => Promise<void>
    displayToolTimeoutMs: number
}

export type BrowserToolKit = {
    createTools: (deps: BrowserToolDeps) => ToolSet
    pageAddresses: () => Promise<{ url: string | null, links: string[] }>
    close: () => Promise<void>
}
