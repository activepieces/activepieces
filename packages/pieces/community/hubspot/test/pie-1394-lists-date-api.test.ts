import { afterEach, describe, expect, it, vi } from 'vitest'
import { httpClient, HttpError, HttpRequest } from '@activepieces/pieces-common'
import { hubspotTestKit } from './support/hubspot-test-kit'
import { createMockActionContext } from '../../../framework/src/lib/test'
import { hubSpotListsAddContactAction } from '../src/lib/actions/add-contact-to-list-action'
import { removeContactFromListAction } from '../src/lib/actions/remove-contact-from-list'
import { staticListsDropdown } from '../src/lib/common/props'

afterEach(() => {
    vi.restoreAllMocks()
})

function ok({ body }: { body: unknown }) {
    return { status: 200, headers: {}, body }
}

function notFound({ request }: { request: HttpRequest }) {
    return new HttpError(request.body, { status: 404, responseBody: { message: 'not found' } })
}

function mockHttp({ handler }: { handler: (request: HttpRequest) => unknown }) {
    const requests: HttpRequest[] = []
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
        requests.push(request)
        const result = handler(request)
        if (result instanceof Error) {
            throw result
        }
        return ok({ body: result })
    })
    return requests
}

async function runAction({ action, listId }: { action: typeof hubSpotListsAddContactAction | typeof removeContactFromListAction, listId: string | number }) {
    const propsValue = { listId, email: 'jane@example.com' }
    return action.run({ ...createMockActionContext({ propsValue }), auth: hubspotTestKit.testAuth, propsValue })
}

describe('PIE-1394 lists on the date-based Lists API', () => {
    it('dropdown pages through contact MANUAL/SNAPSHOT lists', async () => {
        const requests = mockHttp({
            handler: (request) => {
                const body = request.body as { offset: number }
                return body.offset === 0
                    ? { lists: [{ listId: '11', name: 'A', objectTypeId: '0-1' }, { listId: '12', name: 'Co', objectTypeId: '0-2' }], offset: 2, hasMore: true }
                    : { lists: [{ listId: 13, name: 'B', objectTypeId: '0-1' }], offset: 3, hasMore: false }
            },
        })
        const result = await staticListsDropdown.options({ auth: hubspotTestKit.testAuth }, createMockActionContext({ propsValue: {} }))
        expect(requests.map((r) => r.url)).toEqual(['https://api.hubapi.com/crm/lists/2026-09/search', 'https://api.hubapi.com/crm/lists/2026-09/search'])
        expect(requests[0].body).toEqual({ count: 100, offset: 0, processingTypes: ['MANUAL', 'SNAPSHOT'] })
        expect(result.options).toEqual([{ label: 'A', value: '11' }, { label: 'B', value: '13' }])
    })

    it('dropdown stops when the offset does not advance', async () => {
        const requests = mockHttp({ handler: () => ({ lists: [], offset: 0, hasMore: true }) })
        await staticListsDropdown.options({ auth: hubspotTestKit.testAuth }, createMockActionContext({ propsValue: {} }))
        expect(requests).toHaveLength(1)
    })

    it('add resolves the contact by email and PUTs memberships/add', async () => {
        const requests = mockHttp({
            handler: (request) => request.url.includes('/objects/contacts/') ? { id: '501' } : { recordsIdsAdded: ['501'], recordIdsMissing: [] },
        })
        const output = await runAction({ action: hubSpotListsAddContactAction, listId: '11' })
        expect(requests[0].url).toBe('https://api.hubapi.com/crm/v3/objects/contacts/jane%40example.com')
        expect(requests[0].queryParams).toEqual({ idProperty: 'email' })
        expect(requests[1].method).toBe('PUT')
        expect(requests[1].url).toBe('https://api.hubapi.com/crm/lists/2026-09/11/memberships/add')
        expect(requests[1].body).toEqual(['501'])
        expect(output).toMatchObject({ listId: '11', updated: [501], discarded: [], invalidVids: [], invalidEmails: [] })
    })

    it('add reports an existing member as discarded', async () => {
        mockHttp({ handler: (request) => request.url.includes('/objects/contacts/') ? { id: '501' } : { recordsIdsAdded: [], recordIdsMissing: [] } })
        const output = await runAction({ action: hubSpotListsAddContactAction, listId: '11' })
        expect(output).toMatchObject({ updated: [], discarded: [501] })
    })

    it('maps a saved legacy numeric v1 list id through idmapping', async () => {
        const requests = mockHttp({
            handler: (request) => {
                if (request.url.includes('/objects/contacts/')) return { id: '501' }
                if (request.url.endsWith('/idmapping')) return { legacyListId: '7', listId: '900' }
                return { recordsIdsAdded: ['501'], recordIdsMissing: [] }
            },
        })
        const output = await runAction({ action: hubSpotListsAddContactAction, listId: 7 })
        expect(requests[1].queryParams).toEqual({ legacyListId: '7' })
        expect(requests[2].url).toBe('https://api.hubapi.com/crm/lists/2026-09/900/memberships/add')
        expect(output).toMatchObject({ listId: '900' })
    })

    it('retries a string id through idmapping when the list 404s', async () => {
        const requests = mockHttp({
            handler: (request) => {
                if (request.url.includes('/objects/contacts/')) return { id: '501' }
                if (request.url.endsWith('/idmapping')) return { legacyListId: '7', listId: '900' }
                if (request.url.includes('/7/memberships')) return notFound({ request })
                return { recordIdsRemoved: ['501'], recordIdsMissing: [] }
            },
        })
        const output = await runAction({ action: removeContactFromListAction, listId: '7' })
        expect(requests.map((r) => r.url).slice(1)).toEqual([
            'https://api.hubapi.com/crm/lists/2026-09/7/memberships/remove',
            'https://api.hubapi.com/crm/lists/2026-09/idmapping',
            'https://api.hubapi.com/crm/lists/2026-09/900/memberships/remove',
        ])
        expect(output).toMatchObject({ listId: '900', updated: [501] })
    })

    it('unknown list gives a clear error', async () => {
        mockHttp({ handler: (request) => request.url.includes('/objects/contacts/') ? { id: '501' } : notFound({ request }) })
        await expect(runAction({ action: hubSpotListsAddContactAction, listId: '7' })).rejects.toThrow("HubSpot list '7' was not found")
    })

    it('contact not found stops before touching the list', async () => {
        const requests = mockHttp({ handler: (request) => notFound({ request }) })
        await expect(runAction({ action: hubSpotListsAddContactAction, listId: '11' })).rejects.toThrow("No contact with email 'jane@example.com'")
        await expect(runAction({ action: removeContactFromListAction, listId: '11' })).rejects.toThrow("No contact with email 'jane@example.com'")
        expect(requests).toHaveLength(2)
    })

    it('remove errors when the contact was not a member', async () => {
        mockHttp({ handler: (request) => request.url.includes('/objects/contacts/') ? { id: '501' } : { recordIdsRemoved: [], recordIdsMissing: [] } })
        await expect(runAction({ action: removeContactFromListAction, listId: '11' })).rejects.toThrow("wasn't a member")
    })
})
