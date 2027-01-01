import { AiUsageEnvironment, AiUsageOrigin } from '@activepieces/core-utils'
import { BrowserConnectionScope, BrowserController, BrowserProvider, BrowserSessionEndReason, BrowserSessionState, GetOrCreateBrowserSessionOutcome } from '@activepieces/shared'
import dayjs from 'dayjs'
import { describe, expect, it } from 'vitest'
import { ResolvedBrowserConnection } from '../../../../src/app/ee/agent/browser/browser-connection-service'
import { browserSessionPolicy, USER_CONTROL_IDLE_MINUTES } from '../../../../src/app/ee/agent/browser/browser-session-policy'
import { BrowserSessionRecord } from '../../../../src/app/ee/agent/browser/browser-session-store'

const NOW = dayjs('2026-12-03T12:00:00Z')
const ANCHOR_RATES = { browserHourUsd: 0.05, perSessionUsd: 0.01, proxyPerGbUsd: 8 }

describe('the session limits of a saved agent', () => {
    const connection = { idleTimeoutMinutes: 10, maxDurationMinutes: 60 }

    it('takes the lower of the agent and the browser key for each limit', () => {
        expect(browserSessionPolicy.sessionLimits({ connection, requested: { idleTimeoutMinutes: 3, maxDurationMinutes: 120 } })).toEqual({ idleTimeoutMinutes: 3, maxDurationMinutes: 60 })
        expect(browserSessionPolicy.sessionLimits({ connection, requested: { idleTimeoutMinutes: 30, maxDurationMinutes: 20 } })).toEqual({ idleTimeoutMinutes: 10, maxDurationMinutes: 20 })
    })

    it('uses the browser key\'s limit where the agent sets none', () => {
        expect(browserSessionPolicy.sessionLimits({ connection, requested: {} })).toEqual(connection)
        expect(browserSessionPolicy.sessionLimits({ connection, requested: { maxDurationMinutes: 30 } })).toEqual({ idleTimeoutMinutes: 10, maxDurationMinutes: 30 })
    })

    it('keeps the idle timeout within the max duration', () => {
        expect(browserSessionPolicy.sessionLimits({ connection, requested: { maxDurationMinutes: 5 } })).toEqual({ idleTimeoutMinutes: 5, maxDurationMinutes: 5 })
    })

    it('ignores a limit that is not a positive whole number', () => {
        expect(browserSessionPolicy.sessionLimits({ connection, requested: { idleTimeoutMinutes: 0, maxDurationMinutes: -5 } })).toEqual(connection)
        expect(browserSessionPolicy.sessionLimits({ connection, requested: { idleTimeoutMinutes: 2.5 } })).toEqual(connection)
    })
})

describe('a new browser session record', () => {
    it('starts with the agent in control and both deadlines from the connection', () => {
        const record = newRecord({ allowedSites: null })
        expect(record).toMatchObject({
            controller: BrowserController.AGENT,
            handedBack: false,
            idleDeadline: '2026-12-03T12:05:00.000Z',
            maxDeadline: '2026-12-03T12:20:00.000Z',
            connectionScope: BrowserConnectionScope.PLATFORM,
            previewTokenId: null,
            previewMode: null,
        })
    })

    it('keeps only real host names from the allowed sites, and none when nothing usable is left', () => {
        expect(newRecord({ allowedSites: ['https://Portal.Example.com/login', '*.partner.io', 'portal.example.com'] }).allowedDomains).toEqual(['portal.example.com', 'partner.io'])
        expect(newRecord({ allowedSites: [' ', 'not a host'] }).allowedDomains).toBeNull()
        expect(newRecord({ allowedSites: [] }).allowedDomains).toBeNull()
    })
})

describe('deadlines', () => {
    it('ends at max duration before idle, whoever is in control', () => {
        const record = { ...baseRecord(), maxDeadline: NOW.subtract(1, 'second').toISOString(), idleDeadline: NOW.subtract(1, 'second').toISOString() }
        expect(browserSessionPolicy.expiredReason({ record, now: NOW })).toBe(BrowserSessionEndReason.MAX_DURATION)
    })

    it('ends on idle only once the idle deadline has passed', () => {
        const record = { ...baseRecord(), idleDeadline: NOW.toISOString() }
        expect(browserSessionPolicy.expiredReason({ record, now: NOW })).toBeNull()
        expect(browserSessionPolicy.expiredReason({ record, now: NOW.add(1, 'second') })).toBe(BrowserSessionEndReason.IDLE_TIMEOUT)
    })

    it('touching pushes the idle deadline out by the idle timeout', () => {
        const record = browserSessionPolicy.touched({ record: baseRecord(), now: NOW.add(3, 'minute') })
        expect(record.idleDeadline).toBe('2026-12-03T12:08:00.000Z')
        expect(record.lastAgentToolCallAt).toBe('2026-12-03T12:03:00.000Z')
    })
})

