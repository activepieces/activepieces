import { spreadIfDefined } from '@activepieces/core-utils'
import { type ApLogger } from '@activepieces/server-utils'
import { ExecutionMode, maxSocketHttpBufferSizeBytes, NetworkMode } from '@activepieces/shared'
import { nanoid } from 'nanoid'
import { cacheUtils } from './cache/cache-paths'
import { simpleProcess } from './sandbox/fork'
import { isolateProcess } from './sandbox/isolate'
import { createSandbox } from './sandbox/sandbox'
import { Sandbox, SandboxMount } from './sandbox/types'
import { SandboxSettings } from './types'

export function createSandboxForJob(params: {
    log: ApLogger
    boxId: number
    reusable: boolean
    basePath: string
    getSettings: () => SandboxSettings
}): Sandbox {
    const { log, boxId, reusable, basePath, getSettings } = params
    const settings = getSettings()
    const sandboxId = nanoid()
    const paths = cacheUtils(basePath)

    const memoryLimitMb = parseMemoryLimit(settings.SANDBOX_MEMORY_LIMIT)
    const processMaker = getProcessMaker(settings.EXECUTION_MODE, log, boxId, paths)

    const baseMounts: SandboxMount[] = [
        { hostPath: paths.getGlobalCacheCommonPath(), sandboxPath: '/root/common' },
    ]

    return createSandbox(
        log,
        sandboxId,
        {
            env: buildSandboxEnv({ settings }),
            memoryLimitMb,
            cpuMsPerSec: 1000,
            timeLimitSeconds: settings.FLOW_TIMEOUT_SECONDS,
            reusable,
            maxHttpBufferSizeBytes: maxSocketHttpBufferSizeBytes(settings.MAX_FILE_SIZE_MB),
            basePath,
            baseMounts,
        },
        processMaker,
    )
}

function getProcessMaker(executionMode: string, log: ApLogger, boxId: number, paths: ReturnType<typeof cacheUtils>) {
    switch (executionMode) {
        case ExecutionMode.SANDBOX_PROCESS:
        case ExecutionMode.SANDBOX_CODE_AND_PROCESS:
            return isolateProcess(log, paths.getEnginePath(), paths.getGlobalCodeCachePath(), boxId)
        case ExecutionMode.UNSANDBOXED:
        case ExecutionMode.SANDBOX_CODE_ONLY:
        default:
            return simpleProcess(paths.getEnginePath(), paths.getGlobalCodeCachePath())
    }
}

function parseMemoryLimit(memoryLimitKb: string): number {
    const parsed = parseInt(memoryLimitKb, 10)
    const kb = isNaN(parsed) ? 1048576 : parsed
    return Math.floor(kb / 1024)
}

function buildSandboxEnv({ settings }: {
    settings: SandboxSettings
}): Record<string, string> {
    // STRICT enables the engine's in-process ssrfGuard (best-effort dns + socket
    // guards only — there is no longer an egress proxy or kernel firewall). The hard
    // egress boundary now lives in infrastructure (e.g. the Cloud VPC firewall).
    const networkMode = settings.NETWORK_MODE
    return {
        ...baseEnv({ settings, networkMode }),
        ...ssrfEnv(settings),
        ...propagatedEnv(settings),
    }
}

function baseEnv({ settings, networkMode }: { settings: SandboxSettings, networkMode: NetworkMode }): Record<string, string> {
    return {
        HOME: '/tmp/',
        ...spreadIfDefined('AP_DENO_PATH', process.env['AP_DENO_PATH']),
        AP_EXECUTION_MODE: settings.EXECUTION_MODE,
        AP_MAX_FLOW_RUN_LOG_SIZE_MB: String(settings.MAX_FLOW_RUN_LOG_SIZE_MB),
        ...spreadIfDefined('AP_FLOW_RUN_LOG_INPUT_TRUNCATE_THRESHOLD_KB', settings.FLOW_RUN_LOG_INPUT_TRUNCATE_THRESHOLD_KB?.toString()),
        ...spreadIfDefined('AP_FLOW_RUN_LOG_SLICE_THRESHOLD_KB', settings.FLOW_RUN_LOG_SLICE_THRESHOLD_KB?.toString()),
        AP_MAX_FILE_SIZE_MB: String(settings.MAX_FILE_SIZE_MB),
        AP_FILE_STORAGE_LOCATION: settings.FILE_STORAGE_LOCATION,
        AP_S3_USE_SIGNED_URLS: settings.S3_USE_SIGNED_URLS,
        NODE_PATH: '/usr/src/node_modules',
        AP_NETWORK_MODE: networkMode,
        ...(settings.ENFORCE_CONNECTION_PIECE_BINDING ? { AP_ENFORCE_CONNECTION_PIECE_BINDING: 'true' } : {}),
    }
}

function ssrfEnv(settings: SandboxSettings): Record<string, string> {
    const env: Record<string, string> = {}
    if (settings.DEV_PIECES.length > 0) {
        env['AP_DEV_PIECES'] = settings.DEV_PIECES.join(',')
    }
    if (settings.SSRF_ALLOW_LIST.length > 0) {
        env['AP_SSRF_ALLOW_LIST'] = settings.SSRF_ALLOW_LIST.join(',')
    }
    const containerType = (process.env['AP_CONTAINER_TYPE'] ?? 'WORKER_AND_APP').trim().toUpperCase()
    const frontendUrl = process.env['AP_FRONTEND_URL']?.trim()
    if (containerType === 'WORKER' && frontendUrl) {
        env['AP_INTERNAL_API_URL'] = `${frontendUrl.replace(/\/+$/, '')}/api/`
    }
    return env
}

function propagatedEnv(settings: SandboxSettings): Record<string, string> {
    const env: Record<string, string> = {}
    if (settings.SANDBOX_PROPAGATED_ENV_VARS.length > 0) {
        env['AP_SANDBOX_PROPAGATED_ENV_VARS'] = settings.SANDBOX_PROPAGATED_ENV_VARS.join(',')
    }
    for (const key of settings.SANDBOX_PROPAGATED_ENV_VARS) {
        if (process.env[key]) {
            env[key] = process.env[key]!
        }
    }
    return env
}
