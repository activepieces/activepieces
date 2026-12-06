import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { createTestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

describe('Email change on Enterprise', () => {
    it.each(['check', 'check-address', 'request-code', 'confirm'])('does not serve %s', async (route) => {
        const ctx = await createTestContext(app)

        const response = await ctx.post(`/v1/users/me/email-change/${route}`, {})

        expect(response.statusCode).toBe(StatusCodes.NOT_FOUND)
    })
})
