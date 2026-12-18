import { createRequire } from 'module'
import fs from 'fs'
import path from 'path'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { hubspotTestKit } from './support/hubspot-test-kit'
import { fromObjectTypeAssociationDropdown } from '../src/lib/common/props'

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

describe('PIE-1476 association object-type dropdown without custom schema scope', () => {
    it('still lists standard types when schemas call is refused', async () => {
        handler = () => forbidden
        const prop = fromObjectTypeAssociationDropdown({ displayName: 'From', required: true })
        const result = await hubspotTestKit.dropdownOptions({ prop }).catch(() => ({ options: undefined }))
        expect(result.options?.length ?? 0).toBeGreaterThan(0)
    })
})
