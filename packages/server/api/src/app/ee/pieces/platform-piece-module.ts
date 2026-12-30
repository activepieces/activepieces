import { ActivepiecesError, ErrorCode } from '@activepieces/core-utils'
import { AddPieceRequestBody, GetPieceUsageRequestParams, GetPieceUsageResponse, PieceScope, PrincipalType, SERVICE_KEY_SECURITY_OPENAPI } from '@activepieces/shared'
import { FastifyPluginAsyncZod, FastifyPluginCallbackZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { securityAccess } from '../../core/security/authorization/fastify-security'
import { attachMultipartFieldsToBody } from '../../helper/multipart-body'
import { platformAdminApi } from '../../mcp/platform-admin/platform-admin-api'
import { pieceMetadataService } from '../../pieces/metadata/piece-metadata-service'
import { pieceInstallService } from '../../pieces/piece-install-service'
import { platformMustHaveFeatureEnabled } from '../authentication/ee-authorization'

export const platformPieceModule: FastifyPluginAsyncZod = async (app) => {
    app.addHook('onRoute', platformAdminApi.page('admin-guide/guides/manage-pieces'))
    await app.register(customPieceModule)
    await app.register(pieceUsageController, { prefix: '/v1/pieces' })
}

const customPieceModule: FastifyPluginAsyncZod = async (app) => {
    app.addHook('preHandler', platformMustHaveFeatureEnabled((platform) => platform.plan.customPiecesEnabled))
    await app.register(platformPieceController, { prefix: '/v1/pieces' })
}

const pieceUsageController: FastifyPluginAsyncZod = async (app) => {
    app.addHook('preHandler', platformMustHaveFeatureEnabled((platform) => platform.plan.customPiecesEnabled || platform.plan.managePiecesEnabled))
    app.get('/:pieceName/usage', GetPieceUsageRequest, async (req): Promise<GetPieceUsageResponse> => {
        return pieceMetadataService(req.log).getUsage({
            pieceName: req.params.pieceName,
            platformId: req.principal.platform.id,
        })
    })
}

const platformPieceController: FastifyPluginCallbackZod = (
    app,
    _opts,
    done,
) => {

    app.post('/', installPieceParams, async (req, reply) => {
        const platformId = req.principal.platform.id
        assertOneOfTheseScope(req.body.scope, [PieceScope.PLATFORM])
        await pieceInstallService(req.log).installPiece(
            platformId,
            req.body,
        )
        await reply.status(StatusCodes.CREATED).send({})
    },
    )
    done()
}


const installPieceParams = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER, PrincipalType.SERVICE]),
        mcp: { deny: true },
    },
    preValidation: attachMultipartFieldsToBody,
    schema: {
        tags: ['pieces'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        summary: 'Add a piece to a platform',
        description: 'Add a piece to a platform',
        body: AddPieceRequestBody,
        response: {
            [StatusCodes.CREATED]: z.object({}),
        },
    },
}

const GetPieceUsageRequest = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER, PrincipalType.SERVICE]),
    },
    schema: {
        tags: ['pieces'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        params: GetPieceUsageRequestParams,
        response: {
            [StatusCodes.OK]: GetPieceUsageResponse,
        },
    },
}

function assertOneOfTheseScope(
    scope: PieceScope,
    allowedScopes: PieceScope[],
): void {
    if (!allowedScopes.includes(scope)) {
        throw new ActivepiecesError({
            code: ErrorCode.AUTHORIZATION,
            params: {
                message: 'Only project scope is allowed for cloud platform',
            },
        })
    }
}
