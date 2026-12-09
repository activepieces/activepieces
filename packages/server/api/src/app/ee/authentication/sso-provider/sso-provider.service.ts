import { ActivepiecesError, apId, ErrorCode, isNil, PlatformId, spreadIfDefined, UserId } from '@activepieces/core-utils'
import { ApplicationEventName, SAMLAuthnProviderConfig, SamlSsoProviderConfig, SamlSsoProviderSetup, SsoProvider, SsoProviderProtocol, SsoProviderStatus, SsoProviderSummary } from '@activepieces/shared'
import deepEqual from 'deep-equal'
import { FastifyBaseLogger } from 'fastify'
import { EntityManager, Not } from 'typeorm'
import { repoFactory } from '../../../core/db/repo-factory'
import { transaction } from '../../../core/db/transaction'
import { AuthenticationAuditEventParams } from '../../../platform/authentication-audit-events'
import { platformSideEffects } from '../../../platform/platform-side-effects'
import { platformRepo, platformService } from '../../../platform/platform.service'
import { invalidateSamlClientCache, SAML_SP_ENTITY_ID } from '../saml-authn/saml-client'
import { SsoProviderEntity } from './sso-provider.entity'

export const ssoProviderRepo = repoFactory(SsoProviderEntity)

export const ssoProviderService = (log: FastifyBaseLogger) => ({
    async list({ platformId }: ListParams): Promise<SsoProviderSummary[]> {
        return platformService(log).runWithPlatformSettingsLock({
            platformId,
            fn: async () => {
                await syncWithLiveSaml({ log, platformId })
                return ssoProviderRepo().find({ where: { platformId }, order: { created: 'ASC' }, take: 1 })
            },
        })
    },
    async create({ platformId, config, userId, ip }: CreateParams): Promise<SsoProviderSummary> {
        return platformService(log).runWithPlatformSettingsLock({
            platformId,
            fn: async () => {
                await syncWithLiveSaml({ log, platformId })
                const existing = await ssoProviderRepo().existsBy({ platformId, status: Not(SsoProviderStatus.DRAFT) })
                if (existing) {
                    throw new ActivepiecesError({
                        code: ErrorCode.VALIDATION,
                        params: {
                            message: 'Single sign-on is already set up',
                        },
                    })
                }
                await platformService(log).update({
                    id: platformId,
                    userId,
                    ip,
                    federatedAuthProviders: { saml: toLiveSaml(config) },
                })
                return ssoProviderRepo().findOneByOrFail({ platformId, status: SsoProviderStatus.ENABLED })
            },
        })
    },
    async update({ platformId, id, config, status, userId, ip }: UpdateParams): Promise<SsoProviderSummary> {
        return platformService(log).runWithPlatformSettingsLock({
            platformId,
            fn: async () => {
                await syncWithLiveSaml({ log, platformId })
                const provider = await getInUseWithConfigOrThrow({ platformId, id })
                const nextStatus = status ?? provider.status
                const nextConfig: SamlSsoProviderConfig = isNil(config) ? provider.config : { ...config, spEntityId: provider.config.spEntityId }
                const configChanged = !deepEqual(toLiveSaml(provider.config), toLiveSaml(nextConfig))
                const keepsConfigWhileOff = nextStatus !== SsoProviderStatus.ENABLED && configChanged
                await platformService(log).update({
                    id: platformId,
                    userId,
                    ip,
                    federatedAuthProviders: { saml: nextStatus === SsoProviderStatus.ENABLED ? toLiveSaml(nextConfig) : null },
                    saveInSameTransaction: keepsConfigWhileOff
                        ? async (entityManager) => {
                            await ssoProviderRepo(entityManager).update({ id, platformId }, { config: nextConfig })
                        }
                        : undefined,
                })
                if (keepsConfigWhileOff) {
                    platformSideEffects(log).onAuthenticationSettingsChanged({
                        platformId,
                        userId,
                        ip,
                        events: [{ action: ApplicationEventName.SAML_CONNECTION_REPLACED, data: {} }],
                    })
                }
                return ssoProviderRepo().findOneByOrFail({ id, platformId })
            },
        })
    },
    async remove({ platformId, id, userId, ip }: RemoveParams): Promise<void> {
        await platformService(log).runWithPlatformSettingsLock({
            platformId,
            fn: async () => {
                await syncWithLiveSaml({ log, platformId })
                await assertInUseExists({ platformId, id })
                await platformService(log).update({
                    id: platformId,
                    userId,
                    ip,
                    federatedAuthProviders: { saml: null },
                    saveInSameTransaction: async (entityManager) => {
                        await ssoProviderRepo(entityManager).delete({ id, platformId })
                    },
                })
                platformSideEffects(log).onAuthenticationSettingsChanged({
                    platformId,
                    userId,
                    ip,
                    events: [{ action: ApplicationEventName.SAML_SETUP_REMOVED, data: {} }],
                })
            },
        })
    },
    async followLiveSaml({ entityManager, platformId, previous, saml }: FollowLiveSamlParams): Promise<AuthenticationAuditEventParams[]> {
        const provider = await findInUseWithConfig({ entityManager, platformId })
        if (isNil(saml)) {
            if (!isNil(previous)) {
                await saveSetup({ entityManager, platformId, provider, status: SsoProviderStatus.DISABLED, setup: previous })
            }
            else if (provider?.status === SsoProviderStatus.ENABLED) {
                await ssoProviderRepo(entityManager).update({ id: provider.id, platformId }, { status: SsoProviderStatus.DISABLED })
            }
            return isNil(previous) ? [] : [{ action: ApplicationEventName.SSO_DISABLED, data: {} }]
        }
        await saveSetup({ entityManager, platformId, provider, status: SsoProviderStatus.ENABLED, setup: saml })
        invalidateSamlClientCache(platformId)
        return samlTurnedOnEvents({ previous, saml, wasSetUp: !isNil(provider) })
    },
})

