import { credentialPlaceholder, CredentialPlaceholderRef } from '@activepieces/core-execution'
import { isNil } from '@activepieces/core-utils'

export const credentialSubstitution = {
    findPlaceholders({ target, headers }: OutboundHead): CredentialPlaceholderRef[] {
        return [target, ...headers.map((header) => decodeBasic(header) ?? header.value)].flatMap((text) => credentialPlaceholder.parse(text))
    },
    apply({ head, secrets }: ApplyParams): OutboundHead {
        return {
            target: substituteTarget({ target: head.target, secrets }),
            headers: head.headers.map((header) => ({ name: header.name, value: substituteHeader({ header, secrets }) })),
        }
    },
}

function substituteTarget({ target, secrets }: { target: string, secrets: Secrets }): string {
    const queryStart = target.indexOf('?')
    const path = queryStart === -1 ? target : target.slice(0, queryStart)
    const query = queryStart === -1 ? '' : target.slice(queryStart)
    return replaceAll({ text: path, secrets, encode: encodePathSegment }) + replaceAll({ text: query, secrets, encode: encodeURIComponent })
}

function substituteHeader({ header, secrets }: { header: OutboundHeader, secrets: Secrets }): string {
    const credentials = decodeBasic(header)
    if (isNil(credentials) || !credentialPlaceholder.containsAny(credentials)) {
        return replaceAll({ text: header.value, secrets, encode: (secret) => secret })
    }
    const substituted = replaceAll({ text: credentials, secrets, encode: (secret) => Buffer.from(secret, 'utf8').toString('latin1') })
    return `Basic ${Buffer.from(substituted, 'latin1').toString('base64')}`
}

function decodeBasic({ name, value }: OutboundHeader): string | null {
    const match = name.toLowerCase() === 'authorization' ? BASIC_PATTERN.exec(value) : null
    return isNil(match) ? null : Buffer.from(match[1], 'base64').toString('latin1')
}

function replaceAll({ text, secrets, encode }: ReplaceAllParams): string {
    return credentialPlaceholder.parse(text).reduce((result, { placeholder }) => {
        const secret = secrets.get(placeholder)
        return isNil(secret) ? result : result.replace(placeholder, () => encode(secret))
    }, text)
}

function encodePathSegment(secret: string): string {
    return encodeURIComponent(secret).replace(PATH_SAFE_ESCAPES, decodeURIComponent)
}

const BASIC_PATTERN = /^basic\s+([a-z0-9+/_=-]+)\s*$/i
const PATH_SAFE_ESCAPES = /%(?:3A|40|24|26|2B|2C|3B|3D)/g

export type OutboundHeader = {
    name: string
    value: string
}

export type OutboundHead = {
    target: string
    headers: OutboundHeader[]
}

export type Secrets = Map<string, string>

type ApplyParams = {
    head: OutboundHead
    secrets: Secrets
}

type ReplaceAllParams = {
    text: string
    secrets: Secrets
    encode: (secret: string) => string
}
