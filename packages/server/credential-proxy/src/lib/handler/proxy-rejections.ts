import { ServerResponse, STATUS_CODES } from 'node:http'
import { Duplex } from 'node:stream'
import { EgressBlockedError } from '../network/egress-guard'

export const proxyRejections = {
    badRequest: { status: 400, code: 'BAD_PROXY_REQUEST', message: 'The proxy could not understand this request' },
    hostMismatch: { status: 403, code: 'HOST_MISMATCH', message: 'The Host header does not match the host this connection was opened to' },
    missingEngineToken: { status: 403, code: 'ENGINE_TOKEN_MISSING', message: 'The connection credential can only be used from inside a running job' },
    unknownCredential: { status: 403, code: 'CREDENTIAL_UNKNOWN', message: 'The connection credential is unknown, expired or belongs to another job' },
    cleartextCredential: { status: 403, code: 'CLEARTEXT_CREDENTIAL', message: 'Connection credentials are only sent over HTTPS' },
    egressBlocked: { status: 403, code: 'EGRESS_BLOCKED', message: 'The target is a private, loopback or reserved address' },
    resolverUnavailable: { status: 502, code: 'CREDENTIAL_RESOLUTION_FAILED', message: 'The connection credential could not be resolved, try again' },
    hostNotAllowed({ connectionExternalId, host }: { connectionExternalId: string, host: string }): ProxyRejection {
        return { status: 403, code: 'HOST_NOT_ALLOWED', message: `The connection "${connectionExternalId}" does not allow its credential to be sent to ${host}` }
    },
    upstreamFailed(error: NodeJS.ErrnoException): ProxyRejection {
        if (error instanceof EgressBlockedError) {
            return proxyRejections.egressBlocked
        }
        return { status: 502, code: 'UPSTREAM_FAILED', message: `The upstream request failed (${error.code ?? 'unknown error'})` }
    },
    sendResponse({ response, rejection }: { response: ServerResponse, rejection: ProxyRejection }): void {
        if (response.headersSent) {
            response.destroy()
            return
        }
        const body = bodyOf(rejection)
        response.writeHead(rejection.status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), 'connection': 'close' })
        response.end(body)
    },
    sendRaw({ socket, rejection }: { socket: Duplex, rejection: ProxyRejection }): void {
        const body = bodyOf(rejection)
        socket.end([
            `HTTP/1.1 ${rejection.status} ${STATUS_CODES[rejection.status]}`,
            'Content-Type: application/json',
            `Content-Length: ${Buffer.byteLength(body)}`,
            'Connection: close',
            '',
            body,
        ].join('\r\n'))
    },
}

function bodyOf({ code, message }: ProxyRejection): string {
    return JSON.stringify({ code, message })
}

export type ProxyRejection = {
    status: number
    code: string
    message: string
}
