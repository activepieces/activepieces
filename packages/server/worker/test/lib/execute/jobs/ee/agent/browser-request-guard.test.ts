import { describe, expect, it } from 'vitest'
import { browserRequestGuard } from '../../../../../../src/lib/execute/jobs/ee/agent/tools/browser-request-guard'

const PAGE = 'https://portal.example.com/orders/1'

describe('what the browser does with a page request', () => {
    it('holds a write to the page\'s own site, and any form write', () => {
        expect(browserRequestGuard.verdictFor({ request: { url: 'https://portal.example.com/api/save', method: 'POST', resourceType: 'Fetch' }, pageUrl: PAGE, allowedDomains: null, holdsWrites: true })).toBe('hold')
        expect(browserRequestGuard.verdictFor({ request: { url: 'https://httpbin.org/post', method: 'POST', resourceType: 'Document' }, pageUrl: PAGE, allowedDomains: null, holdsWrites: true })).toBe('hold')
    })

    it('treats every method that is not a plain read as a write', () => {
        for (const method of ['MOVE', 'COPY', 'PROPPATCH', 'MKCOL', 'MERGE', 'LOCK', 'PROPFIND']) {
            expect(browserRequestGuard.verdictFor({ request: { url: 'https://portal.example.com/remote.php/dav/files/a.txt', method, resourceType: 'XHR' }, pageUrl: PAGE, allowedDomains: null, holdsWrites: true })).toBe('hold')
            expect(browserRequestGuard.verdictFor({ request: { url: 'https://other.example.org/dav/a.txt', method, resourceType: 'XHR' }, pageUrl: PAGE, allowedDomains: ['portal.example.com'], holdsWrites: true })).toBe('block')
        }
        for (const method of ['GET', 'HEAD', 'OPTIONS']) {
            expect(browserRequestGuard.verdictFor({ request: { url: 'https://other.example.org/dav/a.txt', method, resourceType: 'XHR' }, pageUrl: PAGE, allowedDomains: ['portal.example.com'], holdsWrites: true })).toBe('continue')
        }
    })

    it('lets reads, third-party script writes and same-host Cloudflare challenges through', () => {
        expect(browserRequestGuard.verdictFor({ request: { url: 'https://portal.example.com/api/save', method: 'GET', resourceType: 'Fetch' }, pageUrl: PAGE, allowedDomains: null, holdsWrites: true })).toBe('continue')
        expect(browserRequestGuard.verdictFor({ request: { url: 'https://analytics.example.org/collect', method: 'POST', resourceType: 'Ping' }, pageUrl: PAGE, allowedDomains: null, holdsWrites: true })).toBe('continue')
        expect(browserRequestGuard.verdictFor({ request: { url: 'https://portal.example.com/cdn-cgi/challenge-platform/h/b', method: 'POST', resourceType: 'XHR' }, pageUrl: PAGE, allowedDomains: null, holdsWrites: true })).toBe('continue')
        expect(browserRequestGuard.verdictFor({ request: { url: 'https://other.example.org/cdn-cgi/x', method: 'POST', resourceType: 'Document' }, pageUrl: PAGE, allowedDomains: null, holdsWrites: true })).toBe('hold')
        expect(browserRequestGuard.verdictFor({ request: { url: 'https://portal.example.com/cdn-cgi/rum', method: 'POST', resourceType: 'Ping' }, pageUrl: PAGE, allowedDomains: null, holdsWrites: true })).toBe('continue')
        expect(browserRequestGuard.verdictFor({ request: { url: 'https://www.portal.example.com/cdn-cgi/challenge-platform/h/b', method: 'POST', resourceType: 'Fetch' }, pageUrl: PAGE, allowedDomains: null, holdsWrites: true })).toBe('continue')
        expect(browserRequestGuard.verdictFor({ request: { url: 'https://portal.example.com/cdn-cgi/challenge-platform/h/b/flow', method: 'POST', resourceType: 'Document' }, pageUrl: PAGE, allowedDomains: null, holdsWrites: true })).toBe('continue')
    })

    it('holds a write to a sibling subdomain of the page, and treats hosts under a public suffix as separate sites', () => {
        expect(browserRequestGuard.verdictFor({ request: { url: 'https://api.portal.test/v1/orders/1', method: 'POST', resourceType: 'Fetch' }, pageUrl: 'https://app.portal.test/orders/1', allowedDomains: null, holdsWrites: true })).toBe('hold')
        expect(browserRequestGuard.verdictFor({ request: { url: 'https://api.portal.test/v1/orders/1', method: 'POST', resourceType: 'Fetch' }, pageUrl: 'https://portal.test/orders/1', allowedDomains: null, holdsWrites: true })).toBe('hold')
        expect(browserRequestGuard.verdictFor({ request: { url: 'https://other.github.io/collect', method: 'POST', resourceType: 'Fetch' }, pageUrl: 'https://partner.github.io/', allowedDomains: null, holdsWrites: true })).toBe('continue')
        expect(browserRequestGuard.verdictFor({ request: { url: 'https://api.portal.test/v1/orders/1', method: 'POST', resourceType: 'Fetch' }, pageUrl: 'https://app.portal.test/orders/1', allowedDomains: ['app.portal.test'], holdsWrites: true })).toBe('block')
    })

    it('blocks documents and writes outside the allowed sites, even when writes are not held', () => {
        expect(browserRequestGuard.verdictFor({ request: { url: 'https://evil.example.org/', method: 'GET', resourceType: 'Document' }, pageUrl: PAGE, allowedDomains: ['example.com'], holdsWrites: false })).toBe('block')
        expect(browserRequestGuard.verdictFor({ request: { url: 'https://evil.example.org/x', method: 'POST', resourceType: 'Fetch' }, pageUrl: PAGE, allowedDomains: ['example.com'], holdsWrites: false })).toBe('block')
        expect(browserRequestGuard.verdictFor({ request: { url: 'https://api.example.com/x', method: 'POST', resourceType: 'Fetch' }, pageUrl: PAGE, allowedDomains: ['example.com'], holdsWrites: false })).toBe('continue')
    })
})

