import { AIProviderName } from '@activepieces/core-utils'
import { FileCompression, FileType } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { transaction } from '../../../../src/app/core/db/transaction'
import { pgvectorKnowledgeBaseIndex } from '../../../../src/app/knowledge-base/knowledge-base-pgvector-index'
import { knowledgeBaseVectorIndex } from '../../../../src/app/knowledge-base/knowledge-base-vector-index'
import { knowledgeBaseVectorOutbox } from '../../../../src/app/knowledge-base/knowledge-base-vector-outbox'
import { knowledgeBaseService } from '../../../../src/app/knowledge-base/knowledge-base.service'
import { db } from '../../../helpers/db'
import { createMockFile, mockAndSaveAIProvider } from '../../../helpers/mocks'
import { createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

const QDRANT_URL = process.env.AP_QDRANT_URL
const COLLECTION = 'activepieces_knowledge_base_chunks'

let app: FastifyInstance
const pgvectorSearch = vi.spyOn(pgvectorKnowledgeBaseIndex, 'search')

describe.skipIf(QDRANT_URL === undefined)('knowledge base on Qdrant', () => {
    beforeAll(async () => {
        app = await setupTestEnvironment()
    })

    beforeEach(async () => {
        await untilQdrantAnswers()
    })

    afterAll(async () => {
        await teardownTestEnvironment()
    })

    it('answers a search from Qdrant with the chunk text stored in Postgres', async () => {
        const ctx = await createTestContext(app)
        const file = await fileWithChunks({ ctx, contents: ['Every invoice is due in thirty days.', 'The office closes at six.'] })

        const results = await knowledgeBaseService(app.log).search({ projectId: ctx.project.id, knowledgeBaseFileIds: [file.id], queryEmbedding: vectorFor('invoice'), limit: 1 })

        expect(results.map((row) => row.content)).toEqual(['Every invoice is due in thirty days.'])
        expect(pgvectorSearch).not.toHaveBeenCalled()
        expect(await pointCount({ projectId: ctx.project.id, knowledgeBaseFileId: file.id })).toBe(2)
    })

    it('never returns another project\'s chunks, even when asked for its file', async () => {
        const owner = await createTestContext(app)
        const outsider = await createTestContext(app)
        const file = await fileWithChunks({ ctx: owner, contents: ['Every invoice is due in thirty days.'] })

        const results = await knowledgeBaseService(app.log).search({ projectId: outsider.project.id, knowledgeBaseFileIds: [file.id], queryEmbedding: vectorFor('invoice'), limit: 5 })

        expect(results).toEqual([])
        expect(pgvectorSearch).not.toHaveBeenCalled()
    })

    it('filters on chunk metadata inside Qdrant', async () => {
        const ctx = await createTestContext(app)
        const file = await fileWithChunks({ ctx, contents: ['Every invoice is due in thirty days.', 'Every invoice is due in sixty days.'], metadata: [{ region: 'eu', rate: 1.5 }, { region: 'us', rate: 1.5 }] })

        const results = await knowledgeBaseService(app.log).search({ projectId: ctx.project.id, knowledgeBaseFileIds: [file.id], queryEmbedding: vectorFor('invoice'), limit: 5, metadataFilter: { region: 'us', rate: 1.5 } })

        expect(results.map((row) => row.content)).toEqual(['Every invoice is due in sixty days.'])
        expect(pgvectorSearch).not.toHaveBeenCalled()
    })

    it('clears the outbox once a write reaches Qdrant, and the outbox job repairs a file whose copy was lost', async () => {
        const ctx = await createTestContext(app)
        const file = await fileWithChunks({ ctx, contents: ['Every invoice is due in thirty days.'] })
        expect(await db.findBy('knowledge_base_vector_outbox', { knowledgeBaseFileId: file.id })).toEqual([])

        await fetch(`${QDRANT_URL}/collections/${COLLECTION}/points/delete?wait=true`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ filter: fileFilter({ projectId: ctx.project.id, knowledgeBaseFileId: file.id }) }) })
        await db.save('knowledge_base_vector_outbox', { knowledgeBaseFileId: file.id, projectId: ctx.project.id, staleSince: new Date(Date.now() - 60_000).toISOString() })
        await knowledgeBaseVectorIndex().refreshStaleFiles(app.log)

        expect(await pointCount({ projectId: ctx.project.id, knowledgeBaseFileId: file.id })).toBe(1)
        expect(await db.findBy('knowledge_base_vector_outbox', { knowledgeBaseFileId: file.id })).toEqual([])
    })

    it('drops the points of chunks a full restore removed', async () => {
        const ctx = await createTestContext(app)
        const file = await fileWithChunks({ ctx, contents: ['Every invoice is due in thirty days.', 'The office closes at six.', 'Parking is free.'] })

        await knowledgeBaseService(app.log).storeChunks({ projectId: ctx.project.id, knowledgeBaseFileId: file.id, chunks: [{ content: 'Parking is free.', chunkIndex: 0, embedding: vectorFor('parking') }] })

        expect(await pointCount({ projectId: ctx.project.id, knowledgeBaseFileId: file.id })).toBe(1)
    })

    it('removes a deleted file from Qdrant', async () => {
        const ctx = await createTestContext(app)
        const file = await fileWithChunks({ ctx, contents: ['Every invoice is due in thirty days.'] })

        await knowledgeBaseService(app.log).deleteFile({ projectId: ctx.project.id, id: file.id })

        expect(await pointCount({ projectId: ctx.project.id, knowledgeBaseFileId: file.id })).toBe(0)
    })

    it('stamps the model on Qdrant points when it stamps unstamped chunks in Postgres', async () => {
        const ctx = await createTestContext(app)
        await mockAndSaveAIProvider({ platformId: ctx.platform.id, provider: AIProviderName.OPENAI, enabledForChat: true })
        const [key] = await db.findBy<{ id: string }>('ai_provider', { platformId: ctx.platform.id })
        const file = await fileWithChunks({ ctx, contents: ['Every invoice is due in thirty days.'] })
        const [chunk] = await knowledgeBaseService(app.log).listChunks({ projectId: ctx.project.id, knowledgeBaseFileId: file.id })
        await db.update('knowledge_base_chunk', chunk.id, { embeddedWith: null })
        await transaction((entityManager) => knowledgeBaseVectorOutbox.markStale({ entityManager, files: [{ projectId: ctx.project.id, knowledgeBaseFileId: file.id }] }))
        await knowledgeBaseVectorIndex().refreshFile({ projectId: ctx.project.id, knowledgeBaseFileId: file.id, log: app.log })

        await knowledgeBaseService(app.log).reembedStaleChunks({ platformId: ctx.platform.id })

        const stamped = `${key.id}:text-embedding-3-small`
        expect(await pointCount({ projectId: ctx.project.id, knowledgeBaseFileId: file.id, embeddedWith: stamped })).toBe(1)
    })

    it('copies existing embeddings into a new collection, then answers from it', async () => {
        const ctx = await createTestContext(app)
        const file = await fileWithChunks({ ctx, contents: ['Every invoice is due in thirty days.', 'The office closes at six.'] })
        await fetch(`${QDRANT_URL}/collections/${COLLECTION}`, { method: 'DELETE' })

        await knowledgeBaseVectorIndex().ensure(app.log)

        await vi.waitFor(async () => expect(await pointCount({ projectId: ctx.project.id, knowledgeBaseFileId: file.id })).toBe(2), { timeout: 10_000 })
        await vi.waitFor(async () => expect(await collectionMetadata()).toEqual({ backfillVersion: 2 }), { timeout: 10_000 })
        await untilQdrantAnswers()
        const results = await knowledgeBaseService(app.log).search({ projectId: ctx.project.id, knowledgeBaseFileIds: [file.id], queryEmbedding: vectorFor('invoice'), limit: 1 })
        expect(results.map((row) => row.content)).toEqual(['Every invoice is due in thirty days.'])
        expect(pgvectorSearch).not.toHaveBeenCalled()
    })
})

