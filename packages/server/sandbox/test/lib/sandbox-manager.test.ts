import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ApEnvironment, ExecutionMode, NetworkMode } from '@activepieces/shared'

const { getProcessTreeMemoryBytesByPids } = vi.hoisted(() => ({ getProcessTreeMemoryBytesByPids: vi.fn() }))

vi.mock('@activepieces/server-utils', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@activepieces/server-utils')>()),
    systemUsage: { getProcessTreeMemoryBytesByPids },
}))

vi.mock('../../src/lib/create-sandbox-for-job', () => ({
    createSandboxForJob: vi.fn().mockReturnValue({
        id: 'sandbox-1',
        isReady: () => true,
        getPid: () => 4242,
        shutdown: vi.fn().mockResolvedValue(undefined),
    }),
}))

import { createSandboxManager, markDevPiecesRebuilt } from '../../src/lib/sandbox-manager'

const log = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    child: vi.fn().mockReturnValue({
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
        debug: vi.fn(),
    }),
} as never

function buildSettings({ executionMode, environment }: { executionMode: string, environment: string }) {
    return {
        PUBLIC_URL: 'http://localhost:3000',
        TRIGGER_TIMEOUT_SECONDS: 60,
        TRIGGER_HOOKS_TIMEOUT_SECONDS: 60,
        PAUSED_FLOW_TIMEOUT_DAYS: 30,
        EXECUTION_MODE: executionMode,
        FLOW_TIMEOUT_SECONDS: 600,
        LOG_LEVEL: 'info',
        LOG_PRETTY: 'false',
        ENVIRONMENT: environment,
        APP_WEBHOOK_SECRETS: '{}',
        MAX_FLOW_RUN_LOG_SIZE_MB: 10,
        MAX_FILE_SIZE_MB: 10,
        SANDBOX_MEMORY_LIMIT: '1024',
        SANDBOX_PROPAGATED_ENV_VARS: [] as string[],
        DEV_PIECES: [] as string[],
        OTEL_ENABLED: false,
        FILE_STORAGE_LOCATION: '/tmp',
        S3_USE_SIGNED_URLS: 'false',
        EVENT_DESTINATION_TIMEOUT_SECONDS: 30,
        EDITION: 'community',
        NETWORK_MODE: NetworkMode.UNRESTRICTED,
        SSRF_ALLOW_LIST: [] as string[],
        REUSE_SANDBOX: undefined as string | undefined,
    }
}

