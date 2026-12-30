import http from 'node:http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { grantResolver } from '../src/lib/grants/grant-resolver'
import { fakeLog, GRANT_ID, listen } from './helpers/harness'

let server: http.Server
let apiUrl: string
let status: number
let expiresAt: number
let requests: { authorization?: string, url?: string, body: unknown }[]

beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    status = 200
    requests = []
    expiresAt = Date.now() + 3_600_000
    server = http.createServer(async (request, response) => {
        const chunks: Buffer[] = []
        for await (const chunk of request) {
            chunks.push(chunk)
        }
        requests.push({ authorization: request.headers.authorization, url: request.url, body: JSON.parse(Buffer.concat(chunks).toString()) })
        response.writeHead(status, { 'content-type': 'application/json' })
        response.end(JSON.stringify({ grantId: GRANT_ID, fields: [{ index: 0, value: 's' }], connectionExternalId: 'c', allowedHosts: [], expiresAt }))
    })
    apiUrl = `http://127.0.0.1:${await listen(server)}/api`
})

afterEach(() => {
    vi.useRealTimers()
    server.closeAllConnections()
    server.close()
})

const request = { grantId: GRANT_ID, engineToken: 'job-1' }
const create = () => grantResolver.create({ apiUrl, secret: 'shared', log: fakeLog() })

describe('grantResolver', () => {
    it('authenticates with the shared secret and asks once for concurrent and repeated use', async () => {
        const resolver = create()

        const results = await Promise.all([resolver.resolve(request), resolver.resolve(request)])
        await resolver.resolve(request)

        expect(results.map((result) => result.status)).toEqual(['resolved', 'resolved'])
        expect(requests).toEqual([{ authorization: 'Bearer apcp_shared', url: '/api/v1/credential-proxy/grants/resolve', body: request }])
    })

    it('never answers one job from the cache of another', async () => {
        const resolver = create()
        await resolver.resolve(request)
        status = 404

        expect(await resolver.resolve({ ...request, engineToken: 'job-2' })).toEqual({ status: 'rejected' })
        expect(requests).toHaveLength(2)
    })

    it('asks again after a minute so refreshed tokens are picked up', async () => {
        const resolver = create()
        await resolver.resolve(request)
        vi.setSystemTime(Date.now() + 60_001)
        await resolver.resolve(request)

        expect(requests).toHaveLength(2)
    })

    it('does not keep a grant past its own expiry', async () => {
        expiresAt = Date.now() + 1_000
        const resolver = create()
        await resolver.resolve(request)
        vi.setSystemTime(Date.now() + 1_001)
        await resolver.resolve(request)

        expect(requests).toHaveLength(2)
    })

    it('remembers a rejection for five seconds only', async () => {
        status = 404
        const resolver = create()
        await resolver.resolve(request)
        await resolver.resolve(request)
        expect(requests).toHaveLength(1)
        vi.setSystemTime(Date.now() + 5_001)
        status = 200

        expect((await resolver.resolve(request)).status).toBe('resolved')
    })

    it('does not remember failures of the app', async () => {
        status = 401
        const resolver = create()
        expect(await resolver.resolve(request)).toEqual({ status: 'unavailable' })
        status = 200

        expect((await resolver.resolve(request)).status).toBe('resolved')
    })
})
