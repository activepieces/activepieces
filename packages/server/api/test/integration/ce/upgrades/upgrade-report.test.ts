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

describe('Upgrade report API', () => {
    it('is not served outside the Enterprise edition', async () => {
        const ctx = await createTestContext(app!)

        const response = await ctx.get('/v1/upgrades/report', { target: '99.0.0' })

        expect(response?.statusCode).toBe(StatusCodes.NOT_FOUND)
        expect((await ctx.post('/v1/upgrades/report/refresh', { target: '99.0.0' }))?.statusCode).toBe(StatusCodes.NOT_FOUND)
        expect((await ctx.post('/v1/upgrades/notes/any/status', { status: null }))?.statusCode).toBe(StatusCodes.NOT_FOUND)
        expect((await ctx.get('/v1/upgrades/banner'))?.statusCode).toBe(StatusCodes.NOT_FOUND)
        expect((await ctx.post('/v1/upgrades/banner/dismiss', { tag: '99.0.0' }))?.statusCode).toBe(StatusCodes.NOT_FOUND)
    })
})
