import { AuthenticationResponse, CheckEmailChangeAddressRequestBody, ConfirmEmailChangeRequestBody, EmailChangeAddressCheck, EmailChangeEligibility, PrincipalType, RequestEmailChangeCodeRequestBody } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { securityAccess } from '../../../core/security/authorization/fastify-security'
import { emailChangeCheckRateLimit, emailChangeRateLimit } from '../../../core/security/rate-limit'
import { networkUtils } from '../../../helper/network-utils'
import { emailChangeService } from './email-change.service'

export const emailChangeController: FastifyPluginAsyncZod = async (app) => {
    app.post('/check', CheckRequest, async (req) => {
        return emailChangeService(req.log).check({ userId: req.principal.id })
    })

    app.post('/check-address', CheckAddressRequest, async (req) => {
        return emailChangeService(req.log).checkAddress({ userId: req.principal.id, body: req.body })
    })

    app.post('/request-code', RequestCodeRequest, async (req, reply) => {
        await emailChangeService(req.log).requestCode({
            userId: req.principal.id,
            platformId: req.principal.platform.id,
            body: req.body,
        })
        return reply.code(StatusCodes.NO_CONTENT).send()
    })

    app.post('/confirm', ConfirmRequest, async (req) => {
        return emailChangeService(req.log).confirm({
            userId: req.principal.id,
            platformId: req.principal.platform.id,
            body: req.body,
            ip: networkUtils.clientIp(req),
        })
    })
}

const CheckRequest = {
    config: {
        security: securityAccess.publicPlatform([PrincipalType.USER]),
        rateLimit: emailChangeCheckRateLimit,
    },
    schema: {
        response: {
            [StatusCodes.OK]: EmailChangeEligibility,
        },
    },
}

const CheckAddressRequest = {
    config: {
        security: securityAccess.publicPlatform([PrincipalType.USER]),
        rateLimit: emailChangeCheckRateLimit,
    },
    schema: {
        body: CheckEmailChangeAddressRequestBody,
        response: {
            [StatusCodes.OK]: EmailChangeAddressCheck,
        },
    },
}

const RequestCodeRequest = {
    config: {
        security: securityAccess.publicPlatform([PrincipalType.USER]),
        rateLimit: emailChangeRateLimit,
    },
    schema: {
        body: RequestEmailChangeCodeRequestBody,
    },
}

const ConfirmRequest = {
    config: {
        security: securityAccess.publicPlatform([PrincipalType.USER]),
        rateLimit: emailChangeRateLimit,
    },
    schema: {
        body: ConfirmEmailChangeRequestBody,
        response: {
            [StatusCodes.OK]: AuthenticationResponse,
        },
    },
}
