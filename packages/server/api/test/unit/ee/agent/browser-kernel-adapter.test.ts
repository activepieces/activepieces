import { browserSessionUtils, BrowserViewerMode } from '@activepieces/shared'
import { AxiosError, AxiosHeaders } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BrowserProviderError } from '../../../../src/app/ee/agent/browser/providers/browser-provider'
import { browserProviders } from '../../../../src/app/ee/agent/browser/providers/browser-providers'
import { kernelAdapter } from '../../../../src/app/ee/agent/browser/providers/kernel-adapter'

const http = vi.hoisted(() => ({ request: vi.fn() }))

vi.mock('@activepieces/server-utils', async (importOriginal) => {
    const original = await importOriginal<typeof import('@activepieces/server-utils')>()
    return {
        ...original,
        safeHttp: { ...original.safeHttp, createAxios: () => http },
    }
})

beforeEach(() => {
    http.request.mockReset()
})

describe('kernelAdapter', () => {
    it('authenticates with a bearer key and checks it with a one-item list', async () => {
        http.request.mockResolvedValue({ data: [] })
        await kernelAdapter.validateKey({ apiKey: 'sk_kernel' })
        expect(http.request).toHaveBeenCalledWith(expect.objectContaining({
            method: 'GET',
            url: '/browsers',
            params: { limit: 1 },
            headers: { Authorization: 'Bearer sk_kernel' },
        }))
    })

    it('reports a rejected key as invalid_key without the key in the error', async () => {
        http.request.mockRejectedValue(axiosError({ status: 401 }))
        const error = await kernelAdapter.validateKey({ apiKey: 'sk_kernel' }).catch((thrown: unknown) => thrown)
        expect(error).toBeInstanceOf(BrowserProviderError)
        expect(error).toMatchObject({ kind: 'invalid_key', status: 401 })
        expect(String(error)).not.toContain('sk_kernel')
    })

    it('starts a headful browser whose inactivity timeout follows the idle timeout', async () => {
        http.request.mockResolvedValue({ data: { session_id: 'kb_1', cdp_ws_url: 'wss://proxy.abc.onkernel.com:8443/browser/cdp?jwt=x' } })
        const session = await kernelAdapter.createSession({ apiKey: 'k', config: { idleTimeoutMinutes: 7, maxDurationMinutes: 30, stealth: false } })
        expect(session).toEqual({ providerSessionId: 'kb_1', cdpUrl: 'wss://proxy.abc.onkernel.com:8443/browser/cdp?jwt=x' })
        expect(http.request.mock.calls[0][0]).toMatchObject({ method: 'POST', url: '/browsers', data: { headless: false, timeout_seconds: 420 } })
    })

    it('mints read-only and control live views with a short TTL', async () => {
        http.request.mockResolvedValueOnce({ data: { url: 'https://proxy.abc.onkernel.com/browser/live?jwt=r', scope: 'read', expires_at: '2026-12-03T10:00:00Z' } })
        const readOnly = await kernelAdapter.mintPreview({ apiKey: 'k', providerSessionId: 'kb_1', mode: BrowserViewerMode.READ_ONLY })
        expect(http.request.mock.calls[0][0]).toMatchObject({ method: 'POST', url: '/browsers/kb_1/live_view', data: { scope: 'read', ttl_seconds: 600 } })
        expect(readOnly).toEqual({ url: 'https://proxy.abc.onkernel.com/browser/live?jwt=r', tokenId: null, expiresAt: '2026-12-03T10:00:00Z' })

        http.request.mockResolvedValueOnce({ data: { url: 'https://proxy.abc.onkernel.com/browser/live?jwt=c', scope: 'control' } })
        await kernelAdapter.mintPreview({ apiKey: 'k', providerSessionId: 'kb_1', mode: BrowserViewerMode.INTERACTIVE })
        expect(http.request.mock.calls[1][0]).toMatchObject({ data: { scope: 'control' } })
    })

    it('refuses a live view whose scope does not match the requested mode', async () => {
        http.request.mockResolvedValue({ data: { url: 'https://proxy.abc.onkernel.com/browser/live?jwt=c', scope: 'control' } })
        await expect(kernelAdapter.mintPreview({ apiKey: 'k', providerSessionId: 'kb_1', mode: BrowserViewerMode.READ_ONLY }))
            .rejects.toMatchObject({ kind: 'invalid_response' })
    })

    it('treats a deleted or missing browser as ended', async () => {
        http.request.mockResolvedValueOnce({ data: { session_id: 'kb_1' } })
        expect(await kernelAdapter.getStatus({ apiKey: 'k', providerSessionId: 'kb_1' })).toBe('running')
        http.request.mockResolvedValueOnce({ data: { session_id: 'kb_1', deleted_at: '2026-12-03T10:00:00Z' } })
        expect(await kernelAdapter.getStatus({ apiKey: 'k', providerSessionId: 'kb_1' })).toBe('ended')
        http.request.mockRejectedValueOnce(axiosError({ status: 404 }))
        expect(await kernelAdapter.getStatus({ apiKey: 'k', providerSessionId: 'kb_1' })).toBe('ended')
    })

    it('deletes the browser to close it, and ignores one that is already gone', async () => {
        http.request.mockResolvedValueOnce({ data: '' })
        await kernelAdapter.closeSession({ apiKey: 'k', providerSessionId: 'kb_1' })
        expect(http.request.mock.calls[0][0]).toMatchObject({ method: 'DELETE', url: '/browsers/kb_1' })
        http.request.mockRejectedValueOnce(axiosError({ status: 404 }))
        await expect(kernelAdapter.closeSession({ apiKey: 'k', providerSessionId: 'kb_1' })).resolves.toBeUndefined()
    })

    it('refuses an https live view outside Kernel\'s hosts', async () => {
        http.request.mockResolvedValue({ data: { url: 'https://evil.example/browser/live?jwt=r', scope: 'read' } })
        await expect(kernelAdapter.mintPreview({ apiKey: 'k', providerSessionId: 'kb_1', mode: BrowserViewerMode.READ_ONLY }))
            .rejects.toMatchObject({ kind: 'invalid_response' })
    })

    it('declares a non-revocable preview, cleanup-enforced max duration and the Kernel CDP hosts', () => {
        expect(kernelAdapter.capabilities).toMatchObject({ readOnlyPreview: true, revocablePreview: false, nativeMaxDuration: false })
        const hostSuffixes = kernelAdapter.capabilities.cdpHostSuffixes
        expect(browserSessionUtils.isCdpUrlAllowed({ cdpUrl: 'wss://proxy.abc.onkernel.com:8443/browser/cdp?jwt=x', hostSuffixes })).toBe(true)
        expect(browserSessionUtils.isCdpUrlAllowed({ cdpUrl: 'wss://proxy.abc.kernel.sh/browser/cdp', hostSuffixes })).toBe(true)
        expect(browserSessionUtils.isCdpUrlAllowed({ cdpUrl: 'wss://onkernel.com.evil.io/cdp', hostSuffixes })).toBe(false)
        expect(browserProviders.info().map((info) => info.provider)).toContain('kernel')
    })
})

function axiosError({ status }: { status: number }): AxiosError {
    const config = { url: '/browsers', headers: new AxiosHeaders({ Authorization: 'Bearer sk_kernel' }) }
    return new AxiosError('Request failed', 'ERR_BAD_REQUEST', config, null, {
        status,
        statusText: 'error',
        data: {},
        headers: {},
        config,
    })
}
