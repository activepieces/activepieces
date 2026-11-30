import { isNil } from '@activepieces/core-utils'
import { ExecutionMode } from '@activepieces/shared'

function env(prop: string) {
    const value = process.env[prop]
    if (prop === WorkerSystemProp.EXECUTION_MODE && !isNil(value) && !EXECUTION_MODES.includes(value)) {
        return undefined
    }
    return value
}

function getApiUrl(): string {
    const containerType = system.get(WorkerSystemProp.CONTAINER_TYPE) ?? 'WORKER_AND_APP'
    if (containerType === 'WORKER_AND_APP') {
        const port = process.env[WorkerSystemProp.PORT] ?? system.get(WorkerSystemProp.PORT)
        return `http://127.0.0.1:${port}/api/`
    }
    const frontendUrl = system.getOrThrow(WorkerSystemProp.FRONTEND_URL).replace(/\/+$/, '')
    return frontendUrl + '/api/'
}

function getSocketUrl(): { url: string, path: string } {
    const containerType = system.get(WorkerSystemProp.CONTAINER_TYPE) ?? 'WORKER_AND_APP'
    if (containerType === 'WORKER_AND_APP') {
        const port = process.env[WorkerSystemProp.PORT] ?? system.get(WorkerSystemProp.PORT)
        return { url: `http://127.0.0.1:${port}`, path: '/api/socket.io' }
    }
    const frontendUrl = system.getOrThrow(WorkerSystemProp.FRONTEND_URL).replace(/\/+$/, '')
    return { url: frontendUrl, path: '/api/socket.io' }
}

export enum WorkerSystemProp {
    FRONTEND_URL = 'AP_FRONTEND_URL',
    CONTAINER_TYPE = 'AP_CONTAINER_TYPE',
    ENVIRONMENT = 'AP_ENVIRONMENT',
    WORKER_TOKEN = 'AP_WORKER_TOKEN',
    PORT = 'AP_PORT',
    LOG_FILE = 'AP_LOG_FILE',
    LOG_LEVEL = 'AP_LOG_LEVEL',
    LOG_PRETTY = 'AP_LOG_PRETTY',
    LOG_SAMPLE_RATE_INFO = 'AP_LOG_SAMPLE_RATE_INFO',
    LOG_KEEP_SLOW_MS = 'AP_LOG_KEEP_SLOW_MS',
    OTEL_ENABLED = 'AP_OTEL_ENABLED',
    HYPERDX_TOKEN = 'AP_HYPERDX_TOKEN',
    AXIOM_TOKEN = 'AP_AXIOM_TOKEN',
    AXIOM_DATASET = 'AP_AXIOM_DATASET',
    LOKI_URL = 'AP_LOKI_URL',
    LOKI_USERNAME = 'AP_LOKI_USERNAME',
    LOKI_PASSWORD = 'AP_LOKI_PASSWORD',
    BETTERSTACK_TOKEN = 'AP_BETTERSTACK_TOKEN',
    BETTERSTACK_HOST = 'AP_BETTERSTACK_HOST',
    WORKER_GROUP_ID = 'AP_WORKER_GROUP_ID',
    WORKER_GROUP_SCOPE = 'AP_WORKER_GROUP_SCOPE',
    IS_CANARY_WORKER = 'AP_IS_CANARY_WORKER',
    PROJECT_WORKER = 'AP_PROJECT_WORKER',
    WORKER_CONCURRENCY = 'AP_WORKER_CONCURRENCY',
    EXECUTION_MODE = 'AP_EXECUTION_MODE',
    SANDBOX_MEMORY_LIMIT = 'AP_SANDBOX_MEMORY_LIMIT',
    REUSE_SANDBOX = 'AP_REUSE_SANDBOX',
    RECYCLE_SANDBOX_AT = 'AP_RECYCLE_SANDBOX_AT',
    CACHE_BASE_PATH = 'AP_CACHE_BASE_PATH',
    PREWARM_CACHE_ON_STARTUP = 'AP_PREWARM_CACHE_ON_STARTUP',
}

const defaultValues: Partial<Record<WorkerSystemProp, string>> = {
    [WorkerSystemProp.PORT]: '3000',
    [WorkerSystemProp.LOG_LEVEL]: 'info',
    [WorkerSystemProp.LOG_PRETTY]: 'false',
    [WorkerSystemProp.LOG_FILE]: 'false',
    [WorkerSystemProp.OTEL_ENABLED]: 'false',
    // Transitional default (ADR 0004): N boxes per worker preserves main's historical behavior.
    // The destination is concurrency 1 + horizontal replicas (ADR 0003).
    [WorkerSystemProp.WORKER_CONCURRENCY]: '5',
    [WorkerSystemProp.CACHE_BASE_PATH]: 'cache',
    // Off by default: prewarm resolves and compiles every enabled flow on the platform, so its
    // startup memory/CPU cost grows with flow count and can OOM small workers on large instances.
    [WorkerSystemProp.PREWARM_CACHE_ON_STARTUP]: 'false',
}

export const system = {
    get(prop: WorkerSystemProp): string | undefined {
        return env(prop) ?? defaultValues[prop]
    },
    getOrThrow(prop: WorkerSystemProp): string {
        const value = env(prop)
        if (!value) {
            throw new Error(`Environment variable ${prop} is not set`)
        }
        return value
    },
    getBoolean(prop: WorkerSystemProp): boolean | undefined {
        const value = env(prop) ?? defaultValues[prop]
        return value ? value === 'true' : undefined
    },
    getList(prop: WorkerSystemProp): string[] {
        const value = env(prop) ?? defaultValues[prop]
        return value ? value.split(',').map(s => s.trim()).filter(Boolean) : []
    },
}

export { getApiUrl, getSocketUrl }

const EXECUTION_MODES: string[] = Object.values(ExecutionMode)
