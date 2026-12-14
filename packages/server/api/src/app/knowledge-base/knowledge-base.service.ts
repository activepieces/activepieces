import { ActivepiecesAiBilling, ActivepiecesAiConsumerSource, ActivepiecesError, AiUsageEnvironment, AiUsageOrigin, apId, ErrorCode, isNil, spreadIfDefined, tryCatch } from '@activepieces/core-utils'
import { aiUtils } from '@activepieces/server-utils'
import { aiProviderUtils, FileCompression, FileType, GetProviderConfigResponse, KnowledgeBaseEmbeddingSource, KnowledgeBaseFile, KnowledgeBaseFileListItem } from '@activepieces/shared'
import { SharedV3ProviderOptions } from '@ai-sdk/provider'
import { EmbeddingModel, embedMany } from 'ai'
import { parse as parseCsv } from 'csv-parse/sync'
import { FastifyBaseLogger } from 'fastify'
import { And, EntityManager, In, IsNull, Not } from 'typeorm'
import { aiProviderService } from '../ai/ai-provider-service'
import { aiToolConfigService } from '../ai/ai-tool-config-service'
import { repoFactory } from '../core/db/repo-factory'
import { transaction } from '../core/db/transaction'
import { databaseConnection } from '../database/database-connection'
import { distributedLock } from '../database/redis-connections'
import { fileService } from '../file/file.service'
import { KnowledgeBaseChunkEntity } from './knowledge-base-chunk.entity'
import { knowledgeBaseChunker } from './knowledge-base-chunker'
import { KnowledgeBaseFileEntity } from './knowledge-base-file.entity'
import { knowledgeBaseKeywordSearch } from './knowledge-base-keyword-search'
import { EmbeddingStorage, knowledgeBaseSchema } from './knowledge-base-schema'
import { knowledgeBaseVectorIndex, MetadataFilter, VectorSearchHit } from './knowledge-base-vector-index'

const kbFileRepo = repoFactory(KnowledgeBaseFileEntity)
const kbChunkRepo = repoFactory(KnowledgeBaseChunkEntity)

const INSERT_BATCH_SIZE = 100
const EMBED_BATCH_SIZE = 50
const KNOWLEDGE_BASE_BILLING_CONVERSATION = 'knowledge-base'
const SUPPLIED_EMBEDDING = 'supplied'
const RRF_K = 60
const CANDIDATE_MULTIPLIER = 4
const MIN_CANDIDATES = 20
const MAX_CANDIDATES = 100

function chunkCsvText({ csvText, maxChunkSize }: { csvText: string, maxChunkSize: number }): string[] {
    const records: string[][] = parseCsv(csvText, { relax_column_count: true })
    if (records.length === 0) return []

    const headerLine = records[0].join(',')
    const chunks: string[] = []
    let currentRows: string[] = []
    let currentLength = headerLine.length + 1

    for (let i = 1; i < records.length; i++) {
        const rowLine = records[i].join(',')
        if (currentLength + rowLine.length + 1 > maxChunkSize && currentRows.length > 0) {
            chunks.push(headerLine + '\n' + currentRows.join('\n'))
            currentRows = []
            currentLength = headerLine.length + 1
        }
        currentRows.push(rowLine)
        currentLength += rowLine.length + 1
    }
    if (currentRows.length > 0) {
        chunks.push(headerLine + '\n' + currentRows.join('\n'))
    }
    return chunks
}

async function chunksOf({ data, fileName }: { data: Buffer, fileName: string }): Promise<string[]> {
    const settings = knowledgeBaseChunker.settings()
    if (fileName.toLowerCase().endsWith('.csv')) {
        return chunkCsvText({ csvText: data.toString('utf-8'), maxChunkSize: settings.size })
    }
    return knowledgeBaseChunker.chunkText({ text: await extractTextFromFile(data, fileName), settings })
}

async function embedAll({ texts, embedFn }: { texts: string[], embedFn: EmbedFn }): Promise<number[][]> {
    const embeddings: number[][] = []
    for (let start = 0; start < texts.length; start += EMBED_BATCH_SIZE) {
        const batch = texts.slice(start, start + EMBED_BATCH_SIZE)
        const batchEmbeddings = await embedFn(batch)
        if (batchEmbeddings.length !== batch.length) {
            throw new Error(`Embedding count mismatch: expected ${batch.length}, got ${batchEmbeddings.length}`)
        }
        embeddings.push(...batchEmbeddings)
    }
    return embeddings
}

