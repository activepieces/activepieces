import { AgentRunSource, AiUsageEnvironment, AiUsageOrigin, apId, BrowserController, BrowserProvider, BrowserSessionEndReason, BrowserSessionState, BrowserViewerMode, DefaultProjectRole, GetOrCreateBrowserSessionOutcome, PrincipalType } from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { aiCallContext } from '../../../../src/app/ai/usage/ai-call-context'
import { distributedStore } from '../../../../src/app/database/redis-connections'
import { agentApprovalGate } from '../../../../src/app/ee/agent/agent-approval-gate'
import { agentRpcHandlers } from '../../../../src/app/ee/agent/agent-rpc-handlers'
import { browserSessionService } from '../../../../src/app/ee/agent/browser/browser-session-service'
import { browserSessionStore } from '../../../../src/app/ee/agent/browser/browser-session-store'
import { browserSessionRpc } from '../../../../src/app/ee/agent/rpc/browser-session-rpc'
import { generateMockToken } from '../../../helpers/auth'
import { db } from '../../../helpers/db'
import { createMemberContext, createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

const fakeProvider = vi.hoisted(() => {
    const state = {
        validKeys: new Set<string>(['good-key', 'platform-key', 'other-key']),
        sessions: new Map<string, { apiKey: string, running: boolean, createdAt: string }>(),
        createCalls: 0,
        statusCalls: 0,
        failClose: false,
        failMint: false,
        failCreate: false,
        failStatus: false,
        revoked: [] as string[],
    }
    return {
        state,
        reset(): void {
            state.sessions.clear()
            state.createCalls = 0
            state.statusCalls = 0
            state.failClose = false
            state.failMint = false
            state.failCreate = false
            state.failStatus = false
            state.revoked = []
        },
    }
})

vi.mock('../../../../src/app/ee/agent/browser/providers/anchor-adapter', async () => {
    const { BrowserProviderError } = await import('../../../../src/app/ee/agent/browser/providers/browser-provider')
    const assertKey = (apiKey: string): void => {
        if (!fakeProvider.state.validKeys.has(apiKey)) {
            throw new BrowserProviderError({ kind: 'invalid_key', status: 401 })
        }
    }
    return {
        anchorAdapter: {
            provider: 'anchor',
            capabilities: {
                readOnlyPreview: true,
                revocablePreview: true,
                nativeIdleTimeout: true,
                nativeMaxDuration: true,
                profiles: true,
                stealth: true,
                cdpHostSuffixes: ['anchorbrowser.io'],
                dashboardNotes: [],
                rates: { browserHourUsd: 0.05, perSessionUsd: 0.01, proxyPerGbUsd: 8 },
            },
            async validateKey({ apiKey }: { apiKey: string }) {
                assertKey(apiKey)
            },
            async createSession({ apiKey }: { apiKey: string }) {
                assertKey(apiKey)
                if (fakeProvider.state.failCreate) {
                    throw new BrowserProviderError({ kind: 'unavailable', status: 503 })
                }
                fakeProvider.state.createCalls += 1
                await new Promise((resolve) => setTimeout(resolve, 20))
                const id = `sess-${fakeProvider.state.createCalls}-${Math.random().toString(36).slice(2)}`
                fakeProvider.state.sessions.set(id, { apiKey, running: true, createdAt: new Date().toISOString() })
                return { providerSessionId: id, cdpUrl: `wss://connect.anchorbrowser.io?token=secret-${id}` }
            },
            async mintPreview({ providerSessionId, mode }: { providerSessionId: string, mode: string }) {
                if (fakeProvider.state.failMint) {
                    throw new BrowserProviderError({ kind: 'rate_limited', status: 429 })
                }
                return { url: `https://live.anchorbrowser.io/inspector.html?token=${mode}-${providerSessionId}`, tokenId: `tok-${mode}-${providerSessionId}`, expiresAt: null }
            },
            async revokePreview({ tokenId }: { tokenId: string }) {
                fakeProvider.state.revoked.push(tokenId)
            },
            async getStatus({ providerSessionId }: { providerSessionId: string }) {
                fakeProvider.state.statusCalls += 1
                if (fakeProvider.state.failStatus) {
                    throw new BrowserProviderError({ kind: 'unavailable', status: 503 })
                }
                return fakeProvider.state.sessions.get(providerSessionId)?.running === true ? 'running' : 'ended'
            },
            async closeSession({ providerSessionId }: { providerSessionId: string }) {
                if (fakeProvider.state.failClose) {
                    throw new BrowserProviderError({ kind: 'invalid_key', status: 401 })
                }
                const session = fakeProvider.state.sessions.get(providerSessionId)
                if (session) {
                    session.running = false
                }
            },
        },
    }
})

const usageReports = vi.hoisted(() => ({ report: vi.fn() }))

vi.mock('../../../../src/app/ai/ai-usage-service', () => ({
    aiUsageService: () => ({ report: usageReports.report }),
}))

let app: FastifyInstance

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

beforeEach(() => {
    fakeProvider.reset()
    usageReports.report.mockReset()
    vi.restoreAllMocks()
})

describe('browser connections', () => {
    it('rejects a key the provider does not accept and stores nothing', async () => {
        const ctx = await chatContext()
        const response = await ctx.post('/v1/agents/browser-connection', { provider: BrowserProvider.ANCHOR, apiKey: 'bad-key' })
        expect(response.statusCode).toBe(StatusCodes.CONFLICT)
        expect(response.body).toContain('browserProviderKeyRejected')
        const rows = await db.findBy('chat_browser_connection', { platformId: ctx.platform.id })
        expect(rows).toHaveLength(0)
    })

    it('stores the key encrypted and never returns it', async () => {
        const ctx = await chatContext()
        const response = await ctx.post('/v1/agents/browser-connection', { provider: BrowserProvider.ANCHOR, apiKey: 'good-key' })
        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(response.json()).toMatchObject({ scope: 'USER', userId: ctx.user.id, idleTimeoutMinutes: 5, maxDurationMinutes: 20 })
        expect(response.body).not.toContain('good-key')

        const read = await ctx.get('/v1/agents/browser-connection')
        expect(read.json().connection.provider).toBe(BrowserProvider.ANCHOR)
        expect(read.body).not.toContain('good-key')

        const row = await db.findOneByOrFail<{ apiKey: unknown }>('chat_browser_connection', { platformId: ctx.platform.id, userId: ctx.user.id })
        expect(JSON.stringify(row.apiKey)).not.toContain('good-key')
    })

    it('refuses an idle timeout longer than the max duration', async () => {
        const ctx = await chatContext()
        const response = await ctx.post('/v1/agents/browser-connection', { provider: BrowserProvider.ANCHOR, apiKey: 'good-key', idleTimeoutMinutes: 30, maxDurationMinutes: 10 })
        expect(response.statusCode).toBe(StatusCodes.BAD_REQUEST)
    })

    it('refuses timeouts outside the allowed ranges', async () => {
        const ctx = await chatContext()
        const tooIdle = await ctx.post('/v1/agents/browser-connection', { provider: BrowserProvider.ANCHOR, apiKey: 'good-key', idleTimeoutMinutes: 61, maxDurationMinutes: 240 })
        const tooLong = await ctx.post('/v1/agents/browser-connection', { provider: BrowserProvider.ANCHOR, apiKey: 'good-key', idleTimeoutMinutes: 5, maxDurationMinutes: 241 })
        expect(tooIdle.statusCode).toBe(StatusCodes.BAD_REQUEST)
        expect(tooLong.statusCode).toBe(StatusCodes.BAD_REQUEST)
    })

    it('lets only platform admins manage the platform key', async () => {
        const ctx = await chatContext()
        const member = await createMemberContext(app, ctx, { projectRole: DefaultProjectRole.EDITOR })
        const denied = await member.post('/v1/agents/platform-browser-connection', { provider: BrowserProvider.ANCHOR, apiKey: 'platform-key' })
        expect(denied.statusCode).toBe(StatusCodes.FORBIDDEN)

        const allowed = await ctx.post('/v1/agents/platform-browser-connection', { provider: BrowserProvider.ANCHOR, apiKey: 'platform-key', stealthOnPublicSites: true })
        expect(allowed.statusCode).toBe(StatusCodes.OK)
        expect(allowed.json()).toMatchObject({ scope: 'PLATFORM', userId: null, stealthOnPublicSites: true })
    })

    it('updates the timeouts through the settings endpoint', async () => {
        const ctx = await chatContext()
        await ctx.post('/v1/agents/browser-connection', { provider: BrowserProvider.ANCHOR, apiKey: 'good-key' })
        const response = await ctx.post('/v1/agents/browser-connection/settings', { idleTimeoutMinutes: 10, maxDurationMinutes: 60, stealthOnPublicSites: true })
        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(response.json()).toMatchObject({ idleTimeoutMinutes: 10, maxDurationMinutes: 60, stealthOnPublicSites: false })
    })
})

describe('browser sessions', () => {
    it('reports no connection when neither the user nor the platform has a key', async () => {
        const ctx = await chatContext()
        const conversationId = await conversation(ctx)
        const result = await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        expect(result.outcome).toBe(GetOrCreateBrowserSessionOutcome.NO_CONNECTION)
    })

    it('uses the user key before the platform key', async () => {
        const ctx = await chatContext()
        await ctx.post('/v1/agents/platform-browser-connection', { provider: BrowserProvider.ANCHOR, apiKey: 'platform-key' })
        await ctx.post('/v1/agents/browser-connection', { provider: BrowserProvider.ANCHOR, apiKey: 'good-key' })
        const conversationId = await conversation(ctx)

        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        const record = await browserSessionStore.get({ type: 'conversation', id: conversationId })
        expect(record?.connectionScope).toBe('USER')
        const session = fakeProvider.state.sessions.get(record?.providerSessionId ?? '')
        expect(session?.apiKey).toBe('good-key')
    })

    it('starts the session with the lower of the agent\'s and the key\'s limits', async () => {
        const ctx = await chatContext()
        await ctx.post('/v1/agents/platform-browser-connection', { provider: BrowserProvider.ANCHOR, apiKey: 'platform-key', idleTimeoutMinutes: 10, maxDurationMinutes: 30 })
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null, limits: { idleTimeoutMinutes: 3, maxDurationMinutes: 120 } })
        const record = await browserSessionStore.get({ type: 'conversation', id: conversationId })
        expect(record).toMatchObject({ idleTimeoutMinutes: 3, maxDurationMinutes: 30 })
    })

    it('falls back to the platform key', async () => {
        const ctx = await chatContext()
        await ctx.post('/v1/agents/platform-browser-connection', { provider: BrowserProvider.ANCHOR, apiKey: 'platform-key' })
        const conversationId = await conversation(ctx)
        const result = await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        expect(result.outcome).toBe(GetOrCreateBrowserSessionOutcome.READY)
        const record = await browserSessionStore.get({ type: 'conversation', id: conversationId })
        expect(record?.connectionScope).toBe('PLATFORM')
    })

    it('shares one browser between parallel calls in the same conversation', async () => {
        const ctx = await connectedContext()
        const conversationId = await conversation(ctx)
        const results = await Promise.all([1, 2, 3].map(() => sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })))
        expect(fakeProvider.state.createCalls).toBe(1)
        const urls = new Set(results.map((result) => result.outcome === GetOrCreateBrowserSessionOutcome.READY ? result.cdpUrl : null))
        expect(urls.size).toBe(1)
    })

    it('never returns the CDP URL from the status endpoint', async () => {
        const ctx = await connectedContext()
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        const response = await ctx.get(`/v1/agents/conversations/${conversationId}/browser-session`)
        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(response.json()).toMatchObject({ state: BrowserSessionState.RUNNING, controller: BrowserController.AGENT })
        expect(response.body).not.toContain('wss://')
        expect(response.body).not.toContain('secret-')
    })

    it('answers the web status poll from the record without calling the provider', async () => {
        const ctx = await connectedContext()
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        const callsBefore = fakeProvider.state.statusCalls
        await ctx.get(`/v1/agents/conversations/${conversationId}/browser-session`)
        await ctx.get(`/v1/agents/conversations/${conversationId}/browser-session`)
        expect(fakeProvider.state.statusCalls).toBe(callsBefore)
    })

    it('refuses worker RPCs for a conversation outside the given platform and user', async () => {
        const ctx = await connectedContext()
        const other = await connectedContext()
        const conversationId = await conversation(ctx)
        const rpc = browserSessionRpc(app.log)
        await expect(rpc.getOrCreateBrowserSession({ conversationId, platformId: other.platform.id, userId: other.user.id })).rejects.toMatchObject({ error: { code: 'ENTITY_NOT_FOUND' } })
        await expect(rpc.touchBrowserSession({ conversationId, platformId: other.platform.id, userId: other.user.id })).rejects.toMatchObject({ error: { code: 'ENTITY_NOT_FOUND' } })
        const ready = await rpc.getOrCreateBrowserSession({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id })
        expect(ready.outcome).toBe(GetOrCreateBrowserSessionOutcome.READY)
    })

    it('hides another user\'s browser session', async () => {
        const ctx = await connectedContext()
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        const member = await createMemberContext(app, ctx, { projectRole: DefaultProjectRole.EDITOR })
        const response = await member.get(`/v1/agents/conversations/${conversationId}/browser-session`)
        expect(response.statusCode).toBe(StatusCodes.NOT_FOUND)
    })

    it('hands control to the user on take over and back on hand back', async () => {
        const ctx = await connectedContext()
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })

        const takeOver = await ctx.post(`/v1/agents/conversations/${conversationId}/browser-session/viewer`, { mode: BrowserViewerMode.INTERACTIVE })
        expect(takeOver.statusCode).toBe(StatusCodes.OK)
        expect(takeOver.json()).toMatchObject({ mode: BrowserViewerMode.INTERACTIVE, controller: BrowserController.USER })
        expect(await agentApprovalGate.getCancel({ conversationId })).not.toBeNull()

        const blocked = await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        expect(blocked.outcome).toBe(GetOrCreateBrowserSessionOutcome.USER_IN_CONTROL)
        const touched = await sessions().touch({ conversationId })
        expect(touched).toMatchObject({ state: BrowserSessionState.RUNNING, controller: BrowserController.USER })

        const handBack = await ctx.post(`/v1/agents/conversations/${conversationId}/browser-session/viewer`, { mode: BrowserViewerMode.READ_ONLY })
        expect(handBack.json()).toMatchObject({ mode: BrowserViewerMode.READ_ONLY, controller: BrowserController.AGENT })
        expect(fakeProvider.state.revoked.some((token) => token.startsWith('tok-interactive'))).toBe(true)

        const agentRead = await sessions().getStatus({ conversationId, consumeHandedBack: true })
        expect(agentRead).toMatchObject({ state: BrowserSessionState.ENDED, reason: BrowserSessionEndReason.RESTARTED_AFTER_TAKE_OVER })
    })

    it('does not cancel the turn or change control when the take-over preview cannot be minted', async () => {
        const ctx = await connectedContext()
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        fakeProvider.state.failMint = true

        const takeOver = await ctx.post(`/v1/agents/conversations/${conversationId}/browser-session/viewer`, { mode: BrowserViewerMode.INTERACTIVE })

        expect(takeOver.statusCode).toBe(StatusCodes.CONFLICT)
        expect(await agentApprovalGate.getCancel({ conversationId })).toBeNull()
        const status = await sessions().peekStatus({ conversationId })
        expect(status).toMatchObject({ controller: BrowserController.AGENT })
    })

    it('keeps an existing live view valid when another tab mints the same mode', async () => {
        const ctx = await connectedContext()
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        await ctx.post(`/v1/agents/conversations/${conversationId}/browser-session/viewer`, { mode: BrowserViewerMode.READ_ONLY })
        await ctx.post(`/v1/agents/conversations/${conversationId}/browser-session/viewer`, { mode: BrowserViewerMode.READ_ONLY })
        expect(fakeProvider.state.revoked).toEqual([])
    })

    it('restarts the browser when the user sends a message after taking over', async () => {
        const ctx = await connectedContext()
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        await ctx.post(`/v1/agents/conversations/${conversationId}/browser-session/viewer`, { mode: BrowserViewerMode.INTERACTIVE })

        await sessions().handBackIfUserInControl({ conversationId })

        const status = await sessions().getStatus({ conversationId, consumeHandedBack: false })
        expect(status).toMatchObject({ state: BrowserSessionState.ENDED, reason: BrowserSessionEndReason.RESTARTED_AFTER_TAKE_OVER })
        expect([...fakeProvider.state.sessions.values()].some((session) => session.running)).toBe(false)
        const reopened = await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        expect(reopened.outcome).toBe(GetOrCreateBrowserSessionOutcome.READY)
        expect(fakeProvider.state.createCalls).toBe(2)
    })

    it('requires approval to reopen after the user closed the browser', async () => {
        const ctx = await connectedContext()
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })

        const close = await ctx.delete(`/v1/agents/conversations/${conversationId}/browser-session`)
        expect(close.statusCode).toBe(StatusCodes.NO_CONTENT)
        expect([...fakeProvider.state.sessions.values()].every((session) => !session.running)).toBe(true)

        const status = await ctx.get(`/v1/agents/conversations/${conversationId}/browser-session`)
        expect(status.json()).toMatchObject({ state: BrowserSessionState.ENDED, reason: BrowserSessionEndReason.CLOSED_BY_USER })
        const withoutApproval = await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        expect(withoutApproval.outcome).toBe(GetOrCreateBrowserSessionOutcome.REOPEN_NEEDS_APPROVAL)
        const withApproval = await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: true, allowedDomains: null })
        expect(withApproval.outcome).toBe(GetOrCreateBrowserSessionOutcome.READY)
    })

    it('reopens freely after the agent closed the browser', async () => {
        const ctx = await connectedContext()
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        await sessions().close({ conversationId, reason: BrowserSessionEndReason.CLOSED_BY_AGENT })
        const reopened = await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        expect(reopened.outcome).toBe(GetOrCreateBrowserSessionOutcome.READY)
    })

    it('ends a session past its idle deadline', async () => {
        const ctx = await connectedContext()
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        const owner = { type: 'conversation' as const, id: conversationId }
        const record = await browserSessionStore.get(owner)
        if (!record) {
            throw new Error('expected a session record')
        }
        await browserSessionStore.put({ ...record, idleDeadline: dayjs().subtract(1, 'minute').toISOString() })

        const status = await sessions().getStatus({ conversationId, consumeHandedBack: false })
        expect(status).toMatchObject({ state: BrowserSessionState.ENDED, reason: BrowserSessionEndReason.IDLE_TIMEOUT })
        expect(fakeProvider.state.sessions.get(record.providerSessionId)?.running).toBe(false)
    })

    it('closes running sessions before disconnecting the key', async () => {
        const ctx = await connectedContext()
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })

        const response = await ctx.delete('/v1/agents/browser-connection')
        expect(response.statusCode).toBe(StatusCodes.NO_CONTENT)
        expect([...fakeProvider.state.sessions.values()].every((session) => !session.running)).toBe(true)
        const status = await sessions().getStatus({ conversationId, consumeHandedBack: false })
        expect(status).toMatchObject({ state: BrowserSessionState.ENDED, reason: BrowserSessionEndReason.CLOSED_BY_PLATFORM })
        const rows = await db.findBy('chat_browser_connection', { platformId: ctx.platform.id })
        expect(rows).toHaveLength(0)
    })

    it('keeps the key when the provider cannot close a session, unless forced', async () => {
        const ctx = await connectedContext()
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        fakeProvider.state.failClose = true

        const refused = await ctx.delete('/v1/agents/browser-connection')
        expect(refused.statusCode).toBe(StatusCodes.CONFLICT)
        expect(refused.body).toContain('browserSessionsStillRunning')
        expect(await db.findBy('chat_browser_connection', { platformId: ctx.platform.id })).toHaveLength(1)

        const forced = await ctx.delete('/v1/agents/browser-connection', { force: 'true' })
        expect(forced.statusCode).toBe(StatusCodes.NO_CONTENT)
        expect(await db.findBy('chat_browser_connection', { platformId: ctx.platform.id })).toHaveLength(0)
    })

    it('closes sessions started with the old key when the key is replaced', async () => {
        const ctx = await connectedContext()
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })

        const replaced = await ctx.post('/v1/agents/browser-connection', { provider: BrowserProvider.ANCHOR, apiKey: 'other-key' })
        expect(replaced.statusCode).toBe(StatusCodes.OK)
        const status = await sessions().getStatus({ conversationId, consumeHandedBack: false })
        expect(status).toMatchObject({ state: BrowserSessionState.ENDED, reason: BrowserSessionEndReason.CLOSED_BY_PLATFORM })
    })
})

