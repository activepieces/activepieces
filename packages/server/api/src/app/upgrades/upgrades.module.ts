import { DismissUpgradeBannerRequest, GetUpgradeReportRequest, PrincipalType, SetUpgradeNoteStatusParams, SetUpgradeNoteStatusRequest, UpgradeBannerState, UpgradeNoteStatusRecord, UpgradeReport } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { securityAccess } from '../core/security/authorization/fastify-security'
import { networkUtils } from '../helper/network-utils'
import { upgradeBannerService } from './banner/upgrade-banner.service'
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

    app.get('/banner', GetUpgradeBannerRouteConfig, async (request) => {
        return upgradeBannerService(request.log).get({ userId: request.principal.id, platformId: request.principal.platform.id })
    })

    app.post('/banner/dismiss', DismissUpgradeBannerRouteConfig, async (request) => {
        return upgradeBannerService(request.log).dismiss({ userId: request.principal.id, platformId: request.principal.platform.id, tag: request.body.tag })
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

const GetUpgradeBannerRouteConfig = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
    schema: {
        tags: ['upgrades'],
        description: 'Whether the Platform Admin banner and the Upgrades sidebar dot show for the current admin: both need a fresh, verified release feed with a release newer than the running one, and the banner stays hidden while the admin has dismissed that release',
        response: {
            200: UpgradeBannerState,
        },
    },
}

const DismissUpgradeBannerRouteConfig = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
    schema: {
        tags: ['upgrades'],
        description: 'Hides the Platform Admin banner for the current admin until the release feed has a release other than the dismissed tag',
        body: DismissUpgradeBannerRequest,
        response: {
            200: UpgradeBannerState,
        },
    },
}
