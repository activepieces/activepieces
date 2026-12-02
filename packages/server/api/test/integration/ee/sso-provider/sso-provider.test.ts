import { resolveTxt } from 'dns/promises'
import { apId } from '@activepieces/core-utils'
import { ApplicationEvent, ApplicationEventName, SsoDomainVerification, SsoDomainVerificationRecordType, SsoDomainVerificationStatus, SsoProvider, SsoProviderProtocol, SsoProviderStatus } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { Not } from 'typeorm'
import { auditLogRepo } from '../../../../src/app/ee/audit-logs/audit-event-service'
import { emailDomainRepo } from '../../../../src/app/ee/authentication/email-domain/email-domain.service'
import { invalidateSamlClientCache } from '../../../../src/app/ee/authentication/saml-authn/saml-client'
import { ssoProviderRepo } from '../../../../src/app/ee/authentication/sso-provider/sso-provider.service'
import { platformRepo } from '../../../../src/app/platform/platform.service'
import { createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

vi.mock('dns/promises', () => ({
    resolveTxt: vi.fn(),
}))

vi.mock('../../../../src/app/ee/authentication/saml-authn/saml-client', () => ({
    SAML_SP_ENTITY_ID: 'Activepieces',
    invalidateSamlClientCache: vi.fn(),
    createSamlClient: async () => ({
        getLoginUrl: () => 'https://idp.example.com/sso',
        parseAndValidateLoginResponse: async () => ({
            email: 'sso-user@sso-off.example.com',
            firstName: 'Sso',
            lastName: 'User',
        }),
    }),
}))

let app: FastifyInstance

beforeAll(async () => {
    app = await setupTestEnvironment({ fresh: true })
})

afterAll(async () => {
    await teardownTestEnvironment()
})

describe('SSO providers API', () => {
    describe('GET /v1/sso-providers', () => {
        it('lists the SAML provider without its configuration', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-list.example.com' }) })

            const response = await ctx.get(SSO_PROVIDERS)

            expect(response.statusCode).toBe(StatusCodes.OK)
            expect(response.json()).toEqual([expect.objectContaining({ protocol: SsoProviderProtocol.SAML, status: SsoProviderStatus.ENABLED })])
            expect(response.json()[0].config).toBeUndefined()
        })

        it('refuses a platform without the SSO plan', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: false } })

            const response = await ctx.get(SSO_PROVIDERS)

            expect(response.statusCode).toBe(StatusCodes.PAYMENT_REQUIRED)
        })
    })

    describe('POST /v1/sso-providers', () => {
        it('sets SAML up and turns it on', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: withDomain({ domain: 'ssop-create.example.com', status: SsoDomainVerificationStatus.VERIFIED }) })

            const response = await ctx.post(SSO_PROVIDERS, { protocol: SsoProviderProtocol.SAML, config: SAML })

            expect(response.statusCode).toBe(StatusCodes.CREATED)
            expect(await findProviderWithConfig(ctx.platform.id)).toEqual(expect.objectContaining({ status: SsoProviderStatus.ENABLED, config: { ...SAML, spEntityId: 'Activepieces' } }))
            expect(await readLiveSaml(ctx.platform.id)).toEqual(SAML)
        })

        it('refuses a second provider', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-second.example.com' }) })

            const response = await ctx.post(SSO_PROVIDERS, { protocol: SsoProviderProtocol.SAML, config: SAML })

            expect(response.statusCode).toBe(StatusCodes.CONFLICT)
            expect(await ssoProviderRepo().countBy({ platformId: ctx.platform.id })).toBe(1)
        })
    })

    describe('POST /v1/sso-providers/:id', () => {
        it('turning SAML off keeps its setup', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-off.example.com' }) })
            const provider = await findProviderWithConfig(ctx.platform.id)

            const response = await ctx.post(`${SSO_PROVIDERS}/${provider.id}`, { status: SsoProviderStatus.DISABLED })

            expect(response.statusCode).toBe(StatusCodes.OK)
            expect(await findProviderWithConfig(ctx.platform.id)).toEqual(expect.objectContaining({ status: SsoProviderStatus.DISABLED, config: { ...SAML, spEntityId: 'Activepieces' } }))
            expect(await readLiveSaml(ctx.platform.id)).toBeNull()
        })

        it('turns SAML back on with the kept setup', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-back-on.example.com' }) })
            const provider = await findProviderWithConfig(ctx.platform.id)
            await ctx.post(`${SSO_PROVIDERS}/${provider.id}`, { status: SsoProviderStatus.DISABLED })

            const response = await ctx.post(`${SSO_PROVIDERS}/${provider.id}`, { status: SsoProviderStatus.ENABLED })

            expect(response.statusCode).toBe(StatusCodes.OK)
            expect(response.json().status).toBe(SsoProviderStatus.ENABLED)
            expect(await readLiveSaml(ctx.platform.id)).toEqual(SAML)
        })

        it('saves a new setup while SAML is off without turning it on', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-edit-off.example.com' }) })
            const provider = await findProviderWithConfig(ctx.platform.id)
            await ctx.post(`${SSO_PROVIDERS}/${provider.id}`, { status: SsoProviderStatus.DISABLED })
            const rotated = { ...SAML, idpCertificate: 'rotated-certificate' }

            await ctx.post(`${SSO_PROVIDERS}/${provider.id}`, { config: rotated })

            expect(await findProviderWithConfig(ctx.platform.id)).toEqual(expect.objectContaining({ status: SsoProviderStatus.DISABLED, config: { ...rotated, spEntityId: 'Activepieces' } }))
            expect(await readLiveSaml(ctx.platform.id)).toBeNull()
        })

        it('refuses turning SAML on without a verified domain', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-pending-on.example.com', status: SsoDomainVerificationStatus.PENDING_VERIFICATION }) })
            const provider = await findProviderWithConfig(ctx.platform.id)
            await ctx.post(`${SSO_PROVIDERS}/${provider.id}`, { status: SsoProviderStatus.DISABLED })

            const response = await ctx.post(`${SSO_PROVIDERS}/${provider.id}`, { status: SsoProviderStatus.ENABLED })

            expect(response.statusCode).toBe(StatusCodes.CONFLICT)
            expect((await findProviderWithConfig(ctx.platform.id)).status).toBe(SsoProviderStatus.DISABLED)
            expect(await readLiveSaml(ctx.platform.id)).toBeNull()
        })

        it('refuses an update with nothing to change', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-empty.example.com' }) })
            const provider = await findProviderWithConfig(ctx.platform.id)

            const response = await ctx.post(`${SSO_PROVIDERS}/${provider.id}`, {})

            expect(response.statusCode).toBe(StatusCodes.BAD_REQUEST)
            expect(await readLiveSaml(ctx.platform.id)).toEqual(SAML)
        })

        it('refuses a draft provider and leaves SAML on', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-draft-update.example.com' }) })
            const draftId = await saveDraftProvider(ctx.platform.id)

            const response = await ctx.post(`${SSO_PROVIDERS}/${draftId}`, { status: SsoProviderStatus.DISABLED })

            expect(response.statusCode).toBe(StatusCodes.NOT_FOUND)
            expect(await readLiveSaml(ctx.platform.id)).toEqual(SAML)
        })

        it('records SAML being turned off and on', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true, auditLogEnabled: true }, platform: samlPlatform({ domain: 'ssop-audit-toggle.example.com' }) })
            const provider = await findProviderWithConfig(ctx.platform.id)

            await ctx.post(`${SSO_PROVIDERS}/${provider.id}`, { status: SsoProviderStatus.DISABLED })
            await ctx.post(`${SSO_PROVIDERS}/${provider.id}`, { status: SsoProviderStatus.ENABLED })

            await vi.waitFor(async () => {
                expect(await samlActions(ctx.platform.id)).toEqual([ApplicationEventName.SSO_DISABLED, ApplicationEventName.SAML_ENABLED])
            }, { timeout: 5000, interval: 50 })
        })
    })

    describe('DELETE /v1/sso-providers/:id', () => {
        it('removing the SAML setup deletes it', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-remove.example.com' }) })
            const provider = await findProviderWithConfig(ctx.platform.id)

            const response = await ctx.delete(`${SSO_PROVIDERS}/${provider.id}`)

            expect(response.statusCode).toBe(StatusCodes.OK)
            expect(await ssoProviderRepo().countBy({ platformId: ctx.platform.id })).toBe(0)
            expect(await readLiveSaml(ctx.platform.id)).toBeNull()
        })

        it('refuses a draft provider and leaves SAML on', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-draft-remove.example.com' }) })
            const draftId = await saveDraftProvider(ctx.platform.id)

            const response = await ctx.delete(`${SSO_PROVIDERS}/${draftId}`)

            expect(response.statusCode).toBe(StatusCodes.NOT_FOUND)
            expect(await readLiveSaml(ctx.platform.id)).toEqual(SAML)
            expect(await ssoProviderRepo().countBy({ platformId: ctx.platform.id })).toBe(2)
        })

        it('refuses another platform\'s provider', async () => {
            const owner = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-owner.example.com' }) })
            const provider = await findProviderWithConfig(owner.platform.id)
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true } })

            const response = await ctx.delete(`${SSO_PROVIDERS}/${provider.id}`)

            expect(response.statusCode).toBe(StatusCodes.NOT_FOUND)
            expect(await ssoProviderRepo().countBy({ platformId: owner.platform.id })).toBe(1)
        })
    })

    describe('keeping the provider in step with the platform', () => {
        it('shows SAML off when the platform turned it off without the provider', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-drift-off.example.com' }) })
            await platformRepo().update({ id: ctx.platform.id }, { federatedAuthProviders: { saml: null } })

            const response = await ctx.get(SSO_PROVIDERS)

            expect(response.json()).toEqual([expect.objectContaining({ status: SsoProviderStatus.DISABLED })])
            expect((await findProviderWithConfig(ctx.platform.id)).config).toEqual({ ...SAML, spEntityId: 'Activepieces' })
        })

        it('shows SAML on with the platform\'s setup when the platform turned it on without the provider', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-drift-on.example.com' }) })
            await turnSamlOff(ctx)
            await platformRepo().update({ id: ctx.platform.id }, { federatedAuthProviders: { saml: ROTATED_SAML } })

            const response = await ctx.get(SSO_PROVIDERS)

            expect(response.json()).toEqual([expect.objectContaining({ status: SsoProviderStatus.ENABLED })])
            expect((await findProviderWithConfig(ctx.platform.id)).config).toEqual({ ...ROTATED_SAML, spEntityId: 'Activepieces' })
        })

        it('keeps the platform\'s newer setup when removing the last domain turns SAML off', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-drift-domain.example.com' }) })
            await platformRepo().update({ id: ctx.platform.id }, { federatedAuthProviders: { saml: ROTATED_SAML } })
            const emailDomain = await emailDomainRepo().findOneByOrFail({ platformId: ctx.platform.id })

            await ctx.delete(`/v1/email-domains/${emailDomain.id}`)

            expect(await findProviderWithConfig(ctx.platform.id)).toEqual(expect.objectContaining({ status: SsoProviderStatus.DISABLED, config: { ...ROTATED_SAML, spEntityId: 'Activepieces' } }))
        })

        it('keeps the platform\'s newer setup when SAML is cleared on the platform', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-drift-clear.example.com' }) })
            await platformRepo().update({ id: ctx.platform.id }, { federatedAuthProviders: { saml: ROTATED_SAML } })

            await ctx.post(`/v1/platforms/${ctx.platform.id}`, { federatedAuthProviders: { saml: null } })

            expect(await findProviderWithConfig(ctx.platform.id)).toEqual(expect.objectContaining({ status: SsoProviderStatus.DISABLED, config: { ...ROTATED_SAML, spEntityId: 'Activepieces' } }))
        })

        it('saves the platform\'s setup turned off when SAML is cleared without a provider', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-drift-norow.example.com' }) })
            await ssoProviderRepo().delete({ platformId: ctx.platform.id })

            await ctx.post(`/v1/platforms/${ctx.platform.id}`, { federatedAuthProviders: { saml: null } })

            expect(await findProviderWithConfig(ctx.platform.id)).toEqual(expect.objectContaining({ status: SsoProviderStatus.DISABLED, config: { ...SAML, spEntityId: 'Activepieces' } }))
        })

        it('keeps the platform\'s newer setup through turning SAML off and on', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-drift-setup.example.com' }) })
            const provider = await findProviderWithConfig(ctx.platform.id)
            await platformRepo().update({ id: ctx.platform.id }, { federatedAuthProviders: { saml: ROTATED_SAML } })

            await ctx.post(`${SSO_PROVIDERS}/${provider.id}`, { status: SsoProviderStatus.DISABLED })
            await ctx.post(`${SSO_PROVIDERS}/${provider.id}`, { status: SsoProviderStatus.ENABLED })

            expect(await readLiveSaml(ctx.platform.id)).toEqual(ROTATED_SAML)
        })

        it('leaves the provider alone when both stores hold a null mapping and an unknown key', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-stray-keys.example.com' }) })
            await addStrayKeysToBothStores(ctx.platform.id)
            const before = await findProviderWithConfig(ctx.platform.id)
            vi.mocked(invalidateSamlClientCache).mockClear()

            const first = await ctx.get(SSO_PROVIDERS)
            const second = await ctx.get(SSO_PROVIDERS)

            expect(first.json()).toEqual([expect.objectContaining({ status: SsoProviderStatus.ENABLED })])
            expect(second.json()).toEqual([expect.objectContaining({ status: SsoProviderStatus.ENABLED })])
            expect(await findProviderWithConfig(ctx.platform.id)).toEqual(before)
            expect(invalidateSamlClientCache).not.toHaveBeenCalled()
        })

        it('leaves the provider alone when only the platform holds a null mapping and an unknown key', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-stray-live.example.com' }) })
            await addStrayKeysToPlatform(ctx.platform.id)
            const before = await findProviderWithConfig(ctx.platform.id)
            vi.mocked(invalidateSamlClientCache).mockClear()

            await ctx.get(SSO_PROVIDERS)

            expect(await findProviderWithConfig(ctx.platform.id)).toEqual(before)
            expect(invalidateSamlClientCache).not.toHaveBeenCalled()
        })

        it('leaves the provider alone when both stores hold the same attribute mapping', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-mapping-same.example.com' }) })
            await ctx.post(`/v1/platforms/${ctx.platform.id}`, { federatedAuthProviders: { saml: MAPPED_SAML } })
            const before = await findProviderWithConfig(ctx.platform.id)
            vi.mocked(invalidateSamlClientCache).mockClear()

            await ctx.get(SSO_PROVIDERS)
            await ctx.get(SSO_PROVIDERS)

            expect(before.config).toEqual({ ...MAPPED_SAML, spEntityId: 'Activepieces' })
            expect(await findProviderWithConfig(ctx.platform.id)).toEqual(before)
            expect(invalidateSamlClientCache).not.toHaveBeenCalled()
        })

        it('takes the platform\'s attribute mapping when only the platform has one', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-mapping-added.example.com' }) })
            await platformRepo().update({ id: ctx.platform.id }, { federatedAuthProviders: { saml: MAPPED_SAML } })
            vi.mocked(invalidateSamlClientCache).mockClear()

            await ctx.get(SSO_PROVIDERS)

            expect((await findProviderWithConfig(ctx.platform.id)).config).toEqual({ ...MAPPED_SAML, spEntityId: 'Activepieces' })
            expect(invalidateSamlClientCache).toHaveBeenCalledTimes(1)
        })

        it('drops the attribute mapping when the platform removed it', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-mapping-removed.example.com' }) })
            await ctx.post(`/v1/platforms/${ctx.platform.id}`, { federatedAuthProviders: { saml: MAPPED_SAML } })
            await platformRepo().update({ id: ctx.platform.id }, { federatedAuthProviders: { saml: SAML } })

            await ctx.get(SSO_PROVIDERS)

            expect((await findProviderWithConfig(ctx.platform.id)).config).toEqual({ ...SAML, spEntityId: 'Activepieces' })
        })

        it('takes the platform\'s changed attribute mapping', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-mapping-changed.example.com' }) })
            await ctx.post(`/v1/platforms/${ctx.platform.id}`, { federatedAuthProviders: { saml: MAPPED_SAML } })
            const remapped = { ...SAML, attributeMapping: { ...MAPPED_SAML.attributeMapping, email: 'mail' } }
            await platformRepo().update({ id: ctx.platform.id }, { federatedAuthProviders: { saml: remapped } })

            await ctx.get(SSO_PROVIDERS)

            expect((await findProviderWithConfig(ctx.platform.id)).config).toEqual({ ...remapped, spEntityId: 'Activepieces' })
        })

        it('still takes a rotated certificate when both stores hold an unknown key', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-stray-rotated.example.com' }) })
            await addStrayKeysToBothStores(ctx.platform.id)
            await platformRepo().query(
                'UPDATE "platform" SET "federatedAuthProviders" = jsonb_set("federatedAuthProviders", \'{saml,idpCertificate}\', to_jsonb($2::text)) WHERE "id" = $1',
                [ctx.platform.id, ROTATED_SAML.idpCertificate],
            )

            await ctx.get(SSO_PROVIDERS)

            expect((await findProviderWithConfig(ctx.platform.id)).config).toEqual(expect.objectContaining({ idpCertificate: ROTATED_SAML.idpCertificate }))
        })
    })

    describe('SAML sign-in while SAML is off', () => {
        it('SAML login refuses while SAML is off', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-login-off.example.com' }) })
            await turnSamlOff(ctx)

            const response = await app.inject({ method: 'GET', url: `/api/v1/authn/saml/login?platformId=${ctx.platform.id}` })

            expect(response.statusCode).toBe(StatusCodes.UNAUTHORIZED)
        })

        it('ACS refuses while SAML is off', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-acs-off.example.com' }) })
            await turnSamlOff(ctx)

            const response = await app.inject({
                method: 'POST',
                url: `/api/v1/authn/saml/acs?platformId=${ctx.platform.id}`,
                headers: { 'content-type': 'application/x-www-form-urlencoded' },
                payload: 'SAMLResponse=stubbed',
            })

            expect(response.statusCode).toBe(StatusCodes.UNAUTHORIZED)
        })

        it('stops offering SSO at sign-in discovery', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-discover-off.example.com' }) })
            await turnSamlOff(ctx)

            const response = await app.inject({ method: 'POST', url: '/api/v1/authn/saml/discover', payload: { domain: 'ssop-discover-off.example.com' } })

            expect(response.json()).toEqual({ platformId: null })
        })
    })

    describe('domains and SAML', () => {
        it('removing the last verified domain turns SAML off and keeps it', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-last-domain.example.com' }) })
            const emailDomain = await emailDomainRepo().findOneByOrFail({ platformId: ctx.platform.id })

            const response = await ctx.delete(`/v1/email-domains/${emailDomain.id}`)

            expect(response.statusCode).toBe(StatusCodes.OK)
            expect(await findProviderWithConfig(ctx.platform.id)).toEqual(expect.objectContaining({ status: SsoProviderStatus.DISABLED, config: { ...SAML, spEntityId: 'Activepieces' } }))
            expect(await readLiveSaml(ctx.platform.id)).toBeNull()
        })

        it('verifying a domain leaves SAML off', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-reverify.example.com', status: SsoDomainVerificationStatus.PENDING_VERIFICATION }) })
            await turnSamlOff(ctx)
            const emailDomain = await emailDomainRepo().findOneByOrFail({ platformId: ctx.platform.id })
            vi.mocked(resolveTxt).mockResolvedValue([[TXT_VALUE]])

            const response = await ctx.post(`/v1/email-domains/${emailDomain.id}/verify`, {})

            expect(response.json().verificationStatus).toBe(SsoDomainVerificationStatus.VERIFIED)
            expect((await findProviderWithConfig(ctx.platform.id)).status).toBe(SsoProviderStatus.DISABLED)
            expect(await readLiveSaml(ctx.platform.id)).toBeNull()
        })
    })

    describe('POST /v1/platforms/:id with federatedAuthProviders', () => {
        it('sets up the provider when SAML is saved on the platform', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: withDomain({ domain: 'ssop-legacy-save.example.com', status: SsoDomainVerificationStatus.VERIFIED }) })

            const response = await ctx.post(`/v1/platforms/${ctx.platform.id}`, { federatedAuthProviders: { saml: SAML } })

            expect(response.statusCode).toBe(StatusCodes.OK)
            expect(await findProviderWithConfig(ctx.platform.id)).toEqual(expect.objectContaining({ status: SsoProviderStatus.ENABLED, config: { ...SAML, spEntityId: 'Activepieces' } }))
        })

        it('turns the provider off and keeps it when SAML is cleared on the platform', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-legacy-clear.example.com' }) })

            await ctx.post(`/v1/platforms/${ctx.platform.id}`, { federatedAuthProviders: { saml: null } })

            expect((await findProviderWithConfig(ctx.platform.id)).status).toBe(SsoProviderStatus.DISABLED)
        })

        it('returns saml only while SAML is on', async () => {
            const ctx = await createTestContext(app, { plan: { ssoEnabled: true }, platform: samlPlatform({ domain: 'ssop-legacy-read.example.com' }) })
            const before = await ctx.get(`/v1/platforms/${ctx.platform.id}`)
            await turnSamlOff(ctx)

            const after = await ctx.get(`/v1/platforms/${ctx.platform.id}`)

            expect(before.json().federatedAuthProviders).toEqual({ saml: {} })
            expect(after.json().federatedAuthProviders).toEqual({ saml: null })
        })
    })
})

