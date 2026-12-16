import { AiToolConfigWithoutSensitiveData, CreateAiToolConfigRequest, ListAiToolConfigsRequest, PrincipalType, SERVICE_KEY_SECURITY_OPENAPI, UpdateAiToolConfigRequest } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { ProjectResourceType } from '../core/security/authorization/common'
import { securityAccess } from '../core/security/authorization/fastify-security'
import { knowledgeBaseReembedJob } from '../knowledge-base/knowledge-base-reembed.job'
import { platformAdminApi } from '../mcp/platform-admin/platform-admin-api'
import { aiToolConfigService } from './ai-tool-config-service'
import { aiToolSources } from './ai-tool-sources'

export const aiToolConfigController: FastifyPluginAsyncZod = async (app) => {
    app.addHook('onRoute', platformAdminApi.page('admin-guide/guides/ai-capabilities'))
    app.get('/', ListAiToolConfigs, async (request) => {
        const platformId = request.principal.platform.id
        return aiToolConfigService(app.log).list({ platformId, includeSaved: request.query.include === 'saved' })
    })
    app.get('/search-sources', ListSearchSources, async (request) => {
        return aiToolSources(request.log).listSearchSources({ platformId: request.principal.platform.id, projectId: request.principal.projectId })
    })
    app.get('/image-sources', ListImageSources, async (request) => {
        return aiToolSources(request.log).listImageSources({ platformId: request.principal.platform.id, projectId: request.principal.projectId })
    })
    app.get('/sources', ListAgentToolSources, async (request) => {
        return aiToolSources(request.log).listAgentToolSources({ platformId: request.principal.platform.id, projectId: request.query.projectId })
    })
    app.post('/', UpsertAiToolConfig, async (request) => {
        const platformId = request.principal.platform.id
        await aiToolConfigService(app.log).upsert(platformId, request.body)
        await knowledgeBaseReembedJob(app.log).enqueue({ platformId })
    })
    app.post('/:id', UpdateAiToolConfig, async (request) => {
        const platformId = request.principal.platform.id
        await aiToolConfigService(app.log).update(platformId, request.params.id, request.body)
        await knowledgeBaseReembedJob(app.log).enqueue({ platformId })
    })
    app.delete('/:id', DeleteAiToolConfig, async (request, reply) => {
        const platformId = request.principal.platform.id
        await aiToolConfigService(app.log).delete(platformId, request.params.id)
        await knowledgeBaseReembedJob(app.log).enqueue({ platformId })
        return reply.status(StatusCodes.NO_CONTENT).send()
    })
}

const ListAiToolConfigs = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER, PrincipalType.SERVICE]),
    },
    schema: {
        tags: ['ai-capabilities'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'List the configured AI capabilities (web search, web scraping, image generation, embeddings): the default of each one, plus the saved service keys when include=saved. Secrets are never returned.',
        querystring: ListAiToolConfigsRequest,
        response: {
            [StatusCodes.OK]: z.array(AiToolConfigWithoutSensitiveData),
        },
    },
}

const ListSearchSources = {
    config: {
        security: securityAccess.engine(),
    },
    schema: {
        hide: true,
        response: {
            [StatusCodes.OK]: z.array(z.object({ value: z.string(), label: z.string() })),
        },
    },
}

const ListImageSources = {
    config: {
        security: securityAccess.engine(),
    },
    schema: {
        hide: true,
        response: {
            [StatusCodes.OK]: z.array(z.object({ value: z.string(), label: z.string(), models: z.array(z.object({ value: z.string(), label: z.string() })).optional() })),
        },
    },
}

const ToolSourceOptions = z.array(z.object({ value: z.string(), label: z.string() }))

const ListAgentToolSources = {
    config: {
        security: securityAccess.project([PrincipalType.USER], undefined, { type: ProjectResourceType.QUERY }),
    },
    schema: {
        hide: true,
        querystring: z.object({
            projectId: z.string(),
        }),
        response: {
            [StatusCodes.OK]: z.object({ search: ToolSourceOptions, images: ToolSourceOptions, scrape: ToolSourceOptions }),
        },
    },
}

const UpsertAiToolConfig = {
    config: {
        mcp: { deny: true },
        security: securityAccess.platformAdminOnly([PrincipalType.USER, PrincipalType.SERVICE]),
    },
    schema: {
        tags: ['ai-capabilities'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Set up an AI capability with a service API key or one of your AI provider keys.',
        body: CreateAiToolConfigRequest,
    },
}

const UpdateAiToolConfig = {
    config: {
        mcp: { writableFields: ['enabled'] },
        security: securityAccess.platformAdminOnly([PrincipalType.USER, PrincipalType.SERVICE]),
    },
    schema: {
        tags: ['ai-capabilities'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Update an AI capability, for example to turn it back on with its saved key.',
        params: z.object({
            id: z.string(),
        }),
        body: UpdateAiToolConfigRequest,
    },
}

const DeleteAiToolConfig = {
    config: {
        mcp: { writableFields: [] },
        security: securityAccess.platformAdminOnly([PrincipalType.USER, PrincipalType.SERVICE]),
    },
    schema: {
        tags: ['ai-capabilities'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Reset an AI capability so it falls back to the default AI provider.',
        params: z.object({
            id: z.string(),
        }),
        response: {
            [StatusCodes.NO_CONTENT]: z.never(),
        },
    },
}
