import { execFileSync } from 'node:child_process'
import { X509Certificate } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import tls from 'node:tls'
import { afterAll, describe, expect, it } from 'vitest'
import { CertificateAuthority, certificateAuthority } from '../src/lib/ca/certificate-authority'
import { listen } from './helpers/harness'

const dir = mkdtempSync(join(tmpdir(), 'credential-proxy-ca-'))

afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('certificateAuthority', () => {
    it.each(['api.example.test', '10.1.2.3', '::1'])('issues a certificate for %s that chains to the CA', async (host) => {
        const ca = await certificateAuthority.create({ operatorCa: null })

        expect(new X509Certificate(ca.certPem).ca).toBe(true)
        expect(await handshake({ ca, host })).toBe(true)
    })

    it('reuses the certificate of a host', async () => {
        const ca = await certificateAuthority.create({ operatorCa: null })

        expect(await ca.contextFor('a.test')).toBe(await ca.contextFor('a.test'))
        expect(await ca.contextFor('a.test')).not.toBe(await ca.contextFor('b.test'))
    })

    it.each([
        ['RSA', ['-newkey', 'rsa:2048']],
        ['EC', ['-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1']],
    ])('signs with an operator %s CA', async (name, keyArgs) => {
        const operatorCa = generateCa({ name, keyArgs })
        const ca = await certificateAuthority.create({ operatorCa })

        expect(await handshake({ ca, host: 'api.example.test' })).toBe(true)
    })

    it('refuses an operator certificate that does not match its key', async () => {
        const keyArgs = ['-newkey', 'rsa:2048']
        const { certPem } = generateCa({ name: 'one', keyArgs })
        const { keyPem } = generateCa({ name: 'two', keyArgs })

        await expect(certificateAuthority.create({ operatorCa: { certPem, keyPem } })).rejects.toThrow('does not match')
    })
})

function generateCa({ name, keyArgs }: { name: string, keyArgs: string[] }): { certPem: string, keyPem: string } {
    const cert = join(dir, `${name}.crt`)
    const key = join(dir, `${name}.key`)
    execFileSync('openssl', ['req', '-x509', ...keyArgs, '-nodes', '-days', '2', '-subj', `/CN=${name}/O=Test`, '-keyout', key, '-out', cert], { stdio: 'ignore' })
    return { certPem: readFileSync(cert, 'utf8'), keyPem: readFileSync(key, 'utf8') }
}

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
