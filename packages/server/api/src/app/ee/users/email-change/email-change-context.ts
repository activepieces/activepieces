import { ActivepiecesError, ErrorCode, isNil } from '@activepieces/core-utils'
import { User, UserIdentity, UserStatus } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { In } from 'typeorm'
import { userIdentityService } from '../../../authentication/user-identity/user-identity-service'
import { platformRepo } from '../../../platform/platform.service'
import { userService } from '../../../user/user-service'
import { platformPlanRepo } from '../../platform/platform-plan/platform-plan.service'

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
        const platformIds = users.flatMap((user) => isNil(user.platformId) ? [] : [user.platformId])
        const [platforms, plans] = await Promise.all([
            platformRepo().find({ where: { id: In(platformIds) }, select: { id: true, name: true, ownerId: true } }),
            platformPlanRepo().find({ where: { platformId: In(platformIds) }, select: { platformId: true, plan: true } }),
        ])
        const memberships = users.flatMap((user) => {
            const platform = platforms.find((candidate) => candidate.id === user.platformId)
            if (isNil(platform)) {
                return []
            }
            const plan = plans.find((candidate) => candidate.platformId === platform.id)?.plan ?? null
            return [{ user, platform: { id: platform.id, name: platform.name, ownerId: platform.ownerId, plan } }]
        })
        const activeMemberships = memberships.filter((membership) => membership.user.status === UserStatus.ACTIVE)
        return { currentUser, identity, memberships, activeMemberships }
    },
})

type LoadParams = {
    userId: string
}

export type EmailChangePlatform = {
    id: string
    name: string
    ownerId: string
    plan: string | null
}

export type EmailChangeMembership = {
    user: User
    platform: EmailChangePlatform
}

export type EmailChangeContext = {
    currentUser: User
    identity: UserIdentity
    memberships: EmailChangeMembership[]
    activeMemberships: EmailChangeMembership[]
}
