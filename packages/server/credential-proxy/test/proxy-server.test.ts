import { connect, Socket } from 'node:net'
import { Duplex } from 'node:stream'
import tls from 'node:tls'
import { afterEach, describe, expect, it } from 'vitest'
import { CONNECTION_EXTERNAL_ID, ENGINE_TOKEN, exchange, GRANT_ID, Harness, openTls, openTunnel, PLACEHOLDER, resolvedGrant, send, startHarness, UPSTREAM_HOST } from './helpers/harness'

let harness: Harness

afterEach(async () => {
    await harness.close()
})

const basic = (credentials: string): string => `Basic ${Buffer.from(credentials).toString('base64')}`

describe('credential substitution through the tunnel', () => {
    it('replaces a header placeholder and relays the response untouched', async () => {
        harness = await startHarness()

        const reply = await send({ harness, method: 'POST', path: '/v1/x?a=1', headers: { 'authorization': `Bearer ${PLACEHOLDER}`, 'x-other': 'kept' }, body: 'payload' })

        expect(reply).toMatchObject({ status: 201, statusMessage: 'Made', body: 'upstream-body' })
        expect(reply.headers['set-cookie']).toEqual(['a=1', 'b=2'])
        expect(Buffer.from(String(reply.headers['x-bytes']), 'latin1').toString()).toBe('é中')
        expect(harness.received[0]).toMatchObject({ method: 'POST', url: '/v1/x?a=1', body: 'payload' })
        expect(harness.received[0].headers).toMatchObject({ 'authorization': 'Bearer real-secret', 'x-other': 'kept', 'host': `${UPSTREAM_HOST}:${harness.upstreamPort}` })
        expect(harness.received[0].headers).not.toHaveProperty('proxy-authorization')
        expect(harness.grants.resolve).toHaveBeenCalledWith({ grantId: GRANT_ID, engineToken: ENGINE_TOKEN })
    })

    it('decodes basic auth, substitutes inside it and encodes it again', async () => {
        harness = await startHarness({ grant: resolvedGrant({ secret: 'pässword' }) })

        await send({ harness, headers: { authorization: basic(`josé:${PLACEHOLDER}`) } })

        expect(harness.received[0].headers.authorization).toBe(basic('josé:pässword'))
    })

    it('percent-encodes secrets in the query and in the path', async () => {
        harness = await startHarness({ grant: resolvedGrant({ secret: '12:a/b&c=$&' }) })

        await send({ harness, path: `/bot${PLACEHOLDER}/send?key=${PLACEHOLDER}&x=1` })

        expect(harness.received[0].url).toBe('/bot12:a%2Fb&c=$&/send?key=12%3Aa%2Fb%26c%3D%24%26&x=1')
    })

    it('forwards requests without a placeholder without asking for a grant', async () => {
        harness = await startHarness()

        const reply = await send({ harness, headers: { authorization: 'Bearer own-key' }, proxyAuthorization: null })

        expect(reply.status).toBe(201)
        expect(harness.received[0].headers.authorization).toBe('Bearer own-key')
        expect(harness.grants.resolve).not.toHaveBeenCalled()
    })

    it('keeps chunked bodies framed on methods that rarely carry one', async () => {
        harness = await startHarness()

        await send({ harness, method: 'DELETE', headers: { 'transfer-encoding': 'chunked' }, body: 'gone' })

        expect(harness.received).toHaveLength(1)
        expect(harness.received[0]).toMatchObject({ method: 'DELETE', body: 'gone' })
    })

    it('reads the engine token from basic proxy credentials', async () => {
        harness = await startHarness()

        await send({ harness, headers: { 'x-key': PLACEHOLDER }, proxyAuthorization: basic(`engine:${ENGINE_TOKEN}`) })

        expect(harness.received[0].headers['x-key']).toBe('real-secret')
        expect(harness.grants.resolve).toHaveBeenCalledWith({ grantId: GRANT_ID, engineToken: ENGINE_TOKEN })
    })

    it('substitutes in a websocket handshake and then relays frames both ways', async () => {
        harness = await startHarness()
        const socket = await openTls({ harness })
        const chunks: string[] = []
        socket.on('data', (chunk) => chunks.push(chunk.toString()))

        socket.write(`GET /ws HTTP/1.1\r\nHost: ${UPSTREAM_HOST}:${harness.upstreamPort}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nX-Key: ${PLACEHOLDER}\r\n\r\n`)
        await expect.poll(() => chunks.join('')).toContain('101 Switching Protocols')
        socket.write('ping-frame')
        await expect.poll(() => chunks.join('')).toContain('ping-frame')

        expect(harness.received[0].headers['x-key']).toBe('real-secret')
        socket.destroy()
    })
})

