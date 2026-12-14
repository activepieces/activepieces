import { FileCompression, FileType } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { knowledgeBaseService } from '../../../../src/app/knowledge-base/knowledge-base.service'
import { db } from '../../../helpers/db'
import { createMockFile } from '../../../helpers/mocks'
import { createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance

describe('knowledge base retrieval', () => {
    beforeAll(async () => {
        app = await setupTestEnvironment()
    })

    afterAll(async () => {
        await teardownTestEnvironment()
    })

    it('returns only chunks whose metadata matches every filter key', async () => {
        const ctx = await createTestContext(app)
        const file = await fileWithChunks({ ctx, chunks: [
            { content: 'Invoices from the EU office are due in thirty days.', metadata: { region: 'eu', year: 2026 } },
            { content: 'Invoices from the US office are due in sixty days.', metadata: { region: 'us', year: 2026 } },
            { content: 'Old EU invoices were due in ninety days.', metadata: { region: 'eu', year: 2024 } },
        ] })

        const results = await knowledgeBaseService(app.log).search({ projectId: ctx.project.id, knowledgeBaseFileIds: [file.id], queryEmbedding: vectorFor('invoice'), limit: 5, metadataFilter: { region: 'eu', year: 2026 } })

        expect(results.map((row) => row.content)).toEqual(['Invoices from the EU office are due in thirty days.'])
    })

    it('finds an exact term that vector search ranks low, and keeps it above the similarity threshold', async () => {
        const ctx = await createTestContext(app)
        const filler = Array.from({ length: 30 }, (_, i) => ({ content: `Warehouse shift note ${i}.`, embedding: topicVector(3) }))
        const file = await fileWithChunks({ ctx, chunks: [
            { content: 'General invoice handling notes.', embedding: topicVector(0) },
            { content: 'Part SKU-4471 ships from Berlin.', embedding: topicVector(5) },
            ...filler,
        ] })
        const search = { projectId: ctx.project.id, knowledgeBaseFileIds: [file.id], queryEmbedding: topicVector(0), limit: 2, similarityThreshold: 0.5 }

        const vectorOnly = await knowledgeBaseService(app.log).search(search)
        const hybrid = await knowledgeBaseService(app.log).search({ ...search, queryText: 'Where does SKU-4471 ship from?' })

        expect(vectorOnly.map((row) => row.content)).toEqual(['General invoice handling notes.'])
        expect(hybrid.map((row) => row.content).sort()).toEqual(['General invoice handling notes.', 'Part SKU-4471 ships from Berlin.'])
    })

    it('does not let common words in the question pull unrelated chunks past the similarity threshold', async () => {
        const ctx = await createTestContext(app)
        const file = await fileWithChunks({ ctx, chunks: [
            { content: 'What is the shift schedule for the warehouse?', embedding: topicVector(3) },
        ] })

        const results = await knowledgeBaseService(app.log).search({ projectId: ctx.project.id, knowledgeBaseFileIds: [file.id], queryEmbedding: topicVector(0), limit: 2, similarityThreshold: 0.5, queryText: 'What is the refund policy?' })

        expect(results).toEqual([])
    })

    it('keeps a chunk that shares only some words with the question below the similarity threshold', async () => {
        const ctx = await createTestContext(app)
        const file = await fileWithChunks({ ctx, chunks: [
            { content: 'Enterprise customers get a named account manager.', embedding: topicVector(3) },
            { content: 'Refunds for enterprise customers take ten days.', embedding: topicVector(4) },
        ] })

        const results = await knowledgeBaseService(app.log).search({ projectId: ctx.project.id, knowledgeBaseFileIds: [file.id], queryEmbedding: topicVector(0), limit: 2, similarityThreshold: 0.5, queryText: 'refund policy for enterprise customers' })

        expect(results.map((row) => row.content)).toEqual([])
    })

    it.skipIf(process.env.AP_QDRANT_URL !== undefined)('records changed files in the outbox while Qdrant is off, so turning it on copies them', async () => {
        const ctx = await createTestContext(app)
        const file = await fileWithChunks({ ctx, chunks: [{ content: 'The office closes at six.' }] })

        const outbox: { projectId: string }[] = await databaseConnection().query('SELECT "projectId" FROM knowledge_base_vector_outbox WHERE "knowledgeBaseFileId" = $1', [file.id])

        expect(outbox).toEqual([{ projectId: ctx.project.id }])
    })
})

function topicVector(topic: number): number[] {
    return Array.from({ length: 768 }, (_, i) => (i === topic ? 1 : 0.01))
}

function vectorFor(text: string): number[] {
    const topic = text.toLowerCase().includes('invoice') ? 0 : 1
    return Array.from({ length: 768 }, (_, i) => (i === topic ? 1 : 0.01))
}

async function fileWithChunks({ ctx, chunks }: { ctx: TestContext, chunks: { content: string, metadata?: Record<string, unknown>, embedding?: number[] }[] }): Promise<{ id: string }> {
    const service = knowledgeBaseService(app.log)
    const storedFile = createMockFile({ projectId: ctx.project.id, platformId: ctx.platform.id, data: Buffer.from('x'), type: FileType.KNOWLEDGE_BASE, compression: FileCompression.NONE, fileName: 'handbook.txt' })
    await db.save('file', storedFile)
    const file = await service.createFile({ projectId: ctx.project.id, fileId: storedFile.id, displayName: 'Handbook' })
    await service.storeChunks({ projectId: ctx.project.id, knowledgeBaseFileId: file.id, chunks: chunks.map(({ content, metadata, embedding }, chunkIndex) => ({ content, chunkIndex, metadata, embedding: embedding ?? vectorFor(content) })) })
    return file
}
