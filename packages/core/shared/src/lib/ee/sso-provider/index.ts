import { BaseModelSchema, formErrors } from '@activepieces/core-utils'
import { z } from 'zod'
import { SAMLAttributeMapping } from '../../core/federated-authn'

export enum SsoProviderProtocol {
    SAML = 'SAML',
}

export enum SsoProviderStatus {
    ENABLED = 'ENABLED',
    DISABLED = 'DISABLED',
    DRAFT = 'DRAFT',
}

export const SamlSsoProviderConfig = z.object({
    idpMetadata: z.string(),
    idpCertificate: z.string(),
    attributeMapping: SAMLAttributeMapping.optional(),
    spEntityId: z.string(),
})

export type SamlSsoProviderConfig = z.infer<typeof SamlSsoProviderConfig>

const SsoProviderBase = {
    ...BaseModelSchema,
    platformId: z.string(),
    status: z.enum([
        SsoProviderStatus.ENABLED,
        SsoProviderStatus.DISABLED,
        SsoProviderStatus.DRAFT,
    ]),
}

export const SamlSsoProvider = z.object({
    ...SsoProviderBase,
    protocol: z.literal(SsoProviderProtocol.SAML),
    config: SamlSsoProviderConfig,
})

export type SamlSsoProvider = z.infer<typeof SamlSsoProvider>

export const SsoProvider = z.discriminatedUnion('protocol', [SamlSsoProvider])

export type SsoProvider = z.infer<typeof SsoProvider>

export const SsoProviderSummary = z.object({
    ...SsoProviderBase,
    protocol: z.enum([SsoProviderProtocol.SAML]),
})

export type SsoProviderSummary = z.infer<typeof SsoProviderSummary>

export const SamlSsoProviderSetup = SamlSsoProviderConfig.omit({ spEntityId: true })

export type SamlSsoProviderSetup = z.infer<typeof SamlSsoProviderSetup>

export const CreateSsoProviderRequest = z.object({
    protocol: z.literal(SsoProviderProtocol.SAML),
    config: SamlSsoProviderSetup,
})

export type CreateSsoProviderRequest = z.infer<typeof CreateSsoProviderRequest>

export const UpdateSsoProviderRequest = z.object({
    config: SamlSsoProviderSetup.optional(),
    status: z.enum([SsoProviderStatus.ENABLED, SsoProviderStatus.DISABLED]).optional(),
}).refine((request) => request.config !== undefined || request.status !== undefined, {
    message: formErrors.nothingToUpdate,
})

export type UpdateSsoProviderRequest = z.infer<typeof UpdateSsoProviderRequest>