async function saveSetup({ entityManager, platformId, provider, status, setup }: SaveSetupParams): Promise<void> {
    if (isNil(provider)) {
        await ssoProviderRepo(entityManager).insert({
            id: apId(),
            platformId,
            protocol: SsoProviderProtocol.SAML,
            status,
            config: { ...setup, spEntityId: SAML_SP_ENTITY_ID },
        })
        return
    }
    await ssoProviderRepo(entityManager).update({ id: provider.id, platformId }, {
        status,
        config: { ...setup, spEntityId: provider.config.spEntityId },
    })
}

async function syncWithLiveSaml({ log, platformId }: SyncWithLiveSamlParams): Promise<void> {
    await transaction(async (entityManager) => {
        const platform = await platformRepo(entityManager)
            .createQueryBuilder('platform')
            .addSelect('platform.federatedAuthProviders')
            .where({ id: platformId })
            .setLock('pessimistic_write')
            .getOneOrFail()
        const live = platform.federatedAuthProviders?.saml ?? null
        const provider = await findInUseWithConfig({ entityManager, platformId })
        if (rowMatchesLiveSaml({ provider, live })) {
            return
        }
        await ssoProviderService(log).followLiveSaml({ entityManager, platformId, previous: live, saml: live })
    })
}

function rowMatchesLiveSaml({ provider, live }: RowMatchesLiveSamlParams): boolean {
    if (isNil(live)) {
        return provider?.status !== SsoProviderStatus.ENABLED
    }
    return provider?.status === SsoProviderStatus.ENABLED && deepEqual(toLiveSaml(provider.config), toLiveSaml(live))
}

async function assertInUseExists({ platformId, id }: GetWithConfigParams): Promise<void> {
    const exists = await ssoProviderRepo().existsBy({ id, platformId, status: Not(SsoProviderStatus.DRAFT) })
    if (!exists) {
        throwNotFound(id)
    }
}

async function getInUseWithConfigOrThrow({ platformId, id }: GetWithConfigParams): Promise<SsoProvider> {
    const provider = await ssoProviderRepo()
        .createQueryBuilder('sso_provider')
        .addSelect('sso_provider.config')
        .where({ id, platformId, status: Not(SsoProviderStatus.DRAFT) })
        .getOne()
    if (isNil(provider)) {
        throwNotFound(id)
    }
    return provider
}

function throwNotFound(id: string): never {
    throw new ActivepiecesError({
        code: ErrorCode.ENTITY_NOT_FOUND,
        params: {
            entityType: 'sso_provider',
            entityId: id,
        },
    })
}

async function findInUseWithConfig({ entityManager, platformId }: FindInUseWithConfigParams): Promise<SsoProvider | null> {
    return ssoProviderRepo(entityManager)
        .createQueryBuilder('sso_provider')
        .addSelect('sso_provider.config')
        .where({ platformId, status: Not(SsoProviderStatus.DRAFT) })
        .getOne()
}

function samlTurnedOnEvents({ previous, saml, wasSetUp }: SamlTurnedOnEventsParams): AuthenticationAuditEventParams[] {
    if (isNil(previous)) {
        return [{ action: wasSetUp ? ApplicationEventName.SAML_ENABLED : ApplicationEventName.SAML_CONNECTED, data: {} }]
    }
    return deepEqual(previous, saml) ? [] : [{ action: ApplicationEventName.SAML_CONNECTION_REPLACED, data: {} }]
}

function toLiveSaml(config: SamlSsoProviderSetup): SAMLAuthnProviderConfig {
    return {
        idpMetadata: config.idpMetadata,
        idpCertificate: config.idpCertificate,
        ...spreadIfDefined('attributeMapping', config.attributeMapping),
    }
}

type ListParams = {
    platformId: PlatformId
}

type CreateParams = {
    platformId: PlatformId
    config: SamlSsoProviderSetup
    userId: UserId
    ip: string
}

type UpdateParams = {
    platformId: PlatformId
    id: string
    config?: SamlSsoProviderSetup
    status?: SsoProviderStatus.ENABLED | SsoProviderStatus.DISABLED
    userId: UserId
    ip: string
}

type RemoveParams = {
    platformId: PlatformId
    id: string
    userId: UserId
    ip: string
}

type FollowLiveSamlParams = {
    entityManager: EntityManager
    platformId: PlatformId
    previous: SAMLAuthnProviderConfig | null
    saml: SAMLAuthnProviderConfig | null
}

type SaveSetupParams = {
    entityManager: EntityManager
    platformId: PlatformId
    provider: SsoProvider | null
    status: SsoProviderStatus.ENABLED | SsoProviderStatus.DISABLED
    setup: SAMLAuthnProviderConfig
}

type SamlTurnedOnEventsParams = {
    previous: SAMLAuthnProviderConfig | null
    saml: SAMLAuthnProviderConfig
    wasSetUp: boolean
}

type SyncWithLiveSamlParams = {
    log: FastifyBaseLogger
    platformId: PlatformId
}

type RowMatchesLiveSamlParams = {
    provider: SsoProvider | null
    live: SAMLAuthnProviderConfig | null
}

type GetWithConfigParams = {
    platformId: PlatformId
    id: string
}

type FindInUseWithConfigParams = {
    entityManager: EntityManager
    platformId: PlatformId
}
