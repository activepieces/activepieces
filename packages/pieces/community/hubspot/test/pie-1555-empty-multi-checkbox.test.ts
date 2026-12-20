import { beforeEach, describe, expect, it, vi } from 'vitest'
import { hubspotTestKit } from './support/hubspot-test-kit'
import { createOrUpdateContactAction } from '../src/lib/actions/create-or-update-contact'
import { createContactAction } from '../src/lib/actions/create-contact'
import { createCompanyAction } from '../src/lib/actions/create-company'
import { createDealAction } from '../src/lib/actions/create-deal'
import { createTicketAction } from '../src/lib/actions/create-ticket'
import { createLineItemAction } from '../src/lib/actions/create-line-item'
import { createProductAction } from '../src/lib/actions/create-product'
import { createCustomObjectAction } from '../src/lib/actions/create-custom-object'

type Call = { method: 'create' | 'update', properties: Record<string, string> }

const portal = vi.hoisted((): { calls: Call[], existing: boolean } => ({ calls: [], existing: true }))

vi.mock('@hubspot/api-client', () => {
    const sentProperties = (body: unknown): Record<string, string> => {
        const properties: unknown = typeof body === 'object' && body !== null ? Reflect.get(body, 'properties') : undefined
        if (typeof properties !== 'object' || properties === null) {
            return {}
        }
        return Object.fromEntries(Object.entries(properties).map(([key, value]) => [key, String(value)]))
    }
    const record = { id: '1', properties: {}, createdAt: '2024-01-01T00:00:00.000Z', updatedAt: '2024-01-01T00:00:00.000Z', archived: false }
    const basicApi = {
        create: async (...args: unknown[]) => {
            portal.calls.push({ method: 'create', properties: sentProperties(args[args.length - 1]) })
            return record
        },
        update: async (...args: unknown[]) => {
            portal.calls.push({ method: 'update', properties: sentProperties(args[1]) })
            if (!portal.existing) {
                throw Object.assign(new Error('HTTP-Code: 404'), { code: 404 })
            }
            return record
        },
        getById: async () => record,
    }
    const api = {
        basicApi,
        searchApi: { doSearch: async () => ({ results: portal.existing ? [record] : [] }) },
    }
    class Client {
        crm = { contacts: api, companies: api, deals: api, tickets: api, lineItems: api, products: api, objects: api }
    }
    return { Client }
})

const objectProperties = { firstname: 'Jane', hs_shared_user_ids: [], my_checkboxes: [], tags: ['a', 'b'] }

describe('PIE-1555: empty multiple-checkbox values are not sent', () => {
    beforeEach(() => {
        portal.calls = []
        portal.existing = true
    })

    it('Create or Update Contact leaves untouched multi-checkbox fields alone on an existing contact', async () => {
        await hubspotTestKit.runAction({ action: createOrUpdateContactAction, propsValue: { email: 'jane@example.com', objectProperties } })
        expect(portal.calls).toEqual([{ method: 'update', properties: { firstname: 'Jane', tags: 'a;b' } }])
    })

    it('Create or Update Contact does not send empty lists when creating', async () => {
        portal.existing = false
        await hubspotTestKit.runAction({ action: createOrUpdateContactAction, propsValue: { email: 'jane@example.com', objectProperties } })
        expect(portal.calls).toEqual([
            { method: 'update', properties: { firstname: 'Jane', tags: 'a;b' } },
            { method: 'create', properties: { firstname: 'Jane', tags: 'a;b', email: 'jane@example.com' } },
        ])
    })

    it.each([
        ['create-contact', createContactAction, {}],
        ['create-company', createCompanyAction, {}],
        ['create-deal', createDealAction, { dealname: 'D', pipelineId: 'p', pipelineStageId: 's' }],
        ['create-ticket', createTicketAction, { ticketName: 'T', pipelineId: 'p', pipelineStageId: 's' }],
        ['create-line-item', createLineItemAction, { productId: 'p' }],
        ['create-product', createProductAction, {}],
        ['create-custom-object', createCustomObjectAction, { customObjectType: 'p_thing' }],
    ])('%s drops empty lists', async (_name, action, extra) => {
        await hubspotTestKit.runAction({ action, propsValue: { ...extra, objectProperties } })
        expect(portal.calls).toHaveLength(1)
        const sent = portal.calls[0].properties
        expect(sent).not.toHaveProperty('hs_shared_user_ids')
        expect(sent).not.toHaveProperty('my_checkboxes')
        expect(sent.tags).toBe('a;b')
    })
})
