import { Queue } from 'bullmq'
import Redis from 'ioredis'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { redisHelper } from '../../../../../src/app/database/redis'
import { system } from '../../../../../src/app/helper/system/system'

describe('Redis-backed client errors', () => {
    afterEach(() => vi.restoreAllMocks())

    it('go through the logger, not console.error, once a listener is attached', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        const logError = vi.spyOn(system.globalLogger(), 'error').mockImplementation(() => undefined)
        const queue = createQueue()
        redisHelper.logErrors({ emitter: queue, source: 'test-queue' })

        queue.emit('error', new Error('read ECONNRESET'))

        expect(consoleError).not.toHaveBeenCalled()
        expect(logError).toHaveBeenCalledWith(
            { error: expect.objectContaining({ message: 'read ECONNRESET' }) },
            '[redis#test-queue] connection error',
        )
        await queue.close().catch(() => undefined)
    })

    it('control: without a listener BullMQ prints the error with console.error', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        const queue = createQueue()

        queue.emit('error', new Error('read ECONNRESET'))

        expect(consoleError).toHaveBeenCalled()
        await queue.close().catch(() => undefined)
    })
})

function createQueue(): Queue {
    return new Queue('redis-error-logging-test', {
        connection: new Redis({ lazyConnect: true, port: 1, maxRetriesPerRequest: null, retryStrategy: () => null }),
    })
}
