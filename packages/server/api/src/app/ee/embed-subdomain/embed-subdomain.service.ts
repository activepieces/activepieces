import { ActivepiecesError, apId, ErrorCode, isNil, tryCatch } from '@activepieces/core-utils'
import { EmbedSubdomain, EmbedSubdomainStatus } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../../core/db/repo-factory'
import { distributedLock } from '../../database/redis-connections'
import { domainHelper } from '../../helper/domain-helper'
import { networkUtils } from '../../helper/network-utils'
import { platformPlanService } from '../platform/platform-plan/platform-plan.service'
import { cloudflareService } from './cloudflare.service'
import { EmbedSubdomainEntity } from './embed-subdomain.entity'

const repo = repoFactory<EmbedSubdomain>(EmbedSubdomainEntity)
const LOCK_TIMEOUT_SECONDS = 60

export const embedSubdomainService = (log: FastifyBaseLogger) => ({
    async upsert({ platformId, hostname }: { platformId: string, hostname: string }): Promise<EmbedSubdomain> {
        return withPlatformLock({
            platformId,
            log,
            fn: async () => {
                const existing = await repo().findOneBy({ platformId })
                if (!isNil(existing) && existing.hostname === hostname) {
                    return existing
                }

                const collidingDb = await repo().findOneBy({ hostname })
                if (!isNil(collidingDb) && collidingDb.platformId !== platformId) {
                    throw new ActivepiecesError({
                        code: ErrorCode.VALIDATION,
                        params: {
                            message: 'This hostname is already in use',
                        },
                    })
                }

                const existsInCloudflare = await cloudflareService(log).hostnameExists({ hostname })
                if (existsInCloudflare) {
                    throw new ActivepiecesError({
                        code: ErrorCode.VALIDATION,
                        params: {
                            message: 'This hostname is already registered with Cloudflare',
                        },
                    })
                }

                const newCloudflare = await cloudflareService(log).createCustomHostname({ hostname })

                if (isNil(existing)) {
                    const subdomain: Omit<EmbedSubdomain, 'created' | 'updated'> = {
                        id: apId(),
                        platformId,
                        hostname,
                        status: mapCloudflareStatus({ status: newCloudflare.status, sslStatus: newCloudflare.sslStatus }),
                        cloudflareId: newCloudflare.cloudflareId,
                        verificationRecords: newCloudflare.verificationRecords,
                    }
                    return repo().save(subdomain)
                }

                const oldCloudflareId = existing.cloudflareId
                const updated = await repo().save({
                    ...existing,
                    hostname,
                    cloudflareId: newCloudflare.cloudflareId,
                    verificationRecords: newCloudflare.verificationRecords,
                    status: mapCloudflareStatus({ status: newCloudflare.status, sslStatus: newCloudflare.sslStatus }),
                })

                const deleteResult = await tryCatch(() => cloudflareService(log).deleteCustomHostname({ cloudflareId: oldCloudflareId }))
                if (deleteResult.error) {
                    log.warn({ platform: { id: platformId }, oldCloudflareId, error: deleteResult.error }, 'Failed to delete previous Cloudflare custom hostname; manual cleanup may be required')
                }

                return updated
            },
        })
    },

    async getByPlatformId({ platformId }: { platformId: string }): Promise<EmbedSubdomain | null> {
        return repo().findOneBy({ platformId })
    },

    async checkAndUpdateStatus({ platformId }: { platformId: string }): Promise<EmbedSubdomain | null> {
        const record = await repo().findOneBy({ platformId })
        if (isNil(record) || record.status === EmbedSubdomainStatus.ACTIVE) {
            return record
        }
        return withPlatformLock({
            platformId,
            log,
            fn: async () => {
                const current = await repo().findOneBy({ platformId })
                if (isNil(current) || current.status === EmbedSubdomainStatus.ACTIVE) {
                    return current
                }
                const statusResult = await tryCatch(() => cloudflareService(log).getCustomHostname({ cloudflareId: current.cloudflareId }))
                if (statusResult.error) {
                    log.warn({ platform: { id: platformId }, cloudflareId: current.cloudflareId, error: statusResult.error }, 'Failed to refresh hostname status from Cloudflare; returning cached record')
                    return current
                }
                const cloudflareStatus = statusResult.data
                const newStatus = mapCloudflareStatus({ status: cloudflareStatus.status, sslStatus: cloudflareStatus.sslStatus })

                const recordsChanged = JSON.stringify(current.verificationRecords) !== JSON.stringify(cloudflareStatus.verificationRecords)
                if (newStatus !== current.status || recordsChanged) {
                    log.info({ platform: { id: platformId }, oldStatus: current.status, newStatus, cloudflareStatus: cloudflareStatus.status, sslStatus: cloudflareStatus.sslStatus }, 'Embed hostname status refreshed')
                    return repo().save({
                        ...current,
                        status: newStatus,
                        verificationRecords: cloudflareStatus.verificationRecords,
                    })
                }

                return current
            },
        })
    },

    async getActiveSubdomainUrl({ platformId }: { platformId: string }): Promise<string | null> {
        const record = await repo().findOneBy({ platformId })
        if (isNil(record) || record.status !== EmbedSubdomainStatus.ACTIVE) {
            return null
        }
        const plan = await platformPlanService(log).getOrCreateForPlatform(platformId)
        if (!plan.embeddingEnabled) {
            return null
        }
        return `https://${record.hostname}`
    },

    async getPublicApiBaseUrl({ platformId }: { platformId: string }): Promise<string> {
        const subdomainUrl = await embedSubdomainService(log).getActiveSubdomainUrl({ platformId })
        if (isNil(subdomainUrl)) {
            return domainHelper.getPublicApiUrl({ path: '' })
        }
        return networkUtils.combineUrl(subdomainUrl, 'api')
    },

    async getByHostname({ hostname }: { hostname: string }): Promise<EmbedSubdomain | null> {
        return repo().findOneBy({ hostname })
    },

    async remove({ platformId }: { platformId: string }): Promise<void> {
        await withPlatformLock({
            platformId,
            log,
            fn: async () => {
                const record = await repo().findOneBy({ platformId })
                if (isNil(record)) {
                    return
                }
                await cloudflareService(log).deleteCustomHostname({ cloudflareId: record.cloudflareId })
                await repo().delete({ id: record.id })
                log.info({ platform: { id: platformId }, hostname: record.hostname }, 'Embed subdomain removed')
            },
        })
    },
})

// upsert, remove and the status refresh each read the row, call Cloudflare, then write the row.
// Two of them running at once for one platform can orphan a Cloudflare hostname or bring a
// removed row back, so they share a per-platform lock.
async function withPlatformLock<T>({ platformId, log, fn }: { platformId: string, log: FastifyBaseLogger, fn: () => Promise<T> }): Promise<T> {
    return distributedLock(log).runExclusive({
        key: `embed_subdomain_${platformId}`,
        timeoutInSeconds: LOCK_TIMEOUT_SECONDS,
        fn,
    })
}

function mapCloudflareStatus({ status, sslStatus }: { status: string | undefined, sslStatus: string | undefined }): EmbedSubdomainStatus {
    if (status === 'active' && sslStatus === 'active') {
        return EmbedSubdomainStatus.ACTIVE
    }
    if (!isNil(status) && FAILED_STATUSES.has(status)) {
        return EmbedSubdomainStatus.FAILED
    }
    return EmbedSubdomainStatus.PENDING_VERIFICATION
}

const FAILED_STATUSES = new Set([
    'blocked',
    'pending_blocked',
    'test_blocked',
    'test_failed',
    'pending_deletion',
])
