import { createHash } from 'node:crypto'
import { isNil } from '@activepieces/core-utils'
import { browserSessionUtils } from '@activepieces/shared'

function verdictFor({ request, pageUrl, allowedDomains, holdsWrites }: { request: PageRequest, pageUrl: string, allowedDomains: string[] | null, holdsWrites: boolean }): RequestVerdict {
    if (request.resourceType === 'Document' && !isNavigableUrl(request.url)) {
        return 'block'
    }
    if (!isNil(allowedDomains) && request.resourceType === 'Document' && !browserSessionUtils.isHostAllowed({ url: request.url, allowedDomains })) {
        return 'block'
    }
    if (SAFE_METHODS.has(request.method)) {
        return 'continue'
    }
    if (!isNil(allowedDomains) && !browserSessionUtils.isHostAllowed({ url: request.url, allowedDomains })) {
        return 'block'
    }
    if (!holdsWrites || isCloudflareEdgeRequest({ request, pageUrl })) {
        return 'continue'
    }
    if (request.resourceType === 'Document') {
        return 'hold'
    }
    if (!isOwnOrAllowedSite({ url: request.url, pageUrl, allowedDomains })) {
        return 'continue'
    }
    return 'hold'
}

function bodyOf({ postData, postDataEntries, hasPostData }: { postData?: string, postDataEntries?: { bytes?: string }[], hasPostData?: boolean }): WriteBody {
    if (!isNil(postData)) {
        return { readable: true, text: postData }
    }
    if (!isNil(postDataEntries) && postDataEntries.length > 0 && postDataEntries.every((entry) => !isNil(entry.bytes))) {
        return { readable: true, text: postDataEntries.map((entry) => Buffer.from(entry.bytes ?? '', 'base64').toString('utf8')).join('') }
    }
    return hasPostData === true ? { readable: false, text: null } : { readable: true, text: '' }
}

function bodyHash(body: WriteBody): string | null {
    return body.readable && !isNil(body.text) ? createHash('sha256').update(body.text).digest('hex') : null
}

function summarizeBody(body: WriteBody): string {
    if (!body.readable || isNil(body.text)) {
        return 'a body that could not be read'
    }
    if (body.text.length === 0) {
        return 'no body'
    }
    const fields = fieldSizes(body.text)
    if (isNil(fields) || fields.length === 0) {
        return `${body.text.length} characters of data`
    }
    const listed = fields.slice(0, MAX_SUMMARY_FIELDS).map(({ name, size }) => `${name} (${size} characters)`).join(', ')
    return fields.length > MAX_SUMMARY_FIELDS ? `fields ${listed} and ${fields.length - MAX_SUMMARY_FIELDS} more` : `fields ${listed}`
}

function matchesApproval({ approval, write }: { approval: ApprovedWrite, write: WriteIdentity }): boolean {
    if (approval.method !== write.method || canonicalUrl(approval.url) !== canonicalUrl(write.url) || isNil(write.bodyHash)) {
        return false
    }
    return approval.anyBody || approval.bodyHash === write.bodyHash
}

function confineSites(sites: readonly string[] | null | undefined): string[] | null {
    if (isNil(sites) || sites.length === 0) {
        return null
    }
    const valid = browserSessionUtils.normalizeAllowedSites({ sites })
    return valid.length === 0 ? [NO_SITE_ALLOWED] : valid
}

function isNavigableUrl(url: string): boolean {
    if (url === 'about:blank') {
        return true
    }
    const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url.trim())?.[1]?.toLowerCase()
    return scheme === 'http' || scheme === 'https'
}

function isOwnOrAllowedSite({ url, pageUrl, allowedDomains }: { url: string, pageUrl: string, allowedDomains: string[] | null }): boolean {
    if (!isNil(allowedDomains) && browserSessionUtils.isHostAllowed({ url, allowedDomains })) {
        return true
    }
    const requestHost = hostOf(url)
    const pageHost = hostOf(pageUrl)
    if (isNil(requestHost) || isNil(pageHost)) {
        return true
    }
    return requestHost === pageHost || siteOf(requestHost) === siteOf(pageHost)
}

function siteOf(host: string): string {
    const labels = host.split('.')
    const suffixes = labels.map((_label, index) => labels.slice(index).join('.')).reverse()
    return suffixes.find((suffix) => browserSessionUtils.isSiteHost(suffix)) ?? host
}

function isCloudflareEdgeRequest({ request, pageUrl }: { request: PageRequest, pageUrl: string }): boolean {
    if (!pathOf(request.url).startsWith(CLOUDFLARE_EDGE_PATH)) {
        return false
    }
    return request.resourceType !== 'Document' || hostOf(request.url) === hostOf(pageUrl)
}

function fieldSizes(text: string): { name: string, size: number }[] | null {
    const trimmed = text.trim()
    if (trimmed.startsWith('{')) {
        const parsed = parseJsonObject(trimmed)
        return isNil(parsed) ? null : Object.entries(parsed).map(([name, value]) => ({ name, size: JSON.stringify(value ?? null).length }))
    }
    if (/^[^=&\s]+=[^&]*(&[^=&\s]+=[^&]*)*$/.test(trimmed)) {
        return [...new URLSearchParams(trimmed).entries()].map(([name, value]) => ({ name, size: value.length }))
    }
    return null
}

function parseJsonObject(text: string): Record<string, unknown> | null {
    try {
        const parsed: unknown = JSON.parse(text)
        return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? Object.fromEntries(Object.entries(parsed)) : null
    }
    catch {
        return null
    }
}

function canonicalUrl(url: string): string {
    try {
        return new URL(url).href
    }
    catch {
        return url
    }
}

function hostOf(url: string): string | null {
    try {
        const host = new URL(url).hostname.toLowerCase()
        return host.length === 0 ? null : host
    }
    catch {
        return null
    }
}

function pathOf(url: string): string {
    try {
        return new URL(url).pathname
    }
    catch {
        return ''
    }
}

const SAFE_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD', 'OPTIONS'])
const CLOUDFLARE_EDGE_PATH = '/cdn-cgi/'
const MAX_SUMMARY_FIELDS = 8
const NO_SITE_ALLOWED = 'no-site-allowed.invalid'

export const browserRequestGuard = {
    verdictFor,
    bodyOf,
    bodyHash,
    summarizeBody,
    matchesApproval,
    isNavigableUrl,
    confineSites,
}

export type RequestVerdict = 'continue' | 'block' | 'hold'

export type PageRequest = {
    url: string
    method: string
    resourceType: string
}

export type WriteBody = {
    readable: boolean
    text: string | null
}

export type WriteIdentity = {
    method: string
    url: string
    bodyHash: string | null
}

export type ApprovedWrite = {
    method: string
    url: string
    bodyHash: string | null
    anyBody: boolean
}

export type HeldWrite = WriteIdentity & {
    resourceType: string
    bodySummary: string
}
