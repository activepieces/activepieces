import { createRequire } from 'module'
import fs from 'fs'
import path from 'path'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { hubspotTestKit } from './support/hubspot-test-kit'
import { customObjectPropertiesDropdown } from '../src/lib/common/props'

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

describe('PIE-1503 custom object property picks wiped', () => {
    it('does not return an empty field set when type is empty', async () => {
        const prop = customObjectPropertiesDropdown({ displayName: 'x', required: false })
        const outcome = await hubspotTestKit.dynamicForm({ prop, input: { customObjectType: undefined } }).then((r) => Object.keys(r).length === 0 ? 'empty' : 'ok', () => 'threw')
        expect(outcome).not.toBe('empty')
    })
})
