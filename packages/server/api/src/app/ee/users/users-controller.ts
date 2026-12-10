import { ActivepiecesError, ApId, ApMultipartFile, ErrorCode, isNil } from '@activepieces/core-utils'
import { AP_MAXIMUM_PROFILE_PICTURE_SIZE, FileType, PlatformRole, Principal, PrincipalType, PROFILE_PICTURE_ALLOWED_TYPES, SERVICE_KEY_SECURITY_OPENAPI, UpdateMeResponse, UpdateMyNameRequestBody, UserIdentityProvider, UserWithMetaInformation } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { userIdentityService } from '../../authentication/user-identity/user-identity-service'
import { securityAccess } from '../../core/security/authorization/fastify-security'
import { fileService } from '../../file/file.service'
import { userService } from '../../user/user-service'
import { projectMemberService } from '../projects/project-members/project-member.service'

export const usersController: FastifyPluginAsyncZod = async (app) => {
    app.get('/:id', GetUserByIdRequest, async (req): Promise<UserWithMetaInformation> => {
        const userId = req.params.id
        const platformId = req.principal.platform.id
        const user = await userService(req.log).getOneByIdAndPlatformIdOrThrow({ id: userId, platformId })
        await assertEmbedCallerSharesProjectWithUser({ principal: req.principal, targetUserId: userId, log: req.log })
        return user
    })

    app.post('/me', UpdateMeRequest, async (req) => {
        const userId = req.principal.id
        const user = await userService(req.log).getOrThrow({ id: userId })
        const identityId = user.identityId
        const platformId = req.principal.platform.id

        const part = await req.file()
        const profilePicture: ApMultipartFile | undefined = isNil(part)
            ? undefined
            : { filename: part.filename, data: await part.toBuffer(), type: 'file', mimetype: part.mimetype }

        const imageUrl = await fileService(app.log).uploadPublicAsset({
            file: profilePicture,
            type: FileType.USER_PROFILE_PICTURE,
            platformId,
            allowedMimeTypes: PROFILE_PICTURE_ALLOWED_TYPES,
            maxFileSizeInBytes: AP_MAXIMUM_PROFILE_PICTURE_SIZE,
            metadata: { identityId },
        })

        if (!isNil(imageUrl)) {
            await userIdentityService(app.log).update(identityId, { imageUrl })
        }

        return userIdentityService(app.log).getBasicInformation(identityId)
    })

    app.post('/me/name', UpdateMyNameRequest, async (req) => {
        const user = await userService(req.log).getOrThrow({ id: req.principal.id })
        if (await userService(req.log).hasProvisionedMembership({ identityId: user.identityId })) {
            throw new ActivepiecesError({
                code: ErrorCode.AUTHORIZATION,
                params: { message: 'Name is managed by an external identity provider' },
            })
        }
        await userIdentityService(req.log).updateNames({
            id: user.identityId,
            firstName: req.body.firstName,
            lastName: req.body.lastName,
        })
        return userIdentityService(req.log).getBasicInformation(user.identityId)
    })

    app.delete('/me/profile-picture', DeleteProfilePictureRequest, async (req) => {
        const userId = req.principal.id
        const user = await userService(req.log).getOrThrow({ id: userId })
        const identityId = user.identityId

        await userIdentityService(app.log).update(identityId, { imageUrl: null })

        return { success: true }
    })

}

async function assertEmbedCallerSharesProjectWithUser({ principal, targetUserId, log }: AssertEmbedCallerSharesProjectWithUserParams): Promise<void> {
    if (principal.type !== PrincipalType.USER || principal.id === targetUserId) {
        return
    }
    const caller = await userService(log).getOneOrFail({ id: principal.id })
    if (caller.platformRole === PlatformRole.ADMIN) {
        return
    }
    const callerIdentity = await userIdentityService(log).getOneOrFail({ id: caller.identityId })
    if (callerIdentity.provider !== UserIdentityProvider.JWT) {
        return
    }
    const [callerProjectIds, targetProjectIds] = await Promise.all([
        projectMemberService(log).getIdsOfProjects({ userId: principal.id, platformId: principal.platform.id }),
        projectMemberService(log).getIdsOfProjects({ userId: targetUserId, platformId: principal.platform.id }),
    ])
    if (callerProjectIds.some((projectId) => targetProjectIds.includes(projectId))) {
        return
    }
    throw new ActivepiecesError({
        code: ErrorCode.ENTITY_NOT_FOUND,
        params: { entityType: 'user', entityId: targetUserId },
    })
}

const GetUserByIdRequest = {
    schema: {
        tags: ['users'],
        description: 'Get a user by id',
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        params: z.object({
            id: ApId,
        }),
        response: {
            [StatusCodes.OK]: UserWithMetaInformation,
        },
    },
    config: {
        security: securityAccess.publicPlatform([PrincipalType.USER, PrincipalType.SERVICE]),
    },
}

const UpdateMeRequest = {
    config: {
        security: securityAccess.publicPlatform([PrincipalType.USER]),
    },
    schema: {
        consumes: ['multipart/form-data'],
        response: {
            [StatusCodes.OK]: UpdateMeResponse,
        },
    },
}

const UpdateMyNameRequest = {
    config: {
        security: securityAccess.publicPlatform([PrincipalType.USER]),
    },
    schema: {
        body: UpdateMyNameRequestBody,
        response: {
            [StatusCodes.OK]: UpdateMeResponse,
        },
    },
}

const DeleteProfilePictureRequest = {
    schema: {
        response: {
            [StatusCodes.OK]: z.object({
                success: z.boolean(),
            }),
        },
    },
    config: {
        security: securityAccess.publicPlatform([PrincipalType.USER]),
    },
}

type AssertEmbedCallerSharesProjectWithUserParams = {
    principal: Principal
    targetUserId: string
    log: FastifyBaseLogger
}