describe('clients that do not wait for the tunnel to open', () => {
    it('keeps bytes sent together with CONNECT on a raw tunnel', async () => {
        harness = await startHarness()
        const socket = connect(harness.proxy.port, '127.0.0.1')
        const chunks: string[] = []
        socket.on('data', (chunk) => chunks.push(chunk.toString()))

        socket.write(`CONNECT ${UPSTREAM_HOST}:${harness.plainPort} HTTP/1.1\r\n\r\nGET /eager HTTP/1.1\r\nHost: x\r\n\r\n`)

        await expect.poll(() => chunks.join('')).toContain('upstream-body')
        expect(harness.received[0].url).toBe('/eager')
        socket.destroy()
    })

    it('keeps a TLS handshake sent together with CONNECT', async () => {
        harness = await startHarness()
        const socket = connect(harness.proxy.port, '127.0.0.1')
        const prologue = `CONNECT ${UPSTREAM_HOST}:${harness.upstreamPort} HTTP/1.1\r\nProxy-Authorization: Bearer ${ENGINE_TOKEN}\r\n\r\n`
        const eager = eagerTransport({ socket, prologue })

        const secure = tls.connect({ socket: eager, servername: UPSTREAM_HOST, ca: harness.ca.certPem })
        const reply = await exchange({ options: { createConnection: () => secure, host: UPSTREAM_HOST, port: harness.upstreamPort, headers: { 'x-key': PLACEHOLDER } } })

        expect(reply.status).toBe(201)
        expect(harness.received[0].headers['x-key']).toBe('real-secret')
        socket.destroy()
    })
})

describe('refusals', () => {
    const withKey = { headers: { 'x-key': PLACEHOLDER } }

    it.each([
        ['a host the connection does not list', ['api.other.test']],
        ['every host when the connection lists none', []],
    ])('refuses %s', async (_name, allowedHosts) => {
        harness = await startHarness({ grant: resolvedGrant({ allowedHosts }) })

        const reply = await send({ harness, ...withKey })

        expect(reply.status).toBe(403)
        expect(JSON.parse(reply.body)).toMatchObject({ code: 'HOST_NOT_ALLOWED', message: expect.stringContaining(CONNECTION_EXTERNAL_ID) })
        expect(JSON.parse(reply.body).message).toContain(UPSTREAM_HOST)
        expect(harness.received).toHaveLength(0)
        expect(harness.log.warn.mock.calls[0][0]).toMatchObject({ connection: { externalId: CONNECTION_EXTERNAL_ID }, upstream: { host: UPSTREAM_HOST } })
        expect(JSON.stringify(harness.log.warn.mock.calls)).not.toContain('real-secret')
    })

    it('allows a host matched by a wildcard entry', async () => {
        harness = await startHarness({ grant: resolvedGrant({ allowedHosts: ['*.example.test'] }) })

        await send({ harness, ...withKey })

        expect(harness.received).toHaveLength(1)
    })

    it('refuses a Host header naming somewhere other than the tunnel destination', async () => {
        harness = await startHarness()

        const reply = await send({ harness, headers: { ...withKey.headers, host: 'attacker.test' } })

        expect(JSON.parse(reply.body).code).toBe('HOST_MISMATCH')
        expect(harness.received).toHaveLength(0)
    })

    it.each([
        ['no engine token', { proxyAuthorization: null }, resolvedGrant({}), 403, 'ENGINE_TOKEN_MISSING'],
        ['a rejected grant', {}, { status: 'rejected' as const }, 403, 'CREDENTIAL_UNKNOWN'],
        ['an unreachable app', {}, { status: 'unavailable' as const }, 502, 'CREDENTIAL_RESOLUTION_FAILED'],
    ])('refuses %s', async (_name, tunnel, grant, status, code) => {
        harness = await startHarness({ grant })

        const reply = await send({ harness, ...withKey, ...tunnel })

        expect(reply.status).toBe(status)
        expect(JSON.parse(reply.body).code).toBe(code)
        expect(harness.received).toHaveLength(0)
    })

    it('refuses a placeholder whose field the grant no longer has', async () => {
        harness = await startHarness()

        const reply = await send({ harness, headers: { 'x-key': PLACEHOLDER.replace(/000$/, '007') } })

        expect(JSON.parse(reply.body).code).toBe('CREDENTIAL_UNKNOWN')
    })

    it('does not send a secret that would break out of its header', async () => {
        harness = await startHarness({ grant: resolvedGrant({ secret: 'a\r\nX-Injected: 1' }) })

        const reply = await send({ harness, ...withKey })

        expect(reply.status).toBe(502)
        expect(reply.body).not.toContain('Injected')
        expect(harness.received).toHaveLength(0)
    })

    it('verifies the upstream certificate by default', async () => {
        harness = await startHarness({ config: { upstreamTlsInsecure: false } })

        const reply = await send({ harness, ...withKey })

        expect(reply.status).toBe(502)
        expect(harness.received).toHaveLength(0)
    })
})

