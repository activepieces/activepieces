import { createPrivateKey, KeyObject, randomBytes, webcrypto, X509Certificate } from 'node:crypto'
import { isIP } from 'node:net'
import { createSecureContext, SecureContext } from 'node:tls'
import { isNil } from '@activepieces/core-utils'
import * as x509 from '@peculiar/x509'
import { OperatorCa } from '../config'
import { boundedCache } from '../utils/bounded-cache'

export const certificateAuthority = {
    async create({ operatorCa }: { operatorCa: OperatorCa | null }): Promise<CertificateAuthority> {
        const issuer = isNil(operatorCa) ? await generateIssuer() : await loadIssuer(operatorCa)
        const leafKeys = await webcrypto.subtle.generateKey(EC_P256, true, ['sign', 'verify'])
        const leafKeyPem = await privateKeyPem(leafKeys.privateKey)
        const contexts = boundedCache<Promise<SecureContext>>({ maxEntries: MAX_CACHED_LEAVES })
        const certPem = issuer.certificate.toString('pem')
        return {
            certPem,
            contextFor(host) {
                const cached = contexts.get(host)
                if (!isNil(cached)) {
                    return cached
                }
                const context = issueLeaf({ host, issuer, publicKey: leafKeys.publicKey }).then((leaf) => createSecureContext({
                    key: leafKeyPem,
                    cert: `${leaf.toString('pem')}\n${certPem}`,
                }))
                contexts.set({ key: host, value: context, ttlMs: LEAF_CACHE_MS })
                context.catch(() => contexts.delete(host))
                return context
            },
        }
    },
}

async function generateIssuer(): Promise<Issuer> {
    const keys = await webcrypto.subtle.generateKey(EC_P256, true, ['sign', 'verify'])
    const certificate = await x509.X509CertificateGenerator.createSelfSigned({
        serialNumber: serialNumber(),
        name: 'CN=Credential Proxy CA',
        notBefore: new Date(Date.now() - CLOCK_SKEW_MS),
        notAfter: new Date(Date.now() + CA_LIFETIME_MS),
        signingAlgorithm: ECDSA_SHA256,
        keys,
        extensions: [
            new x509.BasicConstraintsExtension(true, 0, true),
            new x509.KeyUsagesExtension(x509.KeyUsageFlags.keyCertSign | x509.KeyUsageFlags.cRLSign, true),
            await x509.SubjectKeyIdentifierExtension.create(keys.publicKey),
        ],
    })
    return { certificate, signingKey: keys.privateKey, signingAlgorithm: ECDSA_SHA256 }
}

async function loadIssuer({ certPem, keyPem }: OperatorCa): Promise<Issuer> {
    const certificate = new x509.X509Certificate(certPem)
    const key = createPrivateKey(keyPem)
    if (!new X509Certificate(certPem).checkPrivateKey(key)) {
        throw new Error('the operator CA certificate does not match its private key')
    }
    if (certificate.getExtension(x509.BasicConstraintsExtension)?.ca !== true) {
        throw new Error('the operator CA certificate is not a certificate authority')
    }
    const { importAlgorithm, signingAlgorithm } = algorithmsOf(key)
    const signingKey = await webcrypto.subtle.importKey('pkcs8', key.export({ type: 'pkcs8', format: 'der' }), importAlgorithm, false, ['sign'])
    return { certificate, signingKey, signingAlgorithm }
}

function algorithmsOf(key: KeyObject): KeyAlgorithms {
    if (key.asymmetricKeyType === 'rsa') {
        const algorithm = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }
        return { importAlgorithm: algorithm, signingAlgorithm: algorithm }
    }
    const curve = NAMED_CURVES[key.asymmetricKeyDetails?.namedCurve ?? '']
    if (key.asymmetricKeyType !== 'ec' || isNil(curve)) {
        throw new Error('the operator CA key must be RSA, or EC on P-256 or P-384')
    }
    return { importAlgorithm: { name: 'ECDSA', namedCurve: curve }, signingAlgorithm: ECDSA_SHA256 }
}

async function issueLeaf({ host, issuer, publicKey }: IssueLeafParams): Promise<x509.X509Certificate> {
    const caExpiry = issuer.certificate.notAfter.getTime()
    return x509.X509CertificateGenerator.create({
        serialNumber: serialNumber(),
        subject: 'CN=Credential Proxy',
        issuer: issuer.certificate.subject,
        notBefore: new Date(Date.now() - CLOCK_SKEW_MS),
        notAfter: new Date(Math.min(Date.now() + LEAF_LIFETIME_MS, caExpiry)),
        signingAlgorithm: issuer.signingAlgorithm,
        publicKey,
        signingKey: issuer.signingKey,
        extensions: [
            new x509.BasicConstraintsExtension(false, undefined, true),
            new x509.KeyUsagesExtension(x509.KeyUsageFlags.digitalSignature, true),
            new x509.ExtendedKeyUsageExtension([x509.ExtendedKeyUsage.serverAuth]),
            new x509.SubjectAlternativeNameExtension([{ type: isIP(host) === 0 ? 'dns' : 'ip', value: host }], true),
            await x509.SubjectKeyIdentifierExtension.create(publicKey),
            await x509.AuthorityKeyIdentifierExtension.create(issuer.certificate.publicKey),
        ],
    })
}

async function privateKeyPem(key: webcrypto.CryptoKey): Promise<string> {
    const der = Buffer.from(await webcrypto.subtle.exportKey('pkcs8', key))
    return createPrivateKey({ key: der, format: 'der', type: 'pkcs8' }).export({ type: 'pkcs8', format: 'pem' }).toString()
}

function serialNumber(): string {
    return `01${randomBytes(15).toString('hex')}`
}

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
const CLOCK_SKEW_MS = HOUR_MS
const CA_LIFETIME_MS = 3650 * DAY_MS
const LEAF_LIFETIME_MS = 7 * DAY_MS
const LEAF_CACHE_MS = DAY_MS
const MAX_CACHED_LEAVES = 2_000
const EC_P256 = { name: 'ECDSA', namedCurve: 'P-256' }
const ECDSA_SHA256 = { name: 'ECDSA', hash: 'SHA-256' }
const NAMED_CURVES: Record<string, string | undefined> = { prime256v1: 'P-256', secp384r1: 'P-384' }

export type CertificateAuthority = {
    certPem: string
    contextFor(host: string): Promise<SecureContext>
}

type SigningAlgorithm = {
    name: string
    hash: string
}

type KeyAlgorithms = {
    importAlgorithm: { name: string, hash: string } | { name: string, namedCurve: string }
    signingAlgorithm: SigningAlgorithm
}

type Issuer = {
    certificate: x509.X509Certificate
    signingKey: webcrypto.CryptoKey
    signingAlgorithm: SigningAlgorithm
}

type IssueLeafParams = {
    host: string
    issuer: Issuer
    publicKey: webcrypto.CryptoKey
}
