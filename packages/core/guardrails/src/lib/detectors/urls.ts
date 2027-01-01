import { ShieldSpan } from '../shield-types'
import { spanUtils } from './span-utils'

function detect({ text, allowedDomains, allowedSchemes, blockUserinfo, allowSubdomains }: UrlPolicy & { text: string }): ShieldSpan[] {
    return find({ text })
        .filter((found) => violates({ raw: found.raw, allowedDomains, allowedSchemes, blockUserinfo, allowSubdomains }))
        .map((found) => ({ start: found.start, end: found.end, label: 'URL' }))
}

function find({ text }: { text: string }): FoundUrl[] {
    const withScheme = spanUtils.matches({ text, pattern: /\b[a-z][a-z0-9+.-]{1,15}:\/\/[^\s<>"'`)\]]+|\bmailto:[^\s<>"'`)\]]+/gi })
    const bare = spanUtils.matches({ text, pattern: /(?<![\w@./:-])www\.[a-z0-9-]+(?:\.[a-z0-9-]+)+[^\s<>"'`)\]]*/gi })
    return [...withScheme, ...bare].map((range) => ({ ...range, raw: text.slice(range.start, range.end).replace(/[.,;:!?]+$/, '') }))
        .map((found) => ({ ...found, end: found.start + found.raw.length }))
}

function violates({ raw, allowedDomains, allowedSchemes, blockUserinfo, allowSubdomains }: UrlPolicy & { raw: string }): boolean {
    const parsed = parse(raw)
    if (parsed === null) {
        return true
    }
    if (!allowedSchemes.map((scheme) => scheme.toLowerCase().replace(/:$/, '')).includes(parsed.scheme)) {
        return true
    }
    if (blockUserinfo && parsed.hasUserinfo) {
        return true
    }
    return !hostAllowed({ host: parsed.host, allowedDomains, allowSubdomains })
}

function hostAllowed({ host, allowedDomains, allowSubdomains }: { host: string, allowedDomains: string[], allowSubdomains: boolean }): boolean {
    const normalized = host.toLowerCase().replace(/\.$/, '')
    return allowedDomains.map(normalizeDomain).some((domain) => normalized === domain || (allowSubdomains && normalized.endsWith(`.${domain}`)))
}

function parse(raw: string): ParsedUrl | null {
    if (raw.toLowerCase().startsWith('mailto:')) {
        const address = raw.slice('mailto:'.length).split('?')[0]
        const host = address.split('@')[1]
        return host === undefined ? null : { scheme: 'mailto', host, hasUserinfo: false }
    }
    const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`
    try {
        const url = new URL(withScheme)
        return { scheme: url.protocol.replace(/:$/, '').toLowerCase(), host: url.hostname, hasUserinfo: url.username.length > 0 || url.password.length > 0 }
    }
    catch {
        return null
    }
}

function hostOf(raw: string): string | null {
    return parse(raw)?.host.toLowerCase() ?? null
}

function normalizeDomain(domain: string): string {
    return domain.trim().toLowerCase().replace(/^\*\./, '').replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/\.$/, '')
}

export const urlDetector = { detect, find, hostAllowed, hostOf }

type UrlPolicy = {
    allowedDomains: string[]
    allowedSchemes: string[]
    blockUserinfo: boolean
    allowSubdomains: boolean
}
type FoundUrl = { start: number, end: number, raw: string }
type ParsedUrl = { scheme: string, host: string, hasUserinfo: boolean }
