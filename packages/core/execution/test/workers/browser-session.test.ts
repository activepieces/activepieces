import { describe, expect, it } from 'vitest'
import { browserSessionUtils } from '../../src/index'

describe('isHostAllowed', () => {
    const allowedDomains = ['example.com']

    it('allows the domain itself and its subdomains', () => {
        expect(browserSessionUtils.isHostAllowed({ url: 'https://example.com/a', allowedDomains })).toBe(true)
        expect(browserSessionUtils.isHostAllowed({ url: 'https://portal.example.com/a', allowedDomains })).toBe(true)
        expect(browserSessionUtils.isHostAllowed({ url: 'https://PORTAL.Example.com', allowedDomains })).toBe(true)
    })

    it('refuses a look-alike host that only ends with the same letters', () => {
        expect(browserSessionUtils.isHostAllowed({ url: 'https://evilexample.com', allowedDomains })).toBe(false)
        expect(browserSessionUtils.isHostAllowed({ url: 'https://example.com.evil.net', allowedDomains })).toBe(false)
    })

    it('allows about:blank', () => {
        expect(browserSessionUtils.isHostAllowed({ url: 'about:blank', allowedDomains })).toBe(true)
    })

    it('refuses a value that is not a URL', () => {
        expect(browserSessionUtils.isHostAllowed({ url: 'not a url', allowedDomains })).toBe(false)
        expect(browserSessionUtils.isHostAllowed({ url: '', allowedDomains })).toBe(false)
    })
})

describe('isCdpUrlAllowed', () => {
    const hostSuffixes = ['anchorbrowser.io']

    it('allows a wss URL on a declared host', () => {
        expect(browserSessionUtils.isCdpUrlAllowed({ cdpUrl: 'wss://connect.anchorbrowser.io?token=t', hostSuffixes })).toBe(true)
    })

    it('refuses a declared host hidden in the fragment', () => {
        expect(browserSessionUtils.isCdpUrlAllowed({ cdpUrl: 'wss://evil.com#.anchorbrowser.io', hostSuffixes })).toBe(false)
    })

    it('refuses a declared host passed as userinfo', () => {
        expect(browserSessionUtils.isCdpUrlAllowed({ cdpUrl: 'wss://anchorbrowser.io@evil.com', hostSuffixes })).toBe(false)
    })

    it('refuses an unencrypted ws URL', () => {
        expect(browserSessionUtils.isCdpUrlAllowed({ cdpUrl: 'ws://connect.anchorbrowser.io', hostSuffixes })).toBe(false)
    })

    it('refuses a value that is not a URL', () => {
        expect(browserSessionUtils.isCdpUrlAllowed({ cdpUrl: 'anchorbrowser.io', hostSuffixes })).toBe(false)
    })
})

describe('normalizeAllowedSites', () => {
    it('keeps only the lowercase host of a URL', () => {
        expect(browserSessionUtils.normalizeAllowedSites({ sites: ['https://Portal.Example.com/path'] })).toEqual(['portal.example.com'])
    })

    it('turns a wildcard into its base domain', () => {
        expect(browserSessionUtils.normalizeAllowedSites({ sites: ['*.example.com'] })).toEqual(['example.com'])
    })

    it('drops blanks and garbage', () => {
        expect(browserSessionUtils.normalizeAllowedSites({ sites: ['', '   ', 'localhost', 'not a site', 'http://'] })).toEqual([])
    })

    it('drops public suffixes, IP literals, private addresses and localhost', () => {
        expect(browserSessionUtils.normalizeAllowedSites({ sites: ['co.uk', '*.co.uk', 'com', '10.0.0.1', '192.168.1.5', '8.8.8.8', '[::1]', 'localhost', 'app.localhost', 'github.io'] })).toEqual([])
        expect(browserSessionUtils.normalizeAllowedSites({ sites: ['portal.co.uk', 'acme.github.io'] })).toEqual(['portal.co.uk', 'acme.github.io'])
    })

    it('removes duplicates', () => {
        expect(browserSessionUtils.normalizeAllowedSites({ sites: ['example.com', 'https://EXAMPLE.com/a', '*.example.com', ' example.com '] })).toEqual(['example.com'])
    })
})
