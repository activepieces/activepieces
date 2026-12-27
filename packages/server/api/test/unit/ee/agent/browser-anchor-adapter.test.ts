import { browserSessionUtils, BrowserViewerMode } from '@activepieces/shared'
import { AxiosError, AxiosHeaders } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { anchorAdapter } from '../../../../src/app/ee/agent/browser/providers/anchor-adapter'
import { BrowserProviderError } from '../../../../src/app/ee/agent/browser/providers/browser-provider'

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

describe('anchorAdapter', () => {
    it('sends the key in the anchor-api-key header', async () => {
        http.request.mockResolvedValue({ data: { data: { items: [] } } })
        await anchorAdapter.validateKey({ apiKey: 'key-123' })
        expect(http.request).toHaveBeenCalledWith(expect.objectContaining({
            method: 'GET',
            url: '/v1/sessions/all/status',
            headers: { 'anchor-api-key': 'key-123' },
        }))
    })

    it('reports a rejected key as invalid_key without leaking the key or URL', async () => {
        http.request.mockRejectedValue(axiosError({ status: 401, url: 'https://api.anchorbrowser.io/v1/sessions/all/status' }))
        const error = await anchorAdapter.validateKey({ apiKey: 'key-123' }).catch((thrown: unknown) => thrown)
        expect(error).toBeInstanceOf(BrowserProviderError)
        expect(error).toMatchObject({ kind: 'invalid_key', status: 401 })
        expect(String(error)).not.toContain('key-123')
        expect(String(error)).not.toContain('anchorbrowser.io')
    })

    it('starts sessions with recordings off, scoped tokens on and the native idle capped by max duration', async () => {
        http.request.mockResolvedValue({ data: { data: { id: 'sess-1', cdp_url: 'wss://connect.anchorbrowser.io?token=x' } } })
        const session = await anchorAdapter.createSession({ apiKey: 'key', config: { idleTimeoutMinutes: 7, maxDurationMinutes: 30, stealth: false } })
        expect(session).toEqual({ providerSessionId: 'sess-1', cdpUrl: 'wss://connect.anchorbrowser.io?token=x' })
        const body = http.request.mock.calls[0][0].data
        expect(body.session).toMatchObject({
            recording: { active: false },
            scoped_access: { active: true },
            timeout: { idle_timeout: 30, max_duration: 30 },
        })
        expect(body.session.proxy).toBeUndefined()
        expect(body.browser.extra_stealth).toBeUndefined()
    })

    it('turns on the Anchor proxy and extra stealth only when stealth is requested', async () => {
        http.request.mockResolvedValue({ data: { data: { id: 'sess-1', cdp_url: 'wss://connect.anchorbrowser.io' } } })
        await anchorAdapter.createSession({ apiKey: 'key', config: { idleTimeoutMinutes: 5, maxDurationMinutes: 20, stealth: true } })
        const body = http.request.mock.calls[0][0].data
        expect(body.session.proxy).toEqual({ type: 'anchor_proxy', active: true })
        expect(body.browser.extra_stealth).toEqual({ active: true })
    })

    it('rejects a create response without a session id or CDP URL', async () => {
        http.request.mockResolvedValue({ data: { data: { id: 'sess-1' } } })
        await expect(anchorAdapter.createSession({ apiKey: 'key', config: { idleTimeoutMinutes: 5, maxDurationMinutes: 20, stealth: false } }))
            .rejects.toMatchObject({ kind: 'invalid_response' })
    })

    it('mints a read-only preview with the read-only scope', async () => {
        http.request.mockResolvedValue({ data: { data: { tokens: [{ id: 'tok-1', scope: 'live_view_read_only', url: 'https://live.anchorbrowser.io/inspector.html?token=t&viewOnly=1', expires_at: '2026-12-02T00:00:00Z' }] } } })
        const preview = await anchorAdapter.mintPreview({ apiKey: 'key', providerSessionId: 'sess-1', mode: BrowserViewerMode.READ_ONLY })
        expect(http.request.mock.calls[0][0]).toMatchObject({ method: 'POST', url: '/v1/sessions/sess-1/tokens', data: { scopes: ['live_view_read_only'] } })
        expect(preview).toEqual({ url: 'https://live.anchorbrowser.io/inspector.html?token=t&viewOnly=1', tokenId: 'tok-1', expiresAt: '2026-12-02T00:00:00Z' })
    })

    it('refuses a preview URL that is not https', async () => {
        http.request.mockResolvedValue({ data: { data: { tokens: [{ id: 'tok-1', scope: 'live_view', url: 'javascript:alert(1)' }] } } })
        await expect(anchorAdapter.mintPreview({ apiKey: 'key', providerSessionId: 'sess-1', mode: BrowserViewerMode.INTERACTIVE }))
            .rejects.toMatchObject({ kind: 'invalid_response' })
    })

    it('treats a missing session as ended and maps provider statuses', async () => {
        http.request.mockRejectedValueOnce(axiosError({ status: 404, url: 'https://api.anchorbrowser.io/v1/sessions/sess-1' }))
        expect(await anchorAdapter.getStatus({ apiKey: 'key', providerSessionId: 'sess-1' })).toBe('ended')
        http.request.mockResolvedValueOnce({ data: { data: { status: 'completed' } } })
        expect(await anchorAdapter.getStatus({ apiKey: 'key', providerSessionId: 'sess-1' })).toBe('ended')
        http.request.mockResolvedValueOnce({ data: { data: { status: 'running' } } })
        expect(await anchorAdapter.getStatus({ apiKey: 'key', providerSessionId: 'sess-1' })).toBe('running')
        http.request.mockResolvedValueOnce({ data: { data: { status: 'something-new' } } })
        expect(await anchorAdapter.getStatus({ apiKey: 'key', providerSessionId: 'sess-1' })).toBe('unknown')
    })

    it('closes a session that is already gone without an error', async () => {
        http.request.mockRejectedValue(axiosError({ status: 404, url: 'https://api.anchorbrowser.io/v1/sessions/sess-1' }))
        await expect(anchorAdapter.closeSession({ apiKey: 'key', providerSessionId: 'sess-1' })).resolves.toBeUndefined()
    })

    it('surfaces a failed close so a disconnect can stop', async () => {
        http.request.mockRejectedValue(axiosError({ status: 401, url: 'https://api.anchorbrowser.io/v1/sessions/sess-1' }))
        await expect(anchorAdapter.closeSession({ apiKey: 'key', providerSessionId: 'sess-1' })).rejects.toMatchObject({ kind: 'invalid_key' })
    })

    it('refuses an https preview URL outside Anchor\'s hosts', async () => {
        http.request.mockResolvedValue({ data: { data: { tokens: [{ id: 'tok-1', scope: 'live_view', url: 'https://live.anchorbrowser.io.evil.com/inspector.html' }] } } })
        await expect(anchorAdapter.mintPreview({ apiKey: 'key', providerSessionId: 'sess-1', mode: BrowserViewerMode.INTERACTIVE }))
            .rejects.toMatchObject({ kind: 'invalid_response' })
    })
})