describe('matching a write against an approval', () => {
    const body = browserRequestGuard.bodyOf({ postData: 'status=delivered' })
    const write = { method: 'POST', url: 'https://portal.example.com/api/save?id=1', bodyHash: browserRequestGuard.bodyHash(body) }

    it('matches only the exact method, full address and body', () => {
        expect(browserRequestGuard.matchesApproval({ approval: { ...write, anyBody: false }, write })).toBe(true)
        expect(browserRequestGuard.matchesApproval({ approval: { ...write, url: 'https://portal.example.com/api/save?id=2', anyBody: false }, write })).toBe(false)
        expect(browserRequestGuard.matchesApproval({ approval: { ...write, method: 'PUT', anyBody: false }, write })).toBe(false)
        expect(browserRequestGuard.matchesApproval({ approval: { ...write, bodyHash: 'other', anyBody: false }, write })).toBe(false)
    })

    it('lets a submit approval cover any readable body of the form it showed, never an unreadable one', () => {
        expect(browserRequestGuard.matchesApproval({ approval: { method: 'POST', url: write.url, bodyHash: null, anyBody: true }, write })).toBe(true)
        expect(browserRequestGuard.matchesApproval({ approval: { method: 'POST', url: write.url, bodyHash: null, anyBody: true }, write: { ...write, bodyHash: null } })).toBe(false)
    })

    it('summarizes a body by field names and sizes, never values', () => {
        expect(browserRequestGuard.summarizeBody(browserRequestGuard.bodyOf({ postData: 'status=delivered&note=ok' }))).toBe('fields status (9 characters), note (2 characters)')
        expect(browserRequestGuard.summarizeBody(browserRequestGuard.bodyOf({ postData: '{"code":"123456"}' }))).toBe('fields code (8 characters)')
        expect(browserRequestGuard.summarizeBody(browserRequestGuard.bodyOf({ hasPostData: true }))).toBe('a body that could not be read')
    })
})

describe('which addresses the browser may open', () => {
    it('blocks a top-level request for a scheme that is not http or https', () => {
        for (const url of ['data:text/html,x', 'blob:https://a.example.com/1', 'javascript:alert(1)', 'file:///etc/passwd']) {
            expect(browserRequestGuard.verdictFor({ request: { url, method: 'GET', resourceType: 'Document' }, pageUrl: PAGE, allowedDomains: ['portal.example.com'], holdsWrites: true })).toBe('block')
        }
    })

    it('allows only http, https and about:blank', () => {
        expect(['https://a.example.com', 'http://a.example.com', 'about:blank'].map(browserRequestGuard.isNavigableUrl)).toEqual([true, true, true])
        expect(['data:text/html,x', 'blob:https://a.example.com/1', 'javascript:alert(1)', 'file:///etc/passwd', 'filesystem:https://a/x', 'chrome://settings', 'about:srcdoc'].map(browserRequestGuard.isNavigableUrl)).toEqual([false, false, false, false, false, false, false])
    })
})
