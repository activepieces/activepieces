import { FileCompression, FileType } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { knowledgeBaseSchema } from '../../../../src/app/knowledge-base/knowledge-base-schema'
import { knowledgeBaseService } from '../../../../src/app/knowledge-base/knowledge-base.service'
import { db } from '../../../helpers/db'
import { createMockFile } from '../../../helpers/mocks'
import { createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance

describe('knowledge base embedding dimensions', () => {
    beforeAll(async () => {
        process.env.AP_KNOWLEDGE_BASE_EMBEDDING_DIMENSIONS = '256'
        app = await setupTestEnvironment()
        await knowledgeBaseSchema.ensure(app.log)
    })

    afterAll(async () => {
        delete process.env.AP_KNOWLEDGE_BASE_EMBEDDING_DIMENSIONS
        await teardownTestEnvironment()
    })

    it('stores and searches embeddings of the configured size, and clears generated ones when the size changes', async () => {
        const ctx = await createTestContext(app)
        const file = await fileWithChunks({ ctx, dimensions: 256 })

        const before = await search({ ctx, fileId: file.id, dimensions: 256 })
        await databaseConnection().query('UPDATE knowledge_base_chunk SET "embeddedWith" = $1 WHERE "knowledgeBaseFileId" = $2', ['key:model', file.id])
        process.env.AP_KNOWLEDGE_BASE_EMBEDDING_DIMENSIONS = '512'
        await knowledgeBaseSchema.ensure(app.log)
        const cleared = await knowledgeBaseService(app.log).listChunks({ projectId: ctx.project.id, knowledgeBaseFileId: file.id, embedded: false })
        const refilled = await fileWithChunks({ ctx, dimensions: 512 })
        const after = await search({ ctx, fileId: refilled.id, dimensions: 512 })

        expect(before.map((row) => row.content)).toEqual(['Every invoice is due in thirty days.'])
        expect(cleared).toHaveLength(1)
        expect(after.map((row) => row.content)).toEqual(['Every invoice is due in thirty days.'])
    })

    it('keeps embeddings callers supplied and disables the knowledge base instead of resizing over them', async () => {
        const ctx = await createTestContext(app)
        const current = process.env.AP_KNOWLEDGE_BASE_EMBEDDING_DIMENSIONS ?? '512'
        const file = await fileWithChunks({ ctx, dimensions: Number(current) })

        process.env.AP_KNOWLEDGE_BASE_EMBEDDING_DIMENSIONS = '384'
        await knowledgeBaseSchema.ensure(app.log)
        const disabled = await knowledgeBaseSchema.isAvailable()
        const kept = await knowledgeBaseService(app.log).listChunks({ projectId: ctx.project.id, knowledgeBaseFileId: file.id, embedded: true })
        process.env.AP_KNOWLEDGE_BASE_EMBEDDING_DIMENSIONS = current
        await knowledgeBaseSchema.ensure(app.log)

        expect(disabled).toBe(false)
        expect(kept).toHaveLength(1)
        expect(await knowledgeBaseSchema.isAvailable()).toBe(true)
    })
})

function vectorOf(dimensions: number): number[] {
    return Array.from({ length: dimensions }, (_, i) => (i === 0 ? 1 : 0.01))
}

async function search({ ctx, fileId, dimensions }: { ctx: TestContext, fileId: string, dimensions: number }) {
    return vi.waitFor(async () => {
        const results = await knowledgeBaseService(app.log).search({ projectId: ctx.project.id, knowledgeBaseFileIds: [fileId], queryEmbedding: vectorOf(dimensions), limit: 1 })
        expect(results).toHaveLength(1)
        return results
    }, { timeout: 15_000 })
}

async function fileWithChunks({ ctx, dimensions }: { ctx: TestContext, dimensions: number }): Promise<{ id: string }> {
    const service = knowledgeBaseService(app.log)
    const storedFile = createMockFile({ projectId: ctx.project.id, platformId: ctx.platform.id, data: Buffer.from('x'), type: FileType.KNOWLEDGE_BASE, compression: FileCompression.NONE, fileName: 'handbook.txt' })
    await db.save('file', storedFile)
    const file = await service.createFile({ projectId: ctx.project.id, fileId: storedFile.id, displayName: 'Handbook' })
    await service.storeChunks({ projectId: ctx.project.id, knowledgeBaseFileId: file.id, chunks: [{ content: 'Every invoice is due in thirty days.', chunkIndex: 0, embedding: vectorOf(dimensions) }] })
    return file
}
