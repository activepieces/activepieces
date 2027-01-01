import { ActivepiecesError, AiCallContext, AiUsageEnvironment, ErrorCode, isNil, tryCatch } from '@activepieces/core-utils'
import { AGENT_RUN_USAGE_ORIGIN, AgentConversation, AgentRunSource, BrowserConnectionScope, BrowserController, BrowserSessionEndReason, BrowserSessionState, BrowserSessionStatus, browserSessionUtils, BrowserViewerMode, GetOrCreateBrowserSessionOutcome, GetOrCreateBrowserSessionResponse, MintBrowserViewerResponse } from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { aiUsageService } from '../../../ai/ai-usage-service'
import { aiCallContext } from '../../../ai/usage/ai-call-context'
import { distributedLock } from '../../../database/redis-connections'
import { agentHelpers } from '../agent-helpers'
import { browserConnectionService, ResolvedBrowserConnection } from './browser-connection-service'
import { browserSessionPolicy } from './browser-session-policy'
import { BrowserSessionOwner, BrowserSessionRecord, BrowserSessionReservation, browserSessionStore, OwnedProviderSession } from './browser-session-store'
import { BrowserProviderError } from './providers/browser-provider'
import { browserProviders } from './providers/browser-providers'

export const browserSessionService = (log: FastifyBaseLogger) => ({
    async getOrCreate({ conversationId, platformId, userId, reopenApproved, allowedDomains, limits }: { conversationId: string, platformId: string, userId: string, reopenApproved: boolean, allowedDomains: string[] | null, limits?: { idleTimeoutMinutes?: number, maxDurationMinutes?: number } }): Promise<GetOrCreateBrowserSessionResponse> {
        const conversation = await agentHelpers.conversationRepo().findOneBy({ id: conversationId, platformId, userId })
        if (isNil(conversation)) {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityId: conversationId, entityType: 'AgentConversation' } })
        }
        const owner = conversationOwner(conversationId)
        return withOwnerLock({ log, owner, fn: async () => {
            const existing = await browserSessionStore.get(owner)
            const reconciled = isNil(existing) ? null : await reconcile({ log, record: existing, checkProvider: true })
            const live = isNil(reconciled) ? null : await recycleIfTakenOver({ log, record: reconciled })
            if (!isNil(live)) {
                if (live.controller === BrowserController.USER) {
                    return { outcome: GetOrCreateBrowserSessionOutcome.USER_IN_CONTROL }
                }
                const touched = browserSessionPolicy.touched({ record: live, now: dayjs() })
                await browserSessionStore.put(touched)
                return readyResponse({ record: touched, created: false })
            }
            const tombstone = await browserSessionStore.getTombstone(owner)
            if (tombstone?.reason === BrowserSessionEndReason.CLOSED_BY_USER && !reopenApproved) {
                return { outcome: GetOrCreateBrowserSessionOutcome.REOPEN_NEEDS_APPROVAL }
            }
            const isFlowStep = conversation.source === AgentRunSource.FLOW_STEP
            const resolved = await browserConnectionService(log).resolveForSession({ platformId: conversation.platformId, userId: conversation.userId, platformOnly: isFlowStep })
            if (isNil(resolved)) {
                return { outcome: GetOrCreateBrowserSessionOutcome.NO_CONNECTION }
            }
            const usage = await usageContextOf({ conversation })
            const limited = { ...resolved, connection: { ...resolved.connection, ...browserSessionPolicy.sessionLimits({ connection: resolved.connection, requested: limits ?? {} }) } }
            const reservation = { owner, connectionId: limited.connection.id, platformId: conversation.platformId, userId: conversation.userId }
            if (!await reserveSlot({ log, resolved: limited, reservation })) {
                log.warn({ platform: { id: resolved.connection.platformId } }, '[browserSessionService#getOrCreate] Platform browser session limit reached')
                return { outcome: GetOrCreateBrowserSessionOutcome.FAILED, message: SESSION_LIMIT_REACHED_MESSAGE }
            }
            const created = await startProviderSession({ log, resolved: limited })
            if (isNil(created)) {
                await browserSessionStore.removeFromIndexes(reservation)
                return { outcome: GetOrCreateBrowserSessionOutcome.FAILED, message: PROVIDER_START_FAILED_MESSAGE }
            }
            if (!await isStillConnected({ log, resolved: limited })) {
                log.warn({ browserProvider: { name: limited.connection.provider } }, '[browserSessionService#getOrCreate] Browser connection was removed or re-keyed while the session started, so it was closed')
                await closeStartedSession({ resolved: limited, providerSessionId: created.providerSessionId })
                await browserSessionStore.removeFromIndexes(reservation)
                return { outcome: GetOrCreateBrowserSessionOutcome.FAILED, message: PROVIDER_START_FAILED_MESSAGE }
            }
            const record = browserSessionPolicy.newRecord({
                owner,
                conversation: { platformId: conversation.platformId, projectId: conversation.projectId ?? null, userId: conversation.userId },
                resolved: limited,
                providerSession: created,
                allowedSites: allowedDomains,
                usage,
                now: dayjs(),
            })
            await browserSessionStore.put(record)
            await browserSessionStore.deleteTombstone(owner)
            if (isFlowStep && !isNil(conversation.flowRunId)) {
                await browserSessionStore.putFlowRunPointer({ flowRunId: conversation.flowRunId, conversationId, ttlSeconds: record.maxDurationMinutes * 60 })
            }
            log.info({ browserSession: sessionLogFields(record) }, '[browserSessionService#getOrCreate] Browser session started')
            return readyResponse({ record, created: true })
        } })
    },

    async getStatus({ conversationId, consumeHandedBack }: { conversationId: string, consumeHandedBack: boolean }): Promise<BrowserSessionStatus> {
        const owner = conversationOwner(conversationId)
        const existing = await browserSessionStore.get(owner)
        if (isNil(existing)) {
            return endedOrNone(owner)
        }
        return withOwnerLock({ log, owner, fn: async () => {
            const current = await browserSessionStore.get(owner)
            const live = isNil(current) ? null : await reconcile({ log, record: current, checkProvider: true })
            const usable = isNil(live) || !consumeHandedBack ? live : await recycleIfTakenOver({ log, record: live })
            if (isNil(usable)) {
                return endedOrNone(owner)
            }
            if (consumeHandedBack && usable.handedBack) {
                const consumed = { ...usable, handedBack: false }
                await browserSessionStore.put(consumed)
                return { ...runningStatus(consumed), handedBack: true }
            }
            return runningStatus(usable)
        } })
    },

    async peekStatus({ conversationId }: { conversationId: string }): Promise<BrowserSessionStatus> {
        const owner = conversationOwner(conversationId)
        const current = await browserSessionStore.get(owner)
        if (isNil(current)) {
            return endedOrNone(owner)
        }
        const deadlineReason = browserSessionPolicy.expiredReason({ record: current, now: dayjs() })
        if (!isNil(deadlineReason)) {
            return { state: BrowserSessionState.ENDED, reason: deadlineReason, endedAt: new Date().toISOString() }
        }
        return runningStatus(current)
    },

    async touch({ conversationId }: { conversationId: string }): Promise<BrowserSessionStatus> {
        const owner = conversationOwner(conversationId)
        return withOwnerLock({ log, owner, fn: async () => {
            const current = await browserSessionStore.get(owner)
            const reconciled = isNil(current) ? null : await reconcile({ log, record: current, checkProvider: false })
            const live = isNil(reconciled) ? null : await recycleIfTakenOver({ log, record: reconciled })
            if (isNil(live)) {
                return endedOrNone(owner)
            }
            if (live.controller === BrowserController.USER) {
                return runningStatus(live)
            }
            const touched = browserSessionPolicy.touched({ record: live, now: dayjs() })
            await browserSessionStore.put(touched)
            return runningStatus(touched)
        } })
    },

    async close({ conversationId, reason }: { conversationId: string, reason: BrowserSessionEndReason }): Promise<void> {
        const owner = conversationOwner(conversationId)
        await withOwnerLock({ log, owner, fn: async () => {
            const current = await browserSessionStore.get(owner)
            if (!isNil(current)) {
                await endSession({ log, record: current, reason })
            }
        } })
    },

    async mintViewer({ conversationId, mode, onTakeOver }: { conversationId: string, mode: BrowserViewerMode, onTakeOver: () => Promise<void> }): Promise<MintBrowserViewerResponse> {
        const owner = conversationOwner(conversationId)
        return withOwnerLock({ log, owner, fn: async () => {
            const current = await browserSessionStore.get(owner)
            const live = isNil(current) ? null : await reconcile({ log, record: current, checkProvider: false })
            if (isNil(live)) {
                throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityId: conversationId, entityType: 'BrowserSession' } })
            }
            const adapter = browserProviders.get(live.provider)
            if (mode === BrowserViewerMode.READ_ONLY && !adapter.capabilities.readOnlyPreview) {
                throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: 'browserReadOnlyPreviewUnsupported' } })
            }
            const resolved = await browserConnectionService(log).getWithKey({ platformId: live.platformId, id: live.connectionId })
            if (isNil(resolved)) {
                await endSession({ log, record: live, reason: BrowserSessionEndReason.CLOSED_BY_PLATFORM })
                throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityId: conversationId, entityType: 'BrowserSession' } })
            }
            const { data: preview, error } = await tryCatch(() => adapter.mintPreview({ apiKey: resolved.apiKey, providerSessionId: live.providerSessionId, mode }))
            if (isNil(preview)) {
                log.warn({ browserSession: sessionLogFields(live), browserProvider: providerErrorFields(error) }, '[browserSessionService#mintViewer] Provider could not mint a preview')
                throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: PROVIDER_START_FAILED_MESSAGE } })
            }
            const controller = mode === BrowserViewerMode.INTERACTIVE ? BrowserController.USER : BrowserController.AGENT
            if (controller === BrowserController.USER && live.controller === BrowserController.AGENT) {
                await onTakeOver()
            }
            if (live.previewMode !== mode) {
                await revokePreviousPreview({ log, record: live, apiKey: resolved.apiKey })
            }
            const next = browserSessionPolicy.withController({ record: live, controller, now: dayjs() })
            const updated: BrowserSessionRecord = { ...browserSessionPolicy.withUserControlExtended({ record: next, now: dayjs() }), previewTokenId: preview.tokenId, previewMode: mode }
            await browserSessionStore.put(updated)
            log.info({ browserSession: { ...sessionLogFields(updated), controller: updated.controller } }, '[browserSessionService#mintViewer] Preview minted')
            return { mode, controller: updated.controller, url: preview.url, expiresAt: preview.expiresAt }
        } })
    },

    async handBackIfUserInControl({ conversationId }: { conversationId: string }): Promise<void> {
        const owner = conversationOwner(conversationId)
        const existing = await browserSessionStore.get(owner)
        if (isNil(existing) || existing.controller !== BrowserController.USER) {
            return
        }
        await withOwnerLock({ log, owner, fn: async () => {
            const current = await browserSessionStore.get(owner)
            if (isNil(current) || current.controller !== BrowserController.USER) {
                return
            }
            await endSession({ log, record: current, reason: BrowserSessionEndReason.RESTARTED_AFTER_TAKE_OVER })
        } })
    },

    async endAllForConnection({ resolved, force }: { resolved: ResolvedBrowserConnection, force: boolean }): Promise<void> {
        const { connection } = resolved
        const index = connection.scope === BrowserConnectionScope.USER && !isNil(connection.userId)
            ? { type: 'user' as const, platformId: connection.platformId, userId: connection.userId }
            : { type: 'platform' as const, platformId: connection.platformId }
        const owners = (await browserSessionStore.listOwners({ index })).filter((entry) => entry.connectionId === connection.id)
        const results = await Promise.all(owners.map(({ owner }) => withOwnerLock({ log, owner, fn: async () => {
            const current = await browserSessionStore.get(owner)
            if (isNil(current) || current.connectionId !== connection.id) {
                return true
            }
            const closed = await closeAtProvider({ log, record: current, apiKey: resolved.apiKey })
            if (!closed && !force) {
                return false
            }
            await finishRecord({ log, record: current, reason: BrowserSessionEndReason.CLOSED_BY_PLATFORM })
            return true
        } })))
        if (results.some((ok) => !ok)) {
            throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: BROWSER_SESSIONS_STILL_RUNNING } })
        }
    },

    async sweep(): Promise<void> {
        const owners = await browserSessionStore.listOwners({ index: { type: 'all' } })
        for (const indexed of owners) {
            const { owner } = indexed
            const { error } = await tryCatch(() => withOwnerLock({ log, owner, fn: async () => {
                const current = await browserSessionStore.get(owner)
                if (isNil(current)) {
                    await browserSessionStore.removeFromIndexes(indexed)
                    return
                }
                const live = await reconcile({ log, record: current, checkProvider: false })
                if (isNil(live)) {
                    return
                }
                const resolved = await browserConnectionService(log).getWithKey({ platformId: live.platformId, id: live.connectionId })
                if (isNil(resolved)) {
                    await finishRecord({ log, record: live, reason: BrowserSessionEndReason.CLOSED_BY_PLATFORM })
                }
            } }))
            if (!isNil(error)) {
                log.warn({ conversation: { id: owner.id }, error: { message: error.message } }, '[browserSessionService#sweep] Could not sweep a browser session')
            }
        }
        await retryPendingCharges({ log })
    },

    async closeOrphans(): Promise<void> {
        const owned = await browserSessionStore.listOwnedSessions()
        const owners = await browserSessionStore.listOwners({ index: { type: 'all' } })
        const records = await Promise.all(owners.map(({ owner }) => browserSessionStore.get(owner)))
        const tracked = new Set(records.flatMap((record) => isNil(record) ? [] : [record.providerSessionId]))
        const cutoff = dayjs().subtract(ORPHAN_GRACE_MINUTES, 'minute')
        const orphans = Object.entries(owned).filter(([providerSessionId, entry]) => !tracked.has(providerSessionId) && dayjs(entry.createdAt).isBefore(cutoff))
        for (const [providerSessionId, entry] of orphans) {
            const { error } = await tryCatch(() => closeOrphan({ log, providerSessionId, entry }))
            if (!isNil(error)) {
                log.warn({ browserSession: { id: providerSessionId, provider: entry.provider }, error: { message: error.message } }, '[browserSessionService#closeOrphans] Could not close an untracked provider session')
            }
        }
    },
})

