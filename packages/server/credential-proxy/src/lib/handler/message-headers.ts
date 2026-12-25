import { IncomingMessage } from 'node:http'
import { isNil } from '@activepieces/core-utils'
import { OutboundHeader } from './credential-substitution'

export const messageHeaders = {
    endToEnd(message: IncomingMessage): OutboundHeader[] {
        const perConnection = new Set((message.headers.connection ?? '').toLowerCase().split(',').map((name) => name.trim()))
        return pairs(message.rawHeaders).filter(({ name }) => {
            const lowerName = name.toLowerCase()
            return !HOP_BY_HOP.has(lowerName) && !perConnection.has(lowerName)
        })
    },
    forUpstream({ request, headers, isUpgrade }: ForUpstreamParams): string[] {
        return flatten([...headers.filter(({ name }) => name.toLowerCase() !== 'expect'), ...framingOf({ request, isUpgrade })])
    },
    forClient({ response, isUpgrade }: { response: IncomingMessage, isUpgrade: boolean }): string[] {
        return flatten([
            ...messageHeaders.endToEnd(response),
            ...(isUpgrade ? upgradeHeaders(response) : []),
        ])
    },
}

function framingOf({ request, isUpgrade }: { request: IncomingMessage, isUpgrade: boolean }): OutboundHeader[] {
    if (isUpgrade) {
        return upgradeHeaders(request)
    }
    if (!isNil(request.headers['transfer-encoding'])) {
        return [{ name: 'Transfer-Encoding', value: 'chunked' }]
    }
    const needsExplicitLength = isNil(request.headers['content-length']) && !METHODS_WITHOUT_BODY.has(request.method ?? 'GET')
    return needsExplicitLength ? [{ name: 'Content-Length', value: '0' }] : []
}

function upgradeHeaders(message: IncomingMessage): OutboundHeader[] {
    return [{ name: 'Connection', value: 'Upgrade' }, { name: 'Upgrade', value: message.headers.upgrade ?? '' }]
}

function pairs(rawHeaders: string[]): OutboundHeader[] {
    return rawHeaders.flatMap((name, index) => (index % 2 === 0 ? [{ name, value: rawHeaders[index + 1] }] : []))
}

function flatten(headers: OutboundHeader[]): string[] {
    return headers.flatMap(({ name, value }) => [name, value])
}

const HOP_BY_HOP = new Set([
    'connection',
    'keep-alive',
    'proxy-authenticate',
    'proxy-authorization',
    'proxy-connection',
    'te',
    'trailer',
    'transfer-encoding',
    'upgrade',
])
const METHODS_WITHOUT_BODY = new Set(['GET', 'HEAD', 'DELETE', 'OPTIONS', 'TRACE'])

type ForUpstreamParams = {
    request: IncomingMessage
    headers: OutboundHeader[]
    isUpgrade: boolean
}
