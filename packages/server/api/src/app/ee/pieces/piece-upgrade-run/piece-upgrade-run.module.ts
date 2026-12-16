import { ListPieceUpgradeRunsRequestQuery, PieceUpgradePreview, PieceUpgradeRun, PieceUpgradeRunSummary, PreviewPieceUpgradeRequestBody, PrincipalType, SeekPage, SERVICE_KEY_SECURITY_OPENAPI, StartPieceUpgradeRunRequestBody } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { securityAccess } from '../../../core/security/authorization/fastify-security'
import { platformMustHaveFeatureEnabled } from '../../authentication/ee-authorization'
import { pieceUpgradePlanner } from './piece-upgrade-planner'
import { pieceUpgradeRunService } from './piece-upgrade-run.service'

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

    app.post('/', StartRequest, async (req, reply) => {
        const run = await pieceUpgradeRunService(req.log).start({
            platformId: req.principal.platform.id,
            userId: req.principal.type === PrincipalType.USER ? req.principal.id : null,
            pieceName: req.body.pieceName,
            targetVersion: req.body.targetVersion,
            flowIds: req.body.flowIds,
        })
        return reply.status(StatusCodes.CREATED).send(run)
    })

    app.get('/', ListRequest, async (req) => {
        return pieceUpgradeRunService(req.log).list({
            platformId: req.principal.platform.id,
            pieceName: req.query.pieceName,
            cursor: req.query.cursor,
            limit: req.query.limit,
        })
    })

    app.post('/:id/revert', RevertRequest, async (req, reply) => {
        const run = await pieceUpgradeRunService(req.log).revert({
            id: req.params.id,
            platformId: req.principal.platform.id,
            userId: req.principal.type === PrincipalType.USER ? req.principal.id : null,
        })
        return reply.status(StatusCodes.CREATED).send(run)
    })

    app.get('/:id', GetRequest, async (req) => {
        return pieceUpgradeRunService(req.log).getOneOrThrow({ id: req.params.id, platformId: req.principal.platform.id })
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

const StartRequest = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER, PrincipalType.SERVICE]),
        mcp: { deny: true },
    },
    schema: {
        tags: ['piece-upgrade-runs'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        summary: 'Upgrade a piece across the platform\'s flows',
        description: 'Starts a background run that moves every selected flow below the target version onto it, republishing published flows and keeping pending drafts. Flows that would break are skipped.',
        body: StartPieceUpgradeRunRequestBody,
        response: {
            [StatusCodes.CREATED]: PieceUpgradeRun,
        },
    },
}

const ListRequest = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER, PrincipalType.SERVICE]),
        mcp: { deny: true },
    },
    schema: {
        tags: ['piece-upgrade-runs'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        summary: 'List piece upgrade runs',
        querystring: ListPieceUpgradeRunsRequestQuery,
        response: {
            [StatusCodes.OK]: SeekPage(PieceUpgradeRunSummary),
        },
    },
}

const GetRequest = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER, PrincipalType.SERVICE]),
        mcp: { deny: true },
    },
    schema: {
        tags: ['piece-upgrade-runs'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        summary: 'Get a piece upgrade run with its per-flow results',
        params: z.object({ id: z.string() }),
        response: {
            [StatusCodes.OK]: PieceUpgradeRun,
        },
    },
}

const RevertRequest = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER, PrincipalType.SERVICE]),
        mcp: { deny: true },
    },
    schema: {
        tags: ['piece-upgrade-runs'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        summary: 'Revert a piece upgrade run',
        description: 'Starts a background run that moves every step the upgrade changed, and that is still on the upgrade\'s target version, back to the version it had before. A run can be reverted once.',
        params: z.object({ id: z.string() }),
        response: {
            [StatusCodes.CREATED]: PieceUpgradeRun,
        },
    },
}
