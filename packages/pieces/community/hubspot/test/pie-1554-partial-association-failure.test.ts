import { createRequire } from 'module'
import fs from 'fs'
import path from 'path'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { hubspotTestKit } from './support/hubspot-test-kit'
import { createAssociationsAction } from '../src/lib/actions/create-associations'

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

describe('PIE-1554 partial association failure', () => {
    it('counts only successful links and surfaces errors', async () => {
        handler = ({ url }) => {
            if (url.pathname.includes('/labels')) return { status: 200, json: { results: [{ typeId: 279, label: null, category: 'HUBSPOT_DEFINED' }] } }
            return { status: 207, json: { status: 'COMPLETE', numErrors: 1, errors: [{ status: 'error', category: 'OBJECT_NOT_FOUND', message: 'not found', context: {} }], results: [{ fromObjectTypeId: '0-1', fromObjectId: 1, toObjectTypeId: '0-2', toObjectId: 2, labels: [] }], startedAt: '2026-01-01T00:00:00Z', completedAt: '2026-01-01T00:00:00Z' } }
        }
        const result = await run({ action: createAssociationsAction, propsValue: { fromObjectType: 'contacts', fromObjectId: '1', toObjectType: 'companies', associationType: 279, toObjectIds: ['2', '3'] } })
        expect(result.totalAssociations).toBe(1)
    })
})
