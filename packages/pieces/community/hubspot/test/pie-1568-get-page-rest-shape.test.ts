import { createRequire } from 'module'
import fs from 'fs'
import path from 'path'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { hubspotTestKit } from './support/hubspot-test-kit'
import { getPageAction } from '../src/lib/actions/get-page'
import { pageOutputSchema } from '../src/lib/output-schemas'

const calls: URL[] = []
const hubspotRequire = createRequire(path.resolve(__dirname, '../package.json'))
const sdkRequire = createRequire(fs.realpathSync(hubspotRequire.resolve('@hubspot/api-client')))

const restPage = {
    id: '456002384112',
    name: 'Home',
    htmlTitle: 'Home',
    slug: '',
    url: 'https://example.hs-sites.com',
    domain: '',
    state: 'PUBLISHED',
    published: true,
    currentState: 'PUBLISHED',
    templatePath: '@hubspot/theme/templates/home.html',
    authorName: 'AP Test',
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-12-14T16:00:00.000Z',
    publishDate: '2026-11-02T10:00:00.000Z',
    archivedAt: '1970-01-01T00:00:00Z',
}

beforeAll(() => {
    sdkRequire('node-fetch').default = async (input: string) => {
        calls.push(new URL(input))
        const text = JSON.stringify(restPage)
        return { status: 200, ok: true, headers: { forEach: () => undefined }, text: async () => text, json: async () => JSON.parse(text) }
    }
})
beforeEach(() => { calls.length = 0 })

const auth = hubspotTestKit.testAuth
const run = ({ action, propsValue }: { action: object; propsValue: Record<string, unknown> }) => hubspotTestKit.runAction({ action, propsValue })

describe('PIE-1568 Get Page returns the raw REST page', () => {
    it('site page: reads /cms/v3/pages/site-pages/{id} and keeps createdAt, updatedAt, published', async () => {
        const out = await run({ action: getPageAction, propsValue: { pageType: 'site_page', pageId: '456002384112' } })
        expect(calls[0].href).toBe('https://api.hubapi.com/cms/v3/pages/site-pages/456002384112')
        expect(out).toMatchObject({ createdAt: restPage.createdAt, updatedAt: restPage.updatedAt, published: true })
    })
    it('landing page uses the landing-pages path', async () => {
        await run({ action: getPageAction, propsValue: { pageType: 'landing_page', pageId: '1' } })
        expect(calls[0].href).toBe('https://api.hubapi.com/cms/v3/pages/landing-pages/1')
    })
    it('every date/published schema key exists in the REST response', () => {
        const keys = (pageOutputSchema.fields ?? []).map((f) => f.key)
        for (const key of ['createdAt', 'updatedAt', 'published']) {
            expect(keys).toContain(key)
            expect(restPage).toHaveProperty(key)
        }
        expect(keys).not.toContain('currentlyPublished')
        expect(keys).not.toContain('created')
        expect(keys).not.toContain('updated')
    })
})
