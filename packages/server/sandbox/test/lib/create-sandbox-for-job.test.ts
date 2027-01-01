import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ApEnvironment, ExecutionMode, NetworkMode } from '@activepieces/shared'

const { createSandboxMock, isolateProcessMock, simpleProcessMock, getGlobalCacheCommonPathMock, getGlobalCodeCachePathMock, getEnginePathMock } = vi.hoisted(() => ({
    createSandboxMock: vi.fn(),
    isolateProcessMock: vi.fn(() => ({ create: vi.fn() })),
    simpleProcessMock: vi.fn(() => ({ create: vi.fn() })),
    getGlobalCacheCommonPathMock: vi.fn(() => '/tmp/cache/common'),
    getGlobalCodeCachePathMock: vi.fn(() => '/tmp/cache/codes'),
    getEnginePathMock: vi.fn(() => '/tmp/cache/common/main.js'),
}))

vi.mock('../../src/lib/sandbox/sandbox', () => ({
    createSandbox: createSandboxMock,
}))

vi.mock('../../src/lib/sandbox/isolate', () => ({
    isolateProcess: isolateProcessMock,
}))

vi.mock('../../src/lib/sandbox/fork', () => ({
    simpleProcess: simpleProcessMock,
}))

vi.mock('../../src/lib/cache/cache-paths', () => ({
    cacheUtils: () => ({
        getGlobalCacheCommonPath: getGlobalCacheCommonPathMock,
        getGlobalCodeCachePath: getGlobalCodeCachePathMock,
        getEnginePath: getEnginePathMock,
    }),
}))

import { createSandboxForJob } from '../../src/lib/create-sandbox-for-job'

type Settings = {
    PUBLIC_URL: string
    TRIGGER_TIMEOUT_SECONDS: number
    TRIGGER_HOOKS_TIMEOUT_SECONDS: number
    PAUSED_FLOW_TIMEOUT_DAYS: number
    EXECUTION_MODE: string
    FLOW_TIMEOUT_SECONDS: number
    LOG_LEVEL: string
    LOG_PRETTY: string
    ENVIRONMENT: string
    APP_WEBHOOK_SECRETS: string
    MAX_FLOW_RUN_LOG_SIZE_MB: number
    FLOW_RUN_LOG_INPUT_TRUNCATE_THRESHOLD_KB?: number
    FLOW_RUN_LOG_SLICE_THRESHOLD_KB?: number
    MAX_FILE_SIZE_MB: number
    SANDBOX_MEMORY_LIMIT: string
    SANDBOX_PROPAGATED_ENV_VARS: string[]
    DEV_PIECES: string[]
    OTEL_ENABLED: boolean
    FILE_STORAGE_LOCATION: string
    S3_USE_SIGNED_URLS: string
    EVENT_DESTINATION_TIMEOUT_SECONDS: number
    EDITION: string
    NETWORK_MODE: NetworkMode
    SSRF_ALLOW_LIST: string[]
    ENFORCE_CONNECTION_PIECE_BINDING: boolean
    REUSE_SANDBOX: string | undefined
}

function buildSettings(overrides: Partial<Settings> = {}): Settings {
    const base: Settings = {
        PUBLIC_URL: 'http://localhost:3000',
        TRIGGER_TIMEOUT_SECONDS: 60,
        TRIGGER_HOOKS_TIMEOUT_SECONDS: 60,
        PAUSED_FLOW_TIMEOUT_DAYS: 30,
        EXECUTION_MODE: ExecutionMode.SANDBOX_PROCESS,
        FLOW_TIMEOUT_SECONDS: 600,
        LOG_LEVEL: 'info',
        LOG_PRETTY: 'false',
        ENVIRONMENT: ApEnvironment.PRODUCTION,
        APP_WEBHOOK_SECRETS: '{}',
        MAX_FLOW_RUN_LOG_SIZE_MB: 10,
        MAX_FILE_SIZE_MB: 10,
        SANDBOX_MEMORY_LIMIT: '1048576',
        SANDBOX_PROPAGATED_ENV_VARS: [],
        DEV_PIECES: [],
        OTEL_ENABLED: false,
        FILE_STORAGE_LOCATION: '/tmp',
        S3_USE_SIGNED_URLS: 'false',
        EVENT_DESTINATION_TIMEOUT_SECONDS: 30,
        EDITION: 'community',
        NETWORK_MODE: NetworkMode.UNRESTRICTED,
        SSRF_ALLOW_LIST: [],
        ENFORCE_CONNECTION_PIECE_BINDING: false,
        REUSE_SANDBOX: undefined,
    }
    return { ...base, ...overrides }
}

