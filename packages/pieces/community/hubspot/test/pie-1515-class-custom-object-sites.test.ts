import { createRequire } from 'module'
import fs from 'fs'
import path from 'path'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { httpClient } from '@activepieces/pieces-common'
import { hubspotTestKit } from './support/hubspot-test-kit'
import { updateCustomObjectAction } from '../src/lib/actions/update-custom-object'
import { customObjectDynamicProperties, standardObjectDynamicProperties } from '../src/lib/common/props'
import { newCustomObjectTrigger } from '../src/lib/triggers/new-custom-object'
import { propertyList } from '../src/lib/common/property-list'

type Req = { method: string, url: URL, body: string }
type Handler = (req: Req) => { status: number, json: unknown }
let handler: Handler
const calls: Req[] = []

const hubspotRequire = createRequire(path.resolve(__dirname, '../package.json'))
const sdkRequire = createRequire(fs.realpathSync(hubspotRequire.resolve('@hubspot/api-client')))

function sdkResponse({ status, json }: { status: number, json: unknown }) {
    const text = JSON.stringify(json)
    const headers = new Map<string, string>([['content-type', 'application/json']])
    return {
        status,
        headers: { forEach: (cb: (v: string, k: string) => void) => headers.forEach((v, k) => cb(v, k)) },
        text: async () => text,
        buffer: async () => Buffer.from(text),
    }
}

beforeAll(() => {
    sdkRequire('node-fetch').default = async (input: string, init: { method: string, body?: string }) => {
        const req = { method: init.method, url: new URL(input), body: init.body ?? '' }
        calls.push(req)
        return sdkResponse(handler(req))
    }
})
beforeEach(() => { calls.length = 0 })
afterEach(() => { vi.restoreAllMocks() })
const mockCurrencies403 = () => vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(Object.assign(new Error('missing scope'), { response: { status: 403, body: {} } }))

const auth = hubspotTestKit.testAuth
const run = ({ action, propsValue }: { action: object; propsValue: Record<string, unknown> }) => hubspotTestKit.runAction({ action, propsValue })

const record = { id: '9', properties: {}, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', archived: false }

describe('PIE-1515 class sites', () => {
    it('propertyList parses arrays, JSON arrays and comma lists, and rejects junk', () => {
        expect(propertyList.parse(['a', 'b'])).toEqual(['a', 'b'])
        expect(propertyList.parse('["a","b"]')).toEqual(['a', 'b'])
        expect(propertyList.parse(' name , price ')).toEqual(['name', 'price'])
        expect(propertyList.parse('')).toBeUndefined()
        expect(propertyList.parse(undefined)).toBeUndefined()
        expect(() => propertyList.parse('[broken')).toThrow()
        expect(() => propertyList.parse({ a: 1 })).toThrow()
    })
    it('Update Custom Object reads "name,price" as two properties', async () => {
        handler = () => ({ status: 200, json: record })
        await run({ action: updateCustomObjectAction, propsValue: { customObjectType: '2-1', customObjectId: '9', objectProperties: {}, additionalPropertiesToRetrieve: { values: 'name,price' } } })
        const get = calls.find((c) => c.method === 'GET')
        expect(get?.url.searchParams.get('properties')).toContain('price')
    })
    it('PIE-1503 class: the custom object form throws instead of returning an empty form when no type is picked', async () => {
        await expect(hubspotTestKit.callPropFunction({ prop: customObjectDynamicProperties, fn: 'props', input: { customObjectType: undefined } })).rejects.toThrow('Pick a Custom Object Type first')
    })
    it('PIE-1457 class: OWNER fields fall back to text when the owners lookup is refused', async () => {
        handler = ({ url }) => {
            if (url.pathname.includes('/groups')) return { status: 200, json: { results: [{ name: 'g', label: 'G', displayOrder: 0, archived: false }] } }
            if (url.pathname.includes('/properties')) return { status: 200, json: { results: [
                { name: 'hubspot_owner_id', label: 'Owner', type: 'enumeration', fieldType: 'select', groupName: 'g', options: [], referencedObjectType: 'OWNER' },
                { name: 'deal_currency_code', label: 'Currency', type: 'enumeration', fieldType: 'select', groupName: 'g', options: [] },
            ] } }
            return { status: 403, json: { status: 'error', category: 'MISSING_SCOPES', message: 'missing scope' } }
        }
        mockCurrencies403()
        const form = await hubspotTestKit.dynamicForm({ prop: standardObjectDynamicProperties('deals', []) })
        expect(form['hubspot_owner_id'].type).toBe('SHORT_TEXT')
        expect(form['deal_currency_code'].type).toBe('SHORT_TEXT')
    })
    it('New Custom Object reads "name,price" as two properties', async () => {
        handler = () => ({ status: 200, json: { total: 0, results: [] } })
        const ctx = hubspotTestKit.pollingContext({ store: hubspotTestKit.memoryStore(), propsValue: { customObjectType: '2-1', additionalPropertiesToRetrieve: { values: 'name,price' } } })
        await newCustomObjectTrigger.test(ctx)
        const search = calls.find((c) => c.url.pathname.includes('/search'))
        expect(JSON.parse(search?.body ?? '{}').properties).toEqual(expect.arrayContaining(['name', 'price']))
    })
})
