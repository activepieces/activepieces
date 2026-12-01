import { ActivepiecesError, ErrorCode, isNil } from '@activepieces/core-utils'
import { PlatformWithoutSensitiveData, User, UserIdentity } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { userIdentityService } from '../../../authentication/user-identity/user-identity-service'
import { platformService } from '../../../platform/platform.service'
import { userService } from '../../../user/user-service'

export const emailChangeContext = (log: FastifyBaseLogger) => ({
    async load({ userId }: LoadParams): Promise<EmailChangeContext> {
        const currentUser = await userService(log).getOrThrow({ id: userId })
        if (isNil(currentUser.platformId)) {
            throw new ActivepiecesError({
                code: ErrorCode.AUTHORIZATION,
                params: { message: 'The user is not a member of a platform' },
            })
        }
        const identity = await userIdentityService(log).getOneOrFail({ id: currentUser.identityId })
        const users = await userService(log).getByIdentityId({ identityId: identity.id })
        const memberships = await Promise.all(users.flatMap((user) => isNil(user.platformId) ? [] : [loadMembership({ user, platformId: user.platformId, log })]))
        return { currentUser, identity, memberships }
    },
})

async function loadMembership({ user, platformId, log }: LoadMembershipParams): Promise<EmailChangeMembership> {
    const platform = await platformService(log).getOneWithPlanOrThrow(platformId)
    return { user, platform }
}

type LoadParams = {
    userId: string
}

type LoadMembershipParams = {
    user: User
    platformId: string
    log: FastifyBaseLogger
}

export type EmailChangeMembership = {
    user: User
    platform: Omit<PlatformWithoutSensitiveData, 'usage'>
}

export type EmailChangeContext = {
    currentUser: User
    identity: UserIdentity
    memberships: EmailChangeMembership[]
}
