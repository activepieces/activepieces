import { createHash } from 'node:crypto'
import { isNil, tryCatch } from '@activepieces/core-utils'
import { EMBEDDING_DIMENSIONS, safeHttp } from '@activepieces/server-utils'
import { AxiosInstance, isAxiosError } from 'axios'
import { FastifyBaseLogger } from 'fastify'
import { databaseConnection } from '../database/database-connection'
import { distributedLock } from '../database/redis-connections'
import { system } from '../helper/system/system'
import { AppSystemProp } from '../helper/system/system-props'
import { pgvectorKnowledgeBaseIndex } from './knowledge-base-pgvector-index'
import { EmbeddingStorage, knowledgeBaseSchema } from './knowledge-base-schema'
import type { IndexedFile, KnowledgeBaseVectorIndex, MetadataFilter, VectorSearchHit } from './knowledge-base-vector-index'

let httpClient: AxiosInstance | null = null
let collectionReady: Promise<void> | null = null
let backfilled = false
let backfillRun: Promise<void> | null = null
let lastBackfillStart = 0

function qdrant(): AxiosInstance {
    if (isNil(httpClient)) {
        httpClient = safeHttp.createAxios({
            baseURL: system.getOrThrow(AppSystemProp.QDRANT_URL),
            timeout: REQUEST_TIMEOUT_MS,
            headers: apiKeyHeader(system.get(AppSystemProp.QDRANT_API_KEY)),
        })
        httpClient.interceptors.response.use(undefined, (error: unknown) => {
            if (isAxiosError(error) && error.response?.status === NOT_FOUND) {
                forgetCollection()
            }
            return Promise.reject(error)
        })
    }
    return httpClient
}

function forgetCollection(): void {
    collectionReady = null
    backfilled = false
    lastBackfillStart = 0
}

function startBackfill(log: FastifyBaseLogger): void {
    if (!isNil(backfillRun) || Date.now() - lastBackfillStart < BACKFILL_RETRY_INTERVAL_MS) {
        return
    }
    lastBackfillStart = Date.now()
    backfillRun = backfill(log)
        .catch((error: unknown) => {
            log.warn({ error }, '[qdrantKnowledgeBaseIndex#startBackfill] Could not copy existing knowledge base embeddings into Qdrant yet, so searches use pgvector and the copy is retried')
        })
        .finally(() => {
            backfillRun = null
        })
}

function collectionName(): string {
    const dimensions = knowledgeBaseSchema.embeddingDimensions()
    return dimensions === EMBEDDING_DIMENSIONS ? COLLECTION_PREFIX : `${COLLECTION_PREFIX}_${dimensions}`
}

function apiKeyHeader(apiKey: string | undefined): Record<string, string> {
    return isNil(apiKey) ? {} : { 'api-key': apiKey }
}

function ensureCollection(): Promise<void> {
    collectionReady ??= prepareCollection().catch((error: unknown) => {
        collectionReady = null
        throw error
    })
    return collectionReady
}

async function prepareCollection(): Promise<void> {
    const { data } = await qdrant().get<QdrantResponse<{ exists: boolean }>>(`/collections/${collectionName()}/exists`)
    if (data.result.exists) {
        await syncQuantization()
    }
    else {
        const { error } = await tryCatch(() => qdrant().put(`/collections/${collectionName()}`, {
            vectors: { size: knowledgeBaseSchema.embeddingDimensions(), distance: 'Cosine' },
            ...(isScalarQuantizationEnabled() ? { quantization_config: SCALAR_QUANTIZATION_CONFIG } : {}),
        }))
        if (!isNil(error) && !(isAxiosError(error) && error.response?.status === CONFLICT)) {
            throw error
        }
    }
    await qdrant().put(`/collections/${collectionName()}/index?wait=true`, { field_name: 'projectId', field_schema: { type: 'keyword', is_tenant: true } })
    await qdrant().put(`/collections/${collectionName()}/index?wait=true`, { field_name: 'knowledgeBaseFileId', field_schema: 'keyword' })
}

async function syncQuantization(): Promise<void> {
    const { data } = await qdrant().get<QdrantResponse<{ config: { quantization_config?: unknown } }>>(`/collections/${collectionName()}`)
    const quantized = !isNil(data.result.config.quantization_config)
    if (quantized === isScalarQuantizationEnabled()) {
        return
    }
    await qdrant().patch(`/collections/${collectionName()}`, {
        quantization_config: isScalarQuantizationEnabled() ? SCALAR_QUANTIZATION_CONFIG : 'Disabled',
    })
}