function needsEmbeddingSql({ alias, embeddedWith, includeStale }: { alias: string, embeddedWith: string, includeStale: string }): string {
    return `(${alias}embedding IS NULL OR (${includeStale}::boolean AND ${alias}"embeddedWith" <> ${embeddedWith}))`
}

async function hasChunksToEmbed({ projectId, knowledgeBaseFileId, embeddedWith, includeStale }: { projectId: string, knowledgeBaseFileId: string, embeddedWith: string, includeStale: boolean }): Promise<boolean> {
    const rows: unknown[] = await databaseConnection().query(
        `SELECT 1 FROM knowledge_base_chunk WHERE "projectId" = $1 AND "knowledgeBaseFileId" = $2 AND ${needsEmbeddingSql({ alias: '', embeddedWith: '$3', includeStale: '$4' })} LIMIT 1`,
        [projectId, knowledgeBaseFileId, embeddedWith, includeStale],
    )
    return rows.length > 0
}

async function staleFileIdsOf({ projectId, embeddedWith }: { projectId: string, embeddedWith: string }): Promise<Set<string>> {
    const rows: { knowledgeBaseFileId: string }[] = await databaseConnection().query(
        'SELECT DISTINCT "knowledgeBaseFileId" FROM knowledge_base_chunk WHERE "projectId" = $1 AND embedding IS NOT NULL AND "embeddedWith" <> $2',
        [projectId, embeddedWith],
    )
    return new Set(rows.map((row) => row.knowledgeBaseFileId))
}

function embeddedWithOf({ configId, modelId }: { configId: string, modelId: string }): string {
    return `${configId}:${modelId}`
}

async function embeddingStorageOrThrow(): Promise<EmbeddingStorage> {
    const storage = await knowledgeBaseSchema.embeddingStorage()
    if (isNil(storage)) {
        throw new Error('The knowledge_base_chunk table has no embedding column')
    }
    return storage
}

function defaultEmbeddingModel({ key }: { key: GetProviderConfigResponse }): string | undefined {
    return aiProviderUtils.embeddingModelIds({ provider: key.provider, config: key.config })[0]
}

async function extractTextFromFile(fileBuffer: Buffer, fileName: string): Promise<string> {
    const lowerName = (fileName ?? '').toLowerCase()
    if (lowerName.endsWith('.pdf')) {
        const { extractText, getDocumentProxy } = await import('unpdf')
        const pdf = await getDocumentProxy(new Uint8Array(fileBuffer))
        const { text } = await extractText(pdf, { mergePages: true })
        return text
    }

    if (lowerName.endsWith('.docx')) {
        const mammoth = await import('mammoth')
        const result = await mammoth.extractRawText({ buffer: fileBuffer })
        return result.value
    }

    return fileBuffer.toString('utf-8')
}

function fuseByReciprocalRank({ rankings }: { rankings: VectorSearchHit[][] }): VectorSearchHit[] {
    const fused = new Map<string, { hit: VectorSearchHit, score: number }>()
    for (const ranking of rankings) {
        for (const [rank, hit] of ranking.entries()) {
            const previous = fused.get(hit.id)
            fused.set(hit.id, { hit: previous?.hit ?? hit, score: (previous?.score ?? 0) + 1 / (RRF_K + rank + 1) })
        }
    }
    return [...fused.values()].sort((a, b) => b.score - a.score).map((entry) => entry.hit)
}

async function refreshIndexedFile({ log, projectId, knowledgeBaseFileId }: { log: FastifyBaseLogger, projectId: string, knowledgeBaseFileId: string }): Promise<void> {
    const { error } = await tryCatch(() => knowledgeBaseVectorIndex().refreshFile({ projectId, knowledgeBaseFileId, log }))
    if (!isNil(error)) {
        log.warn({ error, project: { id: projectId }, knowledgeBaseFile: { id: knowledgeBaseFileId } }, '[knowledgeBaseService] Could not copy the file into the vector index yet; the outbox job retries it')
    }
}

async function lockFileRow({ entityManager, projectId, knowledgeBaseFileId }: { entityManager: EntityManager, projectId: string, knowledgeBaseFileId: string }): Promise<KnowledgeBaseFile | null> {
    return entityManager.getRepository(KnowledgeBaseFileEntity)
        .createQueryBuilder('file')
        .setLock('pessimistic_write')
        .where('file.id = :knowledgeBaseFileId AND file."projectId" = :projectId', { knowledgeBaseFileId, projectId })
        .getOne()
}

