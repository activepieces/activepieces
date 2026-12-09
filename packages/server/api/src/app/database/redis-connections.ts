import { redisConnections, redisHelper } from './redis'
import { distributedLockFactory } from './redis/distributed-lock-factory'
import { distributedStoreFactory } from './redis/distributed-store-factory'

export { redisConnections, redisHelper }
export const distributedLock = distributedLockFactory(redisConnections.createWithErrorLog)
export const distributedStore = distributedStoreFactory(redisConnections.useExisting)
