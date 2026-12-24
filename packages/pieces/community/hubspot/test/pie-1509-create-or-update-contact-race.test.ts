import { createRequire } from 'module'
import fs from 'fs'
import path from 'path'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { hubspotTestKit } from './support/hubspot-test-kit'
import { createOrUpdateContactAction } from '../src/lib/actions/create-or-update-contact'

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

const auth = hubspotTestKit.testAuth
const run = ({ action, propsValue }: { action: object; propsValue: Record<string, unknown> }) => hubspotTestKit.runAction({ action, propsValue })

const contact = { id: '7', properties: { email: 'a@b.c' }, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', archived: false }
const notFound = { status: 404, json: { status: 'error', category: 'OBJECT_NOT_FOUND', message: 'not found' } }
const conflict = { status: 409, json: { status: 'error', category: 'CONFLICT', message: 'Contact already exists. Existing ID: 7' } }

describe('PIE-1509 create-or-update contact without the search-index race', () => {
    it('updates by email directly, without the search index', async () => {
        handler = () => ({ status: 200, json: contact })
        await run({ action: createOrUpdateContactAction, propsValue: { email: 'a@b.c', objectProperties: { firstname: 'A' } } })
        expect(calls.map((c) => `${c.method} ${c.url.pathname}`)).toEqual(['PATCH /crm/v3/objects/contacts/a%40b.c'])
        expect(calls[0].url.searchParams.get('idProperty')).toBe('email')
    })
    it('creates when the email is unknown', async () => {
        handler = ({ method }) => (method === 'PATCH' ? notFound : { status: 201, json: contact })
        await run({ action: createOrUpdateContactAction, propsValue: { email: 'a@b.c', objectProperties: { firstname: 'A' } } })
        expect(calls.map((c) => c.method)).toEqual(['PATCH', 'POST'])
        expect(JSON.parse(calls[1].body).properties).toEqual({ firstname: 'A', email: 'a@b.c' })
    })
    it('a parallel run that created the contact first turns the create into an update', async () => {
        let patches = 0
        handler = ({ method }) => {
            if (method === 'PATCH') return ++patches === 1 ? notFound : { status: 200, json: contact }
            return conflict
        }
        const result = await run({ action: createOrUpdateContactAction, propsValue: { email: 'a@b.c', objectProperties: { firstname: 'A' } } })
        expect(calls.map((c) => c.method)).toEqual(['PATCH', 'POST', 'PATCH'])
        expect(result.id).toBe('7')
    })
})
