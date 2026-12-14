import { FileCompression, FileType } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { pgvectorKnowledgeBaseIndex } from '../../../../src/app/knowledge-base/knowledge-base-pgvector-index'
import { EmbeddingStorage, knowledgeBaseSchema } from '../../../../src/app/knowledge-base/knowledge-base-schema'
import { knowledgeBaseService } from '../../../../src/app/knowledge-base/knowledge-base.service'
import { db } from '../../../helpers/db'
import { createMockFile } from '../../../helpers/mocks'
import { createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

const QDRANT_URL = process.env.AP_QDRANT_URL

let app: FastifyInstance
const pgvectorSearch = vi.spyOn(pgvectorKnowledgeBaseIndex, 'search')

describe.skipIf(QDRANT_URL === undefined)('knowledge base on Qdrant with embeddings stored as real[]', () => {
    let startedOnPgvector = false

    beforeAll(async () => {
        app = await setupTestEnvironment()
        startedOnPgvector = await knowledgeBaseSchema.embeddingStorage() === EmbeddingStorage.VECTOR
        if (startedOnPgvector) {
            await databaseConnection().query('DROP INDEX IF EXISTS "idx_kb_chunk_embedding"')
            await databaseConnection().query('ALTER TABLE knowledge_base_chunk ALTER COLUMN embedding TYPE real[] USING translate(embedding::text, \'[]\', \'{}\')::real[]')
        }
        await knowledgeBaseSchema.ensure(app.log)
    })

    afterAll(async () => {
        if (startedOnPgvector) {
            await databaseConnection().query('ALTER TABLE knowledge_base_chunk ALTER COLUMN embedding TYPE vector(768) USING translate(embedding::text, \'{}\', \'[]\')::vector')
            await knowledgeBaseSchema.ensure(app.log)
        }
        await teardownTestEnvironment()
    })

    it('stores embeddings as real[] and answers searches from Qdrant without pgvector', async () => {
        const ctx = await createTestContext(app)
        expect(await knowledgeBaseSchema.embeddingStorage()).toBe(EmbeddingStorage.REAL_ARRAY)
        expect(await knowledgeBaseSchema.isAvailable()).toBe(true)
        const file = await fileWithChunks({ ctx, contents: ['Every invoice is due in thirty days.', 'The office closes at six.'] })
        pgvectorSearch.mockClear()

        const semantic = await vi.waitFor(async () => {
            const results = await knowledgeBaseService(app.log).search({ projectId: ctx.project.id, knowledgeBaseFileIds: [file.id], queryEmbedding: vectorFor('invoice'), limit: 1 })
            expect(results).toHaveLength(1)
            return results
        }, { timeout: 10_000 })
        const hybrid = await knowledgeBaseService(app.log).search({ projectId: ctx.project.id, knowledgeBaseFileIds: [file.id], queryEmbedding: vectorFor('office'), limit: 2, queryText: 'office closes' })

        expect(semantic.map((row) => row.content)).toEqual(['Every invoice is due in thirty days.'])
        expect(hybrid[0].content).toBe('The office closes at six.')
        expect(hybrid[0].score).toBeGreaterThan(0.9)
        expect(pgvectorSearch).not.toHaveBeenCalled()
    })
})

function vectorFor(text: string): number[] {
    const topic = text.includes('invoice') ? 0 : 2
    return Array.from({ length: 768 }, (_, i) => (i === topic ? 1 : 0.01))
}

async function fileWithChunks({ ctx, contents }: { ctx: TestContext, contents: string[] }): Promise<{ id: string }> {
    const service = knowledgeBaseService(app.log)
    const storedFile = createMockFile({ projectId: ctx.project.id, platformId: ctx.platform.id, data: Buffer.from('x'), type: FileType.KNOWLEDGE_BASE, compression: FileCompression.NONE, fileName: 'handbook.txt' })
    await db.save('file', storedFile)
    const file = await service.createFile({ projectId: ctx.project.id, fileId: storedFile.id, displayName: 'Handbook' })
    await service.storeChunks({ projectId: ctx.project.id, knowledgeBaseFileId: file.id, chunks: contents.map((content, chunkIndex) => ({ content, chunkIndex, embedding: vectorFor(content) })) })
    return file
}
