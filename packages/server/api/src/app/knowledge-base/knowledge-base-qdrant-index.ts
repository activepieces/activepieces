import { createHash } from 'node:crypto'
import { isNil } from '@activepieces/core-utils'
import { EMBEDDING_DIMENSIONS, safeHttp } from '@activepieces/server-utils'
import { AxiosInstance } from 'axios'
import { FastifyBaseLogger } from 'fastify'
import { transaction } from '../core/db/transaction'
import { databaseConnection } from '../database/database-connection'
import { distributedLock } from '../database/redis-connections'
import { rejectedPromiseHandler } from '../helper/promise-handler'
import { system } from '../helper/system/system'
import { AppSystemProp } from '../helper/system/system-props'
import { KnowledgeBaseFileEntity } from './knowledge-base-file.entity'
import type { KnowledgeBaseVectorIndex, SyncFileParams, VectorSearchHit } from './knowledge-base-vector-index'

let httpClient: AxiosInstance | null = null
let collectionReady = false

function qdrant(): AxiosInstance {
    httpClient ??= safeHttp.createAxios({
        baseURL: system.getOrThrow(AppSystemProp.QDRANT_URL),
        timeout: REQUEST_TIMEOUT_MS,
        headers: apiKeyHeader(system.get(AppSystemProp.QDRANT_API_KEY)),
    })
    return httpClient
}

function apiKeyHeader(apiKey: string | undefined): Record<string, string> {
    return isNil(apiKey) ? {} : { 'api-key': apiKey }
}

async function ensureCollection(): Promise<void> {
    if (collectionReady) {
        return
    }
    const { data } = await qdrant().get<QdrantResponse<{ exists: boolean }>>(`/collections/${COLLECTION}/exists`)
    if (!data.result.exists) {
        await qdrant().put(`/collections/${COLLECTION}`, { vectors: { size: EMBEDDING_DIMENSIONS, distance: 'Cosine' } })
    }
    await qdrant().put(`/collections/${COLLECTION}/index?wait=true`, { field_name: 'projectId', field_schema: { type: 'keyword', is_tenant: true } })
    await qdrant().put(`/collections/${COLLECTION}/index?wait=true`, { field_name: 'knowledgeBaseFileId', field_schema: 'keyword' })
    collectionReady = true
    const log = system.globalLogger()
    rejectedPromiseHandler(backfillOnce(log), log)
}

async function backfillOnce(log: FastifyBaseLogger): Promise<void> {
    await distributedLock(log).runExclusive({
        key: BACKFILL_LOCK_KEY,
        timeoutInSeconds: BACKFILL_LOCK_TIMEOUT_SECONDS,
        fn: async () => {
            const { data } = await qdrant().get<QdrantResponse<{ config: { metadata?: { backfilled?: boolean } } }>>(`/collections/${COLLECTION}`)
            if (data.result.config.metadata?.backfilled === true) {
                return
            }
            const files: { projectId: string, knowledgeBaseFileId: string }[] = await databaseConnection().query(
                'SELECT DISTINCT "projectId", "knowledgeBaseFileId" FROM knowledge_base_chunk WHERE embedding IS NOT NULL',
            )
            for (const { projectId, knowledgeBaseFileId } of files) {
                await transaction((entityManager) => syncFile({ entityManager, projectId, knowledgeBaseFileId }))
            }
            await qdrant().patch(`/collections/${COLLECTION}`, { metadata: { backfilled: true } })
            log.info({ knowledgeBaseFileCount: files.length }, '[qdrantKnowledgeBaseIndex#backfillOnce] Copied existing knowledge base embeddings into Qdrant')
        },
    })
}