describe('sandbox-manager canReuseSandbox', () => {
    beforeEach(() => {
        vi.clearAllMocks()
    })

    it('SANDBOX_PROCESS mode → sandbox NOT reusable (release invalidates)', async () => {
        const settings = buildSettings({
            executionMode: ExecutionMode.SANDBOX_PROCESS,
            environment: ApEnvironment.PRODUCTION,
        })

        const manager = createSandboxManager({ boxId: 1, basePath: '/tmp', getSettings: () => settings })
        await manager.acquire({ log })
        await manager.release(log)

        const { createSandboxForJob } = await import('../../src/lib/create-sandbox-for-job')
        expect(createSandboxForJob).toHaveBeenCalledTimes(1)

        await manager.acquire({ log })
        expect(createSandboxForJob).toHaveBeenCalledTimes(2)
    })

    it('SANDBOX_CODE_AND_PROCESS mode → sandbox NOT reusable (release invalidates)', async () => {
        const settings = buildSettings({
            executionMode: ExecutionMode.SANDBOX_CODE_AND_PROCESS,
            environment: ApEnvironment.PRODUCTION,
        })

        const manager = createSandboxManager({ boxId: 1, basePath: '/tmp', getSettings: () => settings })
        await manager.acquire({ log })
        await manager.release(log)

        const { createSandboxForJob } = await import('../../src/lib/create-sandbox-for-job')
        await manager.acquire({ log })
        expect(createSandboxForJob).toHaveBeenCalledTimes(2)
    })

    it('SANDBOX_CODE_ONLY mode → sandbox reusable (release does NOT invalidate)', async () => {
        const settings = buildSettings({
            executionMode: ExecutionMode.SANDBOX_CODE_ONLY,
            environment: ApEnvironment.PRODUCTION,
        })

        const manager = createSandboxManager({ boxId: 1, basePath: '/tmp', getSettings: () => settings })
        await manager.acquire({ log })
        await manager.release(log)

        const { createSandboxForJob } = await import('../../src/lib/create-sandbox-for-job')
        await manager.acquire({ log })
        expect(createSandboxForJob).toHaveBeenCalledTimes(1)
    })

    it('UNSANDBOXED mode → sandbox reusable (release does NOT invalidate)', async () => {
        const settings = buildSettings({
            executionMode: ExecutionMode.UNSANDBOXED,
            environment: ApEnvironment.PRODUCTION,
        })

        const manager = createSandboxManager({ boxId: 1, basePath: '/tmp', getSettings: () => settings })
        await manager.acquire({ log })
        await manager.release(log)

        const { createSandboxForJob } = await import('../../src/lib/create-sandbox-for-job')
        await manager.acquire({ log })
        expect(createSandboxForJob).toHaveBeenCalledTimes(1)
    })

    it('DEVELOPMENT environment → sandbox reusable regardless of execution mode', async () => {
        const settings = buildSettings({
            executionMode: ExecutionMode.SANDBOX_PROCESS,
            environment: ApEnvironment.DEVELOPMENT,
        })

        const manager = createSandboxManager({ boxId: 1, basePath: '/tmp', getSettings: () => settings })
        await manager.acquire({ log })
        await manager.release(log)

        const { createSandboxForJob } = await import('../../src/lib/create-sandbox-for-job')
        await manager.acquire({ log })
        expect(createSandboxForJob).toHaveBeenCalledTimes(1)
    })
})

describe('sandbox-manager dev pieces rebuild', () => {
    beforeEach(() => {
        vi.clearAllMocks()
    })

    it('replaces a sandbox created before the latest dev pieces rebuild even when REUSE_SANDBOX is true, then reuses the new one', async () => {
        const settings = {
            ...buildSettings({ executionMode: ExecutionMode.SANDBOX_PROCESS, environment: ApEnvironment.DEVELOPMENT }),
            REUSE_SANDBOX: 'true',
        }
        const manager = createSandboxManager({ boxId: 1, basePath: '/tmp', getSettings: () => settings })
        const { createSandboxForJob } = await import('../../src/lib/create-sandbox-for-job')

        const staleSandbox = await manager.acquire({ log })
        await manager.release(log)
        markDevPiecesRebuilt()

        await manager.acquire({ log })
        expect(createSandboxForJob).toHaveBeenCalledTimes(2)
        expect(staleSandbox.shutdown).toHaveBeenCalled()

        await manager.release(log)
        await manager.acquire({ log })
        expect(createSandboxForJob).toHaveBeenCalledTimes(2)
    })
})

