import { SecureContext } from 'node:tls'

export type CertificateAuthority = {
    certPem: string
    contextFor(host: string): Promise<SecureContext>
}
