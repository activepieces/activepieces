import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { createTestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterEach(() => {
    vi.unstubAllEnvs()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

describe('SMTP settings on Cloud', () => {
    it('lists no settings, so a Cloud platform admin cannot read the Cloud SMTP configuration', async () => {
        vi.stubEnv('AP_SMTP_HOST', 'smtp.cloud.internal')
        vi.stubEnv('AP_SMTP_USERNAME', 'cloud-smtp-user')
        const ctx = await createTestContext(app)

        const response = await ctx.get('/v1/platform-configurations/settings')

        expect(response?.statusCode).toBe(StatusCodes.OK)
        expect(response?.json()).toEqual({ settings: [] })
        expect(response?.body).not.toContain('smtp.cloud.internal')
    })

    it('refuses to save SMTP settings', async () => {
        const ctx = await createTestContext(app)

        const response = await ctx.post('/v1/platform-configurations', {
            settings: { smtpHost: 'smtp.example.com', smtpPort: 587, smtpUsername: 'user', smtpPassword: 'password' },
        })

        expect(response?.statusCode).not.toBe(StatusCodes.OK)
    })
})
