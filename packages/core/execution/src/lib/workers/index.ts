import { z } from 'zod'
import { BaseModelSchema } from '@activepieces/core-utils'
import { EngineResponseStatus } from '../engine/engine-operation'
import { JobData } from './job-data'

export enum WorkerMachineStatus {
    ONLINE = 'ONLINE',
    OFFLINE = 'OFFLINE',
}

export enum WorkerMachineType {
    SHARED = 'SHARED',
    DEDICATED = 'DEDICATED',
}

export enum WorkerGroupScope {
    PLATFORM = 'platform',
    PROJECT = 'project',
    FLOW = 'flow',
}

export enum NetworkMode {
    UNRESTRICTED = 'UNRESTRICTED',
    STRICT = 'STRICT',
}


export const SandboxPieceUsage = z.object({
    pieceName: z.string(),
    pieceVersion: z.string(),
    memoryUsageBytes: z.number(),
})

export type SandboxPieceUsage = z.infer<typeof SandboxPieceUsage>

export const SandboxHeapUsage = z.object({
    usedBytes: z.number(),
    limitBytes: z.number(),
    externalBytes: z.number(),
})

export type SandboxHeapUsage = z.infer<typeof SandboxHeapUsage>

export const SandboxMemoryUsage = z.object({
    pieces: z.array(SandboxPieceUsage),
    heap: SandboxHeapUsage,
})

export type SandboxMemoryUsage = z.infer<typeof SandboxMemoryUsage>

export const SandboxInformation = z.object({
    sandboxId: z.string(),
    boxId: z.number(),
    busy: z.boolean(),
    memoryUsageBytes: z.number(),
    sandboxPiecesUsage: z.array(SandboxPieceUsage).default([]),
    heapUsage: SandboxHeapUsage.optional(),
})

export type SandboxInformation = z.infer<typeof SandboxInformation>
export const WorkerProps = z.object({
    EXECUTION_MODE: z.string().optional(),
    WORKER_CONCURRENCY: z.string().optional(),
    SANDBOX_MEMORY_LIMIT: z.string().optional(),
    REUSE_SANDBOX: z.string().optional(),
    version: z.string().optional(),
})

export type WorkerProps = z.infer<typeof WorkerProps>

export const MachineInformation = z.object({
    cpuUsagePercentage: z.number(),
    diskInfo: z.object({
        total: z.number(),
        free: z.number(),
        used: z.number(),
        percentage: z.number(),
    }),
    workerId: z.string(),
    workerProps: WorkerProps,
    apEnvNames: z.array(z.string()).optional(),
    ramUsagePercentage: z.number(),
    totalAvailableRamInBytes: z.number(),
    totalCpuCores: z.number(),
    ip: z.string(),
    serverPingMs: z.number().optional(),
    sandboxes: z.array(SandboxInformation).default([]),
})

export type MachineInformation = z.infer<typeof MachineInformation>

export const WorkerMachine = z.object({
    ...BaseModelSchema,
    information: MachineInformation,
})

export type WorkerMachine = z.infer<typeof WorkerMachine>

export const WorkerMachineWithStatus = WorkerMachine.extend({
    status: z.nativeEnum(WorkerMachineStatus),
    type: z.nativeEnum(WorkerMachineType),
    workerGroupId: z.string().optional(),
    workerGroupScope: z.nativeEnum(WorkerGroupScope).optional(),
})

export type WorkerMachineWithStatus = z.infer<typeof WorkerMachineWithStatus>

export const ConsumeJobRequest = z.object({
    jobId: z.string(),
    jobData: JobData,
    attempsStarted: z.number(),
    lastAttempt: z.boolean().optional(),
    engineToken: z.string(),
    token: z.string(),
    queueName: z.string(),
})

export type ConsumeJobRequest = z.infer<typeof ConsumeJobRequest>

export const ConsumeJobResponse = z.object({
    status: z.nativeEnum(EngineResponseStatus),
    errorMessage: z.string().optional(),
    logs: z.string().optional(),
    response: z.unknown().optional(),
})


export type ConsumeJobResponse = z.infer<typeof ConsumeJobResponse>

export const WorkerMachineHealthcheckRequest = MachineInformation

export type WorkerMachineHealthcheckRequest = z.infer<typeof WorkerMachineHealthcheckRequest>

export const WorkerSettingsResponse = z.object({
    PUBLIC_URL: z.string(),
    TRIGGER_TIMEOUT_SECONDS: z.number(),
    TRIGGER_HOOKS_TIMEOUT_SECONDS: z.number(),
    PAUSED_FLOW_TIMEOUT_DAYS: z.number(),
    EXECUTION_MODE: z.string(),
    FLOW_TIMEOUT_SECONDS: z.number(),
    LOG_LEVEL: z.string(),
    LOG_PRETTY: z.string(),
    ENVIRONMENT: z.string(),
    APP_WEBHOOK_SECRETS: z.string(),
    MAX_FLOW_RUN_LOG_SIZE_MB: z.number(),
    FLOW_RUN_LOG_INPUT_TRUNCATE_THRESHOLD_KB: z.number().optional(),
    FLOW_RUN_LOG_SLICE_THRESHOLD_KB: z.number().optional(),
    MAX_FILE_SIZE_MB: z.number(),
    SANDBOX_MEMORY_LIMIT: z.string(),
    SANDBOX_PROPAGATED_ENV_VARS: z.array(z.string()),
    DEV_PIECES: z.array(z.string()),
    SENTRY_DSN: z.string().optional(),
    LOKI_PASSWORD: z.string().optional(),
    LOKI_URL: z.string().optional(),
    LOKI_USERNAME: z.string().optional(),
    BETTERSTACK_HOST: z.string().optional(),
    BETTERSTACK_TOKEN: z.string().optional(),
    HYPERDX_TOKEN: z.string().optional(),
    FILE_STORAGE_LOCATION: z.string(),
    S3_USE_SIGNED_URLS: z.string(),
    EVENT_DESTINATION_TIMEOUT_SECONDS: z.number(),
    WORKER_GROUP_ID: z.string().optional(),
    EDITION: z.string(),
    NETWORK_MODE: z.enum(NetworkMode),
    SSRF_ALLOW_LIST: z.array(z.string()),
    ENFORCE_CONNECTION_PIECE_BINDING: z.boolean(),
    PAGE_ONCALL_WEBHOOK: z.string().optional(),
    POSTHOG_PROJECT_TOKEN: z.string().nullable().optional(),
    APP_VERSION: z.string().optional(),
    PROJECT_WORKER: z.boolean().optional(),
})

export type WorkerSettingsResponse = z.infer<typeof WorkerSettingsResponse>