export const BROWSER_SESSIONS_STILL_RUNNING = 'browserSessionsStillRunning'

const LOCK_TIMEOUT_SECONDS = 60
const ORPHAN_GRACE_MINUTES = 2
const PLATFORM_SESSION_LIMIT = 10
const SESSION_LIMIT_REACHED_MESSAGE = 'browserSessionLimitReached'
const PROVIDER_START_FAILED_MESSAGE = 'browserProviderUnreachable'

async function closeOrphan({ log, providerSessionId, entry }: { log: FastifyBaseLogger, providerSessionId: string, entry: OwnedProviderSession }): Promise<void> {
    const resolved = await browserConnectionService(log).getWithKey({ platformId: entry.platformId, id: entry.connectionId })
    if (isNil(resolved)) {
        await browserSessionStore.removeOwnedSession(providerSessionId)
        log.info({ browserSession: { id: providerSessionId, provider: entry.provider }, closed: false }, '[browserSessionService#closeOrphans] Dropped an untracked session whose key is gone')
        return
    }
    const { error } = await tryCatch(() => browserProviders.get(entry.provider).closeSession({ apiKey: resolved.apiKey, providerSessionId }))
    if (isNil(error)) {
        await browserSessionStore.removeOwnedSession(providerSessionId)
    }
    log.info({ browserSession: { id: providerSessionId, provider: entry.provider, endReason: BrowserSessionEndReason.UNKNOWN }, closed: isNil(error) }, '[browserSessionService#closeOrphans] Closed a provider session with no record')
}

