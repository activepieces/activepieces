import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

let tempDir: string
let originalCwd: string

async function loadApVersionUtil(): Promise<typeof import('../src/ap-version')['apVersionUtil']> {
    vi.resetModules()
    const mod = await import('../src/ap-version')
    return mod.apVersionUtil
}

beforeEach(async () => {
    originalCwd = process.cwd()
    tempDir = await mkdtemp(join(tmpdir(), 'ap-version-test-'))
    process.chdir(tempDir)
})

afterEach(async () => {
    process.chdir(originalCwd)
    await rm(tempDir, { recursive: true, force: true })
})

describe('apVersionUtil.getCurrentRelease', () => {
    it('returns the version field from package.json in cwd', async () => {
        await writeFile(join(tempDir, 'package.json'), JSON.stringify({ version: '1.2.3' }))
        const apVersionUtil = await loadApVersionUtil()
        expect(apVersionUtil.getCurrentRelease()).toBe('1.2.3')
    })

    it('falls back to 0.0.0 when package.json is missing', async () => {
        const apVersionUtil = await loadApVersionUtil()
        expect(apVersionUtil.getCurrentRelease()).toBe('0.0.0')
    })

    it('falls back to 0.0.0 when package.json is not valid JSON', async () => {
        await writeFile(join(tempDir, 'package.json'), '{ not json')
        const apVersionUtil = await loadApVersionUtil()
        expect(apVersionUtil.getCurrentRelease()).toBe('0.0.0')
    })

    it('falls back to 0.0.0 when version field is absent', async () => {
        await writeFile(join(tempDir, 'package.json'), JSON.stringify({ name: 'pkg' }))
        const apVersionUtil = await loadApVersionUtil()
        expect(apVersionUtil.getCurrentRelease()).toBe('0.0.0')
    })

    it('falls back to 0.0.0 when version field is not a string', async () => {
        await writeFile(join(tempDir, 'package.json'), JSON.stringify({ version: 123 }))
        const apVersionUtil = await loadApVersionUtil()
        expect(apVersionUtil.getCurrentRelease()).toBe('0.0.0')
    })

    it('caches the first read and ignores later changes to package.json', async () => {
        await writeFile(join(tempDir, 'package.json'), JSON.stringify({ version: '1.2.3' }))
        const apVersionUtil = await loadApVersionUtil()
        expect(apVersionUtil.getCurrentRelease()).toBe('1.2.3')
        await writeFile(join(tempDir, 'package.json'), JSON.stringify({ version: '9.9.9' }))
        expect(apVersionUtil.getCurrentRelease()).toBe('1.2.3')
    })
})

describe('apVersionUtil.versionsAreCompatible', () => {
    it('returns true when both are the same real version', async () => {
        const apVersionUtil = await loadApVersionUtil()
        expect(apVersionUtil.versionsAreCompatible({ versionA: '1.2.3', versionB: '1.2.3' })).toBe(true)
    })

    it('returns false when both are real but different', async () => {
        const apVersionUtil = await loadApVersionUtil()
        expect(apVersionUtil.versionsAreCompatible({ versionA: '1.2.3', versionB: '1.2.4' })).toBe(false)
    })

    it('returns false when either side is undefined (old, pre-gate worker)', async () => {
        const apVersionUtil = await loadApVersionUtil()
        expect(apVersionUtil.versionsAreCompatible({ versionA: undefined, versionB: '1.2.3' })).toBe(false)
        expect(apVersionUtil.versionsAreCompatible({ versionA: '1.2.3', versionB: undefined })).toBe(false)
        expect(apVersionUtil.versionsAreCompatible({ versionA: undefined, versionB: undefined })).toBe(false)
    })

    it('returns false when either side is the 0.0.0 read-failure sentinel', async () => {
        const apVersionUtil = await loadApVersionUtil()
        expect(apVersionUtil.versionsAreCompatible({ versionA: '0.0.0', versionB: '1.2.3' })).toBe(false)
        expect(apVersionUtil.versionsAreCompatible({ versionA: '1.2.3', versionB: '0.0.0' })).toBe(false)
    })

    // The crux: two processes that both failed their read report '0.0.0' but may be on
    // different releases. Fail closed so a skewed dispatch can never slip through.
    it('returns false when both sides are 0.0.0 (both failed to read)', async () => {
        const apVersionUtil = await loadApVersionUtil()
        expect(apVersionUtil.versionsAreCompatible({ versionA: '0.0.0', versionB: '0.0.0' })).toBe(false)
    })
})

describe('apVersionUtil.getLatestRelease', () => {
    afterEach(() => {
        vi.unstubAllGlobals()
    })

    function stubFetch(impl: () => Promise<unknown>): ReturnType<typeof vi.fn> {
        const fetchMock = vi.fn(impl)
        vi.stubGlobal('fetch', fetchMock)
        return fetchMock
    }

    function redirectTo(location: string | null): () => Promise<unknown> {
        return async () => ({
            headers: new Headers(location === null ? {} : { location }),
            json: async () => ({ version: '0.96.0' }),
        })
    }

    it('reads the latest published release, not the version on main', async () => {
        const fetchMock = stubFetch(redirectTo('https://github.com/activepieces/activepieces/releases/tag/0.95.0'))
        const apVersionUtil = await loadApVersionUtil()
        expect(await apVersionUtil.getLatestRelease()).toBe('0.95.0')
        expect(fetchMock).toHaveBeenCalledWith(
            'https://github.com/activepieces/activepieces/releases/latest',
            expect.objectContaining({ redirect: 'manual' }),
        )
    })

    it('drops the hotfix suffix so it compares equal to the version a hotfix build reports', async () => {
        stubFetch(redirectTo('https://github.com/activepieces/activepieces/releases/tag/0.95.0-hotfix.1'))
        const apVersionUtil = await loadApVersionUtil()
        expect(await apVersionUtil.getLatestRelease()).toBe('0.95.0')
    })

    it('falls back to 0.0.0 when the request fails', async () => {
        stubFetch(async () => {
            throw new Error('network down')
        })
        const apVersionUtil = await loadApVersionUtil()
        expect(await apVersionUtil.getLatestRelease()).toBe('0.0.0')
    })

    it('falls back to 0.0.0 when GitHub does not redirect to a release', async () => {
        stubFetch(redirectTo(null))
        const apVersionUtil = await loadApVersionUtil()
        expect(await apVersionUtil.getLatestRelease()).toBe('0.0.0')
    })

    it('falls back to 0.0.0 when the tag is not a version', async () => {
        stubFetch(redirectTo('https://github.com/activepieces/activepieces/releases/tag/nightly'))
        const apVersionUtil = await loadApVersionUtil()
        expect(await apVersionUtil.getLatestRelease()).toBe('0.0.0')
    })
})
