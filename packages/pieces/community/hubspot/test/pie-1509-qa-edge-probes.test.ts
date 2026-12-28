import { createRequire } from 'module'
import fs from 'fs'
import path from 'path'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { httpClient } from '@activepieces/pieces-common'
import { hubspotTestKit } from './support/hubspot-test-kit'
import { createAssociationsAction } from "../src/lib/actions/create-associations"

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
import { createOrUpdateContactAction } from '../src/lib/actions/create-or-update-contact'
import { findContactAction } from '../src/lib/actions/find-contact'
import { findDealAction } from '../src/lib/actions/find-deal'
import { standardObjectDynamicProperties } from '../src/lib/common/props'

const contact = { id: '7', properties: { email: 'a@b.c' }, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', archived: false }
const notFound = { status: 404, json: { status: 'error', category: 'OBJECT_NOT_FOUND', message: 'not found' } }
const forbidden = { status: 403, json: { status: 'error', category: 'MISSING_SCOPES', message: 'missing scope' } }

describe('QA PIE-1509 edges', () => {
    it('malformed email: PATCH 400 surfaces, no create', async () => {
        handler = () => ({ status: 400, json: { status: 'error', category: 'VALIDATION_ERROR', message: 'Invalid email' } })
        await expect(run({ action: createOrUpdateContactAction, propsValue: { email: 'not an email', objectProperties: {} } })).rejects.toBeTruthy()
        expect(calls.map((c) => c.method)).toEqual(['PATCH'])
    })
    it('email with plus and slash is URL-encoded in the path', async () => {
        handler = () => ({ status: 200, json: contact })
        await run({ action: createOrUpdateContactAction, propsValue: { email: 'a+b/c@x.io', objectProperties: {} } })
        expect(calls[0].url.pathname).toBe('/crm/v3/objects/contacts/a%2Bb%2Fc%40x.io')
    })
    it('409 then contact vanished (404 on re-update) throws, no loop', async () => {
        handler = ({ method }) => (method === 'PATCH' ? notFound : { status: 409, json: { status: 'error', category: 'CONFLICT', message: 'exists' } })
        await expect(run({ action: createOrUpdateContactAction, propsValue: { email: 'a@b.c', objectProperties: {} } })).rejects.toBeTruthy()
        expect(calls.map((c) => c.method)).toEqual(['PATCH', 'POST', 'PATCH'])
    })
    it('missing contact: create carries email once', async () => {
        handler = ({ method }) => (method === 'PATCH' ? notFound : { status: 201, json: contact })
        await run({ action: createOrUpdateContactAction, propsValue: { email: 'a@b.c', objectProperties: { email: 'other@b.c', firstname: 'A' } } })
        expect(JSON.parse(calls[1].body).properties.email).toBe('a@b.c')
    })
})

describe('QA PIE-1554 207 output', () => {
    it('reports requested, succeeded, numErrors and errors', async () => {
        handler = ({ url }) => {
            if (url.pathname.includes('/labels')) return { status: 200, json: { results: [{ typeId: 279, label: null, category: 'HUBSPOT_DEFINED' }] } }
            return { status: 207, json: { status: 'COMPLETE', numErrors: 1, errors: [{ status: 'error', category: 'OBJECT_NOT_FOUND', message: 'not found', context: {} }], results: [{ fromObjectTypeId: '0-1', fromObjectId: 1, toObjectTypeId: '0-2', toObjectId: 2, labels: [] }], startedAt: '2026-01-01T00:00:00Z', completedAt: '2026-01-01T00:00:00Z' } }
        }
        const result = await run({ action: createAssociationsAction, propsValue: { fromObjectType: 'contacts', fromObjectId: '1', toObjectType: 'companies', associationType: '279', toObjectIds: ['2', '3'] } })
        expect(result).toMatchObject({ totalAssociations: 1, requestedAssociations: 2, numErrors: 1, batchCount: 1 })
        expect(result.errors[0].category).toBe('OBJECT_NOT_FOUND')
    })
    it('all succeed (201): numErrors 0, errors []', async () => {
        handler = ({ url }) => {
            if (url.pathname.includes('/labels')) return { status: 200, json: { results: [{ typeId: 279, label: null, category: 'HUBSPOT_DEFINED' }] } }
            return { status: 201, json: { status: 'COMPLETE', results: [{ fromObjectTypeId: '0-1', fromObjectId: 1, toObjectTypeId: '0-2', toObjectId: 2, labels: [] }, { fromObjectTypeId: '0-1', fromObjectId: 1, toObjectTypeId: '0-2', toObjectId: 3, labels: [] }], startedAt: '2026-01-01T00:00:00Z', completedAt: '2026-01-01T00:00:00Z' } }
        }
        const result = await run({ action: createAssociationsAction, propsValue: { fromObjectType: 'contacts', fromObjectId: '1', toObjectType: 'companies', associationType: 279, toObjectIds: ['2', '3'] } })
        expect(result).toMatchObject({ totalAssociations: 2, requestedAssociations: 2, numErrors: 0, errors: [] })
    })
    it('non-numeric association type throws before any call', async () => {
        handler = () => ({ status: 200, json: {} })
        await expect(run({ action: createAssociationsAction, propsValue: { fromObjectType: 'contacts', fromObjectId: '1', toObjectType: 'companies', associationType: 'abc', toObjectIds: ['2'] } })).rejects.toThrow(/numeric/)
        expect(calls).toHaveLength(0)
    })
})

describe('QA PIE-1441 second value', () => {
    const base = { firstSearchPropertyName: 'email', firstSearchPropertyValue: 'a@b.c', secondSearchPropertyName: 'lastname' }
    for (const value of ['', '   ', undefined, null]) {
        it(`throws for second value ${JSON.stringify(value)} without calling HubSpot`, async () => {
            handler = () => ({ status: 200, json: { total: 0, results: [] } })
            await expect(run({ action: findContactAction, propsValue: { ...base, secondSearchPropertyValue: value } })).rejects.toThrow(/Second Search Property Value is empty/)
            await expect(run({ action: findDealAction, propsValue: { ...base, secondSearchPropertyValue: value } })).rejects.toThrow(/Second Search Property Value is empty/)
            expect(calls).toHaveLength(0)
        })
    }
    it('no second property name: one filter, no throw', async () => {
        handler = () => ({ status: 200, json: { total: 0, results: [] } })
        await run({ action: findContactAction, propsValue: { firstSearchPropertyName: 'email', firstSearchPropertyValue: 'a@b.c', secondSearchPropertyValue: '' } })
        expect(JSON.parse(calls[0].body).filterGroups[0].filters).toHaveLength(1)
    })
    it('second value set: two filters', async () => {
        handler = () => ({ status: 200, json: { total: 0, results: [] } })
        await run({ action: findContactAction, propsValue: { ...base, secondSearchPropertyValue: 'Doe' } })
        expect(JSON.parse(calls[0].body).filterGroups[0].filters).toHaveLength(2)
    })
})

describe('QA PIE-1457 scope fallbacks', () => {
    const properties = { results: [
        { name: 'firstname', label: 'First', type: 'string', fieldType: 'text', groupName: 'g', options: [] },
        { name: 'hs_shared_user_ids', label: 'Users', type: 'enumeration', fieldType: 'checkbox', groupName: 'g', options: [] },
        { name: 'hs_shared_team_ids', label: 'Teams', type: 'enumeration', fieldType: 'checkbox', groupName: 'g', options: [] },
        { name: 'deal_currency_code', label: 'Currency', type: 'enumeration', fieldType: 'select', groupName: 'g', options: [] },
        { name: 'hubspot_owner_id', label: 'Owner', type: 'enumeration', fieldType: 'select', groupName: 'g', options: [], referencedObjectType: 'OWNER' },
        { name: 'dealstage', label: 'Stage', type: 'enumeration', fieldType: 'select', groupName: 'g', options: [{ label: 'A', value: 'a' }] },
    ] }
    it('every lookup 403 → text fields; standard fields keep their types', async () => {
        handler = ({ url }) => {
            if (url.pathname.includes('/groups')) return { status: 200, json: { results: [{ name: 'g', label: 'G', displayOrder: 0, archived: false }] } }
            if (url.pathname.includes('/properties')) return { status: 200, json: properties }
            return forbidden
        }
        mockCurrencies403()
        const form = await hubspotTestKit.dynamicForm({ prop: standardObjectDynamicProperties('deals', []) })
        for (const key of ['hs_shared_user_ids', 'hs_shared_team_ids', 'deal_currency_code', 'hubspot_owner_id']) expect(form[key]?.type, key).toBe('SHORT_TEXT')
        expect(form.firstname.type).toBe('SHORT_TEXT')
        expect(form.dealstage.type).toBe('STATIC_DROPDOWN')
    })
})
