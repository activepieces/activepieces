import { apId, tryCatch } from '@activepieces/core-utils'
import { FastifyInstance } from 'fastify'
import { redisConnections } from '../../../../src/app/database/redis-connections'
import { barrierQueue } from '../../../../src/app/waitpoints/barrier-queue'
import * as barrierQueueModule from '../../../../src/app/waitpoints/barrier-queue'
import * as barrierServiceModule from '../../../../src/app/waitpoints/barrier-service'
import { setupTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance

beforeAll(async () => {
    app = await setupTestEnvironment()
})

describe('app shutdown', () => {
    it('keeps the shared Redis client open until the barrier job in flight finishes', async () => {
        const sharedRedis = await redisConnections.useExisting()
        const jobStarted = deferred<undefined>()
        const workerClosing = deferred<undefined>()
        const jobRedisError = deferred<Error | null>()

        const realBarrierService = barrierServiceModule.barrierService
        vi.spyOn(barrierServiceModule, 'barrierService').mockImplementation((log) => ({
            ...realBarrierService(log),
            releaseIfReady: async (): Promise<void> => {
                jobStarted.resolve(undefined)
                await workerClosing.promise
                const { error } = await tryCatch(() => sharedRedis.exists('app-shutdown-probe'))
                jobRedisError.resolve(error)
            },
        }))
        const realBarrierQueue = barrierQueueModule.barrierQueue
        vi.spyOn(barrierQueueModule, 'barrierQueue').mockImplementation((log) => ({
            ...realBarrierQueue(log),
            close: async (): Promise<void> => {
                workerClosing.resolve(undefined)
                await realBarrierQueue(log).close()
            },
        }))

        await barrierQueue(app.log).enqueueEvaluation({ barrierId: apId(), projectId: apId() })
        await jobStarted.promise
        await app.close()

        expect(await jobRedisError.promise).toBeNull()
    })
})

function deferred<T>(): Deferred<T> {
    let resolve: (value: T) => void = () => undefined
    const promise = new Promise<T>((settle) => {
        resolve = settle
    })
    return { promise, resolve }
}

type Deferred<T> = {
    promise: Promise<T>
    resolve: (value: T) => void
}
