import { FastifyBaseLogger } from 'fastify'
import { EntityManager } from 'typeorm'
import { databaseConnection } from '../database/database-connection'
import { system } from '../helper/system/system'
import { AppSystemProp } from '../helper/system/system-props'
import { qdrantKnowledgeBaseIndex } from './knowledge-base-qdrant-index'

const pgvectorIndex: KnowledgeBaseVectorIndex = {
    async ensure() {
        return
    },

    async syncFile() {
        return
    },

    async deleteFile() {
        return
    },

    async search({ projectId, knowledgeBaseFileIds, queryEmbedding, limit, embeddedWith }) {
        const rows: PgvectorSearchRow[] = await databaseConnection().query(
            `SELECT kbc.id, kbc.content, kbc.metadata, kbc."chunkIndex",
                    kbc.embedding <=> $1::vector AS distance
             FROM knowledge_base_chunk kbc
             WHERE kbc."projectId" = $2
               AND kbc."knowledgeBaseFileId" = ANY($3)
               AND kbc.embedding IS NOT NULL
               AND ($5::varchar IS NULL OR kbc."embeddedWith" = $5 OR kbc."embeddedWith" IS NULL)
             ORDER BY distance
             LIMIT $4`,
            [`[${queryEmbedding.join(',')}]`, projectId, knowledgeBaseFileIds, limit, embeddedWith ?? null],
        )
        return rows.map((row) => ({
            id: row.id,
            content: row.content,
            metadata: row.metadata,
            chunkIndex: row.chunkIndex,
            similarity: 1 - row.distance,
        }))
    },
}

export function knowledgeBaseVectorIndex(): KnowledgeBaseVectorIndex {
    return system.get(AppSystemProp.QDRANT_URL) ? qdrantKnowledgeBaseIndex : pgvectorIndex
}

export type KnowledgeBaseVectorIndex = {
    ensure(log: FastifyBaseLogger): Promise<void>
    syncFile(params: SyncFileParams): Promise<void>
    deleteFile(params: DeleteIndexedFileParams): Promise<void>
    search(params: VectorSearchParams): Promise<VectorSearchHit[]>
}

export type SyncFileParams = {
    entityManager: EntityManager
    projectId: string
    knowledgeBaseFileId: string
}

export type DeleteIndexedFileParams = {
    projectId: string
    knowledgeBaseFileId: string
}

export type VectorSearchParams = {
    projectId: string
    knowledgeBaseFileIds: string[]
    queryEmbedding: number[]
    limit: number
    embeddedWith?: string
}

export type VectorSearchHit = {
    id: string
    content: string
    metadata: Record<string, unknown>
    chunkIndex: number
    similarity: number
}

type PgvectorSearchRow = {
    id: string
    content: string
    metadata: Record<string, unknown>
    chunkIndex: number
    distance: number
}
