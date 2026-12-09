import { PlatformId } from '@activepieces/core-utils'
import { SAMLAuthnProviderConfig } from '@activepieces/shared'
import { EntityManager } from 'typeorm'
import { hooksFactory } from '../helper/hooks-factory'
import { AuthenticationAuditEventParams } from '../platform/authentication-audit-events'

export const ssoProviderHooks = hooksFactory.create<SsoProviderHooks>(() => ({
    async followLiveSaml(): Promise<AuthenticationAuditEventParams[]> {
        return []
    },
}))

export type SsoProviderHooks = {
    followLiveSaml(params: FollowLiveSamlParams): Promise<AuthenticationAuditEventParams[]>
}

type FollowLiveSamlParams = {
    entityManager: EntityManager
    platformId: PlatformId
    previous: SAMLAuthnProviderConfig | null
    saml: SAMLAuthnProviderConfig | null
}
