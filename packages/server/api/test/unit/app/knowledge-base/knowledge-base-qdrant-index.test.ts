import { beforeEach, describe, expect, it, vi } from 'vitest'

const requests: { method: string, url: string, body?: unknown }[] = []
const responses = new Map<string, unknown>()
const failures = new Map<string, unknown>()
const mockDbQuery = vi.fn()
const mockEntityQuery = vi.fn()
const mockPgvectorSearch = vi.fn()
const mockEmbeddingStorage = vi.fn()
const mockQuantization = vi.fn()
const lockKeys: string[] = []

const rejectionInterceptors: ((error: unknown) => unknown)[] = []

async function respond({ method, url, body }: { method: string, url: string, body?: unknown }) {
    requests.push({ method, url, body })
    const failure = failures.get(`${method} ${url}`)
    if (failure !== undefined) {
        rejectionInterceptors.forEach((interceptor) => {
            Promise.resolve(interceptor(failure)).catch(() => undefined)
        })
        throw failure
    }
    return Promise.resolve({ data: responses.get(`${method} ${url}`) ?? { result: {} } })
}

vi.mock('@activepieces/server-utils', async (importOriginal) => ({
    ...await importOriginal<typeof import('@activepieces/server-utils')>(),
    safeHttp: {
        createAxios: () => ({
            get: (url: string) => respond({ method: 'GET', url }),
            put: (url: string, body: unknown) => respond({ method: 'PUT', url, body }),
            post: (url: string, body: unknown) => respond({ method: 'POST', url, body }),
            patch: (url: string, body: unknown) => respond({ method: 'PATCH', url, body }),
            interceptors: { response: { use: (_onFulfilled: unknown, onRejected: (error: unknown) => unknown) => {
                rejectionInterceptors.push(onRejected)
            } } },
        }),
    },
}))

vi.mock('../../../../src/app/database/database-connection', () => ({
    databaseConnection: () => ({ query: mockDbQuery }),
}))

vi.mock('../../../../src/app/helper/system/system', () => ({
    system: {
        get: () => undefined,
        getOrThrow: () => 'http://qdrant:6333',
        getNumber: () => null,
        getBoolean: () => mockQuantization(),
        globalLogger: () => silentLog(),
    },
}))

vi.mock('../../../../src/app/database/redis-connections', async (importOriginal) => ({
    ...await importOriginal<typeof import('../../../../src/app/database/redis-connections')>(),
    distributedLock: () => ({ runExclusive: ({ key, fn }: { key: string, fn: () => Promise<unknown> }) => {
        lockKeys.push(key)
        return fn()
    } }),
}))

vi.mock('../../../../src/app/knowledge-base/knowledge-base-schema', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../../../../src/app/knowledge-base/knowledge-base-schema')>()
    return { ...actual, knowledgeBaseSchema: { ...actual.knowledgeBaseSchema, embeddingStorage: () => mockEmbeddingStorage() } }
})

vi.mock('../../../../src/app/knowledge-base/knowledge-base-pgvector-index', () => ({
    pgvectorKnowledgeBaseIndex: { search: mockPgvectorSearch },
}))

const COLLECTION = '/collections/activepieces_knowledge_base_chunks'
const entityManager = { query: mockEntityQuery }

async function loadIndex() {
    const { qdrantKnowledgeBaseIndex } = await import('../../../../src/app/knowledge-base/knowledge-base-qdrant-index')
    return qdrantKnowledgeBaseIndex
}

async function loadFilledIndex() {
    const index = await loadIndex()
    await index.ensure(silentLog())
    await vi.waitFor(() => expect(requests.some((request) => request.method === 'GET' && request.url === COLLECTION)).toBe(true))
    await new Promise((resolve) => setImmediate(resolve))
    requests.length = 0
    return index
}

function requestsTo(suffix: string) {
    return requests.filter((request) => request.url.startsWith(`${COLLECTION}${suffix}`))
}

function pointsOf(request: { body?: unknown }): { id: string }[] {
    const body = request.body
    if (typeof body !== 'object' || body === null || !('points' in body) || !Array.isArray(body.points)) {
        return []
    }
    return body.points
}

