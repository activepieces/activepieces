import { isNil } from '@activepieces/core-utils'
import { browserSessionUtils } from '@activepieces/shared'

function create({ knownTexts, allowedSites }: { knownTexts: readonly string[], allowedSites: readonly string[] | null }): UrlProvenance {
    const texts = knownTexts.filter((text) => text.length > 0)
    const textHosts = new Set(texts.flatMap(hostsIn))
    const state: { found: string[] } = { found: [] }
    return {
        allowedSites: isNil(allowedSites) || allowedSites.length === 0 ? null : [...allowedSites],
        remember: (text) => {
            state.found = [...state.found, ...urlsIn(text)].slice(-MAX_REMEMBERED_URLS)
        },
        rememberLinks: (links) => {
            state.found = [...state.found, ...links.filter((link) => !isNil(parse(link)))].slice(-MAX_REMEMBERED_URLS)
        },
        isTraced: ({ url, pageLinks, pageUrl }) => isTraced({ url, pageLinks, pageUrl, texts, textHosts, found: state.found, allowedSites }),
        isAllowedSite: (url) => isNil(allowedSites) || allowedSites.length === 0 || browserSessionUtils.isHostAllowed({ url, allowedDomains: allowedSites }),
    }
}

function isTraced({ url, pageLinks, pageUrl, texts, textHosts, found, allowedSites }: TraceInput): boolean {
    const target = parse(url)
    if (isNil(target) || target.username !== '' || target.password !== '') {
        return false
    }
    const canonical = comparable(target)
    const candidates = [...pageLinks, ...(isNil(pageUrl) ? [] : [pageUrl]), ...found]
    if (candidates.some((candidate) => comparableOf({ url: candidate, keepFragment: target.hash !== '' }) === canonical)) {
        return true
    }
    const spellings = [canonical, url.trim(), canonical.replace(/^https?:\/\//, ''), canonical.replace(/\/$/, '')]
    if (texts.some((text) => spellings.some((spelling) => spelling.length > 0 && text.includes(spelling)))) {
        return true
    }
    if (!isSiteRoot(target) || target.hash !== '') {
        return false
    }
    const host = target.hostname.toLowerCase()
    const pageHost = isNil(pageUrl) ? null : parse(pageUrl)?.hostname.toLowerCase()
    return textHosts.has(host) || host === pageHost || (!isNil(allowedSites) && allowedSites.length > 0 && browserSessionUtils.isHostAllowed({ url, allowedDomains: allowedSites }))
}

function isSiteRoot(url: URL): boolean {
    return (url.pathname === '/' || url.pathname === '') && url.search === ''
}

function hostsIn(text: string): string[] {
    return [...text.matchAll(HOST_PATTERN)].map((match) => match[0].toLowerCase())
}

function urlsIn(text: string): string[] {
    return [...text.matchAll(URL_PATTERN)].map((match) => match[0].replace(/[).,;"'\]\\]+$/, ''))
}

function parse(url: string): URL | null {
    try {
        const parsed = new URL(url.trim())
        return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed : null
    }
    catch {
        return null
    }
}

function comparable(url: URL): string {
    return `${url.origin}${url.pathname}${url.search}${url.hash}`
}

function comparableOf({ url, keepFragment }: { url: string, keepFragment: boolean }): string | null {
    const parsed = parse(url)
    if (isNil(parsed)) {
        return null
    }
    return keepFragment ? comparable(parsed) : `${parsed.origin}${parsed.pathname}${parsed.search}`
}

const HOST_PATTERN = /\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}\b/gi
const URL_PATTERN = /https?:\/\/[^\s"'<>\\]+/gi
const MAX_REMEMBERED_URLS = 2_500

export const urlProvenance = {
    create,
    isTraced,
}

type TraceInput = {
    url: string
    pageLinks: readonly string[]
    pageUrl: string | null
    texts: readonly string[]
    textHosts: ReadonlySet<string>
    found: readonly string[]
    allowedSites: readonly string[] | null
}

export type UrlProvenance = {
    allowedSites: string[] | null
    remember: (text: string) => void
    rememberLinks: (links: readonly string[]) => void
    isTraced: (params: { url: string, pageLinks: readonly string[], pageUrl: string | null }) => boolean
    isAllowedSite: (url: string) => boolean
}