describe('browser cleanup', () => {
    it('ends sessions past their deadlines and drops stale index entries', async () => {
        const ctx = await connectedContext()
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        const owner = { type: 'conversation' as const, id: conversationId }
        const record = await browserSessionStore.get(owner)
        if (!record) {
            throw new Error('expected a session record')
        }
        await browserSessionStore.put({ ...record, maxDeadline: dayjs().subtract(1, 'minute').toISOString() })

        await sessions().sweep()

        const status = await sessions().getStatus({ conversationId, consumeHandedBack: false })
        expect(status).toMatchObject({ state: BrowserSessionState.ENDED, reason: BrowserSessionEndReason.MAX_DURATION })
        expect(fakeProvider.state.sessions.get(record.providerSessionId)?.running).toBe(false)
        const remaining = await browserSessionStore.listOwners({ index: { type: 'all' } })
        expect(remaining.map((entry) => entry.owner.id)).not.toContain(conversationId)
    })

    it('drops an index entry from every index when its record is gone', async () => {
        const ctx = await connectedContext()
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        const owner = { type: 'conversation' as const, id: conversationId }
        await distributedStore.delete(`browser-session:v1:record:conversation:${conversationId}`)

        await sessions().sweep()

        const indexes = [
            await browserSessionStore.listOwners({ index: { type: 'all' } }),
            await browserSessionStore.listOwners({ index: { type: 'platform', platformId: ctx.platform.id } }),
            await browserSessionStore.listOwners({ index: { type: 'user', platformId: ctx.platform.id, userId: ctx.user.id } }),
        ]
        for (const entries of indexes) {
            expect(entries.map((entry) => entry.owner.id)).not.toContain(owner.id)
        }
    })

    it('does not pause the max duration while the user is in control', async () => {
        const ctx = await connectedContext()
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        await ctx.post(`/v1/agents/conversations/${conversationId}/browser-session/viewer`, { mode: BrowserViewerMode.INTERACTIVE })
        const owner = { type: 'conversation' as const, id: conversationId }
        const record = await browserSessionStore.get(owner)
        if (!record) {
            throw new Error('expected a session record')
        }
        await browserSessionStore.put({ ...record, maxDeadline: dayjs().subtract(1, 'minute').toISOString() })

        await sessions().sweep()

        expect(await sessions().getStatus({ conversationId, consumeHandedBack: false })).toMatchObject({ reason: BrowserSessionEndReason.MAX_DURATION })
    })

    it('closes a provider session it started but never recorded, and leaves sessions it did not start', async () => {
        const ctx = await platformConnectedContext()
        const connection = await db.findOneByOrFail<{ id: string }>('chat_browser_connection', { platformId: ctx.platform.id, scope: 'PLATFORM' })
        fakeProvider.state.sessions.set('orphan-old', { apiKey: 'platform-key', running: true, createdAt: dayjs().subtract(5, 'minute').toISOString() })
        fakeProvider.state.sessions.set('orphan-new', { apiKey: 'platform-key', running: true, createdAt: new Date().toISOString() })
        fakeProvider.state.sessions.set('not-ours', { apiKey: 'platform-key', running: true, createdAt: dayjs().subtract(5, 'hour').toISOString() })
        await browserSessionStore.putOwnedSession({ providerSessionId: 'orphan-old', owned: { platformId: ctx.platform.id, connectionId: connection.id, provider: BrowserProvider.ANCHOR, createdAt: dayjs().subtract(5, 'minute').toISOString() } })
        await browserSessionStore.putOwnedSession({ providerSessionId: 'orphan-new', owned: { platformId: ctx.platform.id, connectionId: connection.id, provider: BrowserProvider.ANCHOR, createdAt: new Date().toISOString() } })
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        const tracked = await browserSessionStore.get({ type: 'conversation', id: conversationId })
        await browserSessionStore.putOwnedSession({ providerSessionId: tracked?.providerSessionId ?? '', owned: { platformId: ctx.platform.id, connectionId: connection.id, provider: BrowserProvider.ANCHOR, createdAt: dayjs().subtract(5, 'minute').toISOString() } })

        await sessions().closeOrphans()

        expect(fakeProvider.state.sessions.get('orphan-old')?.running).toBe(false)
        expect(fakeProvider.state.sessions.get('orphan-new')?.running).toBe(true)
        expect(fakeProvider.state.sessions.get('not-ours')?.running).toBe(true)
        expect(fakeProvider.state.sessions.get(tracked?.providerSessionId ?? '')?.running).toBe(true)
        expect(Object.keys(await browserSessionStore.listOwnedSessions())).not.toContain('orphan-old')
    })

    it('retries a close the provider refused until it succeeds', async () => {
        const ctx = await platformConnectedContext()
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        const record = await browserSessionStore.get({ type: 'conversation', id: conversationId })
        const providerSessionId = record?.providerSessionId ?? ''
        fakeProvider.state.failClose = true
        await sessions().close({ conversationId, reason: BrowserSessionEndReason.CLOSED_BY_USER })
        const owned = await browserSessionStore.listOwnedSessions()
        expect(Object.keys(owned)).toContain(providerSessionId)
        expect(fakeProvider.state.sessions.get(providerSessionId)?.running).toBe(true)

        fakeProvider.state.failClose = false
        await browserSessionStore.putOwnedSession({ providerSessionId, owned: { ...owned[providerSessionId], createdAt: dayjs().subtract(5, 'minute').toISOString() } })
        await sessions().closeOrphans()

        expect(fakeProvider.state.sessions.get(providerSessionId)?.running).toBe(false)
        expect(Object.keys(await browserSessionStore.listOwnedSessions())).not.toContain(providerSessionId)
    })

    it('ends a take-over the user abandoned once its idle deadline passes', async () => {
        const ctx = await connectedContext()
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        await ctx.post(`/v1/agents/conversations/${conversationId}/browser-session/viewer`, { mode: BrowserViewerMode.INTERACTIVE })
        const owner = { type: 'conversation' as const, id: conversationId }
        const record = await browserSessionStore.get(owner)
        expect(record?.controller).toBe(BrowserController.USER)
        expect(dayjs(record?.idleDeadline).diff(dayjs(), 'minute')).toBeGreaterThanOrEqual(29)
        if (!record) {
            throw new Error('expected a session record')
        }
        await browserSessionStore.put({ ...record, idleDeadline: dayjs().subtract(1, 'minute').toISOString() })

        await sessions().sweep()

        expect(await sessions().getStatus({ conversationId, consumeHandedBack: false })).toMatchObject({ state: BrowserSessionState.ENDED, reason: BrowserSessionEndReason.IDLE_TIMEOUT })
    })

    it('ends a session whose key was deleted under it', async () => {
        const ctx = await connectedContext()
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        const keys = await db.findBy<{ id: string }>('chat_browser_connection', { platformId: ctx.platform.id })
        await db.delete('chat_browser_connection', keys.map((key) => key.id))

        await sessions().sweep()

        expect(await sessions().getStatus({ conversationId, consumeHandedBack: false })).toMatchObject({ state: BrowserSessionState.ENDED, reason: BrowserSessionEndReason.CLOSED_BY_PLATFORM })
        const viewer = await ctx.post(`/v1/agents/conversations/${conversationId}/browser-session/viewer`, { mode: BrowserViewerMode.READ_ONLY })
        expect(viewer.statusCode).toBe(StatusCodes.NOT_FOUND)
    })
})

