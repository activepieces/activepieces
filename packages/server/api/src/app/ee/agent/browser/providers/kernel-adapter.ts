import { isNil, tryCatch } from '@activepieces/core-utils'
import { safeHttp } from '@activepieces/server-utils'
import { BrowserProvider, browserSessionUtils, BrowserViewerMode } from '@activepieces/shared'
import { AxiosInstance } from 'axios'
import { BrowserProviderAdapter, BrowserProviderError, browserProviderErrors } from './browser-provider'

export const kernelAdapter: BrowserProviderAdapter = {
    provider: BrowserProvider.KERNEL,
    capabilities: {
        readOnlyPreview: true,
        revocablePreview: false,
        nativeIdleTimeout: true,
        nativeMaxDuration: false,
        profiles: true,
        stealth: false,
        cdpHostSuffixes: ['onkernel.com', 'kernel.sh'],
        dashboardNotes: [
            'Kernel live view links cannot be revoked. Each link expires after 10 minutes, so a link handed out for Take over stays valid for up to 10 minutes after you hand the browser back.',
        ],
        rates: {
            browserHourUsd: 0.48,
            perSessionUsd: 0,
            proxyPerGbUsd: 0,
        },
    },

    async validateKey({ apiKey }) {
        await request({ apiKey, method: 'GET', path: '/browsers', params: { limit: 1 } })
    },

    async createSession({ apiKey, config }) {
        const body = {
            headless: false,
            timeout_seconds: Math.min(config.idleTimeoutMinutes * 60, KERNEL_MAX_TIMEOUT_SECONDS),
        }
        const data = await request<KernelBrowser>({ apiKey, method: 'POST', path: '/browsers', body })
        if (isNil(data?.session_id) || isNil(data.cdp_ws_url)) {
            throw new BrowserProviderError({ kind: 'invalid_response', status: null })
        }
        return { providerSessionId: data.session_id, cdpUrl: data.cdp_ws_url }
    },

    async mintPreview({ apiKey, providerSessionId, mode }) {
        const scope = mode === BrowserViewerMode.READ_ONLY ? 'read' : 'control'
        const data = await request<KernelLiveView>({
            apiKey,
            method: 'POST',
            path: `/browsers/${encodeURIComponent(providerSessionId)}/live_view`,
            body: { scope, ttl_seconds: LIVE_VIEW_TTL_SECONDS },
        })
        if (isNil(data?.url) || !isProviderPreviewUrl({ url: data.url }) || data.scope !== scope) {
            throw new BrowserProviderError({ kind: 'invalid_response', status: null })
        }
        return { url: data.url, tokenId: null, expiresAt: data.expires_at ?? null }
    },

    revokePreview: async () => undefined,

    async getStatus({ apiKey, providerSessionId }) {
        const { data, error } = await tryCatch(() => request<KernelBrowser>({
            apiKey,
            method: 'GET',
            path: `/browsers/${encodeURIComponent(providerSessionId)}`,
        }))
        if (!isNil(error)) {
            if (error instanceof BrowserProviderError && error.kind === 'not_found') {
                return 'ended'
            }
            throw error
        }
        if (isNil(data?.session_id)) {
            return 'unknown'
        }
        return isNil(data.deleted_at) ? 'running' : 'ended'
    },

    async closeSession({ apiKey, providerSessionId }) {
        const { error } = await tryCatch(() => request({
            apiKey,
            method: 'DELETE',
            path: `/browsers/${encodeURIComponent(providerSessionId)}`,
        }))
        if (!isNil(error) && !(error instanceof BrowserProviderError && error.kind === 'not_found')) {
            throw error
        }
    },
}

const KERNEL_API_URL = 'https://api.onkernel.com'
const KERNEL_TIMEOUT_MS = 30_000
const KERNEL_MAX_TIMEOUT_SECONDS = 259_200
const LIVE_VIEW_TTL_SECONDS = 600

let client: AxiosInstance | null = null

function isProviderPreviewUrl({ url }: { url: string }): boolean {
    return url.startsWith('https://') && browserSessionUtils.isHostAllowed({ url, allowedDomains: kernelAdapter.capabilities.cdpHostSuffixes })
}

function getClient(): AxiosInstance {
    if (isNil(client)) {
        client = safeHttp.createAxios({ baseURL: KERNEL_API_URL, timeout: KERNEL_TIMEOUT_MS })
    }
    return client
}

async function request<T>({ apiKey, method, path, body, params }: { apiKey: string, method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown, params?: Record<string, string | number> }): Promise<T> {
    const { data, error } = await tryCatch(() => getClient().request<T>({
        method,
        url: path,
        data: body,
        params,
        headers: { Authorization: `Bearer ${apiKey}` },
    }))
    if (isNil(data)) {
        throw browserProviderErrors.fromHttp(error)
    }
    return data.data
}

type KernelBrowser = {
    session_id?: string
    cdp_ws_url?: string
    created_at?: string
    deleted_at?: string
}

type KernelLiveView = {
    url?: string
    scope?: string
    expires_at?: string
}
