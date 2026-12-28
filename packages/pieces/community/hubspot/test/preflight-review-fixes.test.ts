import { createRequire } from 'module'
import fs from 'fs'
import path from 'path'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { httpClient } from '@activepieces/pieces-common'
import { hubspotTestKit } from './support/hubspot-test-kit'
import { propertyList } from '../src/lib/common/property-list'
import { getPageAction } from '../src/lib/actions/get-page'
import { removeAssociationsAction } from '../src/lib/actions/remove-associations'
import { createOrUpdateContactAction } from '../src/lib/actions/create-or-update-contact'
import { fromObjectTypeAssociationDropdown, toObjectIdsDropdown } from '../src/lib/common/props'
import { propertyValue } from '../src/lib/common/property-value'
import { updateDealAction } from '../src/lib/actions/update-deal'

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
        ok: status >= 200 && status < 300,
        headers: { forEach: (cb: (v: string, k: string) => void) => headers.forEach((v, k) => cb(v, k)) },
        text: async () => text,
        json: async () => JSON.parse(text),
        buffer: async () => Buffer.from(text),
    }
}

beforeAll(() => {
    sdkRequire('node-fetch').default = async (input: string, init: { method: string, body?: string }) => {
        const req = { method: init.method, url: new URL(input), body: typeof init.body === 'string' ? init.body : '' }
        calls.push(req)
        return sdkResponse(handler(req))
    }
})
beforeEach(() => { calls.length = 0 })
afterEach(() => { vi.restoreAllMocks() })

const auth = hubspotTestKit.testAuth
const run = ({ action, propsValue }: { action: object; propsValue: Record<string, unknown> }) => hubspotTestKit.runAction({ action, propsValue })

describe('Additional Properties to Retrieve parsing', () => {
    it('splits a comma list that the multi-select processor wrapped into one array item', () => {
        expect(propertyList.parse(['name,price'])).toEqual(['name', 'price'])
    })
    it('skips empty items from a mapped list instead of failing', () => {
        expect(propertyList.parse(['firstname', null, '', undefined])).toEqual(['firstname'])
    })
    it('reads a JSON array that the multi-select processor wrapped into one array item', () => {
        expect(propertyList.parse(['["name", "price"]'])).toEqual(['name', 'price'])
    })
    it('rejects a JSON object or broken JSON array inside a list', () => {
        expect(() => propertyList.parse(['{"name":"x"}'])).toThrow('Additional Properties to Retrieve')
        expect(() => propertyList.parse(['[name, price]'])).toThrow('Additional Properties to Retrieve')
    })
    it('accepts semicolons and new lines as separators', () => {
        expect(propertyList.parse('name;price\nsku')).toEqual(['name', 'price', 'sku'])
    })
    it('splits names separated by spaces or tabs', () => {
        expect(propertyList.parse('firstname lastname\tphone')).toEqual(['firstname', 'lastname', 'phone'])
    })
    it('rejects a JSON object string', () => {
        expect(() => propertyList.parse('{"a":1}')).toThrow(/list of HubSpot property names/)
    })
})

describe('Get Page reads the REST page through the HubSpot SDK', () => {
    it('sends GET /cms/v3/pages/site-pages/{id} without the shared httpClient and returns the raw body', async () => {
        const spy = vi.spyOn(httpClient, 'sendRequest')
        handler = () => ({ status: 200, json: { id: '42', published: true, createdAt: '2026-11-01T10:00:00.000Z' } })
        const out = await run({ action: getPageAction, propsValue: { pageType: 'site_page', pageId: '42' } })
        expect(calls[0].method).toBe('GET')
        expect(calls[0].url.pathname).toBe('/cms/v3/pages/site-pages/42')
        expect(out).toEqual({ id: '42', published: true, createdAt: '2026-11-01T10:00:00.000Z' })
        expect(spy).not.toHaveBeenCalled()
    })
    it('fails with the status and HubSpot message on a missing page', async () => {
        handler = () => ({ status: 404, json: { message: 'Page 9 not found' } })
        await expect(run({ action: getPageAction, propsValue: { pageType: 'landing_page', pageId: '9' } })).rejects.toThrow(/status 404\): Page 9 not found/)
        expect(calls[0].url.pathname).toBe('/cms/v3/pages/landing-pages/9')
    })
})