async function turnSamlOff(ctx: TestContext): Promise<void> {
    const provider = await findProviderWithConfig(ctx.platform.id)
    await ctx.post(`${SSO_PROVIDERS}/${provider.id}`, { status: SsoProviderStatus.DISABLED })
}

async function addStrayKeysToBothStores(platformId: string): Promise<void> {
    await addStrayKeysToPlatform(platformId)
    await ssoProviderRepo().query(
        'UPDATE "sso_provider" SET "config" = "config" || $2::jsonb WHERE "platformId" = $1 AND "status" <> \'DRAFT\'',
        [platformId, STRAY_KEYS],
    )
}

async function addStrayKeysToPlatform(platformId: string): Promise<void> {
    await platformRepo().query(
        'UPDATE "platform" SET "federatedAuthProviders" = jsonb_set("federatedAuthProviders", \'{saml}\', ("federatedAuthProviders"->\'saml\') || $2::jsonb) WHERE "id" = $1',
        [platformId, STRAY_KEYS],
    )
}

async function findProviderWithConfig(platformId: string): Promise<SsoProvider> {
    return ssoProviderRepo()
        .createQueryBuilder('sso_provider')
        .addSelect('sso_provider.config')
        .where({ platformId, status: Not(SsoProviderStatus.DRAFT) })
        .getOneOrFail()
}