describe('browser usage', () => {
    it('tracks one usage-only report per session with its observed cost and no credits', async () => {
        const ctx = await platformConnectedContext()
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        const record = await browserSessionStore.get({ type: 'conversation', id: conversationId })

        await sessions().close({ conversationId, reason: BrowserSessionEndReason.CLOSED_BY_USER })

        expect(usageReports.report).toHaveBeenCalledTimes(1)
        const report = usageReports.report.mock.calls[0][0]
        expect(report).toMatchObject({
            provider: BrowserProvider.ANCHOR,
            modelId: 'browser-session',
            idempotencyKey: `browserSession:${record?.providerSessionId}`,
            usage: { type: 'usage-only' },
            billing: { platformId: ctx.platform.id, conversationId, context: { origin: AiUsageOrigin.CHAT, environment: AiUsageEnvironment.PRODUCTION, userId: ctx.user.id } },
        })
        expect(report.observedCostUsd).toBeCloseTo(0.01 + 0.05 / 60, 6)
    })

    it('files a flow step\'s browser under its flow run and test environment', async () => {
        const ctx = await platformConnectedContext()
        const flowRunId = apId()
        const flowId = apId()
        const conversationId = await flowStepConversation(ctx, { flowRunId })
        vi.spyOn(aiCallContext, 'runOf').mockResolvedValue({ flowId, environment: AiUsageEnvironment.TESTING, triggeredBy: ctx.user.id })
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })

        await sessions().close({ conversationId, reason: BrowserSessionEndReason.CLOSED_BY_AGENT })

        expect(usageReports.report.mock.calls[0][0].billing.context).toEqual({ origin: AiUsageOrigin.FLOW_AGENT_STEP, environment: AiUsageEnvironment.TESTING, flowRunId, flowId })
    })

    it('bills a session found past its deadline only up to that deadline', async () => {
        const ctx = await platformConnectedContext()
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        const owner = { type: 'conversation' as const, id: conversationId }
        const record = await browserSessionStore.get(owner)
        if (!record) {
            throw new Error('expected a session record')
        }
        const createdAt = dayjs().subtract(3, 'hour')
        await browserSessionStore.put({ ...record, createdAt: createdAt.toISOString(), idleDeadline: createdAt.add(10, 'minute').toISOString(), maxDeadline: createdAt.add(20, 'minute').toISOString() })

        await sessions().sweep()

        expect(usageReports.report.mock.calls[0][0].observedCostUsd).toBeCloseTo(0.01 + 10 * 0.05 / 60, 6)
    })

    it('queues the report before sending it, and retries a failed one on the next sweep', async () => {
        const ctx = await platformConnectedContext()
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        const record = await browserSessionStore.get({ type: 'conversation', id: conversationId })
        const queuedWhileSending: string[][] = []
        usageReports.report.mockImplementationOnce(async () => {
            queuedWhileSending.push(Object.keys(await browserSessionStore.listPendingCharges()))
            throw new Error('billing down')
        })

        await sessions().close({ conversationId, reason: BrowserSessionEndReason.CLOSED_BY_USER })
        expect(queuedWhileSending[0]).toContain(record?.providerSessionId)
        expect(Object.keys(await browserSessionStore.listPendingCharges())).toContain(record?.providerSessionId)

        await sessions().sweep()

        expect(usageReports.report).toHaveBeenCalledTimes(2)
        expect(usageReports.report.mock.calls[1][0].idempotencyKey).toBe(`browserSession:${record?.providerSessionId}`)
        expect(Object.keys(await browserSessionStore.listPendingCharges())).not.toContain(record?.providerSessionId)
    })

    it('tracks a session on the user\'s own key the same way', async () => {
        const ctx = await connectedContext()
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        await sessions().close({ conversationId, reason: BrowserSessionEndReason.CLOSED_BY_USER })
        expect(usageReports.report).toHaveBeenCalledTimes(1)
        expect(usageReports.report.mock.calls[0][0].usage).toEqual({ type: 'usage-only' })
    })
})

