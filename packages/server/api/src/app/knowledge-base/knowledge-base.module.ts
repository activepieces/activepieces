import { ActivepiecesError, ErrorCode } from '@activepieces/core-utils'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { knowledgeBaseSchema } from './knowledge-base-schema'
import { knowledgeBaseController } from './knowledge-base.controller'

export const knowledgeBaseModule: FastifyPluginAsyncZod = async (app) => {
    app.addHook('preHandler', async () => {
        const available = await knowledgeBaseSchema.isAvailable()
        if (!available) {
            throw new ActivepiecesError({
                code: ErrorCode.FEATURE_DISABLED,
                params: {
                    message: 'Knowledge base requires the pgvector extension, or AP_QDRANT_URL. Ask your database administrator to run `CREATE EXTENSION vector;` in the Activepieces database, or set AP_QDRANT_URL, then restart.',
                },
            })
        }
    })
    await app.register(knowledgeBaseController, { prefix: '/v1/knowledge-base/files' })
}
