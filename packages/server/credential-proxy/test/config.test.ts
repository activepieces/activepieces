import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { proxyConfig } from '../src/lib/config'

const dir = mkdtempSync(join(tmpdir(), 'credential-proxy-config-'))
const certFile = join(dir, 'ca.pem')
const keyFile = join(dir, 'ca.key')
writeFileSync(certFile, 'cert-pem')
writeFileSync(keyFile, 'key-pem')

const required = {
    AP_CREDENTIAL_PROXY_SECRET: 'shared',
    AP_FRONTEND_URL: 'https://ap.example.test/',
    AP_CREDENTIAL_PROXY_CA_CERT_FILE: certFile,
    AP_CREDENTIAL_PROXY_CA_KEY_FILE: keyFile,
}

afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('proxyConfig', () => {
    it('needs only the secret, the app url and the CA files', () => {
        expect(proxyConfig.load(required)).toEqual({
            secret: 'shared',
            apiUrl: 'https://ap.example.test/api',
            port: 3128,
            mitmPorts: new Set([443]),
            passthroughHosts: [],
            upstreamTlsInsecure: false,
            operatorCa: { certPem: 'cert-pem', keyPem: 'key-pem' },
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
        ['a missing CA certificate', { AP_CREDENTIAL_PROXY_CA_CERT_FILE: '' }, 'AP_CREDENTIAL_PROXY_CA_CERT_FILE'],
        ['a missing CA key', { AP_CREDENTIAL_PROXY_CA_KEY_FILE: '' }, 'AP_CREDENTIAL_PROXY_CA_KEY_FILE'],
    ])('refuses %s', (_name, env, message) => {
        expect(() => proxyConfig.load({ ...required, ...env })).toThrow(message)
    })
})
