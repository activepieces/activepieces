import { isNil } from '@activepieces/core-utils'

export const hostUtils = {
    parseAuthority({ authority, defaultPort }: ParseAuthorityParams): HostAndPort | null {
        const match = AUTHORITY_PATTERN.exec(authority)
        if (isNil(match)) {
            return null
        }
        const port = isNil(match[3]) ? defaultPort : Number(match[3])
        if (port < 1 || port > 65535) {
            return null
        }
        return { host: hostUtils.normalize(match[1] ?? match[2]), port }
    },
    normalize(host: string): string {
        return host.toLowerCase().replace(/\.$/, '')
    },
    matchesAny({ host, patterns }: { host: string, patterns: string[] }): boolean {
        return patterns.some((pattern) => (pattern.startsWith('*.') ? host.endsWith(pattern.slice(1)) : host === hostUtils.normalize(pattern)))
    },
}

const AUTHORITY_PATTERN = /^(?:\[([0-9a-f:.]+)\]|([^\s:/?#@[\]]+))(?::(\d{1,5}))?$/i

export type HostAndPort = {
    host: string
    port: number
}

type ParseAuthorityParams = {
    authority: string
    defaultPort: number
}
