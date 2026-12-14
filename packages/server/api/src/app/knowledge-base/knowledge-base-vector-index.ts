import { FastifyBaseLogger } from 'fastify'
import { EntityManager } from 'typeorm'
import { system } from '../helper/system/system'
import { AppSystemProp } from '../helper/system/system-props'
import { pgvectorKnowledgeBaseIndex } from './knowledge-base-pgvector-index'
import { qdrantKnowledgeBaseIndex } from './knowledge-base-qdrant-index'

export function knowledgeBaseVectorIndex(): KnowledgeBaseVectorIndex {
    return system.get(AppSystemProp.QDRANT_URL) ? qdrantKnowledgeBaseIndex : pgvectorKnowledgeBaseIndex
}

export type KnowledgeBaseVectorIndex = {
    ensure(log: FastifyBaseLogger): Promise<void>
    markFileStale(params: MarkFileStaleParams): Promise<void>
    refreshFile(params: IndexedFile & { log: FastifyBaseLogger }): Promise<void>
    refreshStaleFiles(log: FastifyBaseLogger): Promise<void>
    deleteFile(params: IndexedFile): Promise<void>
    search(params: VectorSearchParams): Promise<VectorSearchHit[]>
}

export type MarkFileStaleParams = IndexedFile & {
    entityManager: EntityManager
}

export type IndexedFile = {
    projectId: string
    knowledgeBaseFileId: string
}

export type VectorSearchParams = {
    projectId: string
    knowledgeBaseFileIds: string[]
    queryEmbedding: number[]
    limit: number
    embeddedWith?: string
    metadataFilter?: MetadataFilter
}

export type MetadataFilter = Record<string, string | number | boolean>

export type VectorSearchHit = {
    id: string
    content: string
    metadata: Record<string, unknown>
    chunkIndex: number
    similarity: number
}
