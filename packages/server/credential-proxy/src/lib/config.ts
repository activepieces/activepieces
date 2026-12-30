import { readFileSync } from 'node:fs'
import { NetworkMode } from '@activepieces/core-execution'
import { isNil } from '@activepieces/core-utils'

export const proxyConfig = {
    load(env: NodeJS.ProcessEnv): ProxyConfig {
        return {
            secret: readOrThrow({ env, prop: CredentialProxyProp.SECRET }),
            apiUrl: apiUrlOf(env),
            port: portOf({ raw: read({ env, prop: CredentialProxyProp.PORT }) ?? DEFAULT_PORT, prop: CredentialProxyProp.PORT }),
            mitmPorts: new Set(csv(read({ env, prop: CredentialProxyProp.MITM_PORTS }) ?? DEFAULT_MITM_PORTS)
                .map((raw) => portOf({ raw, prop: CredentialProxyProp.MITM_PORTS }))),
            passthroughHosts: csv(read({ env, prop: CredentialProxyProp.PASSTHROUGH_HOSTS })).map((host) => host.toLowerCase()),
            upstreamTlsInsecure: read({ env, prop: CredentialProxyProp.UPSTREAM_TLS_INSECURE }) === 'true',
            operatorCa: operatorCaOf(env),
            blockPrivateNetworks: read({ env, prop: CredentialProxyProp.NETWORK_MODE }) === NetworkMode.STRICT,
            ssrfAllowList: csv(read({ env, prop: CredentialProxyProp.SSRF_ALLOW_LIST })),
        }
    },
}

function apiUrlOf(env: NodeJS.ProcessEnv): string {
    const origin = read({ env, prop: CredentialProxyProp.API_URL }) ?? readOrThrow({ env, prop: CredentialProxyProp.FRONTEND_URL })
    return `${origin.replace(/\/+$/, '')}/api`
}

function operatorCaOf(env: NodeJS.ProcessEnv): OperatorCa | null {
    const certFile = read({ env, prop: CredentialProxyProp.CA_CERT_FILE })
    const keyFile = read({ env, prop: CredentialProxyProp.CA_KEY_FILE })
    if (isNil(certFile) && isNil(keyFile)) {
        return null
    }
    if (isNil(certFile) || isNil(keyFile)) {
        throw new Error(`${CredentialProxyProp.CA_CERT_FILE} and ${CredentialProxyProp.CA_KEY_FILE} must be set together`)
    }
    return { certPem: readFileSync(certFile, 'utf8'), keyPem: readFileSync(keyFile, 'utf8') }
}

function portOf({ raw, prop }: { raw: string, prop: CredentialProxyProp }): number {
    const port = Number(raw)
    if (!Number.isInteger(port) || port < 0 || port > 65535) {
        throw new Error(`Environment variable ${prop} has an invalid port: ${raw}`)
    }
    return port
}

function csv(raw: string | undefined): string[] {
    return (raw ?? '').split(',').map((entry) => entry.trim()).filter((entry) => entry.length > 0)
}

function read({ env, prop }: ReadParams): string | undefined {
    const value = env[prop]?.trim()
    return isNil(value) || value.length === 0 ? undefined : value
}

function readOrThrow({ env, prop }: ReadParams): string {
    const value = read({ env, prop })
    if (isNil(value)) {
        throw new Error(`Environment variable ${prop} is not set`)
    }
    return value
}

const DEFAULT_PORT = '3128'
const DEFAULT_MITM_PORTS = '443'

export enum CredentialProxyProp {
    SECRET = 'AP_CREDENTIAL_PROXY_SECRET',
    PORT = 'AP_CREDENTIAL_PROXY_PORT',
    API_URL = 'AP_CREDENTIAL_PROXY_API_URL',
    FRONTEND_URL = 'AP_FRONTEND_URL',
    UPSTREAM_TLS_INSECURE = 'AP_CREDENTIAL_PROXY_UPSTREAM_TLS_INSECURE',
    CA_CERT_FILE = 'AP_CREDENTIAL_PROXY_CA_CERT_FILE',
    CA_KEY_FILE = 'AP_CREDENTIAL_PROXY_CA_KEY_FILE',
    PASSTHROUGH_HOSTS = 'AP_CREDENTIAL_PROXY_PASSTHROUGH_HOSTS',
    MITM_PORTS = 'AP_CREDENTIAL_PROXY_MITM_PORTS',
    NETWORK_MODE = 'AP_NETWORK_MODE',
    SSRF_ALLOW_LIST = 'AP_SSRF_ALLOW_LIST',
}

export type OperatorCa = {
    certPem: string
    keyPem: string
}

export type ProxyConfig = {
    secret: string
    apiUrl: string
    port: number
    mitmPorts: Set<number>
    passthroughHosts: string[]
    upstreamTlsInsecure: boolean
    operatorCa: OperatorCa | null
    blockPrivateNetworks: boolean
    ssrfAllowList: string[]
}

type ReadParams = {
    env: NodeJS.ProcessEnv
    prop: CredentialProxyProp
}
