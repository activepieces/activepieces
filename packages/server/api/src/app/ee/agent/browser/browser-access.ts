import { ActivepiecesError, ErrorCode } from '@activepieces/core-utils'
import { Principal, PrincipalType, UserIdentityProvider } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { userIdentityService } from '../../../authentication/user-identity/user-identity-service'
import { userService } from '../../../user/user-service'

async function isAllowed({ principal, log }: { principal: Principal, log: FastifyBaseLogger }): Promise<boolean> {
    if (principal.type !== PrincipalType.USER) {
        return true
    }
    const user = await userService(log).getOneOrFail({ id: principal.id })
    const identity = await userIdentityService(log).getOneOrFail({ id: user.identityId })
    return identity.provider !== UserIdentityProvider.JWT
}

async function assertAllowed({ principal, log }: { principal: Principal, log: FastifyBaseLogger }): Promise<void> {
    if (await isAllowed({ principal, log })) {
        return
    }
    throw new ActivepiecesError({
        code: ErrorCode.AUTHORIZATION,
        params: { message: 'This token cannot use the browser.' },
    })
}

export const browserAccess = {
    isAllowed,
    assertAllowed,
}