async function reserveSlot({ log, resolved, reservation }: { log: FastifyBaseLogger, resolved: ResolvedBrowserConnection, reservation: BrowserSessionReservation }): Promise<boolean> {
    if (resolved.connection.scope !== BrowserConnectionScope.PLATFORM) {
        await browserSessionStore.reserve(reservation)
        return true
    }
    return distributedLock(log).runExclusive({ key: browserSessionStore.platformLockKey(resolved.connection.platformId), timeoutInSeconds: LOCK_TIMEOUT_SECONDS, fn: async () => {
        if (await atPlatformSessionLimit({ resolved })) {
            return false
        }
        await browserSessionStore.reserve(reservation)
        return true
    } })
}

async function isStillConnected({ log, resolved }: { log: FastifyBaseLogger, resolved: ResolvedBrowserConnection }): Promise<boolean> {
    const current = await browserConnectionService(log).getWithKey({ platformId: resolved.connection.platformId, id: resolved.connection.id })
    return !isNil(current) && current.apiKey === resolved.apiKey
}

async function closeStartedSession({ resolved, providerSessionId }: { resolved: ResolvedBrowserConnection, providerSessionId: string }): Promise<void> {
    const { error } = await tryCatch(() => browserProviders.get(resolved.connection.provider).closeSession({ apiKey: resolved.apiKey, providerSessionId }))
    if (isNil(error)) {
        await browserSessionStore.removeOwnedSession(providerSessionId)
    }
}

