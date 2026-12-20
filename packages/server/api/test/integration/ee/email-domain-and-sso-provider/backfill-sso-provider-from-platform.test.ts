import { SsoProvider, SsoProviderProtocol, SsoProviderStatus } from '@activepieces/shared'
import { In } from 'typeorm'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { BackfillSsoProviderFromPlatform1887000000000 } from '../../../../src/app/database/migration/postgres/1887000000000-BackfillSsoProviderFromPlatform'
import { mockAndSaveBasicSetup } from '../../../helpers/mocks'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

beforeAll(async () => {
    await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

describe('BackfillSsoProviderFromPlatform migration', () => {
    it('turns each platform\'s SAML setup into an enabled provider', async () => {
        const { mockPlatform: withSaml } = await mockAndSaveBasicSetup({ platform: { federatedAuthProviders: { saml: SAML } } })
        const { mockPlatform: withMapping } = await mockAndSaveBasicSetup({ platform: { federatedAuthProviders: { saml: { ...SAML, attributeMapping: { email: 'mail', firstName: 'givenName', lastName: 'surname' } } } } })
        const { mockPlatform: withoutSaml } = await mockAndSaveBasicSetup({ platform: { federatedAuthProviders: { saml: null } } })
        await databaseConnection().getRepository('sso_provider').delete({ platformId: In([withSaml.id, withMapping.id, withoutSaml.id]) })

        await runMigration()

        expect(await findProviders(withSaml.id)).toEqual([expect.objectContaining({
            protocol: SsoProviderProtocol.SAML,
            status: SsoProviderStatus.ENABLED,
            config: { ...SAML, spEntityId: 'Activepieces' },
        })])
        expect((await findProviders(withMapping.id))[0].config).toEqual({ ...SAML, attributeMapping: { email: 'mail', firstName: 'givenName', lastName: 'surname' }, spEntityId: 'Activepieces' })
        expect(await findProviders(withoutSaml.id)).toHaveLength(0)
    })

    it('updates an existing provider to the platform\'s setup', async () => {
        const { mockPlatform } = await mockAndSaveBasicSetup({ platform: { federatedAuthProviders: { saml: SAML } } })
        await setProvider({ platformId: mockPlatform.id, status: SsoProviderStatus.ENABLED, config: { ...OLD_SAML, spEntityId: 'Activepieces' } })

        await runMigration()

        expect(await findProviders(mockPlatform.id)).toEqual([expect.objectContaining({ status: SsoProviderStatus.ENABLED, config: { ...SAML, spEntityId: 'Activepieces' } })])
    })

    it('turns an existing provider on when the platform has SAML on', async () => {
        const { mockPlatform } = await mockAndSaveBasicSetup({ platform: { federatedAuthProviders: { saml: SAML } } })
        await setProvider({ platformId: mockPlatform.id, status: SsoProviderStatus.DISABLED, config: { ...OLD_SAML, spEntityId: 'Activepieces' } })

        await runMigration()

        expect(await findProviders(mockPlatform.id)).toEqual([expect.objectContaining({ status: SsoProviderStatus.ENABLED, config: { ...SAML, spEntityId: 'Activepieces' } })])
    })

    it('turns a provider off and keeps its setup when the platform has no SAML', async () => {
        const { mockPlatform } = await mockAndSaveBasicSetup({ platform: { federatedAuthProviders: { saml: SAML } } })
        await databaseConnection().getRepository('platform').update({ id: mockPlatform.id }, { federatedAuthProviders: { saml: null } })

        await runMigration()

        expect(await findProviders(mockPlatform.id)).toEqual([expect.objectContaining({ status: SsoProviderStatus.DISABLED, config: { ...SAML, spEntityId: 'Activepieces' } })])
    })

    it('changes nothing when run twice', async () => {
        const { mockPlatform } = await mockAndSaveBasicSetup({ platform: { federatedAuthProviders: { saml: SAML } } })
        await runMigration()
        const [before] = await findProviders(mockPlatform.id)

        await runMigration()

        expect(await findProviders(mockPlatform.id)).toEqual([before])
    })

    it('keeps every provider when rolled back', async () => {
        const { mockPlatform } = await mockAndSaveBasicSetup({ platform: { federatedAuthProviders: { saml: SAML } } })

        await new BackfillSsoProviderFromPlatform1887000000000().down()

        expect(await findProviders(mockPlatform.id)).toHaveLength(1)
    })
})

async function runMigration(): Promise<void> {
    const queryRunner = databaseConnection().createQueryRunner()
    await queryRunner.connect()
    await new BackfillSsoProviderFromPlatform1887000000000().up(queryRunner)
    await queryRunner.release()
}

async function setProvider({ platformId, status, config }: SetProviderParams): Promise<void> {
    await databaseConnection().getRepository('sso_provider').update({ platformId }, { status, config })
}

async function findProviders(platformId: string): Promise<SsoProvider[]> {
    return databaseConnection().getRepository<SsoProvider>('sso_provider')
        .createQueryBuilder('sso_provider')
        .addSelect('sso_provider.config')
        .where({ platformId })
        .getMany()
}

const SAML = {
    idpMetadata: '<EntityDescriptor />',
    idpCertificate: 'test-certificate',
}
const OLD_SAML = { ...SAML, idpCertificate: 'old-certificate' }

type SetProviderParams = {
    platformId: string
    status: SsoProviderStatus
    config: Record<string, string>
}