function pointIdOf(chunkId: string): string {
    const hex = createHash('sha256').update(chunkId).digest('hex')
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`
}

function fileFilter({ projectId, knowledgeBaseFileIds }: { projectId: string, knowledgeBaseFileIds: string[] }): { must: QdrantCondition[] } {
    return {
        must: [
            { key: 'projectId', match: { value: projectId } },
            { key: 'knowledgeBaseFileId', match: { any: knowledgeBaseFileIds } },
        ],
    }
}

function embeddedWithFilter(embeddedWith: string | undefined): QdrantFilter[] {
    if (isNil(embeddedWith)) {
        return []
    }
    return [{ should: [{ key: 'embeddedWith', match: { value: embeddedWith } }, { is_null: { key: 'embeddedWith' } }] }]
}

function parseVector(embedding: string): number[] {
    const parsed: unknown = JSON.parse(embedding)
    if (!Array.isArray(parsed) || !parsed.every((value) => typeof value === 'number')) {
        throw new Error('Stored knowledge base embedding is not a numeric vector')
    }
    return parsed
}

async function syncFile({ entityManager, projectId, knowledgeBaseFileId }: SyncFileParams): Promise<void> {
    await entityManager.getRepository(KnowledgeBaseFileEntity)
        .createQueryBuilder('file')
        .setLock('pessimistic_write')
        .where('file.id = :knowledgeBaseFileId AND file."projectId" = :projectId', { knowledgeBaseFileId, projectId })
        .getOne()
    const chunks: IndexedChunkRow[] = await entityManager.query(
        `SELECT id, embedding::text AS embedding, "embeddedWith" FROM knowledge_base_chunk
         WHERE "projectId" = $1 AND "knowledgeBaseFileId" = $2 AND embedding IS NOT NULL`,
        [projectId, knowledgeBaseFileId],
    )
    await ensureCollection()
    const points = chunks.map((chunk) => ({
        id: pointIdOf(chunk.id),
        vector: parseVector(chunk.embedding),
        payload: { projectId, knowledgeBaseFileId, chunkId: chunk.id, embeddedWith: chunk.embeddedWith },
    }))
    for (let start = 0; start < points.length; start += UPSERT_BATCH_SIZE) {
        await qdrant().put(`/collections/${COLLECTION}/points?wait=true`, { points: points.slice(start, start + UPSERT_BATCH_SIZE) })
    }
    const filter = fileFilter({ projectId, knowledgeBaseFileIds: [knowledgeBaseFileId] })
    await qdrant().post(`/collections/${COLLECTION}/points/delete?wait=true`, {
        filter: { ...filter, must_not: [{ has_id: points.map((point) => point.id) }] },
    })
}

export const qdrantKnowledgeBaseIndex: KnowledgeBaseVectorIndex = {
    async ensure() {
        collectionReady = false
        await ensureCollection()
    },

    syncFile,

    async deleteFile({ projectId, knowledgeBaseFileId }) {
        await ensureCollection()
        await qdrant().post(`/collections/${COLLECTION}/points/delete?wait=true`, {
            filter: fileFilter({ projectId, knowledgeBaseFileIds: [knowledgeBaseFileId] }),
        })
    },

    async search({ projectId, knowledgeBaseFileIds, queryEmbedding, limit, embeddedWith }) {
        if (knowledgeBaseFileIds.length === 0) {
            return []
        }
        await ensureCollection()
        const filter = fileFilter({ projectId, knowledgeBaseFileIds })
        const { data } = await qdrant().post<QdrantResponse<{ points: QdrantScoredPoint[] }>>(`/collections/${COLLECTION}/points/query`, {
            query: queryEmbedding,
            filter: { must: [...filter.must, ...embeddedWithFilter(embeddedWith)] },
            limit,
            with_payload: ['chunkId'],
        })
        const hits = data.result.points.flatMap((point) => isNil(point.payload?.chunkId) ? [] : [{ chunkId: point.payload.chunkId, score: point.score }])
        if (hits.length === 0) {
            return []
        }
        const rows: StoredChunkRow[] = await databaseConnection().query(
            'SELECT id, content, metadata, "chunkIndex" FROM knowledge_base_chunk WHERE "projectId" = $1 AND id = ANY($2)',
            [projectId, hits.map((hit) => hit.chunkId)],
        )
        const rowById = new Map(rows.map((row) => [row.id, row]))
        return hits.flatMap((hit): VectorSearchHit[] => {
            const row = rowById.get(hit.chunkId)
            return isNil(row) ? [] : [{ ...row, similarity: hit.score }]
        })
    },
}

const COLLECTION = 'activepieces_knowledge_base_chunks'
const UPSERT_BATCH_SIZE = 100
const REQUEST_TIMEOUT_MS = 30_000
const BACKFILL_LOCK_KEY = 'knowledge_base_qdrant_backfill'
const BACKFILL_LOCK_TIMEOUT_SECONDS = 600

type QdrantResponse<T> = {
    result: T
}

type QdrantScoredPoint = {
    id: string
    score: number
    payload?: { chunkId?: string }
}

type QdrantCondition = Record<string, unknown> | QdrantFilter

type QdrantFilter = {
    must?: QdrantCondition[]
    should?: QdrantCondition[]
    must_not?: QdrantCondition[]
}

type IndexedChunkRow = {
    id: string
    embedding: string
    embeddedWith: string | null
}

type StoredChunkRow = {
    id: string
    content: string
    metadata: Record<string, unknown>
    chunkIndex: number
}