async function atPlatformSessionLimit({ resolved }: { resolved: ResolvedBrowserConnection }): Promise<boolean> {
    const owners = await browserSessionStore.listOwners({ index: { type: 'platform', platformId: resolved.connection.platformId } })
    return owners.filter((entry) => entry.connectionId === resolved.connection.id).length >= PLATFORM_SESSION_LIMIT
}

async function usageContextOf({ conversation }: { conversation: AgentConversation }): Promise<AiCallContext> {
    const origin = AGENT_RUN_USAGE_ORIGIN[conversation.source]
    if (conversation.source === AgentRunSource.FLOW_STEP && !isNil(conversation.flowRunId) && !isNil(conversation.projectId)) {
        const run = await aiCallContext.runOf({ flowRunId: conversation.flowRunId, projectId: conversation.projectId })
        return { origin, environment: run.environment, flowRunId: conversation.flowRunId, ...(isNil(run.flowId) ? {} : { flowId: run.flowId }), ...(isNil(conversation.agentId) ? {} : { agentId: conversation.agentId }) }
    }
    const environment = conversation.source === AgentRunSource.AGENT_BUILDER ? AiUsageEnvironment.TESTING : AiUsageEnvironment.PRODUCTION
    return { origin, environment, userId: conversation.userId, ...(isNil(conversation.agentId) ? {} : { agentId: conversation.agentId }) }
}

