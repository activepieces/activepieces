import { FastifyBaseLogger } from 'fastify'
import { distributedLock } from '../../database/redis-connections'

async function run<T>({ log, platformId, fn }: { log: FastifyBaseLogger, platformId: string, fn: () => Promise<T> }): Promise<T> {
    return distributedLock(log).runExclusive({ key: `upgrade_store_${platformId}`, timeoutInSeconds: LOCK_TIMEOUT_SECONDS, fn })
}

const LOCK_TIMEOUT_SECONDS = 240

export const upgradeStoreLock = { run }