export const knowledgeBaseService = (log: FastifyBaseLogger) => ({
    async uploadFile(params: UploadFileParams): Promise<KnowledgeBaseFile> {
        const { projectId, data, fileName, displayName, embedder } = params
        const texts = (await chunksOf({ data, fileName })).filter((text) => text.trim().length > 0)
        if (texts.length === 0) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: KNOWLEDGE_BASE_FILE_HAS_NO_TEXT },
            })
        }
        const embeddings = await embedAll({ texts, embedFn: embedder.embedFn })
        const storage = await embeddingStorageOrThrow()
        const savedFile = await fileService(log).save({
            projectId,
            data,
            size: data.length,
            type: FileType.KNOWLEDGE_BASE,
            compression: FileCompression.NONE,
            fileName,
        })
        const { data: kbFile, error } = await tryCatch(() => transaction(async (entityManager) => {
            const file = await entityManager.getRepository(KnowledgeBaseFileEntity).save({ id: apId(), projectId, fileId: savedFile.id, displayName })
            const rows = texts.map((content, chunkIndex) => ({
                id: apId(),
                projectId,
                knowledgeBaseFileId: file.id,
                chunkIndex,
                content,
                embedding: knowledgeBaseSchema.embeddingLiteral({ embedding: embeddings[chunkIndex], storage }),
                embeddedWith: embedder.embeddedWith,
                metadata: { chunkIndex, totalChunks: texts.length },
            }))
            for (let start = 0; start < rows.length; start += INSERT_BATCH_SIZE) {
                await entityManager.getRepository(KnowledgeBaseChunkEntity).insert(rows.slice(start, start + INSERT_BATCH_SIZE))
            }
            await knowledgeBaseVectorIndex().markFileStale({ entityManager, projectId, knowledgeBaseFileId: file.id })
            return file
        }))
        if (error) {
            await fileService(log).delete({ projectId, fileId: savedFile.id })
            throw error
        }
        await refreshIndexedFile({ log, projectId, knowledgeBaseFileId: kbFile.id })
        return kbFile
    },

    async embedderFor(params: { projectId: string, platformId: string }): Promise<Embedder> {
        const { projectId, platformId } = params
        const source = await this.embeddingModelFor({
            platformId,
            projectId,
            billing: { source: ActivepiecesAiConsumerSource.CHAT, platformId, projectId, conversationId: KNOWLEDGE_BASE_BILLING_CONVERSATION, context: { origin: AiUsageOrigin.KNOWLEDGE_BASE, environment: AiUsageEnvironment.PRODUCTION } },
        })
        return { embeddedWith: source.embeddedWith, embedFn: this.embedFnOf(source) }
    },

    async embeddingModelFor({ platformId, projectId, billing }: { platformId: string, projectId: string, billing: ActivepiecesAiBilling }): Promise<{ model: EmbeddingModel, providerOptions: SharedV3ProviderOptions, embeddedWith: string }> {
        const source = await this.embeddingSourceFor({ platformId, projectId })
        if (isNil(source)) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: KNOWLEDGE_BASE_NEEDS_AI_PROVIDER },
            })
        }
        const { credentials, modelId } = source
        const built = aiUtils.createEmbeddingModel({ credentials, modelId, platformId, providerConfigId: credentials.configId, billing, dimensions: knowledgeBaseSchema.embeddingDimensions() })
        return { ...built, embeddedWith: embeddedWithOf({ configId: credentials.configId, modelId }) }
    },

    async embeddingSourceFor({ platformId, projectId }: { platformId: string, projectId: string }): Promise<{ credentials: GetProviderConfigResponse, modelId: string } | null> {
        const scope = { type: 'project' as const, projectId }
        const choice = (await aiToolConfigService(log).getProviderChoices({ platformId })).embeddings
        const chosen = isNil(choice) ? null : await aiProviderService(log).findKeyConfig({ platformId, configId: choice.aiProviderId, scope })
        if (!isNil(chosen)) {
            const pickedModel = choice?.modelId ?? defaultEmbeddingModel({ key: chosen })
            return isNil(pickedModel) ? null : { credentials: chosen, modelId: pickedModel }
        }
        const defaultKey = await aiProviderService(log).getChatProvider({ platformId, scope })
        const defaultKeyModel = isNil(defaultKey) ? undefined : defaultEmbeddingModel({ key: defaultKey })
        if (!isNil(defaultKey) && !isNil(defaultKeyModel)) {
            return { credentials: defaultKey, modelId: defaultKeyModel }
        }
        const credits = await aiProviderService(log).findCreditsConfig({ platformId, scope })
        const creditsModel = isNil(credits) ? undefined : defaultEmbeddingModel({ key: credits })
        return isNil(credits) || isNil(creditsModel) ? null : { credentials: credits, modelId: creditsModel }
    },

    async getEmbeddingSource({ platformId, projectId }: { platformId: string, projectId: string }): Promise<KnowledgeBaseEmbeddingSource> {
        const source = await this.embeddingSourceFor({ platformId, projectId })
        return { provider: source?.credentials.provider ?? null, modelId: source?.modelId ?? null }
    },

    embedFnOf(params: { model: EmbeddingModel, providerOptions: SharedV3ProviderOptions }): EmbedFn {
        const { model, providerOptions } = params
        return async (texts) => {
            const { embeddings } = await embedMany({ model, values: texts, providerOptions })
            return embeddings.map((embedding) => aiUtils.fitEmbedding({ embedding, dimensions: knowledgeBaseSchema.embeddingDimensions() }))
        }
    },

    async embedMissingChunks(params: EmbedMissingChunksParams): Promise<number> {
        const { projectId, knowledgeBaseFileId, embedder, includeStale } = params
        const needsEmbedding = { projectId, knowledgeBaseFileId, embeddedWith: embedder.embeddedWith, includeStale }
        if (!await hasChunksToEmbed(needsEmbedding)) {
            return 0
        }
        return distributedLock(log).runExclusive({
            key: `knowledge_base_embed_${knowledgeBaseFileId}`,
            timeoutInSeconds: 60,
            fn: async () => {
                const pending: { id: string, content: string }[] = await databaseConnection().query(
                    `SELECT id, content FROM knowledge_base_chunk
                     WHERE "projectId" = $1 AND "knowledgeBaseFileId" = $2 AND ${needsEmbeddingSql({ alias: '', embeddedWith: '$3', includeStale: '$4' })}
                     ORDER BY "chunkIndex" ASC`,
                    [projectId, knowledgeBaseFileId, embedder.embeddedWith, includeStale],
                )
                if (pending.length === 0) {
                    return 0
                }
                const embeddings = await embedAll({ texts: pending.map((chunk) => chunk.content), embedFn: embedder.embedFn })
                const storage = await embeddingStorageOrThrow()
                await transaction(async (entityManager) => {
                    await lockFileRow({ entityManager, projectId, knowledgeBaseFileId })
                    for (let start = 0; start < pending.length; start += INSERT_BATCH_SIZE) {
                        const batch = pending.slice(start, start + INSERT_BATCH_SIZE)
                        await entityManager.query(
                            `UPDATE knowledge_base_chunk AS kbc
                             SET embedding = pending.embedding::${storage === EmbeddingStorage.VECTOR ? 'vector' : 'real[]'}, "embeddedWith" = $3
                             FROM unnest($5::varchar[], $6::text[], $7::text[]) AS pending(id, content, embedding)
                             WHERE kbc.id = pending.id AND kbc.content = pending.content
                               AND kbc."projectId" = $1 AND kbc."knowledgeBaseFileId" = $2 AND ${needsEmbeddingSql({ alias: 'kbc.', embeddedWith: '$3', includeStale: '$4' })}`,
                            [projectId, knowledgeBaseFileId, embedder.embeddedWith, includeStale, batch.map((chunk) => chunk.id), batch.map((chunk) => chunk.content), embeddings.slice(start, start + INSERT_BATCH_SIZE).map((embedding) => knowledgeBaseSchema.embeddingLiteral({ embedding, storage }))],
                        )
                    }
                    await knowledgeBaseVectorIndex().markFileStale({ entityManager, projectId, knowledgeBaseFileId })
                })
                await refreshIndexedFile({ log, projectId, knowledgeBaseFileId })
                return pending.length
            },
        })
    },

    async reembedStaleChunks({ platformId }: { platformId: string }): Promise<ReembedOutcome> {
        const projects: { projectId: string }[] = await databaseConnection().query(
            `SELECT DISTINCT kbc."projectId" FROM knowledge_base_chunk kbc
             JOIN project p ON p.id = kbc."projectId"
             WHERE p."platformId" = $1`,
            [platformId],
        )
        const resolved = await Promise.all(projects.map(async ({ projectId }) => ({
            projectId,
            embedder: (await tryCatch(() => this.embedderFor({ projectId, platformId }))).data,
        })))
        const embedderByProject = new Map<string, Embedder>()
        for (const { projectId, embedder } of resolved) {
            if (!isNil(embedder)) {
                embedderByProject.set(projectId, embedder)
            }
        }
        if (embedderByProject.size === 0) {
            return { reembedded: 0, failed: 0 }
        }
        const current = [[...embedderByProject.keys()], [...embedderByProject.values()].map((embedder) => embedder.embeddedWith)]
        const unstampedFiles: { projectId: string, knowledgeBaseFileId: string }[] = await databaseConnection().query(
            `SELECT DISTINCT kbc."projectId", kbc."knowledgeBaseFileId" FROM knowledge_base_chunk kbc
             WHERE kbc."projectId" = ANY($1::varchar[]) AND kbc."embeddedWith" IS NULL AND kbc.embedding IS NOT NULL`,
            [[...embedderByProject.keys()]],
        )
        const stampFailures: string[] = []
        for (const { projectId, knowledgeBaseFileId } of unstampedFiles) {
            const embedder = embedderByProject.get(projectId)
            if (isNil(embedder)) {
                continue
            }
            const { error } = await tryCatch(() => transaction(async (entityManager) => {
                await lockFileRow({ entityManager, projectId, knowledgeBaseFileId })
                await entityManager.query(
                    'UPDATE knowledge_base_chunk SET "embeddedWith" = $3 WHERE "projectId" = $1 AND "knowledgeBaseFileId" = $2 AND "embeddedWith" IS NULL AND embedding IS NOT NULL',
                    [projectId, knowledgeBaseFileId, embedder.embeddedWith],
                )
                await knowledgeBaseVectorIndex().markFileStale({ entityManager, projectId, knowledgeBaseFileId })
            }))
            if (!isNil(error)) {
                log.warn({ error, project: { id: projectId }, knowledgeBaseFile: { id: knowledgeBaseFileId } }, '[knowledgeBaseService#reembedStaleChunks] Could not stamp the file with its embedding model')
                stampFailures.push(knowledgeBaseFileId)
                continue
            }
            await refreshIndexedFile({ log, projectId, knowledgeBaseFileId })
        }
        const files: { projectId: string, knowledgeBaseFileId: string }[] = await databaseConnection().query(
            `SELECT DISTINCT kbc."projectId", kbc."knowledgeBaseFileId" FROM knowledge_base_chunk kbc
             JOIN unnest($1::varchar[], $2::varchar[]) AS current("projectId", "embeddedWith") ON kbc."projectId" = current."projectId"
             WHERE ${needsEmbeddingSql({ alias: 'kbc.', embeddedWith: 'current."embeddedWith"', includeStale: 'true' })}`,
            current,
        )
        const outcomes: { count: number, failed: boolean }[] = []
        for (const { projectId, knowledgeBaseFileId } of files) {
            const embedder = embedderByProject.get(projectId)
            if (isNil(embedder)) {
                continue
            }
            const { data: count, error } = await tryCatch(() => this.embedMissingChunks({ projectId, knowledgeBaseFileId, embedder, includeStale: true }))
            if (!isNil(error)) {
                log.warn({ error, project: { id: projectId }, knowledgeBaseFile: { id: knowledgeBaseFileId } }, '[knowledgeBaseService#reembedStaleChunks] Could not re-embed the file')
            }
            outcomes.push({ count: count ?? 0, failed: !isNil(error) })
        }
        return {
            reembedded: outcomes.reduce((sum, outcome) => sum + outcome.count, 0),
            failed: outcomes.filter((outcome) => outcome.failed).length + stampFailures.length,
        }
    },

    async search(params: SearchParams): Promise<SearchResult[]> {
        const { similarityThreshold, queryText, ...query } = params
        if (isNil(queryText) || queryText.trim().length === 0) {
            const hits = await knowledgeBaseVectorIndex().search(query)
            return hits
                .map(({ similarity, ...hit }) => ({ ...hit, score: Math.max(0, similarity) }))
                .filter((row) => similarityThreshold === undefined || row.score >= similarityThreshold)
        }
        const candidateLimit = Math.min(Math.max(query.limit * CANDIDATE_MULTIPLIER, MIN_CANDIDATES), MAX_CANDIDATES)
        const [semantic, keyword] = await Promise.all([
            knowledgeBaseVectorIndex().search({ ...query, limit: candidateLimit }),
            knowledgeBaseKeywordSearch.search({ ...query, queryText, limit: candidateLimit }),
        ])
        const keywordIds = new Set(keyword.map((hit) => hit.id))
        return fuseByReciprocalRank({ rankings: [semantic, keyword] })
            .map(({ similarity, ...hit }) => ({ ...hit, score: Math.max(0, similarity) }))
            .filter((row) => similarityThreshold === undefined || keywordIds.has(row.id) || row.score >= similarityThreshold)
            .slice(0, query.limit)
    },

    async listFiles({ projectId, platformId }: { projectId: string, platformId: string }): Promise<KnowledgeBaseFileListItem[]> {
        const files = await kbFileRepo().find({ where: { projectId }, order: { created: 'DESC' } })
        const source = await this.embeddingSourceFor({ platformId, projectId })
        const staleFileIds = isNil(source) || files.length === 0 ? new Set<string>() : await staleFileIdsOf({ projectId, embeddedWith: embeddedWithOf({ configId: source.credentials.configId, modelId: source.modelId }) })
        return files.map((file) => ({ ...file, updating: staleFileIds.has(file.id) }))
    },

    async createFile(params: CreateFileParams): Promise<KnowledgeBaseFile> {
        const kbFile = {
            id: apId(),
            projectId: params.projectId,
            fileId: params.fileId,
            displayName: params.displayName,
        }
        return kbFileRepo().save(kbFile)
    },

    async deleteFile(params: { projectId: string, id: string }): Promise<void> {
        const kbFile = await kbFileRepo().findOneBy({
            id: params.id,
            projectId: params.projectId,
        })
        if (!kbFile) {
            return
        }
        await kbFileRepo().delete({
            id: params.id,
            projectId: params.projectId,
        })
        await fileService(log).delete({
            projectId: params.projectId,
            fileId: kbFile.fileId,
        })
        const { error } = await tryCatch(() => knowledgeBaseVectorIndex().deleteFile({ projectId: params.projectId, knowledgeBaseFileId: params.id }))
        if (!isNil(error)) {
            log.warn({ error, project: { id: params.projectId }, knowledgeBaseFile: { id: params.id } }, '[knowledgeBaseService#deleteFile] Could not remove the file from the vector index')
        }
    },

    async getFileOrThrow(params: { projectId: string, id: string }): Promise<KnowledgeBaseFile> {
        const file = await kbFileRepo().findOneBy({
            id: params.id,
            projectId: params.projectId,
        })
        if (!file) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: {
                    entityType: 'KnowledgeBaseFile',
                    entityId: params.id,
                },
            })
        }
        return file
    },

    async getChunkCount(params: { projectId: string, knowledgeBaseFileId: string }): Promise<number> {
        return kbChunkRepo().count({ where: { projectId: params.projectId, knowledgeBaseFileId: params.knowledgeBaseFileId } })
    },

    async indexStateOf({ projectId, knowledgeBaseFileId, embeddedWith }: { projectId: string, knowledgeBaseFileId: string, embeddedWith: string }): Promise<KnowledgeBaseIndexState> {
        const [hasChunks, hasUnindexedChunks, hasCurrentChunks] = await Promise.all([
            kbChunkRepo().existsBy({ projectId, knowledgeBaseFileId }),
            kbChunkRepo().existsBy({ projectId, knowledgeBaseFileId, embedding: IsNull() }),
            kbChunkRepo().exists({ where: [
                { projectId, knowledgeBaseFileId, embedding: Not(IsNull()), embeddedWith },
                { projectId, knowledgeBaseFileId, embedding: Not(IsNull()), embeddedWith: IsNull() },
            ] }),
        ])
        if (!hasChunks || hasUnindexedChunks) {
            return KnowledgeBaseIndexState.NOT_INDEXED
        }
        return hasCurrentChunks ? KnowledgeBaseIndexState.SEARCHABLE : KnowledgeBaseIndexState.REINDEXING
    },

    async hasStaleChunks({ projectId, knowledgeBaseFileId, embeddedWith }: { projectId: string, knowledgeBaseFileId: string, embeddedWith: string }): Promise<boolean> {
        return kbChunkRepo().exists({ where: { projectId, knowledgeBaseFileId, embedding: Not(IsNull()), embeddedWith: And(Not(IsNull()), Not(embeddedWith)) } })
    },

    async extractChunks(params: { projectId: string, knowledgeBaseFileId: string }): Promise<string[]> {
        const kbFile = await kbFileRepo().findOneBy({
            id: params.knowledgeBaseFileId,
            projectId: params.projectId,
        })
        if (!kbFile) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: {
                    entityType: 'KnowledgeBaseFile',
                    entityId: params.knowledgeBaseFileId,
                },
            })
        }

        const fileData = await fileService(log).getDataOrThrow({
            projectId: params.projectId,
            fileId: kbFile.fileId,
        })

        return chunksOf({ data: fileData.data, fileName: fileData.fileName || kbFile.displayName })
    },

    async storeChunks(params: StoreChunksParams): Promise<void> {
        const { projectId, knowledgeBaseFileId, chunks } = params
        const isFullRestore = chunks.every((chunk) => isNil(chunk.id))
        const storage = chunks.some((chunk) => !isNil(chunk.embedding)) ? await embeddingStorageOrThrow() : EmbeddingStorage.VECTOR

        await transaction(async (entityManager) => {
            const owner = await lockFileRow({ entityManager, projectId, knowledgeBaseFileId })
            if (isNil(owner)) {
                throw new ActivepiecesError({
                    code: ErrorCode.ENTITY_NOT_FOUND,
                    params: { entityType: 'KnowledgeBaseFile', entityId: knowledgeBaseFileId },
                })
            }
            const repo = entityManager.getRepository(KnowledgeBaseChunkEntity)
            const stored = await repo.find({ where: { projectId, knowledgeBaseFileId }, select: ['id', 'chunkIndex'] })
            const storedById = new Map(stored.map((row) => [row.id, row]))
            const idByIndex = new Map(stored.map((row) => [row.chunkIndex, row.id]))

            const writeByIndex = new Map<number, { id?: string, values: Record<string, unknown> }>()
            const submittedIds = new Set<string>()
            for (const [position, chunk] of chunks.entries()) {
                const values = {
                    ...spreadIfDefined('content', chunk.content),
                    ...spreadIfDefined('embedding', chunk.embedding ? knowledgeBaseSchema.embeddingLiteral({ embedding: chunk.embedding, storage }) : undefined),
                    ...spreadIfDefined('embeddedWith', chunk.embedding ? SUPPLIED_EMBEDDING : undefined),
                    ...spreadIfDefined('metadata', chunk.metadata),
                }
                if (isNil(chunk.id)) {
                    writeByIndex.set(chunk.chunkIndex ?? position, { values: { content: '', metadata: {}, ...values } })
                    continue
                }
                if (submittedIds.has(chunk.id)) {
                    throw new ActivepiecesError({
                        code: ErrorCode.VALIDATION,
                        params: { message: `Chunk ${chunk.id} is listed more than once in the same request` },
                    })
                }
                submittedIds.add(chunk.id)
                const edited = storedById.get(chunk.id)
                if (isNil(edited)) {
                    throw new ActivepiecesError({
                        code: ErrorCode.ENTITY_NOT_FOUND,
                        params: { entityType: 'KnowledgeBaseChunk', entityId: chunk.id },
                    })
                }
                writeByIndex.set(chunk.chunkIndex ?? edited.chunkIndex, { id: chunk.id, values })
            }

            const claimedIds = new Set([...writeByIndex.values()].map((write) => write.id).filter((id) => !isNil(id)))
            const adoptableIdByIndex = new Map([...idByIndex].filter(([, id]) => !claimedIds.has(id)))
            const writes = [...writeByIndex].map(([chunkIndex, write]) => ({
                chunkIndex,
                id: write.id ?? adoptableIdByIndex.get(chunkIndex),
                values: write.values,
            }))
            const keptIds = new Set(writes.map((write) => write.id).filter((id) => !isNil(id)))
            const displacedIds = stored
                .filter((row) => !keptIds.has(row.id) && writeByIndex.has(row.chunkIndex))
                .map((row) => row.id)
            for (let start = 0; start < displacedIds.length; start += INSERT_BATCH_SIZE) {
                await repo.delete({ id: In(displacedIds.slice(start, start + INSERT_BATCH_SIZE)), projectId, knowledgeBaseFileId })
            }

            const inserts = writes
                .filter((write) => isNil(write.id))
                .map((write) => ({ id: apId(), projectId, knowledgeBaseFileId, chunkIndex: write.chunkIndex, ...write.values }))
            for (const write of writes) {
                if (isNil(write.id)) {
                    continue
                }
                await repo.update({ id: write.id, projectId, knowledgeBaseFileId }, { ...write.values, chunkIndex: write.chunkIndex })
            }
            for (let start = 0; start < inserts.length; start += INSERT_BATCH_SIZE) {
                await repo.insert(inserts.slice(start, start + INSERT_BATCH_SIZE))
            }

            if (isFullRestore) {
                const submittedIndexes = [...writeByIndex.keys()]
                const cleanup = repo.createQueryBuilder()
                    .delete()
                    .where('"projectId" = :projectId AND "knowledgeBaseFileId" = :knowledgeBaseFileId', { projectId, knowledgeBaseFileId })
                if (submittedIndexes.length > 0) {
                    cleanup.andWhere('"chunkIndex" NOT IN (:...submittedIndexes)', { submittedIndexes })
                }
                await cleanup.execute()
            }
            await knowledgeBaseVectorIndex().markFileStale({ entityManager, projectId, knowledgeBaseFileId })
        })
        await refreshIndexedFile({ log, projectId, knowledgeBaseFileId })
    },

    async listChunks(params: ListChunksParams): Promise<ChunkListItem[]> {
        return kbChunkRepo().find({
            where: {
                projectId: params.projectId,
                knowledgeBaseFileId: params.knowledgeBaseFileId,
                ...params.embedded === false ? { embedding: IsNull() } : {},
                ...params.embedded === true ? { embedding: Not(IsNull()) } : {},
            },
            select: ['id', 'content', 'chunkIndex'],
            order: { chunkIndex: 'ASC' },
        })
    },

    async getFilesByIds(params: { projectId: string, ids: string[] }): Promise<KnowledgeBaseFile[]> {
        if (params.ids.length === 0) return []
        return kbFileRepo().find({
            where: params.ids.map(id => ({
                id,
                projectId: params.projectId,
            })),
        })
    },
})