function conversationOwner(conversationId: string): BrowserSessionOwner {
    return { type: 'conversation', id: conversationId }
}

async function withOwnerLock<T>({ log, owner, fn }: { log: FastifyBaseLogger, owner: BrowserSessionOwner, fn: () => Promise<T> }): Promise<T> {
    return distributedLock(log).runExclusive({ key: browserSessionStore.lockKey(owner), timeoutInSeconds: LOCK_TIMEOUT_SECONDS, fn })
}

async function startProviderSession({ log, resolved }: { log: FastifyBaseLogger, resolved: ResolvedBrowserConnection }): Promise<{ providerSessionId: string, cdpUrl: string } | null> {
    const { connection, apiKey } = resolved
    const adapter = browserProviders.get(connection.provider)
    const stealth = connection.scope === BrowserConnectionScope.PLATFORM && connection.stealthOnPublicSites && adapter.capabilities.stealth
    const { data: session, error } = await tryCatch(() => adapter.createSession({
        apiKey,
        config: {
            idleTimeoutMinutes: connection.idleTimeoutMinutes,
            maxDurationMinutes: connection.maxDurationMinutes,
            stealth,
        },
    }))
    if (isNil(session)) {
        log.warn({ browserProvider: { name: connection.provider, ...providerErrorFields(error) } }, '[browserSessionService#getOrCreate] Provider could not start a session')
        return null
    }
    await browserSessionStore.putOwnedSession({ providerSessionId: session.providerSessionId, owned: { platformId: connection.platformId, connectionId: connection.id, provider: connection.provider, createdAt: dayjs().toISOString() } })
    if (!browserSessionUtils.isCdpUrlAllowed({ cdpUrl: session.cdpUrl, hostSuffixes: adapter.capabilities.cdpHostSuffixes })) {
        log.error({ browserProvider: { name: connection.provider } }, '[browserSessionService#getOrCreate] Provider returned a CDP URL outside its declared hosts')
        await closeStartedSession({ resolved, providerSessionId: session.providerSessionId })
        return null
    }
    return session
}