describe('flow step browser', () => {
    it('runs a flow step on the platform key only, never the project owner\'s own key', async () => {
        const ctx = await connectedContext()
        const conversationId = await flowStepConversation(ctx)
        const withoutPlatformKey = await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        expect(withoutPlatformKey.outcome).toBe(GetOrCreateBrowserSessionOutcome.NO_CONNECTION)

        await ctx.post('/v1/agents/platform-browser-connection', { provider: BrowserProvider.ANCHOR, apiKey: 'platform-key' })
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        const record = await browserSessionStore.get({ type: 'conversation', id: conversationId })
        expect(record?.connectionScope).toBe('PLATFORM')
    })

    it('shows the run\'s browser only to the person who started the test', async () => {
        const ctx = await platformConnectedContext()
        const member = await createMemberContext(app, ctx, { projectRole: DefaultProjectRole.EDITOR })
        const flowRunId = apId()
        const conversationId = await flowStepConversation(ctx, { flowRunId })
        watchedBy({ userId: ctx.user.id })
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })

        const watcher = await ctx.get(`/v1/agents/flow-runs/${flowRunId}/browser`)
        expect(watcher.statusCode).toBe(StatusCodes.OK)
        expect(watcher.json()).toMatchObject({ conversationId, status: { state: BrowserSessionState.RUNNING }, gate: null })
        expect(watcher.body).not.toContain('wss://')

        const other = await member.get(`/v1/agents/flow-runs/${flowRunId}/browser`)
        expect(other.json()).toBeNull()
        const otherViewer = await member.post(`/v1/agents/conversations/${conversationId}/browser-session/viewer`, { mode: BrowserViewerMode.READ_ONLY })
        expect(otherViewer.statusCode).toBe(StatusCodes.NOT_FOUND)
    })

    it('hides a published run\'s browser from everyone', async () => {
        const ctx = await platformConnectedContext()
        const flowRunId = apId()
        const conversationId = await flowStepConversation(ctx, { flowRunId })
        vi.spyOn(aiCallContext, 'runOf').mockResolvedValue({ flowId: undefined, environment: AiUsageEnvironment.PRODUCTION, triggeredBy: ctx.user.id })
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })

        const lookup = await ctx.get(`/v1/agents/flow-runs/${flowRunId}/browser`)
        expect(lookup.json()).toBeNull()
        const viewer = await ctx.post(`/v1/agents/conversations/${conversationId}/browser-session/viewer`, { mode: BrowserViewerMode.READ_ONLY })
        expect(viewer.statusCode).toBe(StatusCodes.NOT_FOUND)
    })

    it('lets the tester take over without cancelling the step', async () => {
        const ctx = await platformConnectedContext()
        const conversationId = await flowStepConversation(ctx)
        watchedBy({ userId: ctx.user.id })
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })

        const takeOver = await ctx.post(`/v1/agents/conversations/${conversationId}/browser-session/viewer`, { mode: BrowserViewerMode.INTERACTIVE })
        expect(takeOver.statusCode).toBe(StatusCodes.OK)
        expect(takeOver.json()).toMatchObject({ controller: BrowserController.USER })
        expect(await agentApprovalGate.getCancel({ conversationId })).toBeNull()
    })

    it('does not let the tester take over a step whose published agent forbids it', async () => {
        const ctx = await platformConnectedContext()
        const agentId = await savedAgent(ctx, { published: { browser: { enabled: true, handOff: { allowed: false, waitMinutes: 10 } } } })
        const conversationId = await flowStepConversation(ctx, { agentId })
        watchedBy({ userId: ctx.user.id })
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })

        const takeOver = await ctx.post(`/v1/agents/conversations/${conversationId}/browser-session/viewer`, { mode: BrowserViewerMode.INTERACTIVE })
        expect(takeOver.statusCode).toBe(StatusCodes.FORBIDDEN)
        const watch = await ctx.post(`/v1/agents/conversations/${conversationId}/browser-session/viewer`, { mode: BrowserViewerMode.READ_ONLY })
        expect(watch.statusCode).toBe(StatusCodes.OK)
    })

    it('does not let the tester take over a step whose agent is no longer published', async () => {
        const ctx = await platformConnectedContext()
        const agentId = await savedAgent(ctx, { published: null })
        const conversationId = await flowStepConversation(ctx, { agentId })
        watchedBy({ userId: ctx.user.id })
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })

        const takeOver = await ctx.post(`/v1/agents/conversations/${conversationId}/browser-session/viewer`, { mode: BrowserViewerMode.INTERACTIVE })
        expect(takeOver.statusCode).toBe(StatusCodes.FORBIDDEN)
    })

    it('lets the tester answer the step\'s browser approval, and no one else', async () => {
        const ctx = await platformConnectedContext()
        const member = await createMemberContext(app, ctx, { projectRole: DefaultProjectRole.EDITOR })
        const conversationId = await flowStepConversation(ctx)
        watchedBy({ userId: ctx.user.id })
        const gateId = apId()
        await agentApprovalGate.storePendingGate({ conversationId, gate: { gateId, toolName: 'ap_browser_request_approval', displayName: 'Approve browser action', toolInput: { description: 'Submit' } } })

        const denied = await member.post(`/v1/agents/tool-approvals/${gateId}`, { approved: true })
        expect(denied.statusCode).toBe(StatusCodes.NOT_FOUND)
        const allowed = await ctx.post(`/v1/agents/tool-approvals/${gateId}`, { approved: true })
        expect(allowed.statusCode).toBe(StatusCodes.OK)
    })

    it('opens approval gates for a watched test run only', async () => {
        const ctx = await platformConnectedContext()
        const conversationId = await flowStepConversation(ctx)
        const storeGate = () => agentRpcHandlers(app.log).executeAgentTool({
            platformId: ctx.platform.id,
            userId: ctx.user.id,
            conversationId,
            source: AgentRunSource.FLOW_STEP,
            toolName: '__store_pending_gate',
            toolInput: { conversationId, gateId: apId(), toolName: 'ap_browser_request_approval', displayName: 'Approve', toolInput: {} },
        })
        vi.spyOn(aiCallContext, 'runOf').mockResolvedValue({ flowId: undefined, environment: AiUsageEnvironment.TESTING, triggeredBy: undefined })
        await expect(storeGate()).rejects.toThrow()

        watchedBy({ userId: ctx.user.id })
        await expect(storeGate()).resolves.toMatchObject({ result: { success: true } })
        await expect(agentRpcHandlers(app.log).executeAgentTool({
            platformId: ctx.platform.id,
            userId: ctx.user.id,
            conversationId,
            source: AgentRunSource.FLOW_STEP,
            toolName: '__store_selected_connection',
            toolInput: {},
        })).rejects.toThrow()
    })
})

