import dns from 'node:dns'
import { isIP, LookupFunction } from 'node:net'
import { isNil, ssrfIpClassifier } from '@activepieces/core-utils'

export const egressGuard = {
    create({ blockPrivateNetworks, allowList, resolveAll = systemResolveAll }: CreateParams): EgressGuard {
        const isBlocked = (ip: string): boolean => blockPrivateNetworks && ssrfIpClassifier.isBlockedIp({ ip, allowList })
        return {
            isBlockedAddress: (host) => isIP(host) !== 0 && isBlocked(host),
            lookup: (hostname, options, callback) => {
                resolveAll({ hostname, options }).then((addresses) => {
                    const blocked = addresses.find(({ address }) => isBlocked(address))
                    if (!isNil(blocked)) {
                        callback(new EgressBlockedError(hostname), '', 0)
                        return
                    }
                    if (options.all) {
                        callback(null, addresses)
                        return
                    }
                    callback(null, addresses[0].address, addresses[0].family)
                }).catch((error: NodeJS.ErrnoException) => callback(error, '', 0))
            },
        }
    },
}

async function systemResolveAll({ hostname, options }: ResolveAllParams): Promise<dns.LookupAddress[]> {
    return dns.promises.lookup(hostname, { ...options, all: true })
}

export class EgressBlockedError extends Error {
    constructor(host: string) {
        super(`${host} resolves to a private, loopback or reserved address`)
        this.name = 'EgressBlockedError'
    }
}

export type EgressGuard = {
    isBlockedAddress(host: string): boolean
    lookup: LookupFunction
}

type ResolveAllParams = {
    hostname: string
    options: dns.LookupOptions
}

type CreateParams = {
    blockPrivateNetworks: boolean
    allowList: string[]
    resolveAll?: (params: ResolveAllParams) => Promise<dns.LookupAddress[]>
}
