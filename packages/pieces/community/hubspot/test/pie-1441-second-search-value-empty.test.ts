import { createRequire } from 'module'
import fs from 'fs'
import path from 'path'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { hubspotTestKit } from './support/hubspot-test-kit'
import { findContactAction } from '../src/lib/actions/find-contact'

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

describe('PIE-1441 second search value empty', () => {
    it('does not silently drop the second condition', async () => {
        handler = () => ({ status: 200, json: { total: 0, results: [] } })
        const outcome = await run({ action: findContactAction, propsValue: { firstSearchPropertyName: 'email', firstSearchPropertyValue: 'a@b.c', secondSearchPropertyName: 'lastname', secondSearchPropertyValue: '' } }).then(() => 'ok', () => 'threw')
        const search = calls.find((c) => c.url.pathname.includes('/search'))
        const filters = search ? JSON.parse(search.body).filterGroups[0].filters : []
        expect(outcome === 'threw' || filters.length === 2).toBe(true)
    })
})