describe('browser session edge cases', () => {
    it('ends the session when the provider ended it on its own', async () => {
        const ctx = await connectedContext()
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        const record = await browserSessionStore.get({ type: 'conversation', id: conversationId })
        const session = fakeProvider.state.sessions.get(record?.providerSessionId ?? '')
        if (session) {
            session.running = false
        }

        expect(await sessions().getStatus({ conversationId, consumeHandedBack: false })).toMatchObject({ state: BrowserSessionState.ENDED, reason: BrowserSessionEndReason.UNKNOWN })
        expect(await browserSessionStore.get({ type: 'conversation', id: conversationId })).toBeNull()
    })

    it('keeps the session when the provider status check fails', async () => {
        const ctx = await connectedContext()
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        fakeProvider.state.failStatus = true

        expect(await sessions().getStatus({ conversationId, consumeHandedBack: false })).toMatchObject({ state: BrowserSessionState.RUNNING })
        expect(await browserSessionStore.get({ type: 'conversation', id: conversationId })).not.toBeNull()
    })

    it('reports a provider start failure without storing anything', async () => {
        const ctx = await connectedContext()
        const conversationId = await conversation(ctx)
        fakeProvider.state.failCreate = true

        const result = await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })

        expect(result).toMatchObject({ outcome: GetOrCreateBrowserSessionOutcome.FAILED, message: 'browserProviderUnreachable' })
        expect(await browserSessionStore.get({ type: 'conversation', id: conversationId })).toBeNull()
        expect((await browserSessionStore.listOwners({ index: { type: 'all' } })).map((entry) => entry.owner.id)).not.toContain(conversationId)
        expect(await browserSessionStore.getTombstone({ type: 'conversation', id: conversationId })).toBeNull()
    })

    it('stops opening platform-key sessions at the platform limit', async () => {
        const ctx = await platformConnectedContext()
        const results = []
        for (let index = 0; index < 11; index++) {
            const conversationId = await conversation(ctx)
            results.push(await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null }))
        }
        expect(results.slice(0, 10).every((result) => result.outcome === GetOrCreateBrowserSessionOutcome.READY)).toBe(true)
        expect(results[10]).toMatchObject({ outcome: GetOrCreateBrowserSessionOutcome.FAILED, message: 'browserSessionLimitReached' })
        expect(fakeProvider.state.createCalls).toBe(10)
    })

    it('limits the browser to the step\'s allowed sites', async () => {
        const ctx = await platformConnectedContext()
        const conversationId = await conversation(ctx)
        const result = await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: ['https://Portal.Example.com/login', '*.partner.io', ' '] })
        expect(result).toMatchObject({ outcome: GetOrCreateBrowserSessionOutcome.READY, allowedDomains: ['portal.example.com', 'partner.io'] })
    })

    it('refuses another user\'s close and live view on a chat conversation', async () => {
        const ctx = await connectedContext()
        const member = await createMemberContext(app, ctx, { projectRole: DefaultProjectRole.EDITOR })
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        const record = await browserSessionStore.get({ type: 'conversation', id: conversationId })

        const closed = await member.delete(`/v1/agents/conversations/${conversationId}/browser-session`)
        const viewer = await member.post(`/v1/agents/conversations/${conversationId}/browser-session/viewer`, { mode: BrowserViewerMode.INTERACTIVE })

        expect(closed.statusCode).toBe(StatusCodes.NOT_FOUND)
        expect(viewer.statusCode).toBe(StatusCodes.NOT_FOUND)
        expect(fakeProvider.state.sessions.get(record?.providerSessionId ?? '')?.running).toBe(true)
    })

    it('disconnecting the platform key ends only the sessions on it', async () => {
        const ctx = await platformConnectedContext()
        const member = await createMemberContext(app, ctx, { projectRole: DefaultProjectRole.EDITOR })
        await member.post('/v1/agents/browser-connection', { provider: BrowserProvider.ANCHOR, apiKey: 'other-key' })
        const onPlatformKey = await conversation(ctx)
        await sessions().getOrCreate({ conversationId: onPlatformKey, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        const onOwnKey = apId()
        await db.save('agent_conversation', { id: onOwnKey, created: new Date().toISOString(), updated: new Date().toISOString(), platformId: ctx.platform.id, projectId: ctx.project.id, userId: member.user.id, source: AgentRunSource.CHAT, status: 'IDLE', messages: [], uiMessages: [] })
        await sessions().getOrCreate({ conversationId: onOwnKey, platformId: ctx.platform.id, userId: member.user.id, reopenApproved: false, allowedDomains: null })

        const response = await ctx.delete('/v1/agents/platform-browser-connection')

        expect(response.statusCode).toBe(StatusCodes.NO_CONTENT)
        expect(await sessions().getStatus({ conversationId: onPlatformKey, consumeHandedBack: false })).toMatchObject({ state: BrowserSessionState.ENDED, reason: BrowserSessionEndReason.CLOSED_BY_PLATFORM })
        expect(await sessions().getStatus({ conversationId: onOwnKey, consumeHandedBack: false })).toMatchObject({ state: BrowserSessionState.RUNNING })
    })

    it('never gives the agent the browser the user took over after a hand-back', async () => {
        const ctx = await connectedContext()
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        await ctx.post(`/v1/agents/conversations/${conversationId}/browser-session/viewer`, { mode: BrowserViewerMode.INTERACTIVE })
        const takenOver = await browserSessionStore.get({ type: 'conversation', id: conversationId })
        await ctx.post(`/v1/agents/conversations/${conversationId}/browser-session/viewer`, { mode: BrowserViewerMode.READ_ONLY })

        expect(await sessions().touch({ conversationId })).toMatchObject({ state: BrowserSessionState.ENDED, reason: BrowserSessionEndReason.RESTARTED_AFTER_TAKE_OVER })
        expect(fakeProvider.state.sessions.get(takenOver?.providerSessionId ?? '')?.running).toBe(false)
        const reopened = await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        expect(reopened.outcome).toBe(GetOrCreateBrowserSessionOutcome.READY)
        expect((await browserSessionStore.get({ type: 'conversation', id: conversationId }))?.providerSessionId).not.toBe(takenOver?.providerSessionId)
    })

    it('still shows the tester a pending gate after the browser ended', async () => {
        const ctx = await platformConnectedContext()
        const flowRunId = apId()
        const conversationId = await flowStepConversation(ctx, { flowRunId })
        watchedBy({ userId: ctx.user.id })
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        const gateId = apId()
        await agentApprovalGate.storePendingGate({ conversationId, gate: { gateId, toolName: 'browser_request_approval', displayName: 'Approve browser action', toolInput: { description: 'Submit' } } })
        await sessions().close({ conversationId, reason: BrowserSessionEndReason.IDLE_TIMEOUT })

        const response = await ctx.get(`/v1/agents/flow-runs/${flowRunId}/browser`)

        expect(response.json()).toMatchObject({ conversationId, status: { state: BrowserSessionState.ENDED }, gate: { gateId, toolName: 'browser_request_approval' } })
    })
})

