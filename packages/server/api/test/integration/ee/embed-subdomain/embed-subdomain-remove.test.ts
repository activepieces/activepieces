import { apId } from '@activepieces/core-utils'
import { DefaultProjectRole, EmbedSubdomainStatus } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { createMemberContext, createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

const { deleteCustomHostname, createCustomHostname } = vi.hoisted(() => ({
    deleteCustomHostname: vi.fn(),
    createCustomHostname: vi.fn(),
}))

vi.mock('../../../../src/app/ee/embed-subdomain/cloudflare.service', () => ({
    cloudflareService: () => ({
        deleteCustomHostname,
        createCustomHostname,
        hostnameExists: async () => false,
    }),
}))

let app: FastifyInstance

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

beforeEach(() => {
    deleteCustomHostname.mockReset().mockResolvedValue(undefined)
    createCustomHostname.mockReset()
})

describe('DELETE /v1/embed-subdomain', () => {
    it('removes the Cloudflare hostname and the saved domain', async () => {
        const ctx = await createTestContext(app, { plan: { embeddingEnabled: true } })
        const { cloudflareId } = await saveEmbedSubdomain(ctx)

        const response = await ctx.delete('/v1/embed-subdomain')

        expect(response.statusCode).toBe(StatusCodes.NO_CONTENT)
        expect(deleteCustomHostname).toHaveBeenCalledWith({ cloudflareId })
        expect(await findEmbedSubdomain(ctx)).toBeNull()
    })

    it('works when the plan no longer includes embedding', async () => {
        const ctx = await createTestContext(app, { plan: { embeddingEnabled: false } })
        await saveEmbedSubdomain(ctx)

        const response = await ctx.delete('/v1/embed-subdomain')

        expect(response.statusCode).toBe(StatusCodes.NO_CONTENT)
        expect(await findEmbedSubdomain(ctx)).toBeNull()
    })

    it('keeps the saved domain when Cloudflare fails', async () => {
        const ctx = await createTestContext(app, { plan: { embeddingEnabled: true } })
        await saveEmbedSubdomain(ctx)
        deleteCustomHostname.mockRejectedValue(new Error('Cloudflare is down'))

        const response = await ctx.delete('/v1/embed-subdomain')

        expect(response.statusCode).toBeGreaterThanOrEqual(StatusCodes.BAD_REQUEST)
        expect(await findEmbedSubdomain(ctx)).not.toBeNull()
    })

    it('does nothing when no domain is saved', async () => {
        const ctx = await createTestContext(app, { plan: { embeddingEnabled: true } })

        const response = await ctx.delete('/v1/embed-subdomain')

        expect(response.statusCode).toBe(StatusCodes.NO_CONTENT)
        expect(deleteCustomHostname).not.toHaveBeenCalled()
    })

    it('rejects a platform member who is not an admin', async () => {
        const ctx = await createTestContext(app, { plan: { embeddingEnabled: true } })
        await saveEmbedSubdomain(ctx)
        const member = await createMemberContext(app, ctx, { projectRole: DefaultProjectRole.ADMIN })

        const response = await member.delete('/v1/embed-subdomain')

        expect(response.statusCode).toBe(StatusCodes.FORBIDDEN)
        expect(await findEmbedSubdomain(ctx)).not.toBeNull()
    })

    it('lets the same hostname be added again after removal', async () => {
        const ctx = await createTestContext(app, { plan: { embeddingEnabled: true } })
        const { hostname } = await saveEmbedSubdomain(ctx)
        await ctx.delete('/v1/embed-subdomain')
        createCustomHostname.mockResolvedValue({
            cloudflareId: `cf-${apId()}`,
            hostname,
            verificationRecords: [],
            status: 'pending',
            sslStatus: 'pending_validation',
        })

        const response = await ctx.post('/v1/embed-subdomain', { hostname })

        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(response.json().hostname).toBe(hostname)
    })
})

async function saveEmbedSubdomain(ctx: TestContext): Promise<{ hostname: string, cloudflareId: string }> {
    const hostname = `test-${apId().slice(0, 8).toLowerCase()}.example.com`
    const cloudflareId = `cf-${apId()}`
    await databaseConnection().getRepository('embed_subdomain').save({
        id: apId(),
        created: new Date().toISOString(),
        updated: new Date().toISOString(),
        platformId: ctx.platform.id,
        hostname,
        status: EmbedSubdomainStatus.ACTIVE,
        cloudflareId,
        verificationRecords: [],
    })
    return { hostname, cloudflareId }
}

async function findEmbedSubdomain(ctx: TestContext): Promise<unknown> {
    return databaseConnection().getRepository('embed_subdomain').findOneBy({ platformId: ctx.platform.id })
}
