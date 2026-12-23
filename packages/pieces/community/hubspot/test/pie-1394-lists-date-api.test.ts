import { afterEach, describe, expect, it, vi } from 'vitest'
import { Client } from '@hubspot/api-client'
import { httpClient } from '@activepieces/pieces-common'
import { hubspotTestKit } from './support/hubspot-test-kit'
import { createMockActionContext } from '../../../framework/src/lib/test'
import { hubSpotListsAddContactAction } from '../src/lib/actions/add-contact-to-list-action'
import { removeContactFromListAction } from '../src/lib/actions/remove-contact-from-list'
import { staticListsDropdown } from '../src/lib/common/props'

afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
})

type SentRequest = { method: string, path: string, qs?: Record<string, string>, body?: unknown }
type Answer = { status: number, body?: unknown }

const CONTACT_LIST = { list: { listId: '11', objectTypeId: '0-1', processingType: 'MANUAL' } }

function mockHubspot({ handler }: { handler: (request: SentRequest) => Answer }) {
    const requests: SentRequest[] = []
    const httpSpy = vi.spyOn(httpClient, 'sendRequest')
    vi.spyOn(Client.prototype, 'apiRequest').mockImplementation(async (opts) => {
        const request: SentRequest = { method: String(opts?.method), path: String(opts?.path), qs: opts?.qs, body: opts?.body }
        requests.push(request)
        const answer = handler(request)
        return new Response(answer.body === undefined ? '' : JSON.stringify(answer.body), { status: answer.status })
    })
    return { requests, httpSpy }
}

function ok(body: unknown): Answer {
    return { status: 200, body }
}

function notFound(): Answer {
    return { status: 404, body: { message: 'resource not found' } }
}

function searchBody({ request }: { request: SentRequest }): { offset?: number, query?: string } {
    const body = request.body
    if (typeof body !== 'object' || body === null) {
        return {}
    }
    return {
        offset: 'offset' in body && typeof body.offset === 'number' ? body.offset : undefined,
        query: 'query' in body && typeof body.query === 'string' ? body.query : undefined,
    }
}

function standardHandler({ membership }: { membership: Answer }) {
    return (request: SentRequest): Answer => {
        if (request.path.startsWith('/crm/v3/objects/contacts/')) return ok({ id: '501' })
        if (request.path === '/crm/lists/2026-09/11') return ok(CONTACT_LIST)
        if (request.path.endsWith('/memberships/add') || request.path.endsWith('/memberships/remove')) return membership
        return notFound()
    }
}

function membershipHandler({ members, failFirstRemove }: { members: Set<string>, failFirstRemove: boolean }) {
    let removeCalls = 0
    return (request: SentRequest): Answer => {
        const ids = Array.isArray(request.body) ? request.body.map(String) : []
        if (request.path.endsWith('/memberships/add')) {
            const added = ids.filter((id) => !members.has(id))
            added.forEach((id) => members.add(id))
            return ok({ recordsIdsAdded: added, recordIdsMissing: [] })
        }
        if (request.path.endsWith('/memberships/remove')) {
            removeCalls += 1
            const removed = ids.filter((id) => members.has(id))
            removed.forEach((id) => members.delete(id))
            if (failFirstRemove && removeCalls === 1) return { status: 502, body: { message: 'bad gateway' } }
            return ok({ recordIdsRemoved: removed, recordIdsMissing: [] })
        }
        return standardHandler({ membership: notFound() })(request)
    }
}

async function runAction({ action, listId, email = 'jane@example.com' }: { action: typeof hubSpotListsAddContactAction | typeof removeContactFromListAction, listId: unknown, email?: unknown }) {
    const propsValue = { listId, email }
    return action.run({ ...createMockActionContext({ propsValue }), auth: hubspotTestKit.testAuth, propsValue })
}

