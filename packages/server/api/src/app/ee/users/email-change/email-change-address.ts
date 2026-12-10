import { ActivepiecesError, ErrorCode, isNil, tryCatch } from '@activepieces/core-utils'
import { EmailChangeAddressCheck, EmailChangeAddressRefusal, EmailChangeAddressRefusalReason, UserStatus } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { authenticationUtils } from '../../../authentication/authentication-utils'
import { userIdentityService } from '../../../authentication/user-identity/user-identity-service'
import { verifiedDomainHooks } from '../../../authentication/verified-domain-hooks'
import { platformService } from '../../../platform/platform.service'
import { userInvitationsService } from '../../../user-invitations/user-invitation.service'
import { EmailChangeContext } from './email-change-context'

const addressSchema = z.email()

export const emailChangeAddress = (log: FastifyBaseLogger) => ({
    normalize({ address }: NormalizeParams): string {
        return address.trim().toLowerCase()
    },

    async check({ context, address }: CheckParams): Promise<EmailChangeAddressCheck> {
        if (!addressSchema.safeParse(address).success) {
            return { valid: false, available: false, refusal: { reason: EmailChangeAddressRefusalReason.INVALID_FORMAT } }
        }
        if (address === context.identity.email) {
            return { valid: true, available: false, refusal: { reason: EmailChangeAddressRefusalReason.SAME_AS_CURRENT } }
        }
        const existingIdentity = await userIdentityService(log).getIdentityByEmail(address)
        if (!isNil(existingIdentity)) {
            return { valid: true, available: false, refusal: { reason: EmailChangeAddressRefusalReason.TAKEN } }
        }
        const governingRefusal = await findGoverningPlatformRefusal({ context, address, log })
        if (!isNil(governingRefusal)) {
            return { valid: true, available: true, refusal: governingRefusal }
        }
        const domainRefusal = await findAllowedDomainRefusal({ context, address, log })
        if (!isNil(domainRefusal)) {
            return { valid: true, available: true, refusal: domainRefusal }
        }
        return { valid: true, available: true }
    },
})

async function findGoverningPlatformRefusal({ context, address, log }: FindRefusalParams): Promise<EmailChangeAddressRefusal | null> {
    const domain = domainOf(address)
    const domainOwnerPlatformId = await verifiedDomainHooks.get(log).findPlatformIdByDomain({ domain })
    if (isNil(domainOwnerPlatformId)) {
        return null
    }
    const deactivatedMembership = context.memberships.some((membership) =>
        membership.platform.id === domainOwnerPlatformId && membership.user.status === UserStatus.INACTIVE,
    )
    const wouldGovern = deactivatedMembership || await userInvitationsService(log).hasAnyAcceptedInvitations({ email: address, platformId: domainOwnerPlatformId })
    if (!wouldGovern) {
        return null
    }
    const platform = await platformService(log).getOneOrThrow(domainOwnerPlatformId)
    return { reason: EmailChangeAddressRefusalReason.PLATFORM_WOULD_GOVERN, platformName: platform.name }
}

async function findAllowedDomainRefusal({ context, address, log }: FindRefusalParams): Promise<EmailChangeAddressRefusal | null> {
    const ownedPlatforms = context.memberships
        .filter((membership) => membership.platform.ownerId === membership.user.id)
        .map((membership) => membership.platform)
    const refusals = await Promise.all(ownedPlatforms.map(async (platform): Promise<EmailChangeAddressRefusal | null> => {
        const { error } = await tryCatch(() => authenticationUtils(log).assertDomainIsAllowed({ email: address, platformId: platform.id }))
        if (isNil(error)) {
            return null
        }
        if (error instanceof ActivepiecesError && error.error.code === ErrorCode.DOMAIN_NOT_ALLOWED) {
            return { reason: EmailChangeAddressRefusalReason.DOMAIN_NOT_ALLOWED, platformName: platform.name, domainToAdd: domainOf(address) }
        }
        throw error
    }))
    return refusals.find((refusal) => !isNil(refusal)) ?? null
}

function domainOf(address: string): string {
    return address.split('@')[1] ?? ''
}

type NormalizeParams = {
    address: string
}

type CheckParams = {
    context: EmailChangeContext
    address: string
}

type FindRefusalParams = {
    context: EmailChangeContext
    address: string
    log: FastifyBaseLogger
}