const log = { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn() } as never

describe('createSandboxForJob', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        createSandboxMock.mockReturnValue({ id: 'sb', start: vi.fn(), execute: vi.fn(), shutdown: vi.fn(), isReady: vi.fn() })
    })

    describe('baseMounts', () => {
        it('contains exactly /root/common → getGlobalCacheCommonPath()', () => {
            const settings = buildSettings()
            createSandboxForJob({ log, boxId: 1, reusable: false, basePath: '/tmp', getSettings: () => settings })

            const options = createSandboxMock.mock.calls[0][2]
            expect(options.baseMounts).toEqual([
                { hostPath: '/tmp/cache/common', sandboxPath: '/root/common' },
            ])
        })

        it('never leaks host / or /etc into baseMounts', () => {
            const settings = buildSettings()
            createSandboxForJob({ log, boxId: 1, reusable: false, basePath: '/tmp', getSettings: () => settings })

            const options = createSandboxMock.mock.calls[0][2]
            for (const mount of options.baseMounts) {
                expect(mount.hostPath).not.toBe('/')
                expect(mount.hostPath).not.toBe('/etc')
                expect(mount.sandboxPath.startsWith('/root/') || mount.sandboxPath === '/root').toBe(true)
            }
        })
    })

    describe('processMaker selection', () => {
        it.each([
            [ExecutionMode.SANDBOX_PROCESS, 'isolate'],
            [ExecutionMode.SANDBOX_CODE_AND_PROCESS, 'isolate'],
        ])('uses isolateProcess for %s', (executionMode) => {
            const settings = buildSettings({ EXECUTION_MODE: executionMode })
            createSandboxForJob({ log, boxId: 7, reusable: false, basePath: '/tmp', getSettings: () => settings })

            expect(isolateProcessMock).toHaveBeenCalledTimes(1)
            expect(simpleProcessMock).not.toHaveBeenCalled()
            expect(isolateProcessMock).toHaveBeenCalledWith(log, '/tmp/cache/common/main.js', '/tmp/cache/codes', 7)
        })

        it.each([
            [ExecutionMode.UNSANDBOXED, 'simple'],
            [ExecutionMode.SANDBOX_CODE_ONLY, 'simple'],
        ])('uses simpleProcess for %s', (executionMode) => {
            const settings = buildSettings({ EXECUTION_MODE: executionMode })
            createSandboxForJob({ log, boxId: 3, reusable: false, basePath: '/tmp', getSettings: () => settings })

            expect(simpleProcessMock).toHaveBeenCalledTimes(1)
            expect(isolateProcessMock).not.toHaveBeenCalled()
            expect(simpleProcessMock).toHaveBeenCalledWith('/tmp/cache/common/main.js', '/tmp/cache/codes')
        })
    })

    describe('buildSandboxEnv', () => {
        it('emits all required keys including NODE_PATH (STRICT mirrors settings)', () => {
            const settings = buildSettings({
                EXECUTION_MODE: ExecutionMode.SANDBOX_PROCESS,
                MAX_FLOW_RUN_LOG_SIZE_MB: 25,
                MAX_FILE_SIZE_MB: 50,
                FILE_STORAGE_LOCATION: 'S3',
                S3_USE_SIGNED_URLS: 'true',
                NETWORK_MODE: NetworkMode.STRICT,
            })
            createSandboxForJob({ log, boxId: 1, reusable: false, basePath: '/tmp', getSettings: () => settings })

            const env = createSandboxMock.mock.calls[0][2].env
            expect(env).toMatchObject({
                HOME: '/tmp/',
                AP_EXECUTION_MODE: ExecutionMode.SANDBOX_PROCESS,
                AP_MAX_FLOW_RUN_LOG_SIZE_MB: '25',
                AP_MAX_FILE_SIZE_MB: '50',
                AP_FILE_STORAGE_LOCATION: 'S3',
                AP_S3_USE_SIGNED_URLS: 'true',
                NODE_PATH: '/usr/src/node_modules',
                AP_NETWORK_MODE: NetworkMode.STRICT,
            })
            expect('AP_EGRESS_PROXY_URL' in env).toBe(false)
        })

        it('forwards the run-log threshold vars only when the API sent them', () => {
            const missing = buildSettings()
            createSandboxForJob({ log, boxId: 1, reusable: false, basePath: '/tmp', getSettings: () => missing })
            expect('AP_FLOW_RUN_LOG_INPUT_TRUNCATE_THRESHOLD_KB' in createSandboxMock.mock.calls[0][2].env).toBe(false)
            expect('AP_FLOW_RUN_LOG_SLICE_THRESHOLD_KB' in createSandboxMock.mock.calls[0][2].env).toBe(false)

            const present = buildSettings({ FLOW_RUN_LOG_INPUT_TRUNCATE_THRESHOLD_KB: 50, FLOW_RUN_LOG_SLICE_THRESHOLD_KB: 64 })
            createSandboxForJob({ log, boxId: 1, reusable: false, basePath: '/tmp', getSettings: () => present })
            expect(createSandboxMock.mock.calls[1][2].env).toMatchObject({
                AP_FLOW_RUN_LOG_INPUT_TRUNCATE_THRESHOLD_KB: '50',
                AP_FLOW_RUN_LOG_SLICE_THRESHOLD_KB: '64',
            })
        })

        it('forwards AP_ENFORCE_CONNECTION_PIECE_BINDING only when enabled', () => {
            const disabled = buildSettings({ ENFORCE_CONNECTION_PIECE_BINDING: false })
            createSandboxForJob({ log, boxId: 1, reusable: false, basePath: '/tmp', getSettings: () => disabled })
            expect('AP_ENFORCE_CONNECTION_PIECE_BINDING' in createSandboxMock.mock.calls[0][2].env).toBe(false)

            const enabled = buildSettings({ ENFORCE_CONNECTION_PIECE_BINDING: true })
            createSandboxForJob({ log, boxId: 1, reusable: false, basePath: '/tmp', getSettings: () => enabled })
            expect(createSandboxMock.mock.calls[1][2].env.AP_ENFORCE_CONNECTION_PIECE_BINDING).toBe('true')
        })

        it('omits AP_DEV_PIECES when DEV_PIECES is empty', () => {
            const settings = buildSettings({ DEV_PIECES: [] })
            createSandboxForJob({ log, boxId: 1, reusable: false, basePath: '/tmp', getSettings: () => settings })

            const env = createSandboxMock.mock.calls[0][2].env
            expect(env.AP_DEV_PIECES).toBeUndefined()
        })

        it('joins DEV_PIECES with comma', () => {
            const settings = buildSettings({ DEV_PIECES: ['a', 'b', 'c'] })
            createSandboxForJob({ log, boxId: 1, reusable: false, basePath: '/tmp', getSettings: () => settings })

            const env = createSandboxMock.mock.calls[0][2].env
            expect(env.AP_DEV_PIECES).toBe('a,b,c')
        })

        it('forwards AP_DENO_PATH from process.env without needing SANDBOX_PROPAGATED_ENV_VARS', () => {
            const originalProcessEnv = { ...process.env }
            try {
                process.env.AP_DENO_PATH = '/usr/local/bin/deno'
                createSandboxForJob({ log, boxId: 1, reusable: false, basePath: '/tmp', getSettings: () => buildSettings({}) })
                expect(createSandboxMock.mock.calls[0][2].env.AP_DENO_PATH).toBe('/usr/local/bin/deno')

                delete process.env.AP_DENO_PATH
                createSandboxForJob({ log, boxId: 1, reusable: false, basePath: '/tmp', getSettings: () => buildSettings({}) })
                expect('AP_DENO_PATH' in createSandboxMock.mock.calls[1][2].env).toBe(false)
            }
            finally {
                process.env = originalProcessEnv
            }
        })

        it('only propagates env vars that exist in process.env (no undefined leak)', () => {
            const originalProcessEnv = { ...process.env }
            try {
                process.env.PROPAGATED_YES = 'forwarded'
                delete process.env.PROPAGATED_NO
                const settings = buildSettings({
                    SANDBOX_PROPAGATED_ENV_VARS: ['PROPAGATED_YES', 'PROPAGATED_NO'],
                })
                createSandboxForJob({ log, boxId: 1, reusable: false, basePath: '/tmp', getSettings: () => settings })

                const env = createSandboxMock.mock.calls[0][2].env
                expect(env.PROPAGATED_YES).toBe('forwarded')
                expect('PROPAGATED_NO' in env).toBe(false)
                expect(env.AP_SANDBOX_PROPAGATED_ENV_VARS).toBe('PROPAGATED_YES,PROPAGATED_NO')
            }
            finally {
                process.env = originalProcessEnv
            }
        })
    })

    describe('parseMemoryLimit', () => {
        it('converts KB string to MB', () => {
            const settings = buildSettings({ SANDBOX_MEMORY_LIMIT: '524288' })
            createSandboxForJob({ log, boxId: 1, reusable: false, basePath: '/tmp', getSettings: () => settings })

            expect(createSandboxMock.mock.calls[0][2].memoryLimitMb).toBe(512)
        })

        it('defaults to 1024 MB on invalid input', () => {
            const settings = buildSettings({ SANDBOX_MEMORY_LIMIT: 'not-a-number' })
            createSandboxForJob({ log, boxId: 1, reusable: false, basePath: '/tmp', getSettings: () => settings })

            expect(createSandboxMock.mock.calls[0][2].memoryLimitMb).toBe(1024)
        })
    })

    it('forwards reusable flag into createSandbox options', () => {
        const settings = buildSettings()
        createSandboxForJob({ log, boxId: 1, reusable: true, basePath: '/tmp', getSettings: () => settings })

        expect(createSandboxMock.mock.calls[0][2].reusable).toBe(true)
    })

    // AP_NETWORK_MODE in the sandbox env now mirrors the live workerSettings.NETWORK_MODE
    // directly. There is no egress proxy or kernel firewall to drift against, so the
    // proxyPort axis (and AP_EGRESS_PROXY_URL) is gone — STRICT only toggles the engine's
    // best-effort in-process ssrfGuard.
    describe('sandbox network mode mirrors settings', () => {
        it('NETWORK_MODE=STRICT in settings → engine sees STRICT, no proxy URL', () => {
            const settings = buildSettings({ NETWORK_MODE: NetworkMode.STRICT })
            createSandboxForJob({ log, boxId: 1, reusable: false, basePath: '/tmp', getSettings: () => settings })

            const env = createSandboxMock.mock.calls[0][2].env
            expect(env.AP_NETWORK_MODE).toBe(NetworkMode.STRICT)
            expect('AP_EGRESS_PROXY_URL' in env).toBe(false)
        })

        it('NETWORK_MODE=UNRESTRICTED in settings → engine sees UNRESTRICTED', () => {
            const settings = buildSettings({ NETWORK_MODE: NetworkMode.UNRESTRICTED })
            createSandboxForJob({ log, boxId: 1, reusable: false, basePath: '/tmp', getSettings: () => settings })

            const env = createSandboxMock.mock.calls[0][2].env
            expect(env.AP_NETWORK_MODE).toBe(NetworkMode.UNRESTRICTED)
        })

        it('forwards AP_INTERNAL_API_URL in split WORKER deployment with AP_FRONTEND_URL', () => {
            const prevType = process.env['AP_CONTAINER_TYPE']
            const prevUrl = process.env['AP_FRONTEND_URL']
            process.env['AP_CONTAINER_TYPE'] = 'WORKER'
            process.env['AP_FRONTEND_URL'] = 'http://ap-app.internal:3000/'
            try {
                const settings = buildSettings({ NETWORK_MODE: NetworkMode.STRICT })
                createSandboxForJob({ log, boxId: 1, reusable: false, basePath: '/tmp', getSettings: () => settings })
                const env = createSandboxMock.mock.calls[0][2].env
                expect(env.AP_INTERNAL_API_URL).toBe('http://ap-app.internal:3000/api/')
            }
            finally {
                if (prevType === undefined) delete process.env['AP_CONTAINER_TYPE']
                else process.env['AP_CONTAINER_TYPE'] = prevType
                if (prevUrl === undefined) delete process.env['AP_FRONTEND_URL']
                else process.env['AP_FRONTEND_URL'] = prevUrl
            }
        })

        it('omits AP_INTERNAL_API_URL in single-container WORKER_AND_APP deployment', () => {
            const prevType = process.env['AP_CONTAINER_TYPE']
            const prevUrl = process.env['AP_FRONTEND_URL']
            process.env['AP_CONTAINER_TYPE'] = 'WORKER_AND_APP'
            process.env['AP_FRONTEND_URL'] = 'http://ap-app.internal:3000'
            try {
                const settings = buildSettings({ NETWORK_MODE: NetworkMode.STRICT })
                createSandboxForJob({ log, boxId: 1, reusable: false, basePath: '/tmp', getSettings: () => settings })
                const env = createSandboxMock.mock.calls[0][2].env
                expect('AP_INTERNAL_API_URL' in env).toBe(false)
            }
            finally {
                if (prevType === undefined) delete process.env['AP_CONTAINER_TYPE']
                else process.env['AP_CONTAINER_TYPE'] = prevType
                if (prevUrl === undefined) delete process.env['AP_FRONTEND_URL']
                else process.env['AP_FRONTEND_URL'] = prevUrl
            }
        })
    })
})
