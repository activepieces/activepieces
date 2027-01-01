import { AgentRunSource, BrowserConnectionScope, BrowserController, BrowserProvider, BrowserSessionEndReason, BrowserSessionState, BrowserViewerMode, GetOrCreateBrowserSessionOutcome } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mem = vi.hoisted(() => {
    const kv = new Map<string, string>()
    const hashes = new Map<string, Map<string, string>>()
    const locks = new Map<string, Promise<unknown>>()
    const store = {
        async get<T>(key: string): Promise<T | null> {
            const value = kv.get(key)
            return value === undefined ? null : JSON.parse(value)
        },
        async put(key: string, value: unknown): Promise<void> {
            kv.set(key, JSON.stringify(value))
        },
        async delete(key: string): Promise<number> {
            const had = kv.delete(key)
            hashes.delete(key)
            return had ? 1 : 0
        },
        async merge(key: string, value: Record<string, unknown>): Promise<void> {
            const hash = hashes.get(key) ?? new Map<string, string>()
            Object.entries(value).forEach(([field, entry]) => hash.set(field, JSON.stringify(entry)))
            hashes.set(key, hash)
        },
        async removeField(key: string, field: string): Promise<void> {
            hashes.get(key)?.delete(field)
        },
        async hgetJson<T>(key: string): Promise<T | null> {
            const hash = hashes.get(key)
            if (isEmpty(hash)) {
                return null
            }
            return JSON.parse(`{${[...hash.entries()].map(([field, value]) => `${JSON.stringify(field)}:${value}`).join(',')}}`)
        },
    }
    const lock = () => ({
        async runExclusive<T>({ key, fn }: { key: string, fn: () => Promise<T> }): Promise<T> {
            const previous = locks.get(key) ?? Promise.resolve()
            const run = previous.then(fn, fn)
            locks.set(key, run.catch(() => undefined))
            return run
        },
    })
    function isEmpty(hash: Map<string, string> | undefined): hash is undefined {
        return hash === undefined || hash.size === 0
    }
    return { kv, hashes, store, lock }
})

const provider = vi.hoisted(() => {
    const state: { created: number, gate: Promise<void> | null, failStart: boolean, onCreate: () => void, closed: { apiKey: string, providerSessionId: string }[] } = { created: 0, gate: null, failStart: false, onCreate: () => undefined, closed: [] }
    return state
})

const connections = vi.hoisted(() => {
    const connection = { id: 'conn', platformId: 'plat', scope: 'PLATFORM', userId: null, provider: 'ANCHOR', idleTimeoutMinutes: 10, maxDurationMinutes: 60, stealthOnPublicSites: false, created: '', updated: '' }
    const state: { resolved: { apiKey: string, connection: typeof connection }, current: { apiKey: string, connection: typeof connection } | null } = { resolved: { apiKey: 'old-key', connection }, current: null }
    return state
})

vi.mock('../../../../src/app/database/redis-connections', () => ({ distributedStore: mem.store, distributedLock: mem.lock }))
vi.mock('../../../../src/app/ee/agent/agent-helpers', () => ({
    agentHelpers: { conversationRepo: () => ({ findOneBy: async ({ id }: { id: string }) => ({ id, platformId: 'plat', userId: 'user', projectId: 'proj', source: AgentRunSource.CHAT, agentId: null, flowRunId: null }) }) },
}))
vi.mock('../../../../src/app/ai/ai-usage-service', () => ({ aiUsageService: () => ({ report: async () => undefined }) }))
vi.mock('../../../../src/app/ai/usage/ai-call-context', () => ({ aiCallContext: { runOf: async () => ({ environment: 'PRODUCTION' }) } }))
vi.mock('../../../../src/app/ee/agent/browser/browser-connection-service', () => ({
    browserConnectionService: () => ({ resolveForSession: async () => connections.resolved, getWithKey: async () => connections.current }),
}))
vi.mock('../../../../src/app/ee/agent/browser/providers/browser-providers', () => ({
    browserProviders: {
        get: () => ({
            capabilities: { readOnlyPreview: true, revocablePreview: false, stealth: false, cdpHostSuffixes: ['anchorbrowser.io'], rates: { browserHourUsd: 0.05, perSessionUsd: 0.01, proxyPerGbUsd: 0 } },
            async createSession() {
                if (provider.gate) {
                    await provider.gate
                }
                if (provider.failStart) {
                    throw new Error('provider down')
                }
                provider.created += 1
                provider.onCreate()
                return { providerSessionId: `ps${provider.created}`, cdpUrl: `wss://connect.anchorbrowser.io/?s=${provider.created}` }
            },
            async getStatus() {
                return 'running'
            },
            async closeSession({ apiKey, providerSessionId }: { apiKey: string, providerSessionId: string }) {
                provider.closed.push({ apiKey, providerSessionId })
            },
            async mintPreview() {
                return { url: 'https://live.anchorbrowser.io/x', tokenId: null, expiresAt: null }
            },
            async revokePreview() {
                return undefined
            },
        }),
    },
}))

import { browserSessionService } from '../../../../src/app/ee/agent/browser/browser-session-service'

