import { AgentBrowserApproval } from '@activepieces/core-execution'
import { formErrors } from '@activepieces/core-utils'
import { describe, expect, it } from 'vitest'
import { AgentBrowserConfig, agentBrowserUtils, AgentConfig } from '../../src/lib/ee/agent/agent'

const STORED_CONFIG = {
    instructions: 'Check the order first',
    provider: null,
    providerConfigId: null,
    modelName: null,
    modelTierId: null,
}

const DEFAULTS = {
    allowedSites: [],
    approval: AgentBrowserApproval.BEFORE_SUBMIT,
    handOff: { allowed: true, waitMinutes: 10 },
    startUrl: null,
    idleTimeoutMinutes: null,
    maxDurationMinutes: null,
}

describe('AgentConfig.browser', () => {
    it('parses a config stored before the browser setting existed, leaving it off', () => {
        const parsed = AgentConfig.parse(STORED_CONFIG)
        expect('browser' in parsed).toBe(false)
        expect(agentBrowserUtils.resolve(parsed.browser)).toBeNull()
    })

    it('reads the legacy boolean as the defaults with enabled set to it', () => {
        expect(AgentConfig.parse({ ...STORED_CONFIG, browser: true }).browser).toBe(true)
        expect(agentBrowserUtils.resolve(true)).toEqual({ enabled: true, ...DEFAULTS })
        expect(agentBrowserUtils.resolve(false)).toBeNull()
        expect(agentBrowserUtils.toConfig(false)).toEqual({ enabled: false, ...DEFAULTS })
    })

    it('fills the defaults of a config that only says it is on', () => {
        const parsed = AgentConfig.parse({ ...STORED_CONFIG, browser: { enabled: true } })
        expect(parsed.browser).toEqual({ enabled: true, ...DEFAULTS })
    })

    it('keeps a full config and turns a disabled one off', () => {
        const browser = { enabled: true, allowedSites: ['portal.example.com'], approval: AgentBrowserApproval.EVERY_ACTION, handOff: { allowed: false, waitMinutes: 3 }, startUrl: 'https://portal.example.com/login', idleTimeoutMinutes: 5, maxDurationMinutes: 30 }
        expect(AgentConfig.parse({ ...STORED_CONFIG, browser }).browser).toEqual(browser)
        expect(agentBrowserUtils.resolve({ ...browser, enabled: false })).toBeNull()
    })

    it('refuses a start page outside the allowed sites', () => {
        const result = AgentBrowserConfig.safeParse({ enabled: true, allowedSites: ['portal.example.com'], startUrl: 'https://evil.example.org/' })
        expect(result.success).toBe(false)
        expect(result.error?.issues).toEqual([expect.objectContaining({ path: ['startUrl'], message: formErrors.browserStartUrlNotAllowed })])
        expect(AgentBrowserConfig.safeParse({ enabled: true, allowedSites: ['example.com'], startUrl: 'https://portal.example.com/' }).success).toBe(true)
    })

    it('refuses a start page that is not http or https', () => {
        for (const startUrl of ['javascript:alert(1)', 'about:blank', 'portal.example.com', 'file:///etc/passwd']) {
            const result = AgentBrowserConfig.safeParse({ enabled: true, startUrl })
            expect(result.error?.issues[0]?.message).toBe(formErrors.browserStartUrlInvalid)
        }
    })

    it('refuses an idle timeout longer than the max duration', () => {
        const result = AgentBrowserConfig.safeParse({ enabled: true, idleTimeoutMinutes: 30, maxDurationMinutes: 10 })
        expect(result.error?.issues).toEqual([expect.objectContaining({ path: ['idleTimeoutMinutes'], message: formErrors.browserIdleExceedsMax })])
        expect(AgentBrowserConfig.safeParse({ enabled: true, idleTimeoutMinutes: 30 }).success).toBe(true)
    })

    it('refuses sites with a scheme or path, and more than 20 sites', () => {
        expect(AgentBrowserConfig.safeParse({ enabled: true, allowedSites: ['https://portal.example.com'] }).error?.issues[0]?.message).toBe(formErrors.browserInvalidSite)
        expect(AgentBrowserConfig.safeParse({ enabled: true, allowedSites: ['portal.example.com/login'] }).success).toBe(false)
        expect(AgentBrowserConfig.parse({ enabled: true, allowedSites: [' Portal.Example.com '] }).allowedSites).toEqual(['portal.example.com'])
        const many = Array.from({ length: 21 }, (_, index) => `site${index}.example.com`)
        expect(AgentBrowserConfig.safeParse({ enabled: true, allowedSites: many }).error?.issues[0]?.message).toBe(formErrors.browserTooManySites)
    })

    it('refuses a hand-off wait outside 1 to 15 minutes', () => {
        expect(AgentBrowserConfig.safeParse({ enabled: true, handOff: { allowed: true, waitMinutes: 16 } }).error?.issues[0]?.message).toBe(formErrors.browserHandOffWaitRange)
        expect(AgentBrowserConfig.safeParse({ enabled: true, handOff: { allowed: true, waitMinutes: 0 } }).success).toBe(false)
    })

    it('refuses a browser setting that is neither a boolean nor a config', () => {
        expect(AgentConfig.safeParse({ ...STORED_CONFIG, browser: 'yes' }).success).toBe(false)
    })
})

describe('agentBrowserUtils.intersectSites', () => {
    it('uses the one list that is set', () => {
        expect(agentBrowserUtils.intersectSites({ agentSites: ['a.example.com'], stepSites: [] })).toEqual(['a.example.com'])
        expect(agentBrowserUtils.intersectSites({ agentSites: [], stepSites: ['b.example.com'] })).toEqual(['b.example.com'])
        expect(agentBrowserUtils.intersectSites({ agentSites: [], stepSites: [] })).toEqual([])
    })

    it('keeps the narrower host when one list covers the other through a subdomain', () => {
        expect(agentBrowserUtils.intersectSites({ agentSites: ['example.com', 'other.com'], stepSites: ['portal.example.com'] })).toEqual(['portal.example.com'])
        expect(agentBrowserUtils.intersectSites({ agentSites: ['portal.example.com'], stepSites: ['example.com'] })).toEqual(['portal.example.com'])
    })

    it('returns null when the lists share no site', () => {
        expect(agentBrowserUtils.intersectSites({ agentSites: ['a.example.com'], stepSites: ['b.example.com'] })).toBeNull()
    })
})
