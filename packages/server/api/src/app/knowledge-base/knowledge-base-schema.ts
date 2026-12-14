import { isNil, tryCatch } from '@activepieces/core-utils'
import { EMBEDDING_DIMENSIONS } from '@activepieces/server-utils'
import { FastifyBaseLogger } from 'fastify'
import { EntityManager } from 'typeorm'
import { transaction } from '../core/db/transaction'
import { databaseConnection } from '../database/database-connection'
import { DatabaseType } from '../database/database-type'
import { migrationHelpers } from '../database/migration-helpers'
import { distributedLock } from '../database/redis-connections'
import { system } from '../helper/system/system'
import { AppSystemProp } from '../helper/system/system-props'

const isPGlite = system.get(AppSystemProp.DB_TYPE) === DatabaseType.PGLITE

let storage: EmbeddingStorage | null = null
let suppliedEmbeddingsConflict = false

async function embeddingStorage(): Promise<EmbeddingStorage | null> {
    if (suppliedEmbeddingsConflict) {
        return null
    }
    if (!isNil(storage)) {
        return storage
    }
    const { data } = await tryCatch(() => databaseConnection().query(
        'SELECT udt_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1 AND column_name = $2',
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
        suppliedEmbeddingsConflict = false
        const { error } = await tryCatch(() => transaction(async (entityManager) => {
            const installed = await entityManager.query('SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = $1) AS installed', ['vector'])
            const available = installed[0]?.installed === true || (await entityManager.query('SELECT EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = $1) AS available', ['vector']))[0]?.available === true
            if (!available && isNil(system.get(AppSystemProp.QDRANT_URL))) {
                return
            }
            const vectorReady = installed[0]?.installed === true || (available && await createVectorExtension({ entityManager, log }))
            if (!vectorReady && isNil(system.get(AppSystemProp.QDRANT_URL))) {
                return
            }
            const dimensions = embeddingDimensions()
            const embeddingType = vectorReady ? `vector(${dimensions})` : 'real[]'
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
            const [column]: { udtName: string, typmod: number }[] = await entityManager.query(
                'SELECT t.typname AS "udtName", a.atttypmod AS typmod FROM pg_attribute a JOIN pg_type t ON t.oid = a.atttypid WHERE a.attrelid = \'knowledge_base_chunk\'::regclass AND a.attname = \'embedding\'',
            )
            const storedDimensions = column?.udtName === 'vector' ? column.typmod : null
            const resizing = (column?.udtName === 'vector' && column.typmod !== dimensions) || column?.udtName === '_float4'
            if (resizing && await hasSuppliedEmbeddingsOfAnotherSize({ entityManager, dimensions, storedDimensions })) {
                suppliedEmbeddingsConflict = true
                log.error({ toDimensions: dimensions }, '[knowledgeBaseSchema] Knowledge base disabled: AP_KNOWLEDGE_BASE_EMBEDDING_DIMENSIONS changed, but some files store embeddings their callers supplied at another size, which the server cannot recreate. Set the variable back, or delete those files.')
                return
            }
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
            return
        }
        if (isNil(await embeddingStorage())) {
            return
        }
        if (isPGlite) {
            await buildKeywordIndex(log)
            return
        }
        buildKeywordIndex(log).catch((indexError: unknown) => {
            log.warn({ error: indexError }, '[knowledgeBaseSchema] Could not build the knowledge base keyword index yet; keyword search scans the table until it exists')
        })
    },
}

async function createVectorExtension({ entityManager, log }: { entityManager: EntityManager, log: FastifyBaseLogger }): Promise<boolean> {
    await entityManager.query('SAVEPOINT knowledge_base_vector_extension')
    const { error } = await tryCatch(() => entityManager.query('CREATE EXTENSION IF NOT EXISTS "vector"'))
    if (isNil(error)) {
        await entityManager.query('RELEASE SAVEPOINT knowledge_base_vector_extension')
        return true
    }
    await entityManager.query('ROLLBACK TO SAVEPOINT knowledge_base_vector_extension')
    log.warn(`[knowledgeBaseSchema] Could not create the pgvector extension: ${error.message}`)
    return false
}

async function hasSuppliedEmbeddingsOfAnotherSize({ entityManager, dimensions, storedDimensions }: { entityManager: EntityManager, dimensions: number, storedDimensions: number | null }): Promise<boolean> {
    const sizeCondition = isNil(storedDimensions) ? 'AND array_length("embedding", 1) <> $2' : ''
    const rows: unknown[] = await entityManager.query(
        `SELECT 1 FROM "knowledge_base_chunk" WHERE "embeddedWith" = $1 AND "embedding" IS NOT NULL ${sizeCondition} LIMIT 1`,
        isNil(storedDimensions) ? [SUPPLIED_EMBEDDINGS, dimensions] : [SUPPLIED_EMBEDDINGS],
    )
    return rows.length > 0
}

async function buildKeywordIndex(log: FastifyBaseLogger): Promise<void> {
    await distributedLock(log).runExclusive({
        key: KEYWORD_INDEX_LOCK_KEY,
        timeoutInSeconds: KEYWORD_INDEX_LOCK_TIMEOUT_SECONDS,
        fn: async () => {
            const queryRunner = databaseConnection().createQueryRunner()
            try {
                await migrationHelpers.createIndexConcurrently({ queryRunner, name: KEYWORD_INDEX, table: 'knowledge_base_chunk', columns: KEYWORD_INDEX_EXPRESSION, using: 'gin' })
            }
            finally {
                await queryRunner.release()
            }
        },
    })
}

const HNSW_MAX_DIMENSIONS = 2000
const SUPPLIED_EMBEDDINGS = 'supplied'
const KEYWORD_INDEX = 'idx_kb_chunk_content_fts'
const KEYWORD_INDEX_LOCK_KEY = 'knowledge_base_keyword_index'
const KEYWORD_INDEX_LOCK_TIMEOUT_SECONDS = 3600
const KEYWORD_INDEX_EXPRESSION = 'to_tsvector(\'english\', "content")'

export enum EmbeddingStorage {
    VECTOR = 'VECTOR',
    REAL_ARRAY = 'REAL_ARRAY',
}
