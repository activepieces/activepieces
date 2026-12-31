import { unique } from '@activepieces/core-utils'
import { AddAllowedEmbedOriginsRequestBody, AddAllowedEmbedOriginsResponse, EmbedSubdomain, GenerateEmbedSubdomainRequest, PrincipalType, SERVICE_KEY_SECURITY_OPENAPI } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { securityAccess } from '../../core/security/authorization/fastify-security'
import { platformAdminApi } from '../../mcp/platform-admin/platform-admin-api'
import { platformService } from '../../platform/platform.service'
import { embedSubdomainService } from './embed-subdomain.service'

export const embedSubdomainManageController: FastifyPluginAsyncZod = async (app) => {
    app.addHook('onRoute', platformAdminApi.page('admin-guide/guides/embedding'))
    app.get('/', GetSubdomainEndpoint, async (request) => {
        return embedSubdomainService(request.log).checkAndUpdateStatus({
            platformId: request.principal.platform.id,
        })
    })

    app.delete('/', RemoveSubdomainEndpoint, async (request, reply) => {
        await embedSubdomainService(request.log).remove({
            platformId: request.principal.platform.id,
        })
        return reply.status(StatusCodes.NO_CONTENT).send()
    })
}

export const embedSubdomainController: FastifyPluginAsyncZod = async (app) => {
    app.addHook('onRoute', platformAdminApi.page('admin-guide/guides/embedding'))
    app.post('/', UpsertSubdomainEndpoint, async (request) => {
        return embedSubdomainService(request.log).upsert({
            platformId: request.principal.platform.id,
            hostname: request.body.hostname,
        })
    })

    app.post('/allowed-embed-origins', AddAllowedEmbedOriginsEndpoint, async (request) => {
        const platformId = request.principal.platform.id
        const platform = await platformService(request.log).getOneOrThrow(platformId)
        const merged = unique([...platform.allowedEmbedOrigins, ...request.body.allowedEmbedOrigins])
        const updated = await platformService(request.log).update({
            id: platformId,
            allowedEmbedOrigins: merged,
        })
        return { allowedEmbedOrigins: updated.allowedEmbedOrigins }
    })
}

const UpsertSubdomainEndpoint = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
    schema: {
        body: GenerateEmbedSubdomainRequest,
        response: {
            [StatusCodes.OK]: EmbedSubdomain,
        },
    },
}

const GetSubdomainEndpoint = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
    schema: {
        response: {
            [StatusCodes.OK]: EmbedSubdomain.nullable(),
        },
    },
}

const RemoveSubdomainEndpoint = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
    schema: {
        response: {
            [StatusCodes.NO_CONTENT]: z.never(),
        },
    },
}

const AddAllowedEmbedOriginsEndpoint = {
    config: {
        security: securityAccess.publicPlatform([PrincipalType.SERVICE]),
    },
    schema: {
        tags: ['embedding'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Add origins to the list allowed to embed this platform in an iframe. Existing origins are preserved; duplicates are ignored.',
        body: AddAllowedEmbedOriginsRequestBody,
        response: {
            [StatusCodes.OK]: AddAllowedEmbedOriginsResponse,
        },
    },
}