describe('who can reach the browser', () => {
    it('serves it on the agents plan flag, so embedded and chat-off platforms still get it', async () => {
        const ctx = await createTestContext(app, { plan: { agentsEnabled: true, chatEnabled: false } })
        const response = await ctx.get('/v1/agents/browser-connection')
        expect(response.statusCode).toBe(StatusCodes.OK)
    })

    it('refuses it when the agents feature is off, whatever the chat flag says', async () => {
        const ctx = await createTestContext(app, { plan: { agentsEnabled: false, chatEnabled: true } })
        const connection = await ctx.get('/v1/agents/browser-connection')
        const flowRun = await ctx.get(`/v1/agents/flow-runs/${apId()}/browser`)
        expect(connection.statusCode).toBe(StatusCodes.PAYMENT_REQUIRED)
        expect(flowRun.statusCode).toBe(StatusCodes.PAYMENT_REQUIRED)
    })

    it('tells a member whether the platform has a browser key, without the key', async () => {
        const ctx = await chatContext()
        const member = await createMemberContext(app, ctx, { projectRole: DefaultProjectRole.EDITOR })
        expect((await member.get('/v1/agents/browser-connection')).json()).toMatchObject({ connection: null, platformConnected: false })

        await ctx.post('/v1/agents/platform-browser-connection', { provider: BrowserProvider.ANCHOR, apiKey: 'platform-key' })
        const after = await member.get('/v1/agents/browser-connection')
        expect(after.json()).toMatchObject({ connection: null, platformConnected: true })
        expect(after.body).not.toContain('platform-key')
    })

    it('scopes every worker RPC to the conversation owner', async () => {
        const ctx = await connectedContext()
        const conversationId = await conversation(ctx)
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        const stranger = { conversationId, platformId: ctx.platform.id, userId: apId() }
        await expect(browserSessionRpc(app.log).getBrowserSessionStatus({ ...stranger, consumeHandedBack: false })).rejects.toThrow()
        await expect(browserSessionRpc(app.log).closeBrowserSession(stranger)).rejects.toThrow()
        expect(await sessions().peekStatus({ conversationId })).toMatchObject({ state: BrowserSessionState.RUNNING })
    })
})

