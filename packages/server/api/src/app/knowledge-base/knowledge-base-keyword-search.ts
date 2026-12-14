import { isNil } from '@activepieces/core-utils'
import { databaseConnection } from '../database/database-connection'
import type { MetadataFilter, VectorSearchHit } from './knowledge-base-vector-index'

export const knowledgeBaseKeywordSearch = {
    async search({ projectId, knowledgeBaseFileIds, queryText, queryEmbedding, limit, embeddedWith, metadataFilter }: KeywordSearchParams): Promise<KeywordSearchHit[]> {
        if (knowledgeBaseFileIds.length === 0 || queryText.trim().length === 0) {
            return []
        }
        const rows: KeywordSearchRow[] = await databaseConnection().query(
            `WITH query AS (SELECT replace(plainto_tsquery('english', $1)::text, '&', '|') AS text)
             SELECT kbc.id, kbc.content, kbc.metadata, kbc."chunkIndex", kbc.embedding::text AS embedding,
                    to_tsvector('english', kbc.content) @@ plainto_tsquery('english', $1) AS "matchesAllTerms"
             FROM knowledge_base_chunk kbc, query
             WHERE query.text <> ''
               AND kbc."projectId" = $2
               AND kbc."knowledgeBaseFileId" = ANY($3)
               AND kbc.embedding IS NOT NULL
               AND ($5::varchar IS NULL OR kbc."embeddedWith" = $5 OR kbc."embeddedWith" IS NULL)
               AND ($6::jsonb IS NULL OR kbc.metadata @> $6::jsonb)
               AND to_tsvector('english', kbc.content) @@ query.text::tsquery
             ORDER BY ts_rank_cd(to_tsvector('english', kbc.content), query.text::tsquery) DESC
             LIMIT $4`,
            [queryText, projectId, knowledgeBaseFileIds, limit, embeddedWith ?? null, isNil(metadataFilter) ? null : JSON.stringify(metadataFilter)],
        )
        return rows.map((row) => ({
            id: row.id,
            content: row.content,
            metadata: row.metadata,
            chunkIndex: row.chunkIndex,
            similarity: cosineSimilarity({ a: queryEmbedding, b: parseStoredEmbedding(row.embedding) }),
            matchesAllTerms: row.matchesAllTerms,
        }))
    },
}

function parseStoredEmbedding(embedding: string): number[] {
    return embedding.slice(1, -1).split(',').map(Number)
}

function cosineSimilarity({ a, b }: { a: number[], b: number[] }): number {
    const { dot, normA, normB } = a.reduce((sums, value, i) => ({
        dot: sums.dot + value * (b[i] ?? 0),
        normA: sums.normA + value * value,
        normB: sums.normB + (b[i] ?? 0) * (b[i] ?? 0),
    }), { dot: 0, normA: 0, normB: 0 })
    return normA === 0 || normB === 0 ? 0 : dot / Math.sqrt(normA * normB)
}

type KeywordSearchParams = {
    projectId: string
    knowledgeBaseFileIds: string[]
    queryText: string
    queryEmbedding: number[]
    limit: number
    embeddedWith?: string
    metadataFilter?: MetadataFilter
}

type KeywordSearchRow = {
    id: string
    content: string
    metadata: Record<string, unknown>
    chunkIndex: number
    embedding: string
    matchesAllTerms: boolean
}

export type KeywordSearchHit = VectorSearchHit & {
    matchesAllTerms: boolean
}
