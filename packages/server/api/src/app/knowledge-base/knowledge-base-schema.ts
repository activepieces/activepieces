import { isNil, tryCatch } from '@activepieces/core-utils'
import { EMBEDDING_DIMENSIONS } from '@activepieces/server-utils'
import { FastifyBaseLogger } from 'fastify'
import { transaction } from '../core/db/transaction'
import { databaseConnection } from '../database/database-connection'
import { DatabaseType } from '../database/database-type'
import { system } from '../helper/system/system'
import { AppSystemProp } from '../helper/system/system-props'

const isPGlite = system.get(AppSystemProp.DB_TYPE) === DatabaseType.PGLITE

let storage: EmbeddingStorage | null = null

async function embeddingStorage(): Promise<EmbeddingStorage | null> {
    if (!isNil(storage)) {
        return storage
    }
    const { data } = await tryCatch(() => databaseConnection().query(
        'SELECT udt_name FROM information_schema.columns WHERE table_name = $1 AND column_name = $2',
        ['knowledge_base_chunk', 'embedding'],
    ))
    const udtName: unknown = data?.[0]?.udt_name
    storage = udtName === 'vector' ? EmbeddingStorage.VECTOR : udtName === '_float4' ? EmbeddingStorage.REAL_ARRAY : null
    return storage
}

function embeddingDimensions(): number {
    return system.getNumber(AppSystemProp.KNOWLEDGE_BASE_EMBEDDING_DIMENSIONS) ?? EMBEDDING_DIMENSIONS
}

export const knowledgeBaseSchema = {
    embeddingDimensions,
    embeddingStorage,

    async isAvailable(): Promise<boolean> {
        const current = await embeddingStorage()
        return current === EmbeddingStorage.VECTOR || (current === EmbeddingStorage.REAL_ARRAY && !isNil(system.get(AppSystemProp.QDRANT_URL)))
    },

    embeddingLiteral({ embedding, storage: target }: { embedding: number[], storage: EmbeddingStorage }): string {
        return target === EmbeddingStorage.VECTOR ? `[${embedding.join(',')}]` : `{${embedding.join(',')}}`
    },

    async ensure(log: FastifyBaseLogger): Promise<void> {
        const { error } = await tryCatch(() => transaction(async (entityManager) => {
            const installed = await entityManager.query('SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = $1) AS installed', ['vector'])
            const available = installed[0]?.installed === true || (await entityManager.query('SELECT EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = $1) AS available', ['vector']))[0]?.available === true
            if (!available && isNil(system.get(AppSystemProp.QDRANT_URL))) {
                return
            }
            if (available && installed[0]?.installed !== true) {
                await entityManager.query('CREATE EXTENSION IF NOT EXISTS "vector"')
            }
            const dimensions = embeddingDimensions()
            const embeddingType = available ? `vector(${dimensions})` : 'real[]'
            await entityManager.query(`
                CREATE TABLE IF NOT EXISTS "knowledge_base_chunk" (
                    "id" character varying(21) NOT NULL,
                    "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                    "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                    "projectId" character varying(21) NOT NULL,
                    "knowledgeBaseFileId" character varying(21) NOT NULL,
                    "content" text NOT NULL,
                    "chunkIndex" integer NOT NULL,
                    "embedding" ${embeddingType},
                    "embeddedWith" character varying,
                    "metadata" jsonb,
                    CONSTRAINT "pk_knowledge_base_chunk" PRIMARY KEY ("id"),
                    CONSTRAINT "fk_kb_chunk_kb_file_id" FOREIGN KEY ("knowledgeBaseFileId") REFERENCES "knowledge_base_file"("id") ON DELETE CASCADE
                )
            `)
            await entityManager.query('CREATE INDEX IF NOT EXISTS "idx_kb_chunk_project_file" ON "knowledge_base_chunk" ("projectId", "knowledgeBaseFileId")')
            await entityManager.query('CREATE INDEX IF NOT EXISTS "idx_kb_chunk_content_fts" ON "knowledge_base_chunk" USING gin (to_tsvector(\'simple\', "content"))')
            const [column]: { udtName: string, typmod: number }[] = await entityManager.query(
                'SELECT t.typname AS "udtName", a.atttypmod AS typmod FROM pg_attribute a JOIN pg_type t ON t.oid = a.atttypid WHERE a.attrelid = \'knowledge_base_chunk\'::regclass AND a.attname = \'embedding\'',
            )
            if (column?.udtName === 'vector' && column.typmod !== dimensions) {
                log.warn({ fromDimensions: column.typmod, toDimensions: dimensions }, '[knowledgeBaseSchema] The knowledge base embedding size changed; clearing stored embeddings so they are embedded again')
                await entityManager.query('DROP INDEX IF EXISTS "idx_kb_chunk_embedding"')
                await entityManager.query(`ALTER TABLE "knowledge_base_chunk" ALTER COLUMN "embedding" TYPE vector(${dimensions}) USING NULL`)
            }
            if (column?.udtName === '_float4') {
                await entityManager.query('UPDATE "knowledge_base_chunk" SET "embedding" = NULL WHERE "embedding" IS NOT NULL AND array_length("embedding", 1) <> $1', [dimensions])
            }
            if (column?.udtName === 'vector' && !isPGlite && dimensions <= HNSW_MAX_DIMENSIONS) {
                await entityManager.query('CREATE INDEX IF NOT EXISTS "idx_kb_chunk_embedding" ON "knowledge_base_chunk" USING hnsw ("embedding" vector_cosine_ops)')
            }
        }))
        storage = null
        if (error) {
            log.warn(`[knowledgeBaseSchema] pgvector setup skipped — knowledge base disabled: ${error.message}`)
        }
    },
}

const HNSW_MAX_DIMENSIONS = 2000

export enum EmbeddingStorage {
    VECTOR = 'VECTOR',
    REAL_ARRAY = 'REAL_ARRAY',
}
