import { FastifyBaseLogger } from 'fastify'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cloudflareService } from '../../../../../src/app/ee/embed-subdomain/cloudflare.service'

const { deleteHostname, NotFoundError } = vi.hoisted(() => ({
    deleteHostname: vi.fn(),
    NotFoundError: class NotFoundError extends Error {},
}))

vi.mock('cloudflare', () => ({
    default: class Cloudflare {
        static NotFoundError = NotFoundError
        customHostnames = { delete: deleteHostname }
    },
}))

vi.mock('../../../../../src/app/helper/system/system', () => ({
    system: {
        get: () => undefined,
        getOrThrow: () => 'test-value',
    },
}))

const log = { info: vi.fn(), warn: vi.fn() } as unknown as FastifyBaseLogger

describe('cloudflareService.deleteCustomHostname', () => {
    beforeEach(() => {
        deleteHostname.mockReset()
    })

    it('succeeds when Cloudflare deletes the hostname', async () => {
        deleteHostname.mockResolvedValue({})

        await expect(cloudflareService(log).deleteCustomHostname({ cloudflareId: 'cf-1' })).resolves.toBeUndefined()
    })

    it('succeeds when the hostname is already gone from Cloudflare', async () => {
        deleteHostname.mockRejectedValue(new NotFoundError('not found'))

        await expect(cloudflareService(log).deleteCustomHostname({ cloudflareId: 'cf-1' })).resolves.toBeUndefined()
    })

    it('throws on any other Cloudflare error', async () => {
        deleteHostname.mockRejectedValue(new Error('rate limited'))

        await expect(cloudflareService(log).deleteCustomHostname({ cloudflareId: 'cf-1' })).rejects.toThrow()
    })
})