describe('sandbox-manager recycle threshold', () => {
    const MB = 1024 * 1024

    beforeEach(() => {
        vi.clearAllMocks()
    })

    async function acquireTwice({ recycleSandboxAt, reuseSandbox, memoryBytes }: { recycleSandboxAt: string | undefined, reuseSandbox: string, memoryBytes: number }) {
        getProcessTreeMemoryBytesByPids.mockResolvedValue(new Map([[4242, memoryBytes]]))
        const settings = {
            ...buildSettings({ executionMode: ExecutionMode.SANDBOX_CODE_ONLY, environment: ApEnvironment.PRODUCTION }),
            SANDBOX_MEMORY_LIMIT: '1048576',
            REUSE_SANDBOX: reuseSandbox,
            RECYCLE_SANDBOX_AT: recycleSandboxAt,
        }
        const manager = createSandboxManager({ boxId: 1, basePath: '/tmp', getSettings: () => settings })
        const { createSandboxForJob } = await import('../../src/lib/create-sandbox-for-job')
        const first = await manager.acquire({ log })
        await manager.release(log)
        await manager.acquire({ log })
        return { createSandboxForJob, first }
    }

    it('kills the reused sandbox and creates a fresh one when memory is above the threshold', async () => {
        const { createSandboxForJob, first } = await acquireTwice({ recycleSandboxAt: '80', reuseSandbox: 'true', memoryBytes: 820 * MB })
        expect(createSandboxForJob).toHaveBeenCalledTimes(2)
        expect(first.shutdown).toHaveBeenCalledTimes(1)
    })

    it('recycles when memory is exactly at the threshold', async () => {
        const { createSandboxForJob, first } = await acquireTwice({ recycleSandboxAt: '50', reuseSandbox: 'true', memoryBytes: 512 * MB })
        expect(createSandboxForJob).toHaveBeenCalledTimes(2)
        expect(first.shutdown).toHaveBeenCalledTimes(1)
    })

    it('keeps reusing the sandbox one byte below the threshold', async () => {
        const { createSandboxForJob, first } = await acquireTwice({ recycleSandboxAt: '50', reuseSandbox: 'true', memoryBytes: 512 * MB - 1 })
        expect(createSandboxForJob).toHaveBeenCalledTimes(1)
        expect(first.shutdown).not.toHaveBeenCalled()
    })

    it('keeps reusing the sandbox below the threshold', async () => {
        const { createSandboxForJob, first } = await acquireTwice({ recycleSandboxAt: '80', reuseSandbox: 'true', memoryBytes: 800 * MB })
        expect(createSandboxForJob).toHaveBeenCalledTimes(1)
        expect(first.shutdown).not.toHaveBeenCalled()
    })

    it('waits for the old sandbox to be killed before creating the fresh one', async () => {
        const { createSandboxForJob } = await import('../../src/lib/create-sandbox-for-job')
        const order: string[] = []
        vi.mocked(createSandboxForJob).mockImplementation(() => {
            order.push('create')
            return {
                id: 'sandbox-1',
                isReady: () => true,
                getPid: () => 4242,
                shutdown: vi.fn().mockImplementation(async () => {
                    await new Promise((resolve) => setTimeout(resolve, 20))
                    order.push('killed')
                }),
            } as never
        })
        await acquireTwice({ recycleSandboxAt: '80', reuseSandbox: 'true', memoryBytes: 820 * MB })
        expect(order).toEqual(['create', 'killed', 'create'])
    })

    it('warns once and keeps the sandbox when its memory cannot be read', async () => {
        const { createSandboxForJob } = await acquireTwice({ recycleSandboxAt: '80', reuseSandbox: 'true', memoryBytes: 0 })
        await acquireTwice({ recycleSandboxAt: '80', reuseSandbox: 'true', memoryBytes: 0 })
        expect(createSandboxForJob).toHaveBeenCalledTimes(2)
        expect((log as { warn: ReturnType<typeof vi.fn> }).warn).toHaveBeenCalledTimes(1)
    })

    it('never measures memory when the threshold is unset', async () => {
        const { createSandboxForJob } = await acquireTwice({ recycleSandboxAt: undefined, reuseSandbox: 'true', memoryBytes: 2000 * MB })
        expect(createSandboxForJob).toHaveBeenCalledTimes(1)
        expect(getProcessTreeMemoryBytesByPids).not.toHaveBeenCalled()
    })

    it('never measures memory when sandboxes are not reused', async () => {
        await acquireTwice({ recycleSandboxAt: '80', reuseSandbox: 'false', memoryBytes: 2000 * MB })
        expect(getProcessTreeMemoryBytesByPids).not.toHaveBeenCalled()
    })
})
