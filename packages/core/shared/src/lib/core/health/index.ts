import { z } from 'zod'
import { ReleaseFeedStatus } from '../release-feed'

export * from './health-metrics-request'

export const ReleaseHealth = z.object({
    current: z.string(),
    workers: z.object({
        total: z.number(),
        versionMismatched: z.number(),
        mismatchedVersions: z.array(z.string()),
    }),
})

export const FailedBackgroundMigration = z.object({
    name: z.string(),
    failedAt: z.string(),
    lastError: z.string(),
})

export const BackgroundMigrationsHealth = z.object({
    pendingCount: z.number(),
    completedCount: z.number(),
    error: z.string().nullable(),
    failedMigration: FailedBackgroundMigration.nullable(),
})

export const GetSystemHealthChecksResponse = z.object({
    latestVersion: z.string().nullable(),
    hotfixOnYourLine: z.string().nullable(),
    releaseFeedStatus: z.enum(ReleaseFeedStatus),
    runningTag: z.string(),
    appCpu: z.boolean(),
    appRam: z.boolean(),
    disk: z.boolean(),
    workerCpu: z.boolean().nullable(),
    workerRam: z.boolean().nullable(),
    database: z.boolean(),
    release: ReleaseHealth,
    backgroundMigrations: BackgroundMigrationsHealth,
})

// Server-measured infra round-trip, so a cross-region benchmark client gets the authoritative
// in-region latency that its own client-side timing cannot observe.
export const InfraCheck = z.object({
    ok: z.boolean(),
    latencyMs: z.number().nullable(),
    detail: z.string().optional(),
})

export const DeploymentConfig = z.object({
    executionMode: z.string().nullable(),
    fileStorageLocation: z.string().nullable(),
    sandboxMemoryLimitKb: z.number().nullable(),
    s3SignedUrls: z.boolean().nullable(),
    s3Endpoint: z.string().nullable(),
    s3Region: z.string().nullable(),
    projectRateLimiterEnabled: z.boolean().nullable(),
    defaultConcurrentJobsLimit: z.number().nullable(),
})

export const DiagnosticsWorker = z.object({
    workerId: z.string(),
    cpuCores: z.number(),
    cpuUsagePercentage: z.number(),
    ramUsagePercentage: z.number(),
    serverPingMs: z.number().nullable(),
    status: z.string(),
})

// One live app replica, self-registered into the appMachines cache on its metrics tick. Unlike a
// worker (which registers over its healthcheck socket), an app has no inbound connection, so it
// writes its own row; `updated` drives offline detection since an app dies without a disconnect.
export const AppInstance = z.object({
    hostname: z.string(),
    version: z.string(),
    cpuCores: z.number(),
    cpuUsagePercentage: z.number(),
    ramTotalBytes: z.number(),
    ramUsagePercentage: z.number(),
    diskPercentage: z.number(),
    diskTotalBytes: z.number().optional(),
    eventLoopDelayMs: z.number(),
    cpuStealPercentage: z.number().optional(),
    cpuThrottledPercentage: z.number().optional(),
    updated: z.string(),
})

export const InfraVersions = z.object({
    postgres: z.string().nullable(),
    redis: z.string().nullable(),
    pgvector: z.string().nullable(),
})

export const GetDiagnosticsResponse = z.object({
    database: InfraCheck,
    redis: InfraCheck,
    storage: InfraCheck,
    config: DeploymentConfig,
    versions: InfraVersions,
    apps: z.object({
        count: z.number(),
        instances: z.array(AppInstance),
    }),
    workers: z.object({
        count: z.number(),
        machines: z.array(DiagnosticsWorker),
    }),
})

export type ReleaseHealth = z.infer<typeof ReleaseHealth>
export type FailedBackgroundMigration = z.infer<typeof FailedBackgroundMigration>
export type BackgroundMigrationsHealth = z.infer<typeof BackgroundMigrationsHealth>
export type GetSystemHealthChecksResponse = z.infer<typeof GetSystemHealthChecksResponse>
export type InfraCheck = z.infer<typeof InfraCheck>
export type DeploymentConfig = z.infer<typeof DeploymentConfig>
export type DiagnosticsWorker = z.infer<typeof DiagnosticsWorker>
export type AppInstance = z.infer<typeof AppInstance>
export type InfraVersions = z.infer<typeof InfraVersions>
export type GetDiagnosticsResponse = z.infer<typeof GetDiagnosticsResponse>
