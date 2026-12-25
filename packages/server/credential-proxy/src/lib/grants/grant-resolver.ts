import { createHash } from 'node:crypto'
import { ResolveCredentialGrantRequest, ResolveCredentialGrantResponse } from '@activepieces/core-execution'
import { isNil, tryCatch } from '@activepieces/core-utils'
import { ApLogger } from '@activepieces/server-utils'
import { boundedCache } from '../utils/bounded-cache'

export const grantResolver = {
    create({ apiUrl, secret, log }: CreateParams): GrantResolver {
        const settled = boundedCache<GrantResolution>({ maxEntries: MAX_CACHED_GRANTS })
        const pending = new Map<string, Promise<GrantResolution>>()
        return {
            async resolve(request) {
                const key = cacheKey(request)
                const known = settled.get(key) ?? pending.get(key)
                if (!isNil(known)) {
                    return known
                }
                const resolution = requestGrant({ apiUrl, secret, request, log }).then((result) => {
                    const ttlMs = cacheTtlMs(result)
                    if (ttlMs > 0) {
                        settled.set({ key, value: result, ttlMs })
                    }
                    return result
                }).finally(() => pending.delete(key))
                pending.set(key, resolution)
                return resolution
            },
        }
    },
}

async function requestGrant({ apiUrl, secret, request, log }: RequestGrantParams): Promise<GrantResolution> {
    const { data, error } = await tryCatch(async () => {
        const response = await fetch(`${apiUrl}/v1/credential-proxy/grants/resolve`, {
            method: 'POST',
            headers: { 'authorization': `Bearer apcp_${secret}`, 'content-type': 'application/json' },
            body: JSON.stringify(request),
            redirect: 'error',
            signal: AbortSignal.timeout(RESOLVE_TIMEOUT_MS),
        })
        return { status: response.status, body: response.ok ? ResolveCredentialGrantResponse.parse(await response.json()) : null }
    })
    if (error) {
        log.error({ error: new Error(`${error.name} while resolving a credential grant`) }, 'Credential grant resolution failed')
        return { status: 'unavailable' }
    }
    if (!isNil(data.body)) {
        return { status: 'resolved', grant: data.body }
    }
    if (data.status === NOT_FOUND) {
        return { status: 'rejected' }
    }
    log.error({ grantResolution: { responseStatus: data.status } }, 'The app refused to resolve a credential grant, check that AP_CREDENTIAL_PROXY_SECRET matches on both sides')
    return { status: 'unavailable' }
}

function cacheTtlMs(resolution: GrantResolution): number {
    switch (resolution.status) {
        case 'resolved':
            return Math.min(GRANT_CACHE_MS, resolution.grant.expiresAt - Date.now())
        case 'rejected':
            return REJECTION_CACHE_MS
        case 'unavailable':
            return 0
    }
}

function cacheKey({ grantId, engineToken }: ResolveCredentialGrantRequest): string {
    return `${grantId}:${createHash('sha256').update(engineToken).digest('hex')}`
}

const NOT_FOUND = 404
const RESOLVE_TIMEOUT_MS = 10_000
const GRANT_CACHE_MS = 60_000
const REJECTION_CACHE_MS = 5_000
const MAX_CACHED_GRANTS = 5_000

export type GrantResolver = {
    resolve(request: ResolveCredentialGrantRequest): Promise<GrantResolution>
}

export type GrantResolution =
    | { status: 'resolved', grant: ResolveCredentialGrantResponse }
    | { status: 'rejected' }
    | { status: 'unavailable' }

type CreateParams = {
    apiUrl: string
    secret: string
    log: ApLogger
}

type RequestGrantParams = CreateParams & {
    request: ResolveCredentialGrantRequest
}