async function saveDraftProvider(platformId: string): Promise<string> {
    const id = apId()
    await ssoProviderRepo().insert({ id, platformId, protocol: SsoProviderProtocol.SAML, status: SsoProviderStatus.DRAFT, config: { ...ROTATED_SAML, spEntityId: 'Activepieces' } })
    return id
}

async function readLiveSaml(platformId: string): Promise<unknown> {
    const platform = await platformRepo().findOneOrFail({ where: { id: platformId }, select: { id: true, federatedAuthProviders: true } })
    return platform.federatedAuthProviders.saml
}

async function samlActions(platformId: string): Promise<string[]> {
    const events: ApplicationEvent[] = await auditLogRepo().find({ where: { platformId }, order: { created: 'ASC' } })
    return events.map((event) => event.action).filter((action) => action.startsWith('sso.saml.'))
}

function samlPlatform({ domain, status = SsoDomainVerificationStatus.VERIFIED }: SamlPlatformParams): SamlPlatform {
    return {
        ...withDomain({ domain, status }),
        emailAuthEnabled: true,
        federatedAuthProviders: { saml: SAML },
    }
}

function withDomain({ domain, status }: WithDomainParams): DomainColumns {
    return {
        ssoDomain: domain,
        ssoDomainVerification: {
            status,
            record: { type: SsoDomainVerificationRecordType.TXT, name: `_activepieces-verify.${domain}`, value: TXT_VALUE },
            createdAt: new Date().toISOString(),
        },
    }
}

const SSO_PROVIDERS = '/v1/sso-providers'
const TXT_VALUE = 'activepieces-verify=test-token'
const SAML = {
    idpMetadata: '<md:EntityDescriptor xmlns:md="urn:oasis:names:tc:SAML:2.0:metadata"></md:EntityDescriptor>',
    idpCertificate: 'test-cert',
}
const ROTATED_SAML = { ...SAML, idpCertificate: 'rotated-cert' }
const MAPPED_SAML = { ...SAML, attributeMapping: { email: 'emailAddress', firstName: 'givenName', lastName: 'surname' } }
const STRAY_KEYS = JSON.stringify({ attributeMapping: null, legacyKey: 'kept' })

type SamlPlatformParams = {
    domain: string
    status?: SsoDomainVerificationStatus
}

type WithDomainParams = {
    domain: string
    status: SsoDomainVerificationStatus
}

type DomainColumns = {
    ssoDomain: string
    ssoDomainVerification: SsoDomainVerification
}

type SamlPlatform = DomainColumns & {
    emailAuthEnabled: boolean
    federatedAuthProviders: { saml: typeof SAML }
}