async function reconcile({ log, record, checkProvider }: { log: FastifyBaseLogger, record: BrowserSessionRecord, checkProvider: boolean }): Promise<BrowserSessionRecord | null> {
    const deadlineReason = browserSessionPolicy.expiredReason({ record, now: dayjs() })
    if (!isNil(deadlineReason)) {
        await endSession({ log, record, reason: deadlineReason })
        return null
    }
    if (!checkProvider) {
        return record
    }
    const resolved = await browserConnectionService(log).getWithKey({ platformId: record.platformId, id: record.connectionId })
    if (isNil(resolved)) {
        await finishRecord({ log, record, reason: BrowserSessionEndReason.CLOSED_BY_PLATFORM })
        return null
    }
    const { data: status, error } = await tryCatch(() => browserProviders.get(record.provider).getStatus({ apiKey: resolved.apiKey, providerSessionId: record.providerSessionId }))
    if (!isNil(error)) {
        log.warn({ browserSession: sessionLogFields(record), browserProvider: providerErrorFields(error) }, '[browserSessionService#reconcile] Provider status check failed, keeping the session')
        return record
    }
    if (status === 'ended') {
        await browserSessionStore.removeOwnedSession(record.providerSessionId)
        await finishRecord({ log, record, reason: BrowserSessionEndReason.UNKNOWN })
        log.info({ browserSession: { ...sessionLogFields(record), endReason: BrowserSessionEndReason.UNKNOWN } }, '[browserSessionService#reconcile] Provider ended the session on its own')
        return null
    }
    return record
}

async function recycleIfTakenOver({ log, record }: { log: FastifyBaseLogger, record: BrowserSessionRecord }): Promise<BrowserSessionRecord | null> {
    if (record.takenOver !== true || record.controller !== BrowserController.AGENT) {
        return record
    }
    await endSession({ log, record, reason: BrowserSessionEndReason.RESTARTED_AFTER_TAKE_OVER })
    return null
}

async function endSession({ log, record, reason }: { log: FastifyBaseLogger, record: BrowserSessionRecord, reason: BrowserSessionEndReason }): Promise<void> {
    const resolved = await browserConnectionService(log).getWithKey({ platformId: record.platformId, id: record.connectionId })
    if (!isNil(resolved)) {
        await closeAtProvider({ log, record, apiKey: resolved.apiKey })
    }
    await finishRecord({ log, record, reason })
    log.info({ browserSession: { ...sessionLogFields(record), endReason: reason, durationMs: dayjs().diff(dayjs(record.createdAt)) } }, '[browserSessionService#endSession] Browser session ended')
}