describe('raw tunnels', () => {
    it('does not intercept passthrough hosts', async () => {
        harness = await startHarness({ config: { passthroughHosts: ['*.example.test'] } })

        const socket = await openTls({ harness, trust: harness.upstreamCa.certPem })
        await exchange({ options: { createConnection: () => socket, host: UPSTREAM_HOST, headers: { 'x-key': PLACEHOLDER } } })
        socket.destroy()

        expect(harness.received[0].headers['x-key']).toBe(PLACEHOLDER)
        expect(harness.grants.resolve).not.toHaveBeenCalled()
    })

    it('does not intercept ports outside the interception list', async () => {
        harness = await startHarness({ config: { mitmPorts: new Set([443]) } })

        const socket = await openTls({ harness, trust: harness.upstreamCa.certPem })

        expect(socket.authorized).toBe(true)
        socket.destroy()
    })

    it('answers 502 when the target refuses the connection', async () => {
        harness = await startHarness()

        expect((await openTunnel({ harness, port: 1 })).status).toBe(502)
    })
})

describe('private network blocking', () => {
    it('blocks names that resolve to a private address, tunnelled or intercepted', async () => {
        harness = await startHarness({ blockPrivateNetworks: true })

        const intercepted = await send({ harness })
        const raw = await openTunnel({ harness, port: harness.plainPort })

        expect(JSON.parse(intercepted.body).code).toBe('EGRESS_BLOCKED')
        expect(raw.status).toBe(403)
        expect(harness.received).toHaveLength(0)
    })

    it.each(['127.0.0.1', '169.254.169.254', '[::1]'])('blocks the address %s', async (host) => {
        harness = await startHarness({ blockPrivateNetworks: true })

        expect((await openTunnel({ harness, host })).status).toBe(403)
    })
})

describe('plain http', () => {
    it.each([
        ['a header', '/', { 'x-key': PLACEHOLDER }],
        ['basic auth', '/', { authorization: basic(`u:${PLACEHOLDER}`) }],
        ['the query', `/?k=${PLACEHOLDER}`, {}],
    ])('refuses a placeholder in %s', async (_name, path, headers) => {
        harness = await startHarness()

        const reply = await exchange({ options: { host: '127.0.0.1', port: harness.proxy.port, path: `http://${UPSTREAM_HOST}:${harness.plainPort}${path}`, headers } })

        expect(JSON.parse(reply.body).code).toBe('CLEARTEXT_CREDENTIAL')
        expect(harness.received).toHaveLength(0)
    })

    it('forwards a request that carries no placeholder', async () => {
        harness = await startHarness()

        const reply = await exchange({ options: { host: '127.0.0.1', port: harness.proxy.port, path: `http://${UPSTREAM_HOST}:${harness.plainPort}/p?q=1` } })

        expect(reply.status).toBe(201)
        expect(harness.received[0].url).toBe('/p?q=1')
    })
})

describe('local endpoints', () => {
    it('serves health and the CA certificate', async () => {
        harness = await startHarness()
        const get = (path: string) => exchange({ options: { host: '127.0.0.1', port: harness.proxy.port, path } })

        expect(await get('/healthz')).toMatchObject({ status: 200, body: '{"status":"ok"}' })
        expect(await get('/ca.crt')).toMatchObject({ status: 200, body: harness.ca.certPem })
        expect((await get('/other')).status).toBe(404)
    })

    it('survives clients that disconnect in the middle of a handshake', async () => {
        harness = await startHarness()
        const { socket } = await openTunnel({ harness })
        socket.write('not tls at all')
        socket.destroy()
        connect(harness.proxy.port, '127.0.0.1').on('error', () => undefined).end('CONNECT nonsense HTTP/1.1\r\n\r\n')

        expect((await send({ harness })).status).toBe(201)
    })
})

function eagerTransport({ socket, prologue }: { socket: Socket, prologue: string }): Duplex {
    const established = 'HTTP/1.1 200 Connection Established\r\n\r\n'
    let pendingPrologue = Buffer.from(prologue)
    let skip = established.length
    const transport = new Duplex({
        read: () => undefined,
        write: (chunk: Buffer, _encoding, done) => {
            socket.write(Buffer.concat([pendingPrologue, chunk]), done)
            pendingPrologue = Buffer.alloc(0)
        },
    })
    socket.on('data', (chunk: Buffer) => {
        const payload = chunk.subarray(skip)
        skip = Math.max(0, skip - chunk.length)
        if (payload.length > 0) {
            transport.push(payload)
        }
    })
    return transport
}
