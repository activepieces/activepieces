import { createRequire } from 'module'
import fs from 'fs'
import path from 'path'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { hubspotTestKit } from './support/hubspot-test-kit'
import { createMockActionContext } from '../../../framework/src/lib/test'
import { newContactInListTrigger as newContactInListTriggerSource } from '../src/lib/triggers/new-contact-in-list'
import { listStaticListsAction } from '../src/lib/actions/list-static-lists'

const newContactInListTrigger = hubspotTestKit.pollingTrigger({ trigger: newContactInListTriggerSource })

type Handler = ({ body, url }: { body: string, url: URL }) => { status: number, json: unknown }
let handler: Handler
const calls: string[] = []

const hubspotRequire = createRequire(path.resolve(__dirname, '../package.json'))
const sdkRequire = createRequire(fs.realpathSync(hubspotRequire.resolve('@hubspot/api-client')))

function sdkResponse({ status, json }: { status: number, json: unknown }) {
    const text = JSON.stringify(json)
    const headers = new Map<string, string>([['content-type', 'application/json']])
    return {
        status,
        headers: { forEach: (callback: (value: string, key: string) => void) => headers.forEach((value, key) => callback(value, key)) },
        text: async () => text,
        buffer: async () => Buffer.from(text),
    }
}

beforeAll(() => {
    sdkRequire('node-fetch').default = async (input: string, init: { method: string, body?: string }) => {
        const url = new URL(input)
        calls.push(`${init.method} ${url.pathname}`)
        return sdkResponse(handler({ body: init.body ?? '', url }))
    }
})

beforeEach(() => {
    calls.length = 0
})

function isIdInput(value: unknown): value is { id: string } {
    return typeof value === 'object' && value !== null && 'id' in value && typeof value.id === 'string'
}

function inputIds({ body }: { body: string }): string[] {
    const parsed: unknown = JSON.parse(body)
    if (typeof parsed !== 'object' || parsed === null || !('inputs' in parsed) || !Array.isArray(parsed.inputs)) {
        return []
    }
    return parsed.inputs.filter(isIdInput).map((input) => input.id)
}

const auth = hubspotTestKit.testAuth
const LAST_POLL = Date.parse('2026-10-01T00:00:00.000Z')

const lists = [
    { listId: '11', name: 'Newsletter subscribers', objectTypeId: '0-1', processingType: 'MANUAL', processingStatus: 'COMPLETE', listVersion: 1, additionalProperties: {} },
    { listId: '22', name: 'Target accounts', objectTypeId: '0-2', processingType: 'DYNAMIC', processingStatus: 'COMPLETE', listVersion: 1, additionalProperties: {} },
    { listId: '33', name: 'Q4 renewals', objectTypeId: '0-3', processingType: 'DYNAMIC', processingStatus: 'COMPLETE', listVersion: 1, additionalProperties: {} },
]

describe('HubSpot New Contact in List - Contact List dropdown', () => {
    it('offers only contact lists (objectTypeId 0-1), because the trigger treats every member as a contact', async () => {
        const batchReadIds: string[][] = []
        handler = ({ body, url }) => {
            if (url.pathname === '/crm/v3/lists/search') {
                return { status: 200, json: { offset: lists.length, hasMore: false, total: lists.length, lists } }
            }
            if (url.pathname === '/crm/v3/lists/22/memberships/join-order') {
                return { status: 200, json: { results: [{ recordId: '9001', membershipTimestamp: '2026-10-02T10:00:00.000Z' }] } }
            }
            if (url.pathname === '/crm/v3/objects/contacts/batch/read') {
                const ids = inputIds({ body })
                batchReadIds.push(ids)
                return { status: 207, json: { status: 'COMPLETE', results: [], numErrors: ids.length, errors: ids.map((id) => ({ status: 'error', category: 'OBJECT_NOT_FOUND', message: `Could not get some CONTACT objects, they may be deleted or not exist. Check that ids are valid. ${id}`, context: { ids: [id] } })), startedAt: '2026-10-02T10:00:00.000Z', completedAt: '2026-10-02T10:00:00.000Z' } }
            }
            return { status: 404, json: { status: 'error', message: 'not found' } }
        }

        const listProp = newContactInListTrigger.props.listId
        if (!('options' in listProp)) {
            throw new Error('listId must be a dropdown')
        }
        const store = hubspotTestKit.memoryStore()
        const dropdown = await listProp.options({ auth }, hubspotTestKit.pollingContext({ store, propsValue: {} }))
        console.log('PIE-1124 dropdown options:', JSON.stringify(dropdown.options))

        await store.put('lastPoll', LAST_POLL)
        const events = await newContactInListTrigger.run({ ...hubspotTestKit.pollingContext({ store, propsValue: {} }), propsValue: { listId: '22', markdown: undefined, additionalPropertiesToRetrieve: undefined } })
        console.log('PIE-1124 poll of company list 22 -> events:', JSON.stringify(events), 'contacts batch read with company ids:', JSON.stringify(batchReadIds))

        expect(dropdown.options).toEqual([{ label: 'Newsletter subscribers', value: '11' }])
    })

    it('List Lists returns only contact lists', async () => {
        const fetchMock = vi.fn(async () => new Response(JSON.stringify({ offset: lists.length, hasMore: false, total: lists.length, lists }), { status: 200, headers: { 'content-type': 'application/json' } }))
        vi.stubGlobal('fetch', fetchMock)
        try {
            const result = await listStaticListsAction.run({ ...createMockActionContext({ propsValue: { query: undefined, count: undefined, offset: undefined } }), auth, propsValue: { query: undefined, count: undefined, offset: undefined } })
            const returned = hubspotTestKit.field({ value: result, key: 'lists' })
            expect(Array.isArray(returned) ? returned.map((list) => hubspotTestKit.field({ value: list, key: 'listId' })) : returned).toEqual(['11'])
            expect(hubspotTestKit.field({ value: result, key: 'hasMore' })).toBe(false)
            expect(fetchMock).toHaveBeenCalledTimes(1)
        } finally {
            vi.unstubAllGlobals()
        }
    })
})
