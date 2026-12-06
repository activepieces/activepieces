import { createSamlClient, invalidateSamlClientCache } from '../../../../../../src/app/ee/authentication/saml-authn/saml-client'

describe('createSamlClient', () => {
    it('reuses the cached client while the setup stays the same', async () => {
        const first = await createSamlClient({ platformId: 'reuse', samlProvider: setupFor({ host: 'okta.test' }), acsUrl: ACS_URL })
        const second = await createSamlClient({ platformId: 'reuse', samlProvider: setupFor({ host: 'okta.test' }), acsUrl: ACS_URL })

        expect(second).toBe(first)
    })

    it('builds a new client when the setup changed without anyone clearing the cache', async () => {
        const before = await createSamlClient({ platformId: 'changed', samlProvider: setupFor({ host: 'okta.test' }), acsUrl: ACS_URL })
        const after = await createSamlClient({ platformId: 'changed', samlProvider: setupFor({ host: 'azure.test' }), acsUrl: ACS_URL })

        expect(after).not.toBe(before)
        expect(new URL(before.getLoginUrl()).host).toBe('okta.test')
        expect(new URL(after.getLoginUrl()).host).toBe('azure.test')
    })

    it('builds a new client when the sign-in URL changed', async () => {
        const before = await createSamlClient({ platformId: 'acs', samlProvider: setupFor({ host: 'okta.test' }), acsUrl: ACS_URL })
        const after = await createSamlClient({ platformId: 'acs', samlProvider: setupFor({ host: 'okta.test' }), acsUrl: 'https://other.example.com/api/v1/authn/saml/acs' })

        expect(after).not.toBe(before)
    })

    it('builds a new client after the cache is cleared even when the setup is the same', async () => {
        const before = await createSamlClient({ platformId: 'resaved', samlProvider: setupFor({ host: 'okta.test' }), acsUrl: ACS_URL })
        invalidateSamlClientCache('resaved')
        const after = await createSamlClient({ platformId: 'resaved', samlProvider: setupFor({ host: 'okta.test' }), acsUrl: ACS_URL })

        expect(after).not.toBe(before)
    })

    it('keeps one client per platform', async () => {
        const acme = await createSamlClient({ platformId: 'acme', samlProvider: setupFor({ host: 'okta.test' }), acsUrl: ACS_URL })
        const globex = await createSamlClient({ platformId: 'globex', samlProvider: setupFor({ host: 'azure.test' }), acsUrl: ACS_URL })

        expect(new URL(acme.getLoginUrl()).host).toBe('okta.test')
        expect(new URL(globex.getLoginUrl()).host).toBe('azure.test')
    })
})

function setupFor({ host }: { host: string }) {
    return {
        idpMetadata: `<EntityDescriptor xmlns="urn:oasis:names:tc:SAML:2.0:metadata" entityID="https://${host}/idp"><IDPSSODescriptor WantAuthnRequestsSigned="false" protocolSupportEnumeration="urn:oasis:names:tc:SAML:2.0:protocol"><NameIDFormat>urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress</NameIDFormat><SingleSignOnService Binding="urn:oasis:names:tc:SAML:2.0:bindings:HTTP-Redirect" Location="https://${host}/sso"/></IDPSSODescriptor></EntityDescriptor>`,
        idpCertificate: 'not-used-for-login-requests',
    }
}

const ACS_URL = 'https://cloud.example.com/api/v1/authn/saml/acs'