async function untilQdrantAnswers(): Promise<void> {
    await vi.waitFor(async () => {
        pgvectorSearch.mockClear()
        await knowledgeBaseService(app.log).search({ projectId: 'probe', knowledgeBaseFileIds: ['probe'], queryEmbedding: vectorFor(''), limit: 1 })
        expect(pgvectorSearch).not.toHaveBeenCalled()
    }, { timeout: 10_000 })
    pgvectorSearch.mockClear()
}

function vectorFor(text: string): number[] {
    const topic = text.includes('invoice') ? 0 : text.includes('parking') ? 1 : 2
    return Array.from({ length: 768 }, (_, i) => (i === topic ? 1 : 0.01))
}

async function fileWithChunks({ ctx, contents, metadata }: { ctx: TestContext, contents: string[], metadata?: Record<string, unknown>[] }): Promise<{ id: string }> {
    const service = knowledgeBaseService(app.log)
    const storedFile = createMockFile({ projectId: ctx.project.id, platformId: ctx.platform.id, data: Buffer.from('x'), type: FileType.KNOWLEDGE_BASE, compression: FileCompression.NONE, fileName: 'handbook.txt' })
    await db.save('file', storedFile)
    const file = await service.createFile({ projectId: ctx.project.id, fileId: storedFile.id, displayName: 'Handbook' })
    await service.storeChunks({ projectId: ctx.project.id, knowledgeBaseFileId: file.id, chunks: contents.map((content, chunkIndex) => ({ content, chunkIndex, metadata: metadata?.[chunkIndex], embedding: vectorFor(content) })) })
    return file
}

function fileFilter({ projectId, knowledgeBaseFileId, embeddedWith }: { projectId: string, knowledgeBaseFileId: string, embeddedWith?: string }) {
    const must = [{ key: 'projectId', match: { value: projectId } }, { key: 'knowledgeBaseFileId', match: { value: knowledgeBaseFileId } }]
    return { must: embeddedWith === undefined ? must : [...must, { key: 'embeddedWith', match: { value: embeddedWith } }] }
}

async function pointCount({ projectId, knowledgeBaseFileId, embeddedWith }: { projectId: string, knowledgeBaseFileId: string, embeddedWith?: string }): Promise<number> {
    const response = await qdrant({ path: '/points/count', body: { exact: true, filter: fileFilter({ projectId, knowledgeBaseFileId, embeddedWith }) } })
    return response.result.count
}

async function qdrant({ path, body }: { path: string, body: unknown }): Promise<{ result: { count: number } }> {
    const response = await fetch(`${QDRANT_URL}/collections/${COLLECTION}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
    })
    return response.json()
}

async function collectionMetadata(): Promise<unknown> {
    const response = await fetch(`${QDRANT_URL}/collections/${COLLECTION}`)
    const body: { result: { config: { metadata?: unknown } } } = await response.json()
    return body.result.config.metadata
}
