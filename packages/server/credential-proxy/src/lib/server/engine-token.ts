import { isNil } from '@activepieces/core-utils'

export const engineTokenHeader = {
    read(proxyAuthorization: string | undefined): string | null {
        const match = SCHEME_PATTERN.exec(proxyAuthorization ?? '')
        if (isNil(match)) {
            return null
        }
        const [, scheme, credentials] = match
        const token = scheme.toLowerCase() === 'bearer' ? credentials : passwordOf(credentials)
        return token.length === 0 ? null : token
    },
}

function passwordOf(encoded: string): string {
    const decoded = Buffer.from(encoded, 'base64').toString('utf8')
    return decoded.slice(decoded.indexOf(':') + 1)
}

const SCHEME_PATTERN = /^(bearer|basic)\s+(\S+)\s*$/i
