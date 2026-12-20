import { ActivepiecesError, ApId, assertNotNullOrUndefined, ErrorCode, SeekPage } from '@activepieces/core-utils'
import { ApEdition, ListPlatformUsersWithInvitationsRequest, ListUsersRequestBody, PLATFORM_USER_LIST_STATUSES, PlatformUserListItem, PrincipalType, SERVICE_KEY_SECURITY_OPENAPI, UpdateUserRequestBody, UserWithMetaInformation } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { securityAccess } from '../../core/security/authorization/fastify-security'
import { system } from '../../helper/system/system'
import { platformAdminApi } from '../../mcp/platform-admin/platform-admin-api'
import { userService } from '../user-service'
import { platformUserListService } from './platform-user-list.service'

export const platformUserController: FastifyPluginAsyncZod = async (app) => {
    app.addHook('onRoute', platformAdminApi.page('admin-guide/guides/permissions'))

    app.get('/', ListUsersRequest, async (req) => {
        const platformId = req.principal.platform.id
        assertNotNullOrUndefined(platformId, 'platformId')

        return userService(req.log).list({
            platformId,
            externalId: req.query.externalId,
            cursorRequest: req.query.cursor ?? null,
            limit: req.query.limit ?? 10,
        })
    })

    app.get('/with-invitations', ListUsersWithInvitationsRequest, async (req) => {
        const platformId = req.principal.platform.id
        assertNotNullOrUndefined(platformId, 'platformId')

        return platformUserListService(req.log).list({
            platformId,
            statuses: req.query.status ?? PLATFORM_USER_LIST_STATUSES,
            cursor: req.query.cursor,
            limit: req.query.limit ?? 10,
        })
    })

    app.post('/:id', UpdateUserRequest, async (req) => {
        const platformId = req.principal.platform.id
        assertNotNullOrUndefined(platformId, 'platformId')

        return userService(req.log).update({
            id: req.params.id,
            platformId,
            platformRole: req.body.platformRole,
            status: req.body.status,
            externalId: req.body.externalId,
            actorId: req.principal.id,
        })
    })

    app.delete('/:id', DeleteUserRequest, async (req, res) => {
        const platformId = req.principal.platform.id
        assertNotNullOrUndefined(platformId, 'platformId')
        if (req.principal.id === req.params.id) {
            throw new ActivepiecesError({
                code: ErrorCode.AUTHORIZATION,
                params: {
                    message: 'Users cannot delete themselves',
                },
            })
        }

        const edition = system.getEdition()
        if (edition === ApEdition.CLOUD) {
            await userService(req.log).removeFromPlatform({
                id: req.params.id,
                platformId,
            })
        }
        else {
            await userService(req.log).delete({
                id: req.params.id,
                platformId,
            })
        }

        return res.status(StatusCodes.NO_CONTENT).send()
    })
}

const ListUsersRequest = {
    schema: {
        querystring: ListUsersRequestBody,
        response: {
            [StatusCodes.OK]: SeekPage(UserWithMetaInformation),
        },
        tags: ['users'],
        description: 'List users',
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
    response: {
        [StatusCodes.OK]: SeekPage(UserWithMetaInformation),
    },
    config: {
        security: securityAccess.nonEmbedUsersOnly([PrincipalType.USER, PrincipalType.SERVICE]),
    },
}

const ListUsersWithInvitationsRequest = {
    schema: {
        querystring: ListPlatformUsersWithInvitationsRequest,
        response: {
            [StatusCodes.OK]: SeekPage(PlatformUserListItem),
        },
        hide: true,
    },
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
}

const UpdateUserRequest = {
    schema: {
        params: z.object({
            id: ApId,
        }),
        body: UpdateUserRequestBody,
        response: {
            [StatusCodes.OK]: UserWithMetaInformation,
        },
        tags: ['users'],
        description: 'Update user',
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER, PrincipalType.SERVICE]),
        mcp: { deny: true },
    },
}

const DeleteUserRequest = {
    schema: {
        params: z.object({
            id: ApId,
        }),
        tags: ['users'],
        description: 'Delete user',
        response: {
            [StatusCodes.NO_CONTENT]: z.never(),
        },
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER, PrincipalType.SERVICE]),
        mcp: { deny: true },
    },
}
