import { isNil } from '@activepieces/core-utils'
import { BrowserProvider, BrowserViewerMode } from '@activepieces/shared'
import { AxiosError } from 'axios'

export class BrowserProviderError extends Error {
    public readonly kind: BrowserProviderErrorKind
    public readonly status: number | null

    constructor({ kind, status }: { kind: BrowserProviderErrorKind, status: number | null }) {
        super(`Browser provider request failed (${kind}${isNil(status) ? '' : `, status ${status}`})`)
        this.name = 'BrowserProviderError'
        this.kind = kind
        this.status = status
    }
}

function fromHttp(error: unknown): BrowserProviderError {
    if (error instanceof BrowserProviderError) {
        return error
    }
    const status = error instanceof AxiosError ? error.response?.status ?? null : null
    return new BrowserProviderError({ kind: kindForStatus(status), status })
}

export const browserProviderErrors = {
    fromHttp,
}

function kindForStatus(status: number | null): BrowserProviderErrorKind {
    if (status === 401 || status === 403) {
        return 'invalid_key'
    }
    if (status === 404) {
        return 'not_found'
    }
    if (status === 429) {
        return 'rate_limited'
    }
    return 'unavailable'
}

export type BrowserProviderErrorKind = 'invalid_key' | 'not_found' | 'rate_limited' | 'unavailable' | 'invalid_response'

export type BrowserProviderCapabilities = {
    readOnlyPreview: boolean
    revocablePreview: boolean
    nativeIdleTimeout: boolean
    nativeMaxDuration: boolean
    profiles: boolean
    stealth: boolean
    cdpHostSuffixes: readonly string[]
    dashboardNotes: readonly string[]
    rates: BrowserProviderRates
}

export type BrowserProviderRates = {
    browserHourUsd: number
    perSessionUsd: number
    proxyPerGbUsd: number
}

export type ProviderSessionConfig = {
    idleTimeoutMinutes: number
    maxDurationMinutes: number
    stealth: boolean
}

export type ProviderSession = {
    providerSessionId: string
    cdpUrl: string
}

export type ProviderPreview = {
    url: string
    tokenId: string | null
    expiresAt: string | null
}

export type ProviderSessionStatus = 'running' | 'ended' | 'unknown'

export type BrowserProviderAdapter = {
    provider: BrowserProvider
    capabilities: BrowserProviderCapabilities
    validateKey(params: { apiKey: string }): Promise<void>
    createSession(params: { apiKey: string, config: ProviderSessionConfig }): Promise<ProviderSession>
    mintPreview(params: { apiKey: string, providerSessionId: string, mode: BrowserViewerMode }): Promise<ProviderPreview>
    revokePreview(params: { apiKey: string, providerSessionId: string, tokenId: string }): Promise<void>
    getStatus(params: { apiKey: string, providerSessionId: string }): Promise<ProviderSessionStatus>
    closeSession(params: { apiKey: string, providerSessionId: string }): Promise<void>
}