function isScalarQuantizationEnabled(): boolean {
    return system.getBoolean(AppSystemProp.QDRANT_SCALAR_QUANTIZATION) === true
}

async function isBackfilled(): Promise<boolean> {
    if (!backfilled) {
        const { data } = await qdrant().get<QdrantResponse<{ config: { metadata?: { backfillVersion?: number } } }>>(`/collections/${collectionName()}`)
        backfilled = data.result.config.metadata?.backfillVersion === BACKFILL_VERSION
    }
    return backfilled
}

async function backfill(log: FastifyBaseLogger): Promise<void> {
    await ensureCollection()
    if (await isBackfilled()) {
        return
    }
    await distributedLock(log).runExclusive({
        key: BACKFILL_LOCK_KEY,
        timeoutInSeconds: BACKFILL_LOCK_TIMEOUT_SECONDS,
        fn: async () => {
            if (await isBackfilled()) {
                return
            }
            const files: { projectId: string, knowledgeBaseFileId: string }[] = await databaseConnection().query(
                'SELECT DISTINCT "projectId", "knowledgeBaseFileId" FROM knowledge_base_chunk WHERE embedding IS NOT NULL',
            )
            for (const { projectId, knowledgeBaseFileId } of files) {
                await pushFile({ projectId, knowledgeBaseFileId })
            }
            await qdrant().patch(`/collections/${collectionName()}`, { metadata: { backfillVersion: BACKFILL_VERSION } })
            backfilled = true
            log.info({ knowledgeBaseFileCount: files.length }, '[qdrantKnowledgeBaseIndex#backfill] Copied existing knowledge base embeddings into Qdrant')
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

function metadataConditions(metadataFilter: MetadataFilter | undefined): QdrantCondition[] {
    return Object.entries(metadataFilter ?? {}).map(([key, value]) => typeof value === 'number' && !Number.isInteger(value)
        ? { key: `metadata.${key}`, range: { gte: value, lte: value } }
        : { key: `metadata.${key}`, match: { value } })
}

function parseVector(embedding: string): number[] {
    const parsed: unknown = JSON.parse(`[${embedding.slice(1, -1)}]`)
    if (!Array.isArray(parsed) || !parsed.every((value) => typeof value === 'number')) {
        throw new Error('Stored knowledge base embedding is not a numeric vector')
    }
    return parsed
}

async function pushFile({ projectId, knowledgeBaseFileId }: IndexedFile): Promise<void> {
    const chunks: IndexedChunkRow[] = await databaseConnection().query(
        `SELECT id, embedding::text AS embedding, "embeddedWith", metadata FROM knowledge_base_chunk
         WHERE "projectId" = $1 AND "knowledgeBaseFileId" = $2 AND embedding IS NOT NULL`,
        [projectId, knowledgeBaseFileId],
    )
    await ensureCollection()
    const points = chunks.map((chunk) => ({
        id: pointIdOf(chunk.id),
        vector: parseVector(chunk.embedding),
        payload: { projectId, knowledgeBaseFileId, chunkId: chunk.id, embeddedWith: chunk.embeddedWith, metadata: chunk.metadata ?? {} },
    }))
    for (let start = 0; start < points.length; start += UPSERT_BATCH_SIZE) {
        await qdrant().put(`/collections/${collectionName()}/points?wait=true`, { points: points.slice(start, start + UPSERT_BATCH_SIZE) })
    }
    const filter = fileFilter({ projectId, knowledgeBaseFileIds: [knowledgeBaseFileId] })
    await qdrant().post(`/collections/${collectionName()}/points/delete?wait=true`, {
        filter: { ...filter, must_not: [{ has_id: points.map((point) => point.id) }] },
    })
}

async function refreshFile({ projectId, knowledgeBaseFileId, log }: IndexedFile & { log: FastifyBaseLogger }): Promise<void> {
    await distributedLock(log).runExclusive({
        key: `knowledge_base_qdrant_refresh_${knowledgeBaseFileId}`,
        timeoutInSeconds: REFRESH_LOCK_TIMEOUT_SECONDS,
        fn: async () => {
            const rows: { staleSince: string }[] = await databaseConnection().query(
                'SELECT "staleSince"::text AS "staleSince" FROM knowledge_base_vector_outbox WHERE "knowledgeBaseFileId" = $1 AND "projectId" = $2',
                [knowledgeBaseFileId, projectId],
            )
            if (rows.length === 0) {
                return
            }
            await pushFile({ projectId, knowledgeBaseFileId })
            await databaseConnection().query(
                'DELETE FROM knowledge_base_vector_outbox WHERE "knowledgeBaseFileId" = $1 AND "projectId" = $2 AND "staleSince" = $3::timestamptz',
                [knowledgeBaseFileId, projectId, rows[0].staleSince],
            )
        },
    })
}

export const qdrantKnowledgeBaseIndex: KnowledgeBaseVectorIndex = {
    async ensure(log) {
        forgetCollection()
        await ensureCollection()
        startBackfill(log)
    },

    async markFileStale({ entityManager, projectId, knowledgeBaseFileId }) {
        await entityManager.query(
            `INSERT INTO knowledge_base_vector_outbox ("knowledgeBaseFileId", "projectId", "staleSince") VALUES ($1, $2, clock_timestamp())
             ON CONFLICT ("knowledgeBaseFileId") DO UPDATE SET "staleSince" = clock_timestamp()`,
            [knowledgeBaseFileId, projectId],
        )
    },

    refreshFile,

    async refreshStaleFiles(log) {
        const stale: IndexedFile[] = await databaseConnection().query(
            `SELECT "projectId", "knowledgeBaseFileId" FROM knowledge_base_vector_outbox
             WHERE "staleSince" < now() - make_interval(secs => $1) ORDER BY "staleSince" LIMIT $2`,
            [REFRESH_GRACE_SECONDS, REFRESH_BATCH_SIZE],
        )
        for (const file of stale) {
            const { error } = await tryCatch(() => refreshFile({ ...file, log }))
            if (!isNil(error)) {
                log.warn({ error, project: { id: file.projectId }, knowledgeBaseFile: { id: file.knowledgeBaseFileId } }, '[qdrantKnowledgeBaseIndex#refreshStaleFiles] Could not copy the file into Qdrant, retrying on the next run')
            }
        }
    },

    async deleteFile({ projectId, knowledgeBaseFileId }) {
        await ensureCollection()
        await qdrant().post(`/collections/${collectionName()}/points/delete?wait=true`, {
            filter: fileFilter({ projectId, knowledgeBaseFileIds: [knowledgeBaseFileId] }),
        })
    },

    async search({ projectId, knowledgeBaseFileIds, queryEmbedding, limit, embeddedWith, metadataFilter }) {
        if (knowledgeBaseFileIds.length === 0) {
            return []
        }
        if (!backfilled) {
            startBackfill(system.globalLogger())
            if (await knowledgeBaseSchema.embeddingStorage() === EmbeddingStorage.VECTOR) {
                return pgvectorKnowledgeBaseIndex.search({ projectId, knowledgeBaseFileIds, queryEmbedding, limit, embeddedWith, metadataFilter })
            }
            await ensureCollection()
        }
        const filter = fileFilter({ projectId, knowledgeBaseFileIds })
        const { data } = await qdrant().post<QdrantResponse<{ points: QdrantScoredPoint[] }>>(`/collections/${collectionName()}/points/query`, {
            query: queryEmbedding,
            filter: { must: [...filter.must, ...embeddedWithFilter(embeddedWith), ...metadataConditions(metadataFilter)] },
            limit,
            with_payload: ['chunkId'],
            ...(isScalarQuantizationEnabled() ? { params: { quantization: { rescore: true, oversampling: QUANTIZATION_OVERSAMPLING } } } : {}),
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

const COLLECTION_PREFIX = 'activepieces_knowledge_base_chunks'
const UPSERT_BATCH_SIZE = 100
const REQUEST_TIMEOUT_MS = 30_000
const BACKFILL_VERSION = 2
const BACKFILL_LOCK_KEY = 'knowledge_base_qdrant_backfill'
const BACKFILL_LOCK_TIMEOUT_SECONDS = 600
const CONFLICT = 409
const NOT_FOUND = 404
const BACKFILL_RETRY_INTERVAL_MS = 60_000
const REFRESH_LOCK_TIMEOUT_SECONDS = 120
const REFRESH_GRACE_SECONDS = 30
const REFRESH_BATCH_SIZE = 500
const QUANTIZATION_OVERSAMPLING = 2
const SCALAR_QUANTIZATION_CONFIG = { scalar: { type: 'int8', quantile: 0.99, always_ram: true } }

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
    metadata: Record<string, unknown> | null
}

type StoredChunkRow = {
    id: string
    content: string
    metadata: Record<string, unknown>
    chunkIndex: number
}
