import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import http, { IncomingHttpHeaders, IncomingMessage } from 'node:http'
import https from 'node:https'
import net, { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import tls from 'node:tls'
import { ApLogger } from '@activepieces/server-utils'
import { vi } from 'vitest'
import { CertificateAuthority, certificateAuthority } from '../../src/lib/ca/certificate-authority'
import { OperatorCa, ProxyConfig } from '../../src/lib/config'
import { GrantResolution, GrantResolver } from '../../src/lib/grants/grant-resolver'
import { egressGuard } from '../../src/lib/network/egress-guard'
import { proxyServer, RunningProxy } from '../../src/lib/server/proxy-server'

export const GRANT_ID = 'a'.repeat(21)
export const PLACEHOLDER = `apcred1_${GRANT_ID}_000`
export const ENGINE_TOKEN = 'engine-token'
export const UPSTREAM_HOST = 'api.example.test'
export const CONNECTION_EXTERNAL_ID = 'connection-test'

export async function startHarness({ grant, config, blockPrivateNetworks = false }: HarnessParams = {}): Promise<Harness> {
    const upstreamCa = await certificateAuthority.create({ operatorCa: generateCa() })
    const received: ReceivedRequest[] = []
    const handler = (request: IncomingMessage, response: http.ServerResponse): void => {
        const chunks: Buffer[] = []
        request.on('data', (chunk: Buffer) => chunks.push(chunk))
        request.on('end', () => {
            received.push({ method: request.method, url: request.url, headers: request.headers, body: Buffer.concat(chunks).toString() })
            response.writeHead(201, 'Made', ['X-Upstream', 'yes', 'Set-Cookie', 'a=1', 'Set-Cookie', 'b=2', 'X-Bytes', Buffer.from('é中').toString('latin1')])
            response.end(Buffer.from('upstream-body'))
        })
    }
    const upstream = https.createServer({ SNICallback: (name, done) => {
        upstreamCa.contextFor(name).then((context) => done(null, context)).catch((error) => done(error))
    } }, handler)
    upstream.on('upgrade', (request, socket) => {
        received.push({ method: request.method, url: request.url, headers: request.headers, body: '' })
        socket.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n')
        socket.pipe(socket)
    })
    const plain = http.createServer(handler)
    const upstreamPort = await listen(upstream)
    const plainPort = await listen(plain)
    const operatorCa = generateCa()
    const ca = await certificateAuthority.create({ operatorCa })
    const log = fakeLog()
    const grants = { resolve: vi.fn<GrantResolver['resolve']>(async () => grant ?? resolvedGrant({})) }
    const proxy = await proxyServer.start({
        config: { ...baseConfig(operatorCa), mitmPorts: new Set([upstreamPort]), ...config },
        ca,
        grants,
        guard: egressGuard.create({ blockPrivateNetworks, allowList: [], resolveAll: async () => [{ address: '127.0.0.1', family: 4 }] }),
        log,
    })
    return {
        proxy, ca, upstreamCa, log, grants, received, upstreamPort, plainPort,
        close: async () => {
            await proxy.close()
            upstream.closeAllConnections()
            plain.closeAllConnections()
            upstream.close()
            plain.close()
        },
    }
}

export function resolvedGrant({ secret = 'real-secret', allowedHosts = [UPSTREAM_HOST] }: { secret?: string, allowedHosts?: string[] } = {}): GrantResolution {
    return {
        status: 'resolved',
        grant: { grantId: GRANT_ID, pieceName: 'piece-test', fields: [{ index: 0, value: secret }], connectionExternalId: CONNECTION_EXTERNAL_ID, allowedHosts, expiresAt: Date.now() + 60_000 },
    }
}

export async function openTunnel({ harness, host = UPSTREAM_HOST, port, proxyAuthorization = `Bearer ${ENGINE_TOKEN}` }: TunnelParams): Promise<Tunnel> {
    return new Promise((resolve, reject) => {
        const request = http.request({
            port: harness.proxy.port,
            host: '127.0.0.1',
            method: 'CONNECT',
            path: `${host}:${port ?? harness.upstreamPort}`,
            headers: proxyAuthorization === null ? {} : { 'proxy-authorization': proxyAuthorization },
        })
        request.on('connect', (response, socket, head) => resolve({ status: response.statusCode ?? 0, socket, body: head.toString() }))
        request.on('error', reject)
        request.end()
    })
}

export async function openTls({ harness, trust, host = UPSTREAM_HOST, ...rest }: TunnelParams & { trust?: string }): Promise<tls.TLSSocket> {
    const { socket } = await openTunnel({ harness, host, ...rest })
    return new Promise((resolve, reject) => {
        const secure = tls.connect({ socket, servername: host, ca: trust ?? harness.ca.certPem, ALPNProtocols: ['h2', 'http/1.1'] }, () => resolve(secure))
        secure.on('error', reject)
    })
}

export async function send({ harness, path = '/', method = 'GET', headers = {}, body, ...rest }: SendParams): Promise<Reply> {
    const socket = await openTls({ harness, ...rest })
    const reply = await exchange({ options: { createConnection: () => socket, host: rest.host ?? UPSTREAM_HOST, port: harness.upstreamPort, path, method, headers }, body })
    socket.destroy()
    return reply
}

export async function exchange({ options, body }: { options: http.RequestOptions, body?: string }): Promise<Reply> {
    return new Promise((resolve, reject) => {
        const request = http.request(options, (response) => {
            const chunks: Buffer[] = []
            response.on('data', (chunk: Buffer) => chunks.push(chunk))
            response.on('end', () => resolve({ status: response.statusCode ?? 0, statusMessage: response.statusMessage ?? '', headers: response.headers, body: Buffer.concat(chunks).toString() }))
            response.on('error', reject)
        })
        request.on('error', reject)
        request.end(body)
    })
}

export async function listen(server: net.Server): Promise<number> {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    return (server.address() as AddressInfo).port
}

export function fakeLog(): FakeLog {
    const log = { level: 'info', silent: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), fatal: vi.fn(), debug: vi.fn(), trace: vi.fn(), child: () => log }
    return log
}