describe('answering a flow step\'s browser gate', () => {
    it('lets the tester answer through the run, and resolves the gate', async () => {
        const ctx = await platformConnectedContext()
        const flowRunId = apId()
        const conversationId = await flowStepConversation(ctx, { flowRunId })
        watchedBy({ userId: ctx.user.id })
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        const gateId = apId()
        await agentApprovalGate.storePendingGate({ conversationId, gate: { gateId, toolName: 'browser_request_approval', displayName: 'Approve browser action', toolInput: { description: 'Submit' } } })

        const response = await ctx.post(`/v1/agents/flow-runs/${flowRunId}/browser/gates/${gateId}`, { approved: true })

        expect(response.statusCode).toBe(StatusCodes.NO_CONTENT)
        expect(await agentApprovalGate.checkDecision({ gateId })).toMatchObject({ approved: true })
    })

    it('refuses anyone but the tester, and a gate from another conversation', async () => {
        const ctx = await platformConnectedContext()
        const member = await createMemberContext(app, ctx, { projectRole: DefaultProjectRole.EDITOR })
        const flowRunId = apId()
        const conversationId = await flowStepConversation(ctx, { flowRunId })
        const otherConversationId = await flowStepConversation(ctx)
        watchedBy({ userId: ctx.user.id })
        await sessions().getOrCreate({ conversationId, platformId: ctx.platform.id, userId: ctx.user.id, reopenApproved: false, allowedDomains: null })
        const ownGate = apId()
        const foreignGate = apId()
        await agentApprovalGate.storePendingGate({ conversationId, gate: { gateId: ownGate, toolName: 'browser_request_approval', displayName: 'Approve', toolInput: {} } })
        await agentApprovalGate.storePendingGate({ conversationId: otherConversationId, gate: { gateId: foreignGate, toolName: 'browser_request_approval', displayName: 'Approve', toolInput: {} } })

        const byMember = await member.post(`/v1/agents/flow-runs/${flowRunId}/browser/gates/${ownGate}`, { approved: true })
        const foreign = await ctx.post(`/v1/agents/flow-runs/${flowRunId}/browser/gates/${foreignGate}`, { approved: true })

        expect(byMember.statusCode).toBe(StatusCodes.NOT_FOUND)
        expect(foreign.statusCode).toBe(StatusCodes.NOT_FOUND)
        expect(await agentApprovalGate.checkDecision({ gateId: ownGate })).toBe('pending')
        expect(await agentApprovalGate.checkDecision({ gateId: foreignGate })).toBe('pending')
    })
})

