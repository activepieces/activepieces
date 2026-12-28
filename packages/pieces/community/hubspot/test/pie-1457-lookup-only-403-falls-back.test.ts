import { createRequire } from 'module'
import fs from 'fs'
import path from 'path'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { httpClient } from '@activepieces/pieces-common'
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

afterEach(() => { vi.restoreAllMocks() })

const auth = hubspotTestKit.testAuth
const groups = { status: 200, json: { results: [{ name: 'g', label: 'G', displayOrder: 0, archived: false }] } }
const properties = { status: 200, json: { results: [
    { name: 'firstname', label: 'First', type: 'string', fieldType: 'text', groupName: 'g', options: [] },
    { name: 'hs_shared_user_ids', label: 'Users', type: 'enumeration', fieldType: 'checkbox', groupName: 'g', options: [] },
    { name: 'deal_currency_code', label: 'Currency', type: 'enumeration', fieldType: 'select', groupName: 'g', options: [] },
] } }
const lookupError = (status: number) => ({ status, json: { status: 'error', category: status === 401 ? 'INVALID_AUTHENTICATION' : 'ERROR', message: `status ${status}` } })
const form = () => hubspotTestKit.dynamicForm({ prop: standardObjectDynamicProperties('deals', []) })
const routeSdk = (status: number) => {
    handler = ({ url }) => {
        if (url.pathname.includes('/groups')) return groups
        if (url.pathname.includes('/properties')) return properties
        return lookupError(status)
    }
}
const mockCurrencies = (status: number) =>
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(Object.assign(new Error(`status ${status}`), { response: { status, body: {} } }))

describe('PIE-1457 lookup fallback only on 403', () => {
    it('403 on users and currencies gives text fields', async () => {
        routeSdk(403)
        mockCurrencies(403)
        const result = await form()
        expect(result.hs_shared_user_ids.type).toBe('SHORT_TEXT')
        expect(result.deal_currency_code.type).toBe('SHORT_TEXT')
    })
    it('401 on the users lookup surfaces instead of a text field', async () => {
        routeSdk(401)
        mockCurrencies(403)
        await expect(form()).rejects.toBeTruthy()
    })
    it('500 on the users lookup surfaces', async () => {
        routeSdk(500)
        mockCurrencies(403)
        await expect(form()).rejects.toBeTruthy()
    })
    it('401 on the currencies lookup surfaces', async () => {
        routeSdk(403)
        mockCurrencies(401)
        await expect(form()).rejects.toBeTruthy()
    })
})
