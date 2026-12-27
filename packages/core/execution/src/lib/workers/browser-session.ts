import { parse as parseDomain } from 'tldts'
import { z } from 'zod'

function isCdpUrlAllowed({ cdpUrl, hostSuffixes }: { cdpUrl: string, hostSuffixes: readonly string[] }): boolean {
    const parsed = parseUrl(cdpUrl)
    if (parsed === null || parsed.protocol !== 'wss:') {
        return false
    }
    return hostMatches({ host: parsed.hostname, domains: hostSuffixes })
}

function isHostAllowed({ url, allowedDomains }: { url: string, allowedDomains: readonly string[] }): boolean {
    const parsed = parseUrl(url)
    if (parsed === null) {
        return false
    }
    if (parsed.protocol === 'about:') {
        return true
    }
    return hostMatches({ host: parsed.hostname, domains: allowedDomains })
}

function normalizeAllowedSites({ sites }: { sites: readonly string[] }): string[] {
    const hosts = sites.flatMap((site) => {
        const trimmed = site.trim().toLowerCase()
        if (trimmed.length === 0) {
            return []
        }
        const parsed = parseUrl(trimmed.includes('://') ? trimmed : `https://${trimmed}`)
        const host = parsed?.hostname.replace(/^\*\./, '').replace(/\.$/, '')
        return host === undefined || !isSiteHost(host) ? [] : [host]
    })
    return [...new Set(hosts)]
}

function isSiteHost(host: string): boolean {
    if (host.length === 0 || !host.includes('.') || host.startsWith('[') || host === 'localhost' || host.endsWith('.localhost')) {
        return false
    }
    const parsed = parseDomain(host, { allowPrivateDomains: true })
    return !parsed.isIp && parsed.domain !== null && parsed.publicSuffix !== host
}

export const browserSessionUtils = {
    isCdpUrlAllowed,
    isHostAllowed,
    normalizeAllowedSites,
    isSiteHost,
}

export enum BrowserProvider {
    ANCHOR = 'anchor',
    KERNEL = 'kernel',
}

export enum BrowserController {
    AGENT = 'agent',
    USER = 'user',
}

export enum BrowserSessionState {
    NONE = 'none',
    RUNNING = 'running',
    ENDED = 'ended',
}

export enum BrowserSessionEndReason {
    CLOSED_BY_USER = 'closed_by_user',
    CLOSED_BY_AGENT = 'closed_by_agent',
    CLOSED_BY_PLATFORM = 'closed_by_platform',
    IDLE_TIMEOUT = 'idle_timeout',
    MAX_DURATION = 'max_duration',
    CRASHED = 'crashed',
    RESTARTED_AFTER_TAKE_OVER = 'restarted_after_take_over',
    UNKNOWN = 'unknown',
}

export enum GetOrCreateBrowserSessionOutcome {
    READY = 'ready',
    NO_CONNECTION = 'no_connection',
    REOPEN_NEEDS_APPROVAL = 'reopen_needs_approval',
    USER_IN_CONTROL = 'user_in_control',
    FAILED = 'failed',
}

export enum AgentBrowserApproval {
    BEFORE_SUBMIT = 'BEFORE_SUBMIT',
    EVERY_ACTION = 'EVERY_ACTION',
    NEVER = 'NEVER',
}

export const AgentBrowserPolicy = z.object({
    approval: z.enum(AgentBrowserApproval),
    handOff: z.object({
        allowed: z.boolean(),
        waitMinutes: z.number().int().positive(),
    }),
    startUrl: z.string().nullable(),
    idleTimeoutMinutes: z.number().int().positive().nullable(),
    maxDurationMinutes: z.number().int().positive().nullable(),
})
export type AgentBrowserPolicy = z.infer<typeof AgentBrowserPolicy>

export const BrowserSessionStatus = z.discriminatedUnion('state', [
    z.object({
        state: z.literal(BrowserSessionState.NONE),
    }),
    z.object({
        state: z.literal(BrowserSessionState.RUNNING),
        provider: z.enum(BrowserProvider),
        controller: z.enum(BrowserController),
        handedBack: z.boolean(),
        readOnlyPreview: z.boolean(),
        idleDeadline: z.string().nullable(),
        maxDeadline: z.string(),
    }),
    z.object({
        state: z.literal(BrowserSessionState.ENDED),
        reason: z.enum(BrowserSessionEndReason),
        endedAt: z.string(),
    }),
])
export type BrowserSessionStatus = z.infer<typeof BrowserSessionStatus>

export type GetOrCreateBrowserSessionRequest = {
    conversationId: string
    platformId: string
    userId: string
    runId?: string
    reopenApproved?: boolean
    allowedDomains?: string[]
    idleTimeoutMinutes?: number
    maxDurationMinutes?: number
}

export type GetOrCreateBrowserSessionResponse =
    | {
        outcome: GetOrCreateBrowserSessionOutcome.READY
        cdpUrl: string
        cdpHostSuffixes: string[]
        allowedDomains: string[] | null
        created: boolean
    }
    | { outcome: GetOrCreateBrowserSessionOutcome.NO_CONNECTION }
    | { outcome: GetOrCreateBrowserSessionOutcome.REOPEN_NEEDS_APPROVAL }
    | { outcome: GetOrCreateBrowserSessionOutcome.USER_IN_CONTROL }
    | { outcome: GetOrCreateBrowserSessionOutcome.FAILED, message: string }

export type GetBrowserSessionStatusRequest = {
    conversationId: string
    platformId: string
    userId: string
    consumeHandedBack?: boolean
}

export type TouchBrowserSessionRequest = {
    conversationId: string
    platformId: string
    userId: string
}

export type CloseBrowserSessionRequest = {
    conversationId: string
    platformId: string
    userId: string
}

function hostMatches({ host, domains }: { host: string, domains: readonly string[] }): boolean {
    const normalized = host.toLowerCase()
    return domains.some((domain) => {
        const suffix = domain.toLowerCase()
        return normalized === suffix || normalized.endsWith(`.${suffix}`)
    })
}

function parseUrl(value: string): URL | null {
    try {
        return new URL(value)
    }
    catch {
        return null
    }
}
