import { createRequire } from 'module'
import fs from 'fs'
import path from 'path'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { hubspotTestKit } from './support/hubspot-test-kit'
import { standardObjectDynamicProperties } from '../src/lib/common/props'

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
const forbidden = { status: 403, json: { status: 'error', category: 'MISSING_SCOPES', message: 'missing scope' } }

describe('PIE-1457 / PIE-1461 object properties form', () => {
    const properties = { results: [
        { name: 'firstname', label: 'First', type: 'string', fieldType: 'text', groupName: 'g', options: [] },
        { name: 'hs_shared_user_ids', label: 'Shared users', type: 'enumeration', fieldType: 'checkbox', groupName: 'g', options: [] },
        { name: 'contract', label: 'Contract', type: 'string', fieldType: 'file', groupName: 'g', options: [] },
    ] }
    const form = () => {
        const prop = standardObjectDynamicProperties('contacts', [])
        return hubspotTestKit.dynamicForm({ prop }).catch((e: Error) => ({ __error: e.message }))
    }
    it('PIE-1457 keeps other fields when the users lookup is refused', async () => {
        handler = ({ url }) => {
            if (url.pathname.includes('/groups')) return { status: 200, json: { results: [{ name: 'g', label: 'G', displayOrder: 0, archived: false }] } }
            if (url.pathname.includes('/properties')) return { status: 200, json: properties }
            return forbidden
        }
        expect(Object.keys(await form())).toContain('firstname')
    })
    it('PIE-1461 lists custom File properties', async () => {
        handler = ({ url }) => {
            if (url.pathname.includes('/groups')) return { status: 200, json: { results: [{ name: 'g', label: 'G', displayOrder: 0, archived: false }] } }
            if (url.pathname.includes('/properties')) return { status: 200, json: properties }
            return { status: 200, json: { results: [] } }
        }
        expect(Object.keys(await form())).toContain('contract')
    })
})