describe('browserSessionUtils.isCdpUrlAllowed', () => {
    const hostSuffixes = ['anchorbrowser.io']

    it('accepts wss URLs on a declared host or its subdomains', () => {
        expect(browserSessionUtils.isCdpUrlAllowed({ cdpUrl: 'wss://connect.anchorbrowser.io/x?token=y', hostSuffixes })).toBe(true)
        expect(browserSessionUtils.isCdpUrlAllowed({ cdpUrl: 'wss://anchorbrowser.io', hostSuffixes })).toBe(true)
    })

    it('refuses other protocols, look-alike hosts and garbage', () => {
        expect(browserSessionUtils.isCdpUrlAllowed({ cdpUrl: 'ws://connect.anchorbrowser.io', hostSuffixes })).toBe(false)
        expect(browserSessionUtils.isCdpUrlAllowed({ cdpUrl: 'wss://evilanchorbrowser.io', hostSuffixes })).toBe(false)
        expect(browserSessionUtils.isCdpUrlAllowed({ cdpUrl: 'wss://anchorbrowser.io.evil.com', hostSuffixes })).toBe(false)
        expect(browserSessionUtils.isCdpUrlAllowed({ cdpUrl: 'wss://127.0.0.1:9222', hostSuffixes })).toBe(false)
        expect(browserSessionUtils.isCdpUrlAllowed({ cdpUrl: 'not a url', hostSuffixes })).toBe(false)
    })
})

function axiosError({ status, url }: { status: number, url: string }): AxiosError {
    const config = { url, headers: new AxiosHeaders({ 'anchor-api-key': 'key-123' }) }
    return new AxiosError('Request failed', 'ERR_BAD_REQUEST', config, null, {
        status,
        statusText: 'error',
        data: {},
        headers: {},
        config,
    })
}
