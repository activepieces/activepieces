import { existsSync } from 'node:fs'
import type * as FsPromises from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { BrowserRunMode } from '../../../../../../src/lib/execute/jobs/ee/agent/tools/browser-run-mode'
import { prepareBrowserTools } from '../../../../../../src/lib/execute/jobs/ee/agent/tools/browser-tools'
import { createFakeSessionApi, silentLog } from './browser-local-chrome'

const created = vi.hoisted((): { dirs: string[] } => ({ dirs: [] }))

vi.mock('node:fs/promises', async (importOriginal) => {
    const actual = await importOriginal<typeof FsPromises>()
    return {
        ...actual,
        mkdtemp: async (prefix: string) => {
            const dir = await actual.mkdtemp(prefix)
            created.dirs.push(dir)
            return dir
        },
    }
})

vi.mock('@playwright/mcp', () => ({
    createConnection: async () => {
        throw new Error('Playwright MCP failed to start')
    },
}))

describe('preparing the browser tools', () => {
    it('removes its output folder when the Playwright tools cannot be listed', async () => {
        await expect(prepareBrowserTools({
            apiClient: createFakeSessionApi({ cdpUrl: 'ws://127.0.0.1:0', allowedDomains: null }).apiClient,
            conversationId: 'conv-1',
            platformId: 'platform-1',
            userId: 'user-1',
            projectId: null,
            taintState: { tainted: false },
            log: silentLog(),
            mode: BrowserRunMode.CHAT,
        })).rejects.toThrow('Playwright MCP failed to start')
        const outputDirs = created.dirs.filter((dir) => dir.startsWith(join(tmpdir(), 'ap-browser-')))
        expect(outputDirs).toHaveLength(1)
        expect(existsSync(outputDirs[0])).toBe(false)
    })
})
