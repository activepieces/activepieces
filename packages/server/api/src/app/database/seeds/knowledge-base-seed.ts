import { tryCatch } from '@activepieces/core-utils'
import { system } from '../../helper/system/system'
import { knowledgeBaseSchema } from '../../knowledge-base/knowledge-base-schema'
import { knowledgeBaseVectorIndex } from '../../knowledge-base/knowledge-base-vector-index'
import { DataSeed } from './data-seed'

export const knowledgeBaseSeed: DataSeed = {
    run: async () => {
        const log = system.globalLogger()
        await knowledgeBaseSchema.ensure(log)
        if (!await knowledgeBaseSchema.isAvailable()) {
            return
        }
        const { error } = await tryCatch(() => knowledgeBaseVectorIndex().ensure(log))
        if (error) {
            log.error({ error }, '[knowledgeBaseSeed] Could not reach Qdrant at AP_QDRANT_URL. Knowledge base changes wait in the outbox, and searches use pgvector where it is installed, until Qdrant is reachable. A private Qdrant host must be listed in AP_SSRF_ALLOW_LIST')
        }
    },
}
