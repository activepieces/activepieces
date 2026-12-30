import http, { IncomingMessage, ServerResponse } from 'node:http'
import net, { AddressInfo, isIP } from 'node:net'
import { Duplex } from 'node:stream'
import tls, { TLSSocket } from 'node:tls'
import { isNil, tryCatch } from '@activepieces/core-utils'
import { ApLogger } from '@activepieces/server-utils'
import { CertificateAuthority } from '../ca/certificate-authority'
import { ProxyConfig } from '../config'
import { GrantResolver } from '../grants/grant-resolver'
import { credentialGate } from '../handler/credential-gate'
import { credentialSubstitution, OutboundHead } from '../handler/credential-substitution'
import { messageHeaders } from '../handler/message-headers'
import { ProxyRejection, proxyRejections } from '../handler/proxy-rejections'
import { Destination, upstreamClient } from '../handler/upstream-client'
import { EgressGuard } from '../network/egress-guard'
import { HostAndPort, hostUtils } from '../network/host-utils'
import { joinSockets } from '../network/join-sockets'
import { engineTokenHeader } from './engine-token'

export const proxyServer = {
    async start({ config, ca, grants, guard, log }: StartParams): Promise<RunningProxy> {
        const gate = credentialGate.create({ grants, log })
        const upstream = upstreamClient.create({ guard, tlsInsecure: config.upstreamTlsInsecure })
        const tunnels = new WeakMap<Duplex, Tunnel>()
        const openSockets = new Set<net.Socket>()

        const admitTunnelled = async (request: IncomingMessage): Promise<AdmittedRequest | ProxyRejection> => {
            const tunnel = tunnels.get(request.socket)
            const target = request.url ?? ''
            if (isNil(tunnel) || !target.startsWith('/')) {
                return proxyRejections.badRequest
            }
            const admission = await gate.admit({
                head: { target, headers: messageHeaders.endToEnd(request) },
                hostHeader: request.headers.host,
                destination: tunnel,
                engineToken: tunnel.engineToken,
            })
            if (!admission.admitted) {
                return admission.rejection
            }
            const servername = isIP(tunnel.host) !== 0 && request.socket instanceof TLSSocket ? request.socket.servername || undefined : undefined
            return { head: admission.head, destination: { host: tunnel.host, port: tunnel.port, secure: true, servername } }
        }

        const decrypted = http.createServer(SERVER_OPTIONS, (request, response) => {
            admitTunnelled(request).then((result) => {
                if ('code' in result) {
                    proxyRejections.sendResponse({ response, rejection: result })
                    return
                }
                upstream.forward({ request, response, ...result })
            }).catch((error) => failRequest({ response, error, log }))
        })
        decrypted.on('upgrade', (request, socket, clientHead) => {
            socket.on('error', () => socket.destroy())
            admitTunnelled(request).then((result) => {
                if ('code' in result) {
                    proxyRejections.sendRaw({ socket, rejection: result })
                    return
                }
                upstream.forwardUpgrade({ request, socket, clientHead, ...result })
            }).catch((error) => {
                log.error({ error }, 'Credential proxy failed to handle an upgrade')
                socket.destroy()
            })
        })

        const interceptTls = async ({ socket, tunnel }: { socket: net.Socket, tunnel: Tunnel }): Promise<void> => {
            const { data: secureContext, error } = await tryCatch(() => ca.contextFor(tunnel.host))
            if (error) {
                log.error({ error, upstream: { host: tunnel.host } }, 'Credential proxy could not issue a certificate')
                proxyRejections.sendRaw({ socket, rejection: proxyRejections.badRequest })
                return
            }
            socket.write(CONNECTION_ESTABLISHED)
            const secureSocket = new tls.TLSSocket(socket, {
                isServer: true,
                secureContext,
                ALPNProtocols: ['http/1.1'],
                SNICallback: (servername, callback) => {
                    ca.contextFor(hostUtils.normalize(servername)).then((context) => callback(null, context)).catch((cause) => callback(cause))
                },
            })
            secureSocket.on('error', (cause) => {
                log.debug({ error: cause, upstream: { host: tunnel.host } }, 'Intercepted TLS connection failed')
                secureSocket.destroy()
            })
            socket.on('close', () => secureSocket.destroy())
            tunnels.set(secureSocket, tunnel)
            decrypted.emit('connection', secureSocket)
        }

        const server = http.createServer(SERVER_OPTIONS, (request, response) => {
            const url = request.url ?? ''
            if (url.startsWith('/')) {
                serveLocal({ url, response, caPem: ca.certPem })
                return
            }
            const outbound = parseCleartext(request)
            if (isNil(outbound)) {
                proxyRejections.sendResponse({ response, rejection: proxyRejections.badRequest })
                return
            }
            if (credentialSubstitution.findPlaceholders(outbound.head).length > 0) {
                proxyRejections.sendResponse({ response, rejection: proxyRejections.cleartextCredential })
                return
            }
            if (guard.isBlockedAddress(outbound.destination.host)) {
                proxyRejections.sendResponse({ response, rejection: proxyRejections.egressBlocked })
                return
            }
            upstream.forward({ request, response, ...outbound })
        })
        server.on('connection', (socket) => {
            openSockets.add(socket)
            socket.on('close', () => openSockets.delete(socket))
        })
        server.on('connect', (request: IncomingMessage, socket: net.Socket, clientHead: Buffer) => {
            socket.on('error', () => socket.destroy())
            const target = PORT_SUFFIX.test(request.url ?? '') ? hostUtils.parseAuthority({ authority: request.url ?? '', defaultPort: 443 }) : null
            if (isNil(target)) {
                proxyRejections.sendRaw({ socket, rejection: proxyRejections.badRequest })
                return
            }
            if (guard.isBlockedAddress(target.host)) {
                proxyRejections.sendRaw({ socket, rejection: proxyRejections.egressBlocked })
                return
            }
            if (clientHead.length > 0) {
                socket.unshift(clientHead)
            }
            if (!config.mitmPorts.has(target.port) || hostUtils.matchesAny({ host: target.host, patterns: config.passthroughHosts })) {
                openRawTunnel({ socket, target, guard })
                return
            }
            interceptTls({ socket, tunnel: { ...target, engineToken: engineTokenHeader.read(request.headers['proxy-authorization']) } }).catch((error) => {
                log.error({ error }, 'Credential proxy failed to intercept a connection')
                socket.destroy()
            })
        })

        await new Promise<void>((resolve, reject) => {
            server.once('error', reject)
            server.listen(config.port, resolve)
        })
        return {
            port: (server.address() as AddressInfo).port,
            async close() {
                const closed = new Promise<void>((resolve) => server.close(() => resolve()))
                openSockets.forEach((socket) => socket.destroy())
                upstream.close()
                await closed
            },
        }
    },
}

