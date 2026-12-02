import { ApId } from '@activepieces/core-utils'
import { CreateSsoProviderRequest, PrincipalType, SsoProviderSummary, UpdateSsoProviderRequest } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { securityAccess } from '../../../core/security/authorization/fastify-security'
import { networkUtils } from '../../../helper/network-utils'
import { platformAdminApi } from '../../../mcp/platform-admin/platform-admin-api'
import { platformMustHaveFeatureEnabled } from '../ee-authorization'
import { ssoProviderService } from './sso-provider.service'

export const ssoProviderModule: FastifyPluginAsyncZod = async (app) => {
    app.addHook('preHandler', platformMustHaveFeatureEnabled((platform) => platform.plan.ssoEnabled))
    await app.register(ssoProviderController, { prefix: '/v1/sso-providers' })
}

const ssoProviderController: FastifyPluginAsyncZod = async (app) => {
    app.addHook('onRoute', platformAdminApi.page('admin-guide/guides/sso'))

    app.get('/', ListRequest, async (req) => {
        return ssoProviderService(req.log).list({ platformId: req.principal.platform.id })
    })

    app.post('/', CreateRequest, async (req, res) => {
        const provider = await ssoProviderService(req.log).create({
            platformId: req.principal.platform.id,
            config: req.body.config,
            userId: req.principal.id,
            ip: networkUtils.clientIp(req),
        })
        return res.status(StatusCodes.CREATED).send(provider)
    })

    app.post('/:id', UpdateRequest, async (req) => {
        return ssoProviderService(req.log).update({
            platformId: req.principal.platform.id,
            id: req.params.id,
            config: req.body.config,
            status: req.body.status,
            userId: req.principal.id,
            ip: networkUtils.clientIp(req),
        })
    })

    app.delete('/:id', RemoveRequest, async (req, res) => {
        await ssoProviderService(req.log).remove({
            platformId: req.principal.platform.id,
            id: req.params.id,
            userId: req.principal.id,
            ip: networkUtils.clientIp(req),
        })
        return res.status(StatusCodes.OK).send()
    })
}

const ListRequest = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
    schema: {
        response: {
            [StatusCodes.OK]: z.array(SsoProviderSummary),
        },
    },
}

const CreateRequest = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
        mcp: { deny: true },
    },
    schema: {
        body: CreateSsoProviderRequest,
        response: {
            [StatusCodes.CREATED]: SsoProviderSummary,
        },
    },
}

const UpdateRequest = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
        mcp: { deny: true },
    },
    schema: {
        params: z.object({
            id: ApId,
        }),
        body: UpdateSsoProviderRequest,
        response: {
            [StatusCodes.OK]: SsoProviderSummary,
        },
    },
}

const RemoveRequest = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
        mcp: { deny: true },
    },
    schema: {
        params: z.object({
            id: ApId,
        }),
    },
}