const LOG: FastifyBaseLogger = {
    level: 'info',
    fatal: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
    trace: vi.fn(),
    silent: vi.fn(),
    child: () => LOG,
}
const PLATFORM_INDEX = 'browser-session:v1:idx:platform:plat'
const service = browserSessionService(LOG)

beforeEach(() => {
    mem.kv.clear()
    mem.hashes.clear()
    provider.created = 0
    provider.gate = null
    provider.failStart = false
    provider.onCreate = () => undefined
    provider.closed = []
    connections.resolved = { ...connections.resolved, apiKey: 'old-key', connection: { ...connections.resolved.connection, scope: BrowserConnectionScope.PLATFORM, provider: BrowserProvider.ANCHOR } }
    connections.current = connections.resolved
})

describe('the platform browser session cap', () => {
    it('lets only one of two conversations racing for the last slot start a session', async () => {
        await fillPlatform({ sessions: 9 })
        const release = holdProviderStarts()

        const racing = Promise.all([open('convA'), open('convB')])
        await new Promise((resolve) => setTimeout(resolve, 20))
        release()
        const outcomes = (await racing).map((response) => response.outcome)

        expect(outcomes.sort()).toEqual([GetOrCreateBrowserSessionOutcome.FAILED, GetOrCreateBrowserSessionOutcome.READY].sort())
        expect(provider.created).toBe(1)
        expect(await platformSessionCount()).toBe(10)
    })

    it('gives the slot back when the provider could not start a session', async () => {
        await fillPlatform({ sessions: 9 })
        provider.failStart = true

        expect((await open('convA')).outcome).toBe(GetOrCreateBrowserSessionOutcome.FAILED)
        expect(await platformSessionCount()).toBe(9)

        provider.failStart = false
        expect((await open('convB')).outcome).toBe(GetOrCreateBrowserSessionOutcome.READY)
    })
})

describe('a connection removed or re-keyed while a session starts', () => {
    it('closes the new session with the key that opened it and keeps no record of it', async () => {
        provider.onCreate = () => {
            connections.current = { ...connections.resolved, apiKey: 'new-key' }
        }

        const response = await open('convA')

        expect(response.outcome).toBe(GetOrCreateBrowserSessionOutcome.FAILED)
        expect(provider.closed).toEqual([{ apiKey: 'old-key', providerSessionId: 'ps1' }])
        expect(await service.getStatus({ conversationId: 'convA', consumeHandedBack: false })).toEqual({ state: BrowserSessionState.NONE })
        expect(await platformSessionCount()).toBe(0)
    })

    it('closes the new session when the connection was deleted', async () => {
        provider.onCreate = () => {
            connections.current = null
        }

        expect((await open('convA')).outcome).toBe(GetOrCreateBrowserSessionOutcome.FAILED)
        expect(provider.closed).toEqual([{ apiKey: 'old-key', providerSessionId: 'ps1' }])
        expect(await platformSessionCount()).toBe(0)
    })
})

describe('the status the agent reads after a person took over and handed back', () => {
    it('reports the restart instead of a hand-back, because the taken-over browser is recycled', async () => {
        expect((await open('convH')).outcome).toBe(GetOrCreateBrowserSessionOutcome.READY)
        await service.mintViewer({ conversationId: 'convH', mode: BrowserViewerMode.INTERACTIVE, onTakeOver: async () => undefined })
        await service.mintViewer({ conversationId: 'convH', mode: BrowserViewerMode.READ_ONLY, onTakeOver: async () => undefined })

        const status = await service.getStatus({ conversationId: 'convH', consumeHandedBack: true })

        expect(status).toMatchObject({ state: BrowserSessionState.ENDED, reason: BrowserSessionEndReason.RESTARTED_AFTER_TAKE_OVER })
        expect(provider.closed).toEqual([{ apiKey: 'old-key', providerSessionId: 'ps1' }])
    })

    it('still reports a plain hand-back for a browser nobody took over', async () => {
        expect((await open('convH')).outcome).toBe(GetOrCreateBrowserSessionOutcome.READY)

        expect(await service.getStatus({ conversationId: 'convH', consumeHandedBack: true })).toMatchObject({ state: BrowserSessionState.RUNNING, controller: BrowserController.AGENT, handedBack: false })
    })
})

function open(conversationId: string) {
    return service.getOrCreate({ conversationId, platformId: 'plat', userId: 'user', reopenApproved: false, allowedDomains: null })
}

async function fillPlatform({ sessions }: { sessions: number }): Promise<void> {
    await mem.store.merge(PLATFORM_INDEX, Object.fromEntries(Array.from({ length: sessions }, (_, index) => [`conversation:existing${index}`, { connectionId: 'conn', platformId: 'plat', userId: 'user' }])))
}

function holdProviderStarts(): () => void {
    let release: () => void = () => undefined
    provider.gate = new Promise<void>((resolve) => {
        release = resolve
    })
    return () => release()
}

async function platformSessionCount(): Promise<number> {
    return Object.keys(await mem.store.hgetJson<Record<string, unknown>>(PLATFORM_INDEX) ?? {}).length
}
