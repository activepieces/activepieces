import { FileCompression, FileType } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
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
})

function vectorFor(text: string): number[] {
    const topic = text.toLowerCase().includes('invoice') ? 0 : 1
    return Array.from({ length: 768 }, (_, i) => (i === topic ? 1 : 0.01))
}

async function fileWithChunks({ ctx, chunks }: { ctx: TestContext, chunks: { content: string, metadata?: Record<string, unknown> }[] }): Promise<{ id: string }> {
    const service = knowledgeBaseService(app.log)
    const storedFile = createMockFile({ projectId: ctx.project.id, platformId: ctx.platform.id, data: Buffer.from('x'), type: FileType.KNOWLEDGE_BASE, compression: FileCompression.NONE, fileName: 'handbook.txt' })
    await db.save('file', storedFile)
    const file = await service.createFile({ projectId: ctx.project.id, fileId: storedFile.id, displayName: 'Handbook' })
    await service.storeChunks({ projectId: ctx.project.id, knowledgeBaseFileId: file.id, chunks: chunks.map(({ content, metadata }, chunkIndex) => ({ content, chunkIndex, metadata, embedding: vectorFor(content) })) })
    return file
}