async function platformConnectedContext(): Promise<TestContext> {
    const ctx = await chatContext()
    await ctx.post('/v1/agents/platform-browser-connection', { provider: BrowserProvider.ANCHOR, apiKey: 'platform-key' })
    return ctx
}

function watchedBy({ userId }: { userId: string }): void {
    vi.spyOn(aiCallContext, 'runOf').mockResolvedValue({ flowId: undefined, environment: AiUsageEnvironment.TESTING, triggeredBy: userId })
}

async function flowStepConversation(ctx: TestContext, { flowRunId, agentId }: { flowRunId?: string, agentId?: string } = {}): Promise<string> {
    const conversationId = apId()
    await db.save('agent_conversation', {
        id: conversationId,
        created: new Date().toISOString(),
        updated: new Date().toISOString(),
        platformId: ctx.platform.id,
        projectId: ctx.project.id,
        userId: ctx.user.id,
        source: AgentRunSource.FLOW_STEP,
        flowRunId: flowRunId ?? apId(),
        agentId: agentId ?? null,
        status: 'IDLE',
        messages: [],
        uiMessages: [],
    })
    return conversationId
}

async function savedAgent(ctx: TestContext, { published }: { published: Record<string, unknown> | null }): Promise<string> {
    const agentId = apId()
    await db.save('agent', {
        id: agentId,
        created: new Date().toISOString(),
        updated: new Date().toISOString(),
        projectId: ctx.project.id,
        ownerId: ctx.user.id,
        externalId: apId(),
        displayName: 'Portal clerk',
        icon: 'GLOBE',
        color: 'BLUE',
        visibility: 'PROJECT',
        sharedWithUserIds: [],
        draft: { instructions: 'Fill in the supplier portal.' },
        published,
    })
    return agentId
}

async function chatContext(): Promise<TestContext> {
    return createTestContext(app, { plan: { agentsEnabled: true, chatEnabled: true } })
}

async function connectedContext(): Promise<TestContext> {
    const ctx = await chatContext()
    await ctx.post('/v1/agents/browser-connection', { provider: BrowserProvider.ANCHOR, apiKey: 'good-key' })
    return ctx
}

async function conversation(ctx: TestContext): Promise<string> {
    const conversationId = apId()
    await db.save('agent_conversation', {
        id: conversationId,
        created: new Date().toISOString(),
        updated: new Date().toISOString(),
        platformId: ctx.platform.id,
        projectId: ctx.project.id,
        userId: ctx.user.id,
        source: AgentRunSource.CHAT,
        status: 'IDLE',
        messages: [],
        uiMessages: [],
    })
    return conversationId
}

function sessions(): ReturnType<typeof browserSessionService> {
    return browserSessionService(app.log)
}
