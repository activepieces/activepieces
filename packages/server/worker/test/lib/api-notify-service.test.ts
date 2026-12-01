import { describe, expect, it, vi } from 'vitest'
import { createApiToWorkerHandlers } from '../../src/lib/api-notify-service'

function buildHandlers({ refreshSettings }: { refreshSettings: () => Promise<void> }) {
    const log = { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() }
    const handlers = createApiToWorkerHandlers({
        getRuntime: () => null,
        apiClient: {} as never,
        getInternalApiUrl: () => 'http://localhost/api/',
        refreshSettings,
        log: log as never,
    })
    return { handlers, log }
}

describe('createApiToWorkerHandlers.settingsChanged', () => {
    it('fetches the settings again when the app says they changed', () => {
        const refreshSettings = vi.fn().mockResolvedValue(undefined)
        const { handlers } = buildHandlers({ refreshSettings })

        handlers.settingsChanged()

        expect(refreshSettings).toHaveBeenCalledTimes(1)
    })

    it('logs and keeps running when the fetch fails', async () => {
        const refreshSettings = vi.fn().mockRejectedValue(new Error('socket closed'))
        const { handlers, log } = buildHandlers({ refreshSettings })

        handlers.settingsChanged()
        await Promise.resolve()
        await Promise.resolve()

        expect(log.error).toHaveBeenCalledTimes(1)
    })
})
