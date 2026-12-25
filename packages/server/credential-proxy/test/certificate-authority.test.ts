import { X509Certificate } from 'node:crypto'
import tls from 'node:tls'
import { describe, expect, it } from 'vitest'
import { CertificateAuthority, certificateAuthority } from '../src/lib/ca/certificate-authority'
import { generateCa, listen } from './helpers/harness'

describe('certificateAuthority', () => {
    it.each(['api.example.test', '10.1.2.3', '::1'])('issues a certificate for %s that chains to the CA', async (host) => {
        const operatorCa = generateCa()
        const ca = await certificateAuthority.create({ operatorCa })

        expect(new X509Certificate(ca.certPem).fingerprint256).toBe(new X509Certificate(operatorCa.certPem).fingerprint256)
        expect(await handshake({ ca, host })).toBe(true)
    })

    it('reuses the certificate of a host', async () => {
        const ca = await certificateAuthority.create({ operatorCa: generateCa() })

        expect(await ca.contextFor('a.test')).toBe(await ca.contextFor('a.test'))
        expect(await ca.contextFor('a.test')).not.toBe(await ca.contextFor('b.test'))
    })

    it.each([
        ['RSA', ['rsa:2048']],
        ['EC P-384', ['ec', '-pkeyopt', 'ec_paramgen_curve:secp384r1']],
    ])('signs with an operator %s CA', async (_name, keyArgs) => {
        const ca = await certificateAuthority.create({ operatorCa: generateCa({ keyArgs }) })

        expect(await handshake({ ca, host: 'api.example.test' })).toBe(true)
    })

    it('refuses an operator certificate that does not match its key', async () => {
        const { certPem } = generateCa()
        const { keyPem } = generateCa()

        await expect(certificateAuthority.create({ operatorCa: { certPem, keyPem } })).rejects.toThrow('does not match')
    })
})

async function handshake({ ca, host }: { ca: CertificateAuthority, host: string }): Promise<boolean> {
    const secureContext = await ca.contextFor(host)
    const server = tls.createServer({ SNICallback: (_name, done) => done(null, secureContext) })
    server.on('secureConnection', (socket) => socket.on('error', () => undefined))
    const port = await listen(server)
    return new Promise((resolve, reject) => {
        const socket = tls.connect({ port, host: '127.0.0.1', servername: 'sni.test', ca: ca.certPem, checkServerIdentity: (_name, cert) => tls.checkServerIdentity(host, cert) }, () => {
            const { authorized } = socket
            socket.destroy()
            server.close()
            resolve(authorized)
        })
        socket.on('error', reject)
    })
}