beforeEach(() => {
    vi.resetModules()
    requests.length = 0
    rejectionInterceptors.length = 0
    responses.clear()
    failures.clear()
    mockDbQuery.mockReset()
    mockEntityQuery.mockReset()
    mockPgvectorSearch.mockReset()
    mockEmbeddingStorage.mockReset()
    mockEmbeddingStorage.mockResolvedValue('VECTOR')
    mockQuantization.mockReset()
    lockKeys.length = 0
    mockQuantization.mockReturnValue(undefined)
    responses.set(`GET ${COLLECTION}/exists`, { result: { exists: true } })
    responses.set(`GET ${COLLECTION}`, { result: { config: { metadata: { backfillVersion: 2 } } } })
})

describe('qdrantKnowledgeBaseIndex.search', () => {
    it('limits the query to the project and its files, and to the current model or unstamped chunks', async () => {
        responses.set(`POST ${COLLECTION}/points/query`, { result: { points: [] } })
        const index = await loadFilledIndex()

        await index.search({ projectId: 'project-1', knowledgeBaseFileIds: ['file-1', 'file-2'], queryEmbedding: [0.1, 0.2], limit: 3, embeddedWith: 'key:model' })

        const [query] = requestsTo('/points/query')
        expect(query.body).toEqual({
            query: [0.1, 0.2],
            limit: 3,
            with_payload: ['chunkId'],
            filter: { must: [
                { key: 'projectId', match: { value: 'project-1' } },
                { key: 'knowledgeBaseFileId', match: { any: ['file-1', 'file-2'] } },
                { should: [{ key: 'embeddedWith', match: { value: 'key:model' } }, { is_null: { key: 'embeddedWith' } }] },
            ] },
        })
    })

    it('keeps Qdrant\'s ranking and reads the text from Postgres in the same project, dropping chunks Postgres no longer has', async () => {
        responses.set(`POST ${COLLECTION}/points/query`, { result: { points: [
            { id: 'a', score: 0.9, payload: { chunkId: 'chunk-b' } },
            { id: 'b', score: 0.8, payload: { chunkId: 'chunk-gone' } },
            { id: 'c', score: 0.7, payload: { chunkId: 'chunk-a' } },
        ] } })
        mockDbQuery.mockResolvedValue([
            { id: 'chunk-a', content: 'A', metadata: {}, chunkIndex: 0 },
            { id: 'chunk-b', content: 'B', metadata: {}, chunkIndex: 1 },
        ])
        const index = await loadFilledIndex()

        const hits = await index.search({ projectId: 'project-1', knowledgeBaseFileIds: ['file-1'], queryEmbedding: [0.1], limit: 5 })

        expect(hits.map((hit) => [hit.content, hit.similarity])).toEqual([['B', 0.9], ['A', 0.7]])
        expect(mockDbQuery.mock.calls[0][1]).toEqual(['project-1', ['chunk-b', 'chunk-gone', 'chunk-a']])
    })

    it('searches pgvector until the collection holds every existing embedding', async () => {
        responses.set(`GET ${COLLECTION}`, { result: { config: {} } })
        mockPgvectorSearch.mockResolvedValue([{ id: 'chunk-a', content: 'A', metadata: {}, chunkIndex: 0, similarity: 0.5 }])
        const index = await loadIndex()

        const hits = await index.search({ projectId: 'project-1', knowledgeBaseFileIds: ['file-1'], queryEmbedding: [0.1], limit: 5 })

        expect(hits.map((hit) => hit.content)).toEqual(['A'])
        expect(requestsTo('/points/query')).toEqual([])
    })

    it('searches Qdrant straight away when Postgres stores embeddings without pgvector', async () => {
        responses.set(`GET ${COLLECTION}`, { result: { config: {} } })
        responses.set(`POST ${COLLECTION}/points/query`, { result: { points: [] } })
        mockEmbeddingStorage.mockResolvedValue('REAL_ARRAY')
        const index = await loadIndex()

        await index.search({ projectId: 'project-1', knowledgeBaseFileIds: ['file-1'], queryEmbedding: [0.1], limit: 5 })

        expect(requestsTo('/points/query')).toHaveLength(1)
        expect(mockPgvectorSearch).not.toHaveBeenCalled()
    })

    it('recreates a missing collection before searching when Postgres has no pgvector', async () => {
        mockEmbeddingStorage.mockResolvedValue('REAL_ARRAY')
        responses.set(`GET ${COLLECTION}/exists`, { result: { exists: false } })
        responses.set(`POST ${COLLECTION}/points/query`, { result: { points: [] } })
        mockDbQuery.mockResolvedValue([])
        const index = await loadIndex()

        await index.search({ projectId: 'project-1', knowledgeBaseFileIds: ['file-1'], queryEmbedding: [0.1], limit: 5 })

        const calls = requestsTo('').map((request) => `${request.method} ${request.url}`)
        expect(calls.indexOf(`PUT ${COLLECTION}`)).toBeGreaterThanOrEqual(0)
        expect(calls.indexOf(`PUT ${COLLECTION}`)).toBeLessThan(calls.indexOf(`POST ${COLLECTION}/points/query`))
        expect(mockPgvectorSearch).not.toHaveBeenCalled()
    })

    it('goes back to pgvector when the collection disappears', async () => {
        failures.set(`POST ${COLLECTION}/points/query`, Object.assign(new Error('not found'), { isAxiosError: true, response: { status: 404 } }))
        mockPgvectorSearch.mockResolvedValue([])
        const index = await loadFilledIndex()
        const query = { projectId: 'project-1', knowledgeBaseFileIds: ['file-1'], queryEmbedding: [0.1], limit: 5 }

        await expect(index.search(query)).rejects.toThrow('not found')
        await index.search(query)

        expect(requestsTo('/points/query')).toHaveLength(1)
        expect(mockPgvectorSearch).toHaveBeenCalledTimes(1)
    })

    it('does not call Qdrant when no file is asked for', async () => {
        const index = await loadIndex()

        expect(await index.search({ projectId: 'project-1', knowledgeBaseFileIds: [], queryEmbedding: [0.1], limit: 5 })).toEqual([])
        expect(requests).toEqual([])
    })
})