async function closeAtProvider({ log, record, apiKey }: { log: FastifyBaseLogger, record: BrowserSessionRecord, apiKey: string }): Promise<boolean> {
    const { error } = await tryCatch(() => browserProviders.get(record.provider).closeSession({ apiKey, providerSessionId: record.providerSessionId }))
    if (!isNil(error)) {
        log.warn({ browserSession: sessionLogFields(record), browserProvider: providerErrorFields(error) }, '[browserSessionService#closeAtProvider] Provider could not close the session, it stays tracked for retry')
        return false
    }
    await browserSessionStore.removeOwnedSession(record.providerSessionId)
    return true
}

async function finishRecord({ log, record, reason }: { log: FastifyBaseLogger, record: BrowserSessionRecord, reason: BrowserSessionEndReason }): Promise<void> {
    const endedAt = dayjs()
    const charge = browserSessionPolicy.usageCharge({ record, rates: browserProviders.get(record.provider).capabilities.rates, endedAt })
    await browserSessionStore.putPendingCharge({ id: record.providerSessionId, charge })
    await browserSessionStore.remove(record)
    await browserSessionStore.putTombstone({ owner: record.owner, tombstone: { reason, endedAt: endedAt.toISOString() } })
    const { error } = await tryCatch(() => aiUsageService(log).report(charge))
    if (isNil(error)) {
        await browserSessionStore.removePendingCharge(record.providerSessionId)
        return
    }
    log.error({ browserSession: sessionLogFields(record), error: { message: error.message } }, '[browserSessionService#finishRecord] Could not report browser usage, queued for retry')
}

async function retryPendingCharges({ log }: { log: FastifyBaseLogger }): Promise<void> {
    const pending = await browserSessionStore.listPendingCharges()
    for (const [id, charge] of Object.entries(pending)) {
        const { error } = await tryCatch(() => aiUsageService(log).report(charge))
        if (isNil(error)) {
            await browserSessionStore.removePendingCharge(id)
        }
        else {
            log.warn({ browserSession: { id }, error: { message: error.message } }, '[browserSessionService#retryPendingCharges] Browser cost report still failing')
        }
    }
}

async function revokePreviousPreview({ log, record, apiKey }: { log: FastifyBaseLogger, record: BrowserSessionRecord, apiKey: string }): Promise<void> {
    const adapter = browserProviders.get(record.provider)
    if (isNil(record.previewTokenId) || !adapter.capabilities.revocablePreview) {
        return
    }
    const tokenId = record.previewTokenId
    const { error } = await tryCatch(() => adapter.revokePreview({ apiKey, providerSessionId: record.providerSessionId, tokenId }))
    if (!isNil(error)) {
        log.warn({ browserSession: sessionLogFields(record), browserProvider: providerErrorFields(error) }, '[browserSessionService#revokePreviousPreview] Provider could not revoke a preview')
    }
}

async function endedOrNone(owner: BrowserSessionOwner): Promise<BrowserSessionStatus> {
    const tombstone = await browserSessionStore.getTombstone(owner)
    if (isNil(tombstone)) {
        return { state: BrowserSessionState.NONE }
    }
    return { state: BrowserSessionState.ENDED, reason: tombstone.reason, endedAt: tombstone.endedAt }
}

function runningStatus(record: BrowserSessionRecord): BrowserSessionStatus {
    return browserSessionPolicy.runningStatus({ record, readOnlyPreview: browserProviders.get(record.provider).capabilities.readOnlyPreview })
}

function readyResponse({ record, created }: { record: BrowserSessionRecord, created: boolean }): GetOrCreateBrowserSessionResponse {
    return browserSessionPolicy.readyResponse({ record, cdpHostSuffixes: browserProviders.get(record.provider).capabilities.cdpHostSuffixes, created })
}

function sessionLogFields(record: BrowserSessionRecord): { id: string, provider: string, scope: BrowserConnectionScope } {
    return { id: record.providerSessionId, provider: record.provider, scope: record.connectionScope }
}

function providerErrorFields(error: unknown): { errorKind: string, status: number | null } {
    return error instanceof BrowserProviderError
        ? { errorKind: error.kind, status: error.status }
        : { errorKind: 'unexpected', status: null }
}
