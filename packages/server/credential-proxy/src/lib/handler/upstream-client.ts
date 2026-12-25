import http, { ClientRequest, IncomingMessage, ServerResponse } from 'node:http'
import https from 'node:https'
import { Duplex, pipeline } from 'node:stream'
import { isNil, tryCatchSync } from '@activepieces/core-utils'
import { EgressGuard } from '../network/egress-guard'
import { HostAndPort } from '../network/host-utils'
import { joinSockets } from '../network/join-sockets'
import { OutboundHead } from './credential-substitution'
import { messageHeaders } from './message-headers'
import { proxyRejections } from './proxy-rejections'

export const upstreamClient = {
    create({ guard, tlsInsecure }: CreateParams): UpstreamClient {
        const agentOptions = { keepAlive: true, timeout: IDLE_SOCKET_MS, lookup: guard.lookup }
        const agents = {
            http: new http.Agent(agentOptions),
            https: new https.Agent({ ...agentOptions, rejectUnauthorized: !tlsInsecure }),
        }
        const open = ({ request, head, destination, isUpgrade }: OpenParams): ClientRequest => {
            const options = {
                method: request.method,
                host: destination.host,
                port: destination.port,
                path: head.target,
                headers: messageHeaders.forUpstream({ request, headers: head.headers, isUpgrade }),
            }
            return destination.secure
                ? https.request({ ...options, agent: agents.https, servername: destination.servername })
                : http.request({ ...options, agent: agents.http })
        }
        return {
            forward({ request, response, head, destination }) {
                const { data: upstream, error } = tryCatchSync(() => open({ request, head, destination, isUpgrade: false }))
                if (error) {
                    proxyRejections.sendResponse({ response, rejection: proxyRejections.upstreamFailed(error) })
                    return
                }
                upstream.on('error', (cause) => proxyRejections.sendResponse({ response, rejection: proxyRejections.upstreamFailed(cause) }))
                upstream.on('response', (upstreamResponse) => relayResponse({ upstreamResponse, response }))
                upstream.on('close', () => request.resume())
                response.on('close', () => upstream.destroy())
                request.on('error', () => upstream.destroy())
                request.pipe(upstream)
            },
            forwardUpgrade({ request, socket, clientHead, head, destination }) {
                const { data: upstream, error } = tryCatchSync(() => open({ request, head, destination, isUpgrade: true }))
                if (error) {
                    proxyRejections.sendRaw({ socket, rejection: proxyRejections.upstreamFailed(error) })
                    return
                }
                const abandon = (): void => {
                    upstream.destroy()
                }
                socket.on('close', abandon)
                upstream.on('error', (cause) => proxyRejections.sendRaw({ socket, rejection: proxyRejections.upstreamFailed(cause) }))
                upstream.on('response', (upstreamResponse) => {
                    socket.write(rawHead({ response: upstreamResponse, isUpgrade: false }), 'latin1')
                    pipeline(upstreamResponse, socket, () => undefined)
                })
                upstream.on('upgrade', (upstreamResponse, upstreamSocket, upstreamHead) => {
                    socket.off('close', abandon)
                    socket.write(rawHead({ response: upstreamResponse, isUpgrade: true }), 'latin1')
                    socket.write(upstreamHead)
                    upstreamSocket.write(clientHead)
                    joinSockets(socket, upstreamSocket)
                })
                upstream.end()
            },
            close() {
                agents.http.destroy()
                agents.https.destroy()
            },
        }
    },
}

function relayResponse({ upstreamResponse, response }: { upstreamResponse: IncomingMessage, response: ServerResponse }): void {
    response.sendDate = false
    response.writeHead(upstreamResponse.statusCode ?? 502, upstreamResponse.statusMessage, messageHeaders.forClient({ response: upstreamResponse, isUpgrade: false }))
    response.write('', 'latin1')
    pipeline(upstreamResponse, response, (error) => {
        if (!isNil(error)) {
            response.destroy()
        }
    })
}

function rawHead({ response, isUpgrade }: { response: IncomingMessage, isUpgrade: boolean }): string {
    const flat = messageHeaders.forClient({ response, isUpgrade })
    const lines = flat.flatMap((name, index) => (index % 2 === 0 ? [`${name}: ${flat[index + 1]}`] : []))
    return [
        `HTTP/1.1 ${response.statusCode} ${response.statusMessage}`,
        ...lines,
        ...(isUpgrade ? [] : ['Connection: close']),
        '',
        '',
    ].join('\r\n')
}

const IDLE_SOCKET_MS = 4_000

export type Destination = HostAndPort & {
    secure: boolean
    servername: string | undefined
}

export type UpstreamClient = {
    forward(params: ForwardParams): void
    forwardUpgrade(params: ForwardUpgradeParams): void
    close(): void
}

type ForwardParams = {
    request: IncomingMessage
    response: ServerResponse
    head: OutboundHead
    destination: Destination
}

type ForwardUpgradeParams = {
    request: IncomingMessage
    socket: Duplex
    clientHead: Buffer
    head: OutboundHead
    destination: Destination
}

type OpenParams = {
    request: IncomingMessage
    head: OutboundHead
    destination: Destination
    isUpgrade: boolean
}

type CreateParams = {
    guard: EgressGuard
    tlsInsecure: boolean
}
