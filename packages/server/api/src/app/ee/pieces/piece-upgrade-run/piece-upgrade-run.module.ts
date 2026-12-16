import { PieceUpgradePreview, PreviewPieceUpgradeRequestBody, PrincipalType, SERVICE_KEY_SECURITY_OPENAPI } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { securityAccess } from '../../../core/security/authorization/fastify-security'
import { platformMustHaveFeatureEnabled } from '../../authentication/ee-authorization'
import { pieceUpgradePlanner } from './piece-upgrade-planner'

export const pieceUpgradeRunModule: FastifyPluginAsyncZod = async (app) => {
    app.addHook('preHandler', platformMustHaveFeatureEnabled((platform) => platform.plan.managePiecesEnabled))
    await app.register(pieceUpgradeRunController, { prefix: '/v1/piece-upgrade-runs' })
}

const pieceUpgradeRunController: FastifyPluginAsyncZod = async (app) => {
    app.post('/preview', PreviewRequest, async (req) => {
        return pieceUpgradePlanner(req.log).preview({
            platformId: req.principal.platform.id,
            pieceName: req.body.pieceName,
            targetVersion: req.body.targetVersion,
        })
    })
}

const PreviewRequest = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER, PrincipalType.SERVICE]),
        mcp: { deny: true },
    },
    schema: {
        tags: ['piece-upgrade-runs'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        summary: 'Preview upgrading a piece across the platform\'s flows',
        description: 'Lists every flow that uses the piece below the target version, and whether each one can be upgraded or would be skipped, with the reason.',
        body: PreviewPieceUpgradeRequestBody,
        response: {
            [StatusCodes.OK]: PieceUpgradePreview,
        },
    },
}