export function generateCa({ keyArgs = EC_KEY_ARGS }: { keyArgs?: string[] } = {}): OperatorCa {
    const dir = mkdtempSync(join(tmpdir(), 'credential-proxy-ca-'))
    const cert = join(dir, 'ca.pem')
    const key = join(dir, 'ca.key')
    execFileSync('openssl', [
        'req', '-x509', '-newkey', ...keyArgs, '-nodes', '-days', '2',
        '-subj', '/CN=Activepieces Egress CA',
        '-addext', 'basicConstraints=critical,CA:TRUE',
        '-addext', 'keyUsage=critical,keyCertSign,cRLSign',
        '-keyout', key, '-out', cert,
    ], { stdio: 'ignore' })
    const operatorCa = { certPem: readFileSync(cert, 'utf8'), keyPem: readFileSync(key, 'utf8') }
    rmSync(dir, { recursive: true, force: true })
    return operatorCa
}

function baseConfig(operatorCa: OperatorCa): ProxyConfig {
    return {
        secret: 'secret', apiUrl: 'http://unused/api', port: 0, mitmPorts: new Set(), passthroughHosts: [],
        upstreamTlsInsecure: true, operatorCa, blockPrivateNetworks: false, ssrfAllowList: [],
    }
}

const EC_KEY_ARGS = ['ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1']

type FakeLog = ApLogger & { warn: ReturnType<typeof vi.fn>, error: ReturnType<typeof vi.fn> }
type ReceivedRequest = { method?: string, url?: string, headers: IncomingHttpHeaders, body: string }
type Reply = { status: number, statusMessage: string, headers: IncomingHttpHeaders, body: string }
type Tunnel = { status: number, socket: net.Socket, body: string }
type HarnessParams = { grant?: GrantResolution, config?: Partial<ProxyConfig>, blockPrivateNetworks?: boolean }
type TunnelParams = { harness: Harness, host?: string, port?: number, proxyAuthorization?: string | null }
type SendParams = TunnelParams & { path?: string, method?: string, headers?: http.OutgoingHttpHeaders, body?: string }
export type Harness = {
    proxy: RunningProxy
    ca: CertificateAuthority
    upstreamCa: CertificateAuthority
    log: FakeLog
    grants: { resolve: ReturnType<typeof vi.fn<GrantResolver['resolve']>> }
    received: ReceivedRequest[]
    upstreamPort: number
    plainPort: number
    close(): Promise<void>
}