describe('who controls the browser', () => {
    it('gives the user a long idle window on take over instead of none', () => {
        const record = browserSessionPolicy.withController({ record: baseRecord(), controller: BrowserController.USER, now: NOW })
        expect(record.controller).toBe(BrowserController.USER)
        expect(record.idleDeadline).toBe(NOW.add(USER_CONTROL_IDLE_MINUTES, 'minute').toISOString())
        expect(record.handedBack).toBe(false)
    })

    it('flags the hand back for the agent and restarts the agent idle window', () => {
        const held = browserSessionPolicy.withController({ record: baseRecord(), controller: BrowserController.USER, now: NOW })
        const back = browserSessionPolicy.withController({ record: held, controller: BrowserController.AGENT, now: NOW.add(10, 'minute') })
        expect(back).toMatchObject({ controller: BrowserController.AGENT, handedBack: true, idleDeadline: '2026-12-03T12:15:00.000Z' })
    })

    it('changes nothing when control does not change', () => {
        const record = baseRecord()
        expect(browserSessionPolicy.withController({ record, controller: BrowserController.AGENT, now: NOW.add(1, 'hour') })).toBe(record)
    })

    it('extends user control only while the user holds the browser', () => {
        expect(browserSessionPolicy.withUserControlExtended({ record: baseRecord(), now: NOW.add(1, 'hour') }).idleDeadline).toBe(baseRecord().idleDeadline)
    })
})

describe('what a session costs', () => {
    it('bills whole minutes with a one-minute minimum plus the per-session fee', () => {
        expect(browserSessionPolicy.sessionCostUsd({ rates: ANCHOR_RATES, startedAt: NOW, endedAt: NOW.add(5, 'second') })).toBeCloseTo(0.01 + 0.05 / 60, 6)
        expect(browserSessionPolicy.sessionCostUsd({ rates: ANCHOR_RATES, startedAt: NOW, endedAt: NOW.add(61, 'second') })).toBeCloseTo(0.01 + 2 * 0.05 / 60, 6)
    })

    it('stops billing at the deadline that ended the session, even when noticed later', () => {
        const record = { ...baseRecord(), idleDeadline: NOW.add(5, 'minute').toISOString() }
        expect(browserSessionPolicy.billedEnd({ record, endedAt: NOW.add(2, 'hour') }).toISOString()).toBe('2026-12-03T12:05:00.000Z')
        expect(browserSessionPolicy.billedEnd({ record, endedAt: NOW.add(1, 'minute') }).toISOString()).toBe('2026-12-03T12:01:00.000Z')
    })

    it('reports usage only, with the observed cost, under the run that used the browser', () => {
        const charge = browserSessionPolicy.usageCharge({ record: baseRecord(), rates: ANCHOR_RATES, endedAt: NOW.add(30, 'second') })
        expect(charge).toMatchObject({
            provider: BrowserProvider.ANCHOR,
            modelId: 'browser-session',
            idempotencyKey: 'browserSession:sess-1',
            usage: { type: 'usage-only' },
            billing: { platformId: 'platform-1', projectId: 'project-1', conversationId: 'conv-1', context: { origin: AiUsageOrigin.FLOW_AGENT_STEP, environment: AiUsageEnvironment.TESTING, flowRunId: 'run-1' } },
        })
        expect(charge.observedCostUsd).toBeCloseTo(0.01 + 0.05 / 60, 6)
    })
})

describe('what the worker and the web app see', () => {
    it('never puts the CDP URL in the status the web app polls', () => {
        const status = browserSessionPolicy.runningStatus({ record: baseRecord(), readOnlyPreview: true })
        expect(status.state).toBe(BrowserSessionState.RUNNING)
        expect(JSON.stringify(status)).not.toContain('wss://')
    })

    it('hands the worker the CDP URL with the provider hosts it must match', () => {
        const response = browserSessionPolicy.readyResponse({ record: baseRecord(), cdpHostSuffixes: ['anchorbrowser.io'], created: true })
        expect(response).toEqual({ outcome: GetOrCreateBrowserSessionOutcome.READY, cdpUrl: 'wss://connect.anchorbrowser.io?token=t', cdpHostSuffixes: ['anchorbrowser.io'], allowedDomains: null, created: true })
    })
})

function newRecord({ allowedSites }: { allowedSites: string[] | null }): BrowserSessionRecord {
    return browserSessionPolicy.newRecord({
        owner: { type: 'conversation', id: 'conv-1' },
        conversation: { platformId: 'platform-1', projectId: 'project-1', userId: 'user-1' },
        resolved: platformConnection(),
        providerSession: { providerSessionId: 'sess-1', cdpUrl: 'wss://connect.anchorbrowser.io?token=t' },
        allowedSites,
        usage: { origin: AiUsageOrigin.FLOW_AGENT_STEP, environment: AiUsageEnvironment.TESTING, flowRunId: 'run-1' },
        now: NOW,
    })
}

function baseRecord(): BrowserSessionRecord {
    return newRecord({ allowedSites: null })
}

function platformConnection(): ResolvedBrowserConnection {
    return {
        apiKey: 'platform-key',
        connection: {
            id: 'conn-1',
            created: NOW.toISOString(),
            updated: NOW.toISOString(),
            platformId: 'platform-1',
            userId: null,
            scope: BrowserConnectionScope.PLATFORM,
            provider: BrowserProvider.ANCHOR,
            idleTimeoutMinutes: 5,
            maxDurationMinutes: 20,
            stealthOnPublicSites: false,
        },
    }
}