export const KNOWLEDGE_BASE_NEEDS_AI_PROVIDER = 'KNOWLEDGE_BASE_NEEDS_AI_PROVIDER'
export const KNOWLEDGE_BASE_FILE_HAS_NO_TEXT = 'KNOWLEDGE_BASE_FILE_HAS_NO_TEXT'

export enum KnowledgeBaseIndexState {
    SEARCHABLE = 'SEARCHABLE',
    REINDEXING = 'REINDEXING',
    NOT_INDEXED = 'NOT_INDEXED',
}

type UploadFileParams = {
    projectId: string
    data: Buffer
    fileName: string
    displayName: string
    embedder: Embedder
}

type EmbedFn = (texts: string[]) => Promise<number[][]>

type Embedder = {
    embeddedWith: string
    embedFn: EmbedFn
}

type ReembedOutcome = {
    reembedded: number
    failed: number
}

type EmbedMissingChunksParams = {
    projectId: string
    knowledgeBaseFileId: string
    embedder: Embedder
    includeStale: boolean
}

type SearchParams = {
    projectId: string
    knowledgeBaseFileIds: string[]
    queryEmbedding: number[]
    limit: number
    similarityThreshold?: number
    embeddedWith?: string
    metadataFilter?: MetadataFilter
    queryText?: string
}

type SearchResult = {
    id: string
    content: string
    metadata: Record<string, unknown>
    chunkIndex: number
    score: number
}

type CreateFileParams = {
    projectId: string
    fileId: string
    displayName: string
}

type StoreChunksParams = {
    projectId: string
    knowledgeBaseFileId: string
    chunks: {
        id?: string
        content?: string
        embedding?: number[]
        chunkIndex?: number
        metadata?: Record<string, unknown>
    }[]
}

type ListChunksParams = {
    projectId: string
    knowledgeBaseFileId: string
    embedded?: boolean
}

type ChunkListItem = {
    id: string
    content: string
    chunkIndex: number
}