describe('PIE-1394 lists on the date-based Lists API', () => {
    it('dropdown pages through static contact lists by the number of lists read and drops other object types', async () => {
        const { requests } = mockHubspot({
            handler: (request) => searchBody({ request }).offset === 0
                ? ok({ lists: [{ listId: '11', name: 'A', objectTypeId: '0-1' }, { listId: '12', name: 'Co', objectTypeId: '0-2' }], offset: 0, hasMore: true })
                : ok({ lists: [{ listId: 13, name: 'B', objectTypeId: '0-1' }], offset: 2, hasMore: false }),
        })
        const result = await staticListsDropdown.options({ auth: hubspotTestKit.testAuth }, { ...createMockActionContext({ propsValue: {} }), searchValue: undefined })
        expect(requests.map((r) => [r.method, r.path])).toEqual([['POST', '/crm/lists/2026-09/search'], ['POST', '/crm/lists/2026-09/search']])
        expect(requests[0].body).toEqual({ count: 100, offset: 0, objectTypeId: '0-1', processingTypes: ['MANUAL', 'SNAPSHOT'] })
        expect(searchBody({ request: requests[1] }).offset).toBe(2)
        expect(result.options).toEqual([{ label: 'A', value: 'list:11' }, { label: 'B', value: 'list:13' }])
    })

    it('dropdown stops on an empty page and keeps its choices closed for agents', async () => {
        const { requests } = mockHubspot({ handler: () => ok({ lists: [], offset: 0, hasMore: true }) })
        await staticListsDropdown.options({ auth: hubspotTestKit.testAuth }, { ...createMockActionContext({ propsValue: {} }), searchValue: undefined })
        expect(requests).toHaveLength(1)
        expect(searchBody({ request: requests[0] }).query).toBeUndefined()
        expect(staticListsDropdown.refreshOnSearch).toBeUndefined()
    })

    it('dropdown stops after 100 pages and says not every list is shown', async () => {
        const { requests } = mockHubspot({ handler: () => ok({ lists: [{ listId: '1', name: 'L', objectTypeId: '0-2' }], hasMore: true }) })
        const result = await staticListsDropdown.options({ auth: hubspotTestKit.testAuth }, { ...createMockActionContext({ propsValue: {} }), searchValue: undefined })
        expect(requests).toHaveLength(100)
        expect(result.placeholder).toContain('Not every list is shown')
    })

    it('dropdown stops when its 45 second budget is spent, inside the 60 second options limit, and says not every list is shown', async () => {
        vi.useFakeTimers({ toFake: ['Date'] })
        const { requests } = mockHubspot({
            handler: () => {
                vi.setSystemTime(Date.now() + 20_000)
                return ok({ lists: [{ listId: '1', name: 'L', objectTypeId: '0-1' }], hasMore: true })
            },
        })
        const result = await staticListsDropdown.options({ auth: hubspotTestKit.testAuth }, { ...createMockActionContext({ propsValue: {} }), searchValue: undefined })
        expect(requests).toHaveLength(3)
        expect(result.placeholder).toContain('Not every list is shown')
    })

    it('add checks the list, resolves the contact by email and PUTs memberships/add through the HubSpot client', async () => {
        const { requests, httpSpy } = mockHubspot({ handler: standardHandler({ membership: ok({ recordsIdsAdded: ['501'], recordIdsRemoved: [], recordIdsMissing: [] }) }) })
        const output = await runAction({ action: hubSpotListsAddContactAction, listId: '11' })
        expect(requests.map((r) => [r.method, r.path])).toEqual([
            ['GET', '/crm/lists/2026-09/11'],
            ['GET', '/crm/v3/objects/contacts/jane%40example.com'],
            ['PUT', '/crm/lists/2026-09/11/memberships/add'],
        ])
        expect(requests[1].qs).toEqual({ idProperty: 'email' })
        expect(requests[2].body).toEqual(['501'])
        expect(httpSpy).not.toHaveBeenCalled()
        expect(output).toMatchObject({ listId: '11', updated: [501], discarded: [], invalidVids: [], invalidEmails: [] })
    })

    it('add reports an existing member as discarded', async () => {
        mockHubspot({ handler: standardHandler({ membership: ok({ recordsIdsAdded: [], recordIdsRemoved: [], recordIdsMissing: [] }) }) })
        const output = await runAction({ action: hubSpotListsAddContactAction, listId: '11' })
        expect(output).toMatchObject({ updated: [], discarded: [501] })
    })

    it('add returns an unknown email in invalidEmails without changing the list, as the v1 endpoint did', async () => {
        const { requests } = mockHubspot({
            handler: (request) => request.path.startsWith('/crm/v3/objects/contacts/') ? notFound() : standardHandler({ membership: ok({}) })(request),
        })
        const output = await runAction({ action: hubSpotListsAddContactAction, listId: '11' })
        expect(output).toMatchObject({ listId: '11', updated: [], discarded: [], invalidVids: [], invalidEmails: ['jane@example.com'] })
        expect(requests.some((r) => r.method === 'PUT')).toBe(false)
    })

    it('add fails when HubSpot reports the contact record as missing', async () => {
        mockHubspot({ handler: standardHandler({ membership: ok({ recordsIdsAdded: [], recordIdsRemoved: [], recordIdsMissing: ['501'] }) }) })
        await expect(runAction({ action: hubSpotListsAddContactAction, listId: '11' })).rejects.toThrow('reported the record as missing')
    })

    it('a saved numeric v1 list id is mapped through idmapping before anything else', async () => {
        const { requests } = mockHubspot({
            handler: (request) => {
                if (request.path === '/crm/lists/2026-09/idmapping') return ok({ legacyListId: '7', listId: '11' })
                return standardHandler({ membership: ok({ recordsIdsAdded: ['501'], recordIdsRemoved: [], recordIdsMissing: [] }) })(request)
            },
        })
        const output = await runAction({ action: hubSpotListsAddContactAction, listId: 7 })
        expect(requests[0]).toMatchObject({ path: '/crm/lists/2026-09/idmapping', qs: { legacyListId: '7' } })
        expect(requests[1].path).toBe('/crm/lists/2026-09/11')
        expect(requests.at(-1)?.path).toBe('/crm/lists/2026-09/11/memberships/add')
        expect(output).toMatchObject({ listId: '11' })
    })

    it('a saved numeric v1 list id with no mapping fails without writing to a list with the same number', async () => {
        for (const answer of [notFound(), { status: 400, body: { message: 'bad id' } }]) {
            const { requests } = mockHubspot({ handler: (request) => request.path.endsWith('/idmapping') ? answer : ok(CONTACT_LIST) })
            await expect(runAction({ action: removeContactFromListAction, listId: 7 })).rejects.toThrow('HubSpot has no current list for the old (v1) list id 7')
            expect(requests.map((r) => r.path)).toEqual(['/crm/lists/2026-09/idmapping'])
            vi.restoreAllMocks()
        }
    })

    it('a saved number is always read as a v1 id, even when a current list has the same number', async () => {
        const { requests } = mockHubspot({
            handler: (request) => {
                if (request.path === '/crm/lists/2026-09/idmapping') return ok({ legacyListId: '900', listId: '11' })
                if (request.path === '/crm/lists/2026-09/900') return ok({ list: { listId: '900', objectTypeId: '0-1', processingType: 'MANUAL' } })
                return standardHandler({ membership: ok({ recordsIdsAdded: ['501'], recordIdsRemoved: [], recordIdsMissing: [] }) })(request)
            },
        })
        const output = await runAction({ action: hubSpotListsAddContactAction, listId: 900 })
        expect(requests.map((r) => r.path)).not.toContain('/crm/lists/2026-09/900')
        expect(requests.at(-1)?.path).toBe('/crm/lists/2026-09/11/memberships/add')
        expect(output).toMatchObject({ listId: '11' })
    })

    it('a mapped list that no longer exists names the saved v1 id too', async () => {
        mockHubspot({
            handler: (request) => request.path === '/crm/lists/2026-09/idmapping' ? ok({ legacyListId: '7', listId: '11' }) : notFound(),
        })
        await expect(runAction({ action: hubSpotListsAddContactAction, listId: 7 })).rejects.toThrow("HubSpot list '11' (mapped from the old v1 list id 7 saved in this step) was not found")
    })

    it('a non-JSON error body is shown as text', async () => {
        vi.spyOn(Client.prototype, 'apiRequest').mockImplementation(async (opts) => {
            if (String(opts?.path).endsWith('/memberships/add')) return new Response('upstream connect error', { status: 502 })
            if (String(opts?.path).startsWith('/crm/v3/objects/contacts/')) return new Response(JSON.stringify({ id: '501' }), { status: 200 })
            return new Response(JSON.stringify(CONTACT_LIST), { status: 200 })
        })
        await expect(runAction({ action: hubSpotListsAddContactAction, listId: '11' })).rejects.toThrow("HubSpot answered 502 while updating the members of list '11': upstream connect error")
    })

    it('a numeric id whose v1 mapping is the same id is used as is', async () => {
        const { requests } = mockHubspot({
            handler: (request) => {
                if (request.path === '/crm/lists/2026-09/idmapping') return ok({ legacyListId: '11', listId: '11' })
                return standardHandler({ membership: ok({ recordsIdsAdded: ['501'], recordIdsRemoved: [], recordIdsMissing: [] }) })(request)
            },
        })
        await runAction({ action: hubSpotListsAddContactAction, listId: 11 })
        expect(requests.map((r) => r.path)).toEqual([
            '/crm/lists/2026-09/idmapping',
            '/crm/lists/2026-09/11',
            '/crm/v3/objects/contacts/jane%40example.com',
            '/crm/lists/2026-09/11/memberships/add',
        ])
    })

    it('a text list id is used as the current list id and never remapped', async () => {
        const { requests } = mockHubspot({ handler: () => notFound() })
        await expect(runAction({ action: hubSpotListsAddContactAction, listId: ' 7 ' })).rejects.toThrow("HubSpot list '7' was not found. Pick a list in the Contact List field, or pass the current id of an existing HubSpot contact list as text.")
        expect(requests.map((r) => r.path)).toEqual(['/crm/lists/2026-09/7'])
    })

    it('a list picked in the dropdown is saved as list:<id> and runs on that current list without idmapping', async () => {
        const { requests } = mockHubspot({ handler: standardHandler({ membership: ok({ recordsIdsAdded: ['501'], recordIdsRemoved: [], recordIdsMissing: [] }) }) })
        const output = await runAction({ action: hubSpotListsAddContactAction, listId: 'list:11' })
        expect(requests.map((r) => r.path)).not.toContain('/crm/lists/2026-09/idmapping')
        expect(requests.at(-1)?.path).toBe('/crm/lists/2026-09/11/memberships/add')
        expect(output).toMatchObject({ listId: '11', updated: [501] })
    })

    it('a saved v1 number never loosely equals a list:<id> option, so the builder cannot restore it as that list, and still runs through idmapping', async () => {
        mockHubspot({ handler: () => ok({ lists: [{ listId: '11', name: 'A', objectTypeId: '0-1' }], hasMore: false }) })
        const result = await staticListsDropdown.options({ auth: hubspotTestKit.testAuth }, { ...createMockActionContext({ propsValue: {} }), searchValue: undefined })
        const savedV1Id = 11
        expect(result.options.map((option) => Number(option.value) === savedV1Id)).toEqual([false])
        expect(Number('11') === savedV1Id).toBe(true)
        vi.restoreAllMocks()
        const { requests } = mockHubspot({
            handler: (request) => request.path === '/crm/lists/2026-09/idmapping' ? ok({ legacyListId: '11', listId: '40' }) : request.path === '/crm/lists/2026-09/40' ? ok({ list: { listId: '40', objectTypeId: '0-1', processingType: 'MANUAL' } }) : standardHandler({ membership: ok({ recordsIdsAdded: ['501'], recordIdsRemoved: [], recordIdsMissing: [] }) })(request),
        })
        const output = await runAction({ action: hubSpotListsAddContactAction, listId: savedV1Id })
        expect(requests[0]).toMatchObject({ path: '/crm/lists/2026-09/idmapping', qs: { legacyListId: '11' } })
        expect(requests.at(-1)?.path).toBe('/crm/lists/2026-09/40/memberships/add')
        expect(output).toMatchObject({ listId: '40' })
    })

    it('a company list or an active list is refused before any membership change', async () => {
        const cases: Array<{ list: Record<string, string>, message: string }> = [
            { list: { objectTypeId: '0-2', processingType: 'MANUAL' }, message: 'is not a contact list' },
            { list: { objectTypeId: '0-1', processingType: 'DYNAMIC' }, message: 'is an active list' },
        ]
        for (const { list, message } of cases) {
            const { requests } = mockHubspot({ handler: (request) => request.path === '/crm/lists/2026-09/11' ? ok({ list }) : ok({ id: '501' }) })
            await expect(runAction({ action: hubSpotListsAddContactAction, listId: '11' })).rejects.toThrow(message)
            expect(requests.some((r) => r.method === 'PUT')).toBe(false)
            vi.restoreAllMocks()
        }
    })

    it('a missing list id or email fails before any request', async () => {
        const { requests } = mockHubspot({ handler: () => ok(CONTACT_LIST) })
        await expect(runAction({ action: hubSpotListsAddContactAction, listId: undefined })).rejects.toThrow('A HubSpot contact list is required.')
        expect(requests).toHaveLength(0)
        await expect(runAction({ action: removeContactFromListAction, listId: '11', email: '   ' })).rejects.toThrow('A contact email is required.')
        const propsValue = { listId: '11' }
        await expect(removeContactFromListAction.run({ ...createMockActionContext({ propsValue }), auth: hubspotTestKit.testAuth, propsValue })).rejects.toThrow('A contact email is required.')
    })

    it('a failed contact lookup is reported with HubSpot status and message', async () => {
        mockHubspot({
            handler: (request) => request.path.startsWith('/crm/v3/objects/contacts/') ? { status: 500, body: { message: 'internal error' } } : ok(CONTACT_LIST),
        })
        await expect(runAction({ action: hubSpotListsAddContactAction, listId: '11' })).rejects.toThrow('HubSpot answered 500 while looking up the contact by email: internal error')
    })

    it('remove stops on an unknown email before touching the list', async () => {
        const { requests } = mockHubspot({
            handler: (request) => request.path.startsWith('/crm/v3/objects/contacts/') ? notFound() : ok(CONTACT_LIST),
        })
        await expect(runAction({ action: removeContactFromListAction, listId: '11' })).rejects.toThrow("No contact with email 'jane@example.com'")
        expect(requests.some((r) => r.method === 'PUT')).toBe(false)
    })

    it('remove succeeds when the contact is already not in the list and says so, and reports a missing record apart', async () => {
        mockHubspot({ handler: standardHandler({ membership: ok({ recordsIdsAdded: [], recordIdsRemoved: [], recordIdsMissing: [] }) }) })
        const output = await runAction({ action: removeContactFromListAction, listId: '11' })
        expect(output).toMatchObject({ listId: '11', updated: [], discarded: [501], invalidVids: [], invalidEmails: [], recordIdsRemoved: [], alreadyNotInList: true })
        vi.restoreAllMocks()
        mockHubspot({ handler: standardHandler({ membership: ok({ recordsIdsAdded: [], recordIdsRemoved: [], recordIdsMissing: ['501'] }) }) })
        await expect(runAction({ action: removeContactFromListAction, listId: '11' })).rejects.toThrow('reported contact 501')
    })

    it('remove returns the v1 output keys on success', async () => {
        mockHubspot({ handler: standardHandler({ membership: ok({ recordsIdsAdded: [], recordIdsRemoved: ['501'], recordIdsMissing: [] }) }) })
        const output = await runAction({ action: removeContactFromListAction, listId: '11' })
        expect(output).toMatchObject({ listId: '11', updated: [501], discarded: [], invalidVids: [], invalidEmails: [], alreadyNotInList: false })
    })

    it('remove run twice succeeds both times, the second with alreadyNotInList', async () => {
        const members = new Set(['501'])
        const { requests } = mockHubspot({ handler: membershipHandler({ members, failFirstRemove: false }) })
        const first = await runAction({ action: removeContactFromListAction, listId: '11' })
        const second = await runAction({ action: removeContactFromListAction, listId: '11' })
        expect(first).toMatchObject({ updated: [501], discarded: [], recordIdsRemoved: ['501'], alreadyNotInList: false })
        expect(second).toMatchObject({ updated: [], discarded: [501], recordIdsRemoved: [], alreadyNotInList: true })
        expect(members.has('501')).toBe(false)
        expect(requests.filter((r) => r.path.endsWith('/memberships/remove'))).toHaveLength(2)
    })

    it('remove rerun after HubSpot applied the removal but answered 5xx succeeds with alreadyNotInList', async () => {
        const members = new Set(['501'])
        const { requests } = mockHubspot({ handler: membershipHandler({ members, failFirstRemove: true }) })
        await expect(runAction({ action: removeContactFromListAction, listId: '11' })).rejects.toThrow("HubSpot answered 502 while updating the members of list '11'")
        expect(members.has('501')).toBe(false)
        const rerun = await runAction({ action: removeContactFromListAction, listId: '11' })
        expect(rerun).toMatchObject({ listId: '11', updated: [], discarded: [501], alreadyNotInList: true })
        expect(requests.filter((r) => r.path.endsWith('/memberships/remove'))).toHaveLength(2)
    })

    it('add run twice succeeds both times, the second returning the contact in discarded', async () => {
        const members = new Set<string>()
        mockHubspot({ handler: membershipHandler({ members, failFirstRemove: false }) })
        const first = await runAction({ action: hubSpotListsAddContactAction, listId: '11' })
        const second = await runAction({ action: hubSpotListsAddContactAction, listId: '11' })
        expect(first).toMatchObject({ updated: [501], discarded: [], recordsIdsAdded: ['501'] })
        expect(second).toMatchObject({ updated: [], discarded: [501], recordsIdsAdded: [] })
        expect(members.has('501')).toBe(true)
    })

    it('remove still fails on an unknown email or a list HubSpot does not find, and changes nothing', async () => {
        const members = new Set(['501'])
        const unknown = mockHubspot({ handler: (request) => request.path.startsWith('/crm/v3/objects/contacts/') ? notFound() : membershipHandler({ members, failFirstRemove: false })(request) })
        await expect(runAction({ action: removeContactFromListAction, listId: '11' })).rejects.toThrow("No contact with email 'jane@example.com' was found")
        expect(unknown.requests.some((r) => r.method === 'PUT')).toBe(false)
        vi.restoreAllMocks()
        const missingList = mockHubspot({ handler: membershipHandler({ members, failFirstRemove: false }) })
        await expect(runAction({ action: removeContactFromListAction, listId: '12' })).rejects.toThrow("HubSpot list '12' was not found")
        expect(missingList.requests.some((r) => r.method === 'PUT')).toBe(false)
        expect(members.has('501')).toBe(true)
    })

    it('dropdown shows HubSpot status and message when the list search fails', async () => {
        mockHubspot({ handler: () => ({ status: 403, body: { message: 'missing scope crm.lists.read' } }) })
        await expect(staticListsDropdown.options({ auth: hubspotTestKit.testAuth }, { ...createMockActionContext({ propsValue: {} }), searchValue: undefined })).rejects.toThrow('HubSpot answered 403 while searching lists: missing scope crm.lists.read')
    })

    it('idmapping that answers without a list id fails as no mapping, and an idmapping error shows HubSpot status', async () => {
        const empty = mockHubspot({ handler: (request) => request.path.endsWith('/idmapping') ? ok({ legacyListId: '7' }) : ok(CONTACT_LIST) })
        await expect(runAction({ action: hubSpotListsAddContactAction, listId: 7 })).rejects.toThrow('HubSpot has no current list for the old (v1) list id 7')
        expect(empty.requests.map((r) => r.path)).toEqual(['/crm/lists/2026-09/idmapping'])
        vi.restoreAllMocks()
        const denied = mockHubspot({ handler: (request) => request.path.endsWith('/idmapping') ? { status: 403, body: { message: 'missing scope' } } : ok(CONTACT_LIST) })
        await expect(runAction({ action: hubSpotListsAddContactAction, listId: 7 })).rejects.toThrow('HubSpot answered 403 while looking up saved list id 7: missing scope')
        expect(denied.requests.map((r) => r.path)).toEqual(['/crm/lists/2026-09/idmapping'])
    })

    it('a list read that fails with another status than 404 shows HubSpot status and changes nothing', async () => {
        const { requests } = mockHubspot({ handler: (request) => request.path === '/crm/lists/2026-09/11' ? { status: 401, body: { message: 'expired token' } } : ok({ id: '501' }) })
        await expect(runAction({ action: removeContactFromListAction, listId: '11' })).rejects.toThrow("HubSpot answered 401 while reading list '11': expired token")
        expect(requests.map((r) => r.path)).toEqual(['/crm/lists/2026-09/11'])
    })

    it('a ten-second rate limit answer is retried after a wait, like the HubSpot client does', async () => {
        vi.useFakeTimers()
        let limited = true
        const { requests } = mockHubspot({
            handler: (request) => {
                if (request.path.endsWith('/memberships/add') && limited) {
                    limited = false
                    return { status: 429, body: { policyName: 'TEN_SECONDLY_ROLLING', message: 'You have reached your ten_secondly_rolling limit.' } }
                }
                return standardHandler({ membership: ok({ recordsIdsAdded: ['501'], recordIdsRemoved: [], recordIdsMissing: [] }) })(request)
            },
        })
        const run = runAction({ action: hubSpotListsAddContactAction, listId: '11' })
        await vi.advanceTimersByTimeAsync(10_000)
        await expect(run).resolves.toMatchObject({ updated: [501] })
        expect(requests.filter((r) => r.path.endsWith('/memberships/add'))).toHaveLength(2)
    })

    it('a server error on a read is retried twice and then reported', async () => {
        vi.useFakeTimers()
        const { requests } = mockHubspot({ handler: (request) => request.path.startsWith('/crm/v3/objects/contacts/') ? { status: 503, body: { message: 'unavailable' } } : ok(CONTACT_LIST) })
        const run = runAction({ action: removeContactFromListAction, listId: '11' })
        const outcome = expect(run).rejects.toThrow('HubSpot answered 503 while looking up the contact by email: unavailable')
        await vi.advanceTimersByTimeAsync(1_000)
        await outcome
        expect(requests.filter((r) => r.path.startsWith('/crm/v3/objects/contacts/'))).toHaveLength(3)
        expect(requests.some((r) => r.method === 'PUT')).toBe(false)
    })

    it('a membership change that HubSpot answers with a server error is not sent again, and a daily limit is not retried', async () => {
        const failing = mockHubspot({ handler: (request) => request.path.endsWith('/memberships/remove') ? { status: 504, body: { message: 'gateway timeout' } } : standardHandler({ membership: ok({}) })(request) })
        await expect(runAction({ action: removeContactFromListAction, listId: '11' })).rejects.toThrow("HubSpot answered 504 while updating the members of list '11': gateway timeout")
        expect(failing.requests.filter((r) => r.path.endsWith('/memberships/remove'))).toHaveLength(1)
        vi.restoreAllMocks()
        const daily = mockHubspot({ handler: (request) => request.path.endsWith('/memberships/remove') ? { status: 429, body: { policyName: 'DAILY', message: 'You have reached your daily limit.' } } : standardHandler({ membership: ok({}) })(request) })
        await expect(runAction({ action: removeContactFromListAction, listId: '11' })).rejects.toThrow('HubSpot answered 429')
        expect(daily.requests.filter((r) => r.path.endsWith('/memberships/remove'))).toHaveLength(1)
    })

    it('dropdown retries a server error on the list search but shows a rate limit at once', async () => {
        vi.useFakeTimers()
        let failed = false
        const flaky = mockHubspot({
            handler: () => {
                if (!failed) {
                    failed = true
                    return { status: 502, body: { message: 'bad gateway' } }
                }
                return ok({ lists: [{ listId: '11', name: 'A', objectTypeId: '0-1' }], hasMore: false })
            },
        })
        const options = staticListsDropdown.options({ auth: hubspotTestKit.testAuth }, { ...createMockActionContext({ propsValue: {} }), searchValue: undefined })
        await vi.advanceTimersByTimeAsync(200)
        await expect(options).resolves.toMatchObject({ options: [{ label: 'A', value: 'list:11' }] })
        expect(flaky.requests).toHaveLength(2)
        vi.restoreAllMocks()
        const limited = mockHubspot({ handler: () => ({ status: 429, body: { policyName: 'TEN_SECONDLY_ROLLING', message: 'You have reached your ten_secondly_rolling limit.' } }) })
        await expect(staticListsDropdown.options({ auth: hubspotTestKit.testAuth }, { ...createMockActionContext({ propsValue: {} }), searchValue: undefined })).rejects.toThrow('HubSpot answered 429 while searching lists: You have reached your ten_secondly_rolling limit.')
        expect(limited.requests).toHaveLength(1)
    })

    it('a per-second rate limit on the contact lookup is retried after a second', async () => {
        vi.useFakeTimers()
        let limited = true
        const { requests } = mockHubspot({
            handler: (request) => {
                if (request.path.startsWith('/crm/v3/objects/contacts/') && limited) {
                    limited = false
                    return { status: 429, body: { message: 'You have reached your secondly limit.' } }
                }
                return standardHandler({ membership: ok({ recordsIdsAdded: ['501'], recordIdsRemoved: [], recordIdsMissing: [] }) })(request)
            },
        })
        const run = runAction({ action: hubSpotListsAddContactAction, listId: '11' })
        await vi.advanceTimersByTimeAsync(1_000)
        await expect(run).resolves.toMatchObject({ updated: [501] })
        expect(requests.filter((r) => r.path.startsWith('/crm/v3/objects/contacts/'))).toHaveLength(2)
    })
})