describe('qdrantKnowledgeBaseIndex outbox', () => {
    it('writes the files into the outbox inside the caller\'s transaction, in one statement', async () => {
        const { knowledgeBaseVectorOutbox } = await import('../../../../src/app/knowledge-base/knowledge-base-vector-outbox')

        await knowledgeBaseVectorOutbox.markStale({ entityManager: entityManager as never, files: [{ projectId: 'project-1', knowledgeBaseFileId: 'file-1' }, { projectId: 'project-1', knowledgeBaseFileId: 'file-2' }] })

        expect(mockEntityQuery).toHaveBeenCalledTimes(1)
        expect(mockEntityQuery.mock.calls[0][0]).toContain('INSERT INTO knowledge_base_vector_outbox')
        expect(mockEntityQuery.mock.calls[0][1]).toEqual([['file-1', 'file-2'], ['project-1', 'project-1']])
        expect(requests).toEqual([])
    })

    it('upserts every embedded chunk, deletes the file\'s other points, then clears the outbox entry it copied', async () => {
        routeDb({ staleSince: 't1', chunks: [
            { id: 'chunk-a', embedding: '[1,0]', embeddedWith: 'key:model', metadata: { region: 'eu' } },
            { id: 'chunk-b', embedding: '[0,1]', embeddedWith: null, metadata: null },
        ] })
        const index = await loadIndex()

        await index.refreshFile({ projectId: 'project-1', knowledgeBaseFileId: 'file-1', log: silentLog() })

        const [upsert] = requestsTo('/points?wait=true')
        const [deletion] = requestsTo('/points/delete')
        const pointIds = pointsOf(upsert).map((point) => point.id)
        expect(upsert.body).toMatchObject({ points: [
            { vector: [1, 0], payload: { projectId: 'project-1', knowledgeBaseFileId: 'file-1', chunkId: 'chunk-a', embeddedWith: 'key:model', metadata: { region: 'eu' } } },
            { vector: [0, 1], payload: { projectId: 'project-1', knowledgeBaseFileId: 'file-1', chunkId: 'chunk-b', embeddedWith: null, metadata: {} } },
        ] })
        expect(pointIds.every((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id))).toBe(true)
        expect(deletion.body).toEqual({ filter: {
            must: [{ key: 'projectId', match: { value: 'project-1' } }, { key: 'knowledgeBaseFileId', match: { any: ['file-1'] } }],
            must_not: [{ has_id: pointIds }],
        } })
        expect(requests.indexOf(upsert)).toBeLessThan(requests.indexOf(deletion))
        expect(outboxDeletes()).toEqual([['file-1', 'project-1', 't1']])
    })

    it('does nothing for a file the outbox does not hold', async () => {
        routeDb({ staleSince: undefined, chunks: [] })
        const index = await loadIndex()

        await index.refreshFile({ projectId: 'project-1', knowledgeBaseFileId: 'file-1', log: silentLog() })

        expect(requests).toEqual([])
    })

    it('gives a chunk the same point id every time', async () => {
        routeDb({ staleSince: 't1', chunks: [{ id: 'chunk-a', embedding: '[1]', embeddedWith: null, metadata: null }] })
        const index = await loadIndex()

        await index.refreshFile({ projectId: 'project-1', knowledgeBaseFileId: 'file-1', log: silentLog() })
        await index.refreshFile({ projectId: 'project-1', knowledgeBaseFileId: 'file-1', log: silentLog() })

        const [first, second] = requestsTo('/points?wait=true').map((request) => pointsOf(request)[0].id)
        expect(first).toBe(second)
    })

    it('keeps the outbox entry when Qdrant fails, so a later run copies the file again', async () => {
        routeDb({ staleSince: 't1', chunks: [{ id: 'chunk-a', embedding: '[1]', embeddedWith: null, metadata: null }] })
        failures.set(`POST ${COLLECTION}/points/delete?wait=true`, new Error('qdrant is down'))
        const index = await loadIndex()

        await expect(index.refreshFile({ projectId: 'project-1', knowledgeBaseFileId: 'file-1', log: silentLog() })).rejects.toThrow('qdrant is down')

        expect(outboxDeletes()).toEqual([])
    })

    it('refreshes every stale file and keeps going past one that fails', async () => {
        let upserts = 0
        failures.set(`PUT ${COLLECTION}/points?wait=true`, new Error('first upsert fails'))
        mockDbQuery.mockImplementation(dbRouter({ staleSince: 't1', chunks: [{ id: 'chunk-a', embedding: '[1]', embeddedWith: null, metadata: null }], staleFiles: [
            { projectId: 'project-1', knowledgeBaseFileId: 'file-broken' },
            { projectId: 'project-1', knowledgeBaseFileId: 'file-1' },
        ], onChunks: () => {
            upserts += 1
            if (upserts === 2) {
                failures.clear()
            }
        } }))
        const index = await loadIndex()

        await index.refreshStaleFiles(silentLog())

        expect(outboxDeletes()).toEqual([['file-1', 'project-1', 't1']])
    })
})

