import { describe, expect, it } from 'vitest'
import { proxyConfig } from '../src/lib/config'

const required = { AP_CREDENTIAL_PROXY_SECRET: 'shared', AP_FRONTEND_URL: 'https://ap.example.test/' }

describe('proxyConfig', () => {
    it('needs only the secret and the app url', () => {
        expect(proxyConfig.load(required)).toEqual({
            secret: 'shared',
            apiUrl: 'https://ap.example.test/api',
            port: 3128,
            mitmPorts: new Set([443]),
            passthroughHosts: [],
            upstreamTlsInsecure: false,
            operatorCa: null,
            blockPrivateNetworks: false,
            ssrfAllowList: [],
        })
    })

    it('reads lists and prefers the internal app url', () => {
        expect(proxyConfig.load({
            ...required,
            AP_CREDENTIAL_PROXY_API_URL: 'http://app:80',
            AP_CREDENTIAL_PROXY_MITM_PORTS: '443, 8443',
            AP_CREDENTIAL_PROXY_PASSTHROUGH_HOSTS: 'Pinned.example.test,*.bank.test',
            AP_NETWORK_MODE: 'STRICT',
            AP_SSRF_ALLOW_LIST: '10.0.0.0/8',
        })).toMatchObject({
            apiUrl: 'http://app:80/api',
            mitmPorts: new Set([443, 8443]),
            passthroughHosts: ['pinned.example.test', '*.bank.test'],
            blockPrivateNetworks: true,
            ssrfAllowList: ['10.0.0.0/8'],
        })
    })

    it.each([
        ['an empty secret', { AP_CREDENTIAL_PROXY_SECRET: ' ' }, 'AP_CREDENTIAL_PROXY_SECRET'],
        ['an invalid port', { AP_CREDENTIAL_PROXY_PORT: 'abc' }, 'AP_CREDENTIAL_PROXY_PORT'],
        ['a CA certificate without its key', { AP_CREDENTIAL_PROXY_CA_CERT_FILE: '/ca.crt' }, 'must be set together'],
    ])('refuses %s', (_name, env, message) => {
        expect(() => proxyConfig.load({ ...required, ...env })).toThrow(message)
    })
})
