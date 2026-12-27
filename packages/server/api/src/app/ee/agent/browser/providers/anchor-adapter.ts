import { isNil, tryCatch } from '@activepieces/core-utils'
import { safeHttp } from '@activepieces/server-utils'
import { BrowserProvider, browserSessionUtils, BrowserViewerMode } from '@activepieces/shared'
import { AxiosInstance } from 'axios'
import { BrowserProviderAdapter, BrowserProviderError, browserProviderErrors, ProviderSessionStatus } from './browser-provider'

export const anchorAdapter: BrowserProviderAdapter = {
    provider: BrowserProvider.ANCHOR,
    capabilities: {
        readOnlyPreview: true,
        revocablePreview: true,
        nativeIdleTimeout: false,
        nativeMaxDuration: true,
        profiles: true,
        stealth: true,
        cdpHostSuffixes: ['anchorbrowser.io'],
        dashboardNotes: [],
        rates: {
            browserHourUsd: 0.05,
            perSessionUsd: 0.01,
            proxyPerGbUsd: 8,
        },
    },

    async validateKey({ apiKey }) {
        await request({ apiKey, method: 'GET', path: '/v1/sessions/all/status' })
    },

    async createSession({ apiKey, config }) {
        const body = {
            session: {
                recording: { active: false },
                scoped_access: { active: true },
                timeout: {
                    idle_timeout: config.maxDurationMinutes,
                    max_duration: config.maxDurationMinutes,
                },
                ...(config.stealth ? { proxy: { type: 'anchor_proxy', active: true } } : {}),
            },
            browser: {
                ...(config.stealth ? { extra_stealth: { active: true } } : {}),
            },
        }
        const data = await request<AnchorEnvelope<AnchorCreatedSession>>({ apiKey, method: 'POST', path: '/v1/sessions', body })
        const sessionId = data?.data?.id
        const cdpUrl = data?.data?.cdp_url
        if (isNil(sessionId) || isNil(cdpUrl)) {
            throw new BrowserProviderError({ kind: 'invalid_response', status: null })
        }
        return { providerSessionId: sessionId, cdpUrl }
    },

    async mintPreview({ apiKey, providerSessionId, mode }) {
        const scope = mode === BrowserViewerMode.READ_ONLY ? 'live_view_read_only' : 'live_view'
        const data = await request<AnchorEnvelope<{ tokens?: AnchorToken[] }>>({
            apiKey,
            method: 'POST',
            path: `/v1/sessions/${encodeURIComponent(providerSessionId)}/tokens`,
            body: { scopes: [scope] },
        })
        const token = data?.data?.tokens?.find((candidate) => candidate.scope === scope)
        if (isNil(token) || isNil(token.url) || !isProviderPreviewUrl({ url: token.url })) {
            throw new BrowserProviderError({ kind: 'invalid_response', status: null })
        }
        return {
            url: token.url,
            tokenId: token.id ?? null,
            expiresAt: token.expires_at ?? null,
        }
    },

    async revokePreview({ apiKey, providerSessionId, tokenId }) {
        await deleteIgnoringNotFound({
            apiKey,
            path: `/v1/sessions/${encodeURIComponent(providerSessionId)}/tokens/${encodeURIComponent(tokenId)}`,
        })
    },

    async getStatus({ apiKey, providerSessionId }) {
        const { data, error } = await tryCatch(() => request<AnchorEnvelope<{ status?: string }>>({
            apiKey,
            method: 'GET',
            path: `/v1/sessions/${encodeURIComponent(providerSessionId)}`,
        }))
        if (!isNil(error)) {
            if (error instanceof BrowserProviderError && error.kind === 'not_found') {
                return 'ended'
            }
            throw error
        }
        return mapStatus(data?.data?.status)
    },

    async closeSession({ apiKey, providerSessionId }) {
        await deleteIgnoringNotFound({
            apiKey,
            path: `/v1/sessions/${encodeURIComponent(providerSessionId)}`,
        })
    },
}

const ANCHOR_API_URL = 'https://api.anchorbrowser.io'
const ANCHOR_TIMEOUT_MS = 30_000
const RUNNING_STATUSES = new Set(['running', 'active', 'idle', 'ready', 'starting', 'created'])
const ENDED_STATUSES = new Set(['completed', 'ended', 'terminated', 'stopped', 'closed', 'expired', 'failed', 'timeout', 'timed_out'])

let client: AxiosInstance | null = null

function getClient(): AxiosInstance {
    if (isNil(client)) {
        client = safeHttp.createAxios({ baseURL: ANCHOR_API_URL, timeout: ANCHOR_TIMEOUT_MS })
    }
    return client
}

async function request<T>({ apiKey, method, path, body }: { apiKey: string, method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown }): Promise<T> {
    const { data, error } = await tryCatch(() => getClient().request<T>({
        method,
        url: path,
        data: body,
        headers: { 'anchor-api-key': apiKey },
    }))
    if (isNil(data)) {
        throw browserProviderErrors.fromHttp(error)
    }
    return data.data
}

async function deleteIgnoringNotFound({ apiKey, path }: { apiKey: string, path: string }): Promise<void> {
    const { error } = await tryCatch(() => request({ apiKey, method: 'DELETE', path }))
    if (!isNil(error) && !(error instanceof BrowserProviderError && error.kind === 'not_found')) {
        throw error
    }
}

function isProviderPreviewUrl({ url }: { url: string }): boolean {
    return url.startsWith('https://') && browserSessionUtils.isHostAllowed({ url, allowedDomains: anchorAdapter.capabilities.cdpHostSuffixes })
}

function mapStatus(status: string | undefined): ProviderSessionStatus {
    const normalized = status?.toLowerCase()
    if (isNil(normalized)) {
        return 'unknown'
    }
    if (RUNNING_STATUSES.has(normalized)) {
        return 'running'
    }
    if (ENDED_STATUSES.has(normalized)) {
        return 'ended'
    }
    return 'unknown'
}

type AnchorEnvelope<T> = {
    data?: T
}

type AnchorCreatedSession = {
    id?: string
    cdp_url?: string
}

type AnchorToken = {
    id?: string
    scope?: string
    url?: string
    expires_at?: string
}