describe('qdrantKnowledgeBaseIndex.ensure', () => {
    it('creates a missing collection with tenant indexes, then copies every embedded file into it in the background', async () => {
        responses.set(`GET ${COLLECTION}/exists`, { result: { exists: false } })
        responses.set(`GET ${COLLECTION}`, { result: { config: {} } })
        mockDbQuery.mockImplementation(dbRouter({ staleSince: undefined, chunks: [{ id: 'chunk-a', embedding: '[1]', embeddedWith: null, metadata: null }], distinctFiles: [{ projectId: 'project-1', knowledgeBaseFileId: 'file-1' }] }))
        const index = await loadIndex()

        await index.ensure(silentLog())

        await vi.waitFor(() => expect(requestsTo('').at(-1)?.method).toBe('PATCH'))
        expect(requestsTo('').map((request) => `${request.method} ${request.url}`)).toEqual([
            `GET ${COLLECTION}/exists`,
            `PUT ${COLLECTION}`,
            `PUT ${COLLECTION}/index?wait=true`,
            `PUT ${COLLECTION}/index?wait=true`,
            `GET ${COLLECTION}`,
            `GET ${COLLECTION}`,
            `PUT ${COLLECTION}/points?wait=true`,
            `POST ${COLLECTION}/points/delete?wait=true`,
            `PATCH ${COLLECTION}`,
        ])
        expect(requests[1].body).toEqual({ vectors: { size: 768, distance: 'Cosine' } })
        expect(lockKeys).toEqual(['knowledge_base_qdrant_backfill', 'knowledge_base_qdrant_refresh_file-1'])
        expect(requests[2].body).toEqual({ field_name: 'projectId', field_schema: { type: 'keyword', is_tenant: true } })
        expect(requests.at(-1)?.body).toEqual({ metadata: { backfillVersion: 2 } })
    })

    it('treats a collection another server created first as ready', async () => {
        responses.set(`GET ${COLLECTION}/exists`, { result: { exists: false } })
        failures.set(`PUT ${COLLECTION}`, Object.assign(new Error('already exists'), { isAxiosError: true, response: { status: 409 } }))
        const index = await loadIndex()

        await expect(index.ensure(silentLog())).resolves.toBeUndefined()
        expect(requestsTo('/index')).toHaveLength(2)
    })

    it('rescores quantized searches against the original vectors when quantization is enabled', async () => {
        mockQuantization.mockReturnValue(true)
        responses.set(`POST ${COLLECTION}/points/query`, { result: { points: [] } })
        const index = await loadFilledIndex()

        await index.search({ projectId: 'project-1', knowledgeBaseFileIds: ['file-1'], queryEmbedding: [0.1], limit: 3 })

        const [query] = requestsTo('/points/query')
        expect(query.body).toMatchObject({ params: { quantization: { rescore: true, oversampling: 2 } } })
    })

    it('sends the quantization config when the collection is created', async () => {
        mockQuantization.mockReturnValue(true)
        responses.set(`GET ${COLLECTION}/exists`, { result: { exists: false } })
        const index = await loadIndex()

        await index.ensure(silentLog())

        expect(requestsTo('').find((request) => request.method === 'PUT' && request.url === COLLECTION)?.body).toEqual({
            vectors: { size: 768, distance: 'Cosine' },
            quantization_config: { scalar: { type: 'int8', quantile: 0.99, always_ram: true } },
        })
    })

    it('turns quantization on for an existing collection, and off again when it is disabled', async () => {
        mockQuantization.mockReturnValue(true)
        const enabling = await loadIndex()
        await enabling.ensure(silentLog())
        expect(requestsTo('').filter((request) => request.method === 'PATCH').map((request) => request.body)).toEqual([
            { quantization_config: { scalar: { type: 'int8', quantile: 0.99, always_ram: true } } },
        ])

        vi.resetModules()
        requests.length = 0
        mockQuantization.mockReturnValue(false)
        responses.set(`GET ${COLLECTION}`, { result: { config: { metadata: { backfillVersion: 2 }, quantization_config: { scalar: { type: 'int8' } } } } })
        const disabling = await loadIndex()
        await disabling.ensure(silentLog())
        expect(requestsTo('').filter((request) => request.method === 'PATCH').map((request) => request.body)).toEqual([
            { quantization_config: 'Disabled' },
        ])
    })

    it('copies every file again into a collection filled before points carried metadata', async () => {
        responses.set(`GET ${COLLECTION}`, { result: { config: { metadata: { backfilled: true } } } })
        mockDbQuery.mockImplementation(dbRouter({ staleSince: undefined, chunks: [{ id: 'chunk-a', embedding: '[1]', embeddedWith: null, metadata: { region: 'eu' } }], distinctFiles: [{ projectId: 'project-1', knowledgeBaseFileId: 'file-1' }] }))
        const index = await loadIndex()

        await index.ensure(silentLog())

        await vi.waitFor(() => expect(requestsTo('').at(-1)?.method).toBe('PATCH'))
        expect(pointsOf(requestsTo('/points?wait=true')[0])).toMatchObject([{ payload: { metadata: { region: 'eu' } } }])
        expect(requests.at(-1)?.body).toEqual({ metadata: { backfillVersion: 2 } })
    })

    it('skips the copy when the collection was already filled', async () => {
        const index = await loadIndex()

        await index.ensure(silentLog())
        await vi.waitFor(() => expect(requestsTo('').some((request) => request.method === 'GET' && request.url === COLLECTION)).toBe(true))

        expect(mockDbQuery).not.toHaveBeenCalled()
        expect(requests.some((request) => request.method === 'PATCH')).toBe(false)
    })
})

function dbRouter({ staleSince, chunks, staleFiles = [], distinctFiles = [], onChunks }: DbFixture): (sql: string) => Promise<unknown[]> {
    return async (sql: string) => {
        if (sql.includes('SELECT "staleSince"')) {
            return staleSince === undefined ? [] : [{ staleSince }]
        }
        if (sql.includes('embedding::text AS embedding')) {
            onChunks?.()
            return chunks
        }
        if (sql.includes('FROM knowledge_base_vector_outbox')) {
            return sql.startsWith('DELETE') ? [] : staleFiles
        }
        if (sql.includes('SELECT DISTINCT')) {
            return distinctFiles
        }
        return []
    }
}

function routeDb(fixture: DbFixture): void {
    mockDbQuery.mockImplementation(dbRouter(fixture))
}

function outboxDeletes(): unknown[] {
    return mockDbQuery.mock.calls.filter(([sql]) => String(sql).startsWith('DELETE FROM knowledge_base_vector_outbox')).map(([, params]) => params)
}

function silentLog() {
    const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), child: () => log }
    return log as never
}

type DbFixture = {
    staleSince: string | undefined
    chunks: unknown[]
    staleFiles?: unknown[]
    distinctFiles?: unknown[]
    onChunks?: () => void
}
