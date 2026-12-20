import { GetDiagnosticsResponse } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { createTestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance | null = null

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

describe('GET /v1/health/diagnostics', () => {
    it('reports the Postgres and Redis versions the instance runs on', async () => {
        const ctx = await createTestContext(app!)

        const response = await ctx.get('/v1/health/diagnostics')

        expect(response?.statusCode).toBe(StatusCodes.OK)
        const { versions } = GetDiagnosticsResponse.parse(response?.json())
        expect(versions.postgres).toMatch(/^\d+/)
        expect(versions.redis).toMatch(/^\d+/)
        expect(versions.pgvector === null || /^\d+/.test(versions.pgvector)).toBe(true)
    })
})