function openRawTunnel({ socket, target, guard }: { socket: net.Socket, target: HostAndPort, guard: EgressGuard }): void {
    const upstream = net.connect({ host: target.host, port: target.port, lookup: guard.lookup, allowHalfOpen: true, noDelay: true, keepAlive: true })
    const abandon = (): void => {
        upstream.destroy()
    }
    const refuse = (error: Error): void => proxyRejections.sendRaw({ socket, rejection: proxyRejections.upstreamFailed(error) })
    socket.on('close', abandon)
    upstream.once('error', refuse)
    upstream.once('connect', () => {
        upstream.off('error', refuse)
        socket.write(CONNECTION_ESTABLISHED)
        joinSockets(socket, upstream)
    })
}

function serveLocal({ url, response, caPem }: { url: string, response: ServerResponse, caPem: string }): void {
    switch (url) {
        case '/healthz':
            response.writeHead(200, { 'content-type': 'application/json' }).end('{"status":"ok"}')
            return
        case '/ca.crt':
            response.writeHead(200, { 'content-type': 'application/x-pem-file', 'cache-control': 'no-store' }).end(caPem)
            return
        default:
            response.writeHead(404).end()
    }
}

function parseCleartext(request: IncomingMessage): AdmittedRequest | null {
    const match = ABSOLUTE_HTTP_URL.exec(request.url ?? '')
    const destination = isNil(match) ? null : hostUtils.parseAuthority({ authority: match[1], defaultPort: 80 })
    if (isNil(match) || isNil(destination)) {
        return null
    }
    return {
        head: { target: match[2].startsWith('/') ? match[2] : `/${match[2]}`, headers: messageHeaders.endToEnd(request) },
        destination: { ...destination, secure: false, servername: undefined },
    }
}

function failRequest({ response, error, log }: { response: ServerResponse, error: unknown, log: ApLogger }): void {
    log.error({ error }, 'Credential proxy failed to handle a request')
    proxyRejections.sendResponse({ response, rejection: proxyRejections.resolverUnavailable })
}

const CONNECTION_ESTABLISHED = 'HTTP/1.1 200 Connection Established\r\n\r\n'
const PORT_SUFFIX = /:\d+$/
const ABSOLUTE_HTTP_URL = /^http:\/\/([^/?#]+)([^#]*)/i
const SERVER_OPTIONS = { requestTimeout: 0, keepAliveTimeout: 65_000, maxHeaderSize: 64 * 1024 }

export type RunningProxy = {
    port: number
    close(): Promise<void>
}

type Tunnel = HostAndPort & {
    engineToken: string | null
}

type AdmittedRequest = {
    head: OutboundHead
    destination: Destination
}

type StartParams = {
    config: ProxyConfig
    ca: CertificateAuthority
    grants: GrantResolver
    guard: EgressGuard
    log: ApLogger
}
