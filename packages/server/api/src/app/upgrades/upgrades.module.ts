import { apVersionUtil } from '@activepieces/server-utils'
import { ApEnvironment, GetUpgradeReportRequest, PrincipalType, SetUpgradeNoteStatusParams, SetUpgradeNoteStatusRequest, UpgradeCheckResult, UpgradeNoteStatusRecord, UpgradeReport } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { securityAccess } from '../core/security/authorization/fastify-security'
import { networkUtils } from '../helper/network-utils'
import { system } from '../helper/system/system'
import { AppSystemProp } from '../helper/system/system-props'
import { upgradeCheckEngine } from './checks/upgrade-check-engine'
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

    app.post('/checks/try', TryUpgradeCheckRouteConfig, async (request, reply) => {
        if (system.get(AppSystemProp.ENVIRONMENT) !== ApEnvironment.DEVELOPMENT) {
            return reply.status(StatusCodes.NOT_FOUND).send({ message: 'Trying an upgrade check is only available when AP_ENVIRONMENT is dev' })
        }
        return upgradeCheckEngine(request.log).evaluate({
            platformId: request.principal.platform.id,
            note: { id: TRY_NOTE_ID, release: apVersionUtil.getRunningTag(), check: request.body.check },
        })
    })
}

const TRY_NOTE_ID = 'try'

const TryUpgradeCheckRequest = z.object({
    check: z.unknown(),
})

const TryUpgradeCheckUnavailable = z.object({
    message: z.string(),
})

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

const TryUpgradeCheckRouteConfig = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
    schema: {
        hide: true,
        tags: ['upgrades'],
        description: 'Development only: runs one upgrade check against this platform and returns what it matched, so the author of a breaking-change entry can try its check on a local instance',
        body: TryUpgradeCheckRequest,
        response: {
            200: UpgradeCheckResult,
            404: TryUpgradeCheckUnavailable,
        },
    },
}
