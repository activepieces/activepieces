import { CredentialPlaceholderRef, ResolveCredentialGrantResponse } from '@activepieces/core-execution'
import { isNil, unique } from '@activepieces/core-utils'
import { ApLogger } from '@activepieces/server-utils'
import { GrantResolver } from '../grants/grant-resolver'
import { HostAndPort, hostUtils } from '../network/host-utils'
import { boundedCache } from '../utils/bounded-cache'
import { credentialSubstitution, OutboundHead } from './credential-substitution'
import { ProxyRejection, proxyRejections } from './proxy-rejections'

export const credentialGate = {
    create({ grants, log }: CreateParams): CredentialGate {
        const warned = boundedCache<true>({ maxEntries: MAX_REMEMBERED_WARNINGS })
        const warnUnrestricted = ({ grant, host }: { grant: ResolveCredentialGrantResponse, host: string }): void => {
            const key = `${grant.grantId}:${host}`
            if (isNil(warned.get(key))) {
                warned.set({ key, value: true, ttlMs: WARNING_INTERVAL_MS })
                log.warn({ piece: { name: grant.pieceName }, upstream: { host } }, 'Credential sent to a host its connection does not restrict')
            }
        }
        return {
            async admit({ head, hostHeader, destination, engineToken }) {
                const placeholders = credentialSubstitution.findPlaceholders(head)
                if (placeholders.length === 0) {
                    return { admitted: true, head }
                }
                if (!namesDestination({ hostHeader, destination })) {
                    return { admitted: false, rejection: proxyRejections.hostMismatch }
                }
                if (isNil(engineToken)) {
                    return { admitted: false, rejection: proxyRejections.missingEngineToken }
                }
                const grantIds = unique(placeholders.map(({ grantId }) => grantId))
                const resolutions = await Promise.all(grantIds.map((grantId) => grants.resolve({ grantId, engineToken })))
                if (resolutions.some(({ status }) => status === 'unavailable')) {
                    return { admitted: false, rejection: proxyRejections.resolverUnavailable }
                }
                const resolved = resolutions.flatMap((resolution) => (resolution.status === 'resolved' ? [resolution.grant] : []))
                if (resolved.length < grantIds.length) {
                    return { admitted: false, rejection: proxyRejections.unknownCredential }
                }
                const denied = resolved.find((grant) => !grant.allowAnyHost && !hostUtils.matchesAny({ host: destination.host, patterns: grant.allowedHosts }))
                if (!isNil(denied)) {
                    log.warn({ piece: { name: denied.pieceName }, upstream: { host: destination.host } }, 'Blocked a credential from reaching a host its connection does not allow')
                    return { admitted: false, rejection: proxyRejections.hostNotAllowed }
                }
                const secrets = secretsOf({ placeholders, grants: resolved })
                if (placeholders.some(({ placeholder }) => !secrets.has(placeholder))) {
                    return { admitted: false, rejection: proxyRejections.unknownCredential }
                }
                resolved.filter((grant) => grant.allowAnyHost).forEach((grant) => warnUnrestricted({ grant, host: destination.host }))
                return { admitted: true, head: credentialSubstitution.apply({ head, secrets }) }
            },
        }
    },
}

function namesDestination({ hostHeader, destination }: { hostHeader: string | undefined, destination: HostAndPort }): boolean {
    const named = hostUtils.parseAuthority({ authority: hostHeader ?? '', defaultPort: destination.port })
    return named?.host === destination.host && named.port === destination.port
}

function secretsOf({ placeholders, grants }: { placeholders: CredentialPlaceholderRef[], grants: ResolveCredentialGrantResponse[] }): Map<string, string> {
    return new Map(placeholders.flatMap(({ placeholder, grantId, fieldIndex }) => {
        const field = grants.find((grant) => grant.grantId === grantId)?.fields.find(({ index }) => index === fieldIndex)
        return isNil(field) ? [] : [[placeholder, field.value]]
    }))
}

const MAX_REMEMBERED_WARNINGS = 5_000
const WARNING_INTERVAL_MS = 60 * 60 * 1000

export type CredentialGate = {
    admit(params: AdmitParams): Promise<Admission>
}

type Admission =
    | { admitted: true, head: OutboundHead }
    | { admitted: false, rejection: ProxyRejection }

type AdmitParams = {
    head: OutboundHead
    hostHeader: string | undefined
    destination: HostAndPort
    engineToken: string | null
}

type CreateParams = {
    grants: GrantResolver
    log: ApLogger
}
