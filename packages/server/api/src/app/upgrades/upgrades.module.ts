import { GetUpgradeReportRequest, PrincipalType, SetUpgradeNoteStatusParams, SetUpgradeNoteStatusRequest, UpgradeNoteStatusRecord, UpgradeReport } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { securityAccess } from '../core/security/authorization/fastify-security'
import { networkUtils } from '../helper/network-utils'
import { upgradeNoteStatusService } from './store/upgrade-note-status.service'
import { upgradeReportService } from './upgrade-report.service'

export const upgradesModule: FastifyPluginAsyncZod = async (app) => {
    await app.register(upgradesController, { prefix: '/v1/upgrades' })
}

const upgradesController: FastifyPluginAsyncZod = async (app) => {
    app.get('/report', GetUpgradeReportRouteConfig, async (request) => {
        return upgradeReportService(request.log).get({ platformId: request.principal.platform.id, target: request.query.target })
    })

    app.post('/report/refresh', RefreshUpgradeReportRouteConfig, async (request) => {
        return upgradeReportService(request.log).get({ platformId: request.principal.platform.id, target: request.body.target, refresh: true })
    })

    app.post('/notes/:noteId/status', SetUpgradeNoteStatusRouteConfig, async (request) => {
        return upgradeNoteStatusService(request.log).set({
            platformId: request.principal.platform.id,
            noteId: request.params.noteId,
            status: request.body.status,
            note: request.body.note,
            userId: request.principal.id,
            ip: networkUtils.clientIp(request),
        })
    })
}

const GetUpgradeReportRouteConfig = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
    schema: {
        tags: ['upgrades'],
        description: 'Returns the upgrade checks of every release note between the running version and the target (the newest release when none is given) from the last check run, running them again when that run is older than 24 h or the release feed changed',
        querystring: GetUpgradeReportRequest,
        response: {
            200: UpgradeReport,
        },
    },
}

const RefreshUpgradeReportRouteConfig = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
    schema: {
        tags: ['upgrades'],
        description: 'Fetches the release feed and runs the upgrade checks again, each at most once a minute, and returns the report for the target',
        body: GetUpgradeReportRequest,
        response: {
            200: UpgradeReport,
        },
    },
}

const SetUpgradeNoteStatusRouteConfig = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
    schema: {
        tags: ['upgrades'],
        description: 'Marks an upgrade note done or not applicable on this platform, or clears the mark with a null status',
        params: SetUpgradeNoteStatusParams,
        body: SetUpgradeNoteStatusRequest,
        response: {
            200: UpgradeNoteStatusRecord.nullable(),
        },
    },
}