describe('Remove Associations accepts the association type as text', () => {
    it('archives with the numeric type id when the type is saved as "279"', async () => {
        handler = ({ url }) => {
            if (url.pathname.endsWith('/labels')) return { status: 200, json: { results: [{ typeId: 279, label: null, category: 'HUBSPOT_DEFINED' }] } }
            return { status: 204, json: {} }
        }
        await run({ action: removeAssociationsAction, propsValue: { fromObjectType: 'contacts', fromObjectId: '1', toObjectType: 'companies', associationType: '279', toObjectIds: ['2'] } })
        const archive = calls.find((call) => call.url.pathname.endsWith('/batch/labels/archive'))
        expect(archive?.method).toBe('POST')
        expect(JSON.parse(archive?.body ?? '{}')).toEqual({
            inputs: [{ from: { id: '1' }, to: { id: '2' }, types: [{ associationCategory: 'HUBSPOT_DEFINED', associationTypeId: 279 }] }],
        })
    })
})

describe('Create or Update Contact on a conflict', () => {
    it('updates the contact the 409 names when the email is not its primary email', async () => {
        handler = ({ method, url }) => {
            if (method === 'POST') return { status: 409, json: { status: 'error', message: 'Contact already exists. Existing ID: 5', category: 'CONFLICT' } }
            if (url.pathname.endsWith('/contacts/5')) return { status: 200, json: { id: '5', properties: { email: 'main@example.com' }, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', archived: false } }
            return { status: 404, json: { status: 'error', message: 'resource not found', category: 'OBJECT_NOT_FOUND' } }
        }
        const out = await run({ action: createOrUpdateContactAction, propsValue: { email: 'alias@example.com', objectProperties: {} } })
        expect(out.id).toBe('5')
        expect(calls.map((call) => `${call.method} ${call.url.pathname}`)).toEqual([
            'PATCH /crm/v3/objects/contacts/alias%40example.com',
            'POST /crm/v3/objects/contacts',
            'PATCH /crm/v3/objects/contacts/alias%40example.com',
            'PATCH /crm/v3/objects/contacts/5',
        ])
    })
    it('throws the 409 when it names no existing contact', async () => {
        handler = ({ method }) => method === 'POST'
            ? { status: 409, json: { status: 'error', message: 'Conflict', category: 'CONFLICT' } }
            : { status: 404, json: { status: 'error', message: 'resource not found', category: 'OBJECT_NOT_FOUND' } }
        await expect(run({ action: createOrUpdateContactAction, propsValue: { email: 'alias@example.com', objectProperties: {} } })).rejects.toThrow(/Conflict/)
    })
})

describe('Association dropdowns', () => {
    it('From Object Type lists standard types only on a 403 from the schemas call', async () => {
        handler = () => ({ status: 403, json: { message: 'missing scopes' } })
        const forbidden = await hubspotTestKit.dropdownOptions({ prop: fromObjectTypeAssociationDropdown({ displayName: 'From', required: true }), input: { auth } })
        expect(forbidden.options).toContainEqual(expect.objectContaining({ value: 'products' }))
    })
    it('From Object Type surfaces an expired token instead of hiding custom types', async () => {
        handler = () => ({ status: 401, json: { message: 'expired' } })
        await expect(hubspotTestKit.dropdownOptions({ prop: fromObjectTypeAssociationDropdown({ displayName: 'From', required: true }), input: { auth } })).rejects.toThrow()
    })
    it('To Records lists every page of products by name, so saved picks stay selected', async () => {
        handler = ({ url }) => {
            const page = Number(url.searchParams.get('after') ?? '0')
            return { status: 200, json: { results: [{ id: `p${page}`, properties: { name: `Widget ${page}` } }], ...(page < 2 ? { paging: { next: { after: String(page + 1) } } } : {}) } }
        }
        const prop = toObjectIdsDropdown({ displayName: 'To', required: true })
        const result = await hubspotTestKit.dropdownOptions({ prop, input: { auth, toObjectType: 'products' } })
        expect(prop.refreshOnSearch).toBe(true)
        expect(calls.map((call) => `${call.method} ${call.url.pathname}`)).toEqual(Array(3).fill('GET /crm/v3/objects/products'))
        expect(calls[0].url.searchParams.get('properties')).toBe('name')
        expect(result.options).toEqual([{ label: 'Widget 0', value: 'p0' }, { label: 'Widget 1', value: 'p1' }, { label: 'Widget 2', value: 'p2' }])
    })
    it('To Records searches by the typed text and accepts a typed record ID', async () => {
        handler = ({ url }) => url.pathname.endsWith('/search')
            ? { status: 200, json: { total: 0, results: [] } }
            : { status: 200, json: { status: 'COMPLETE', results: [{ id: '4711', properties: { hs_task_subject: 'Follow up' } }], startedAt: '2026-01-01T00:00:00Z', completedAt: '2026-01-01T00:00:00Z' } }
        const result = await hubspotTestKit.dropdownOptions({ prop: toObjectIdsDropdown({ displayName: 'To', required: true }), input: { auth, toObjectType: 'tasks' }, searchValue: ' 4711 ' })
        const search = calls.find((call) => call.url.pathname === '/crm/v3/objects/tasks/search')
        expect(search?.method).toBe('POST')
        expect(JSON.parse(search?.body ?? '{}')).toMatchObject({ query: '4711', limit: 100, properties: ['hs_task_subject'] })
        expect(result.options).toEqual([{ label: 'Follow up', value: '4711' }])
    })
    it('To Records shows no option for a typed ID HubSpot does not have', async () => {
        handler = ({ url }) => url.pathname.endsWith('/search')
            ? { status: 200, json: { total: 0, results: [] } }
            : { status: 200, json: { status: 'COMPLETE', results: [], startedAt: '2026-01-01T00:00:00Z', completedAt: '2026-01-01T00:00:00Z' } }
        const result = await hubspotTestKit.dropdownOptions({ prop: toObjectIdsDropdown({ displayName: 'To', required: true }), input: { auth, toObjectType: 'tasks' }, searchValue: '123' })
        expect(result.options).toEqual([])
    })
    it('To Records asks for an object type before calling HubSpot', async () => {
        const result = await hubspotTestKit.dropdownOptions({ prop: toObjectIdsDropdown({ displayName: 'To', required: true }), input: { auth, toObjectType: '' } })
        expect(calls).toHaveLength(0)
        expect(result.placeholder).toBe('Please select an object type first.')
    })
})

describe('Property values sent to HubSpot', () => {
    it('joins a list with semicolons', () => {
        expect(propertyValue.format({ name: 'interests', value: ['a', 'b'] })).toBe('a;b')
    })
    it('turns a saved user ID list that reached a text field as JSON back into semicolons', () => {
        expect(propertyValue.format({ name: 'hs_shared_user_ids', value: '["123","456"]' })).toBe('123;456')
        expect(propertyValue.format({ name: 'hs_shared_team_ids', value: '[7]' })).toBe('7')
        expect(propertyValue.format({ name: 'hs_shared_user_ids', value: '[" 123 ", ""]' })).toBe('123')
    })
    it('sends nothing for an empty saved user ID list, as for an empty list', () => {
        expect(propertyValue.format({ name: 'hs_shared_user_ids', value: '[]' })).toBeUndefined()
    })
    it('trims list items and drops blank or null entries, as for the JSON text form', () => {
        expect(propertyValue.format({ name: 'hs_shared_user_ids', value: [' 123 ', '', null] })).toBe('123')
        expect(propertyValue.format({ name: 'hs_shared_user_ids', value: [''] })).toBe('')
        expect(propertyValue.format({ name: 'hs_shared_user_ids', value: '[null, "1"]' })).toBe('1')
    })
    it('keeps typed IDs and other text as they are', () => {
        expect(propertyValue.format({ name: 'hs_shared_user_ids', value: '123;456' })).toBe('123;456')
        expect(propertyValue.format({ name: 'notes', value: '["not","ids"]' })).toBe('["not","ids"]')
        expect(propertyValue.format({ name: 'hs_shared_user_ids', value: '[broken' })).toBe('[broken')
    })
})

describe('Update Deal sends saved user ID lists as semicolons', () => {
    it('turns a JSON user ID list from a text field into "123;456" in the PATCH body', async () => {
        handler = () => ({ status: 200, json: { id: '9', properties: {}, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', archived: false } })
        await run({ action: updateDealAction, propsValue: { dealId: '9', objectProperties: { hs_shared_user_ids: '["123","456"]', interests: [' a ', ''] } } })
        const patch = calls.find((call) => call.method === 'PATCH')
        expect(patch?.url.pathname).toBe('/crm/v3/objects/deals/9')
        expect(JSON.parse(patch?.body ?? '{}')).toEqual({ properties: { hs_shared_user_ids: '123;456', interests: 'a' } })
    })
})

