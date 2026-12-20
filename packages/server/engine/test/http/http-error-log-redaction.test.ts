import { inspect } from 'node:util'
import { httpClient, HttpMethod } from '@activepieces/pieces-common'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loggingUtils } from '../../src/lib/helper/logging-utils'

describe('engine stderr redaction of failed piece HTTP requests', () => {
    beforeEach(() => {
        vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401, headers: { 'content-type': 'application/json' } })))
    })

    afterEach(() => {
        vi.unstubAllGlobals()
        vi.restoreAllMocks()
    })

    it('removes the request body from what a failed request logs', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)

        await httpClient.sendRequest({
            method: HttpMethod.POST,
            url: 'https://api.example.com/oauth/token',
            body: { client_id: 'id', client_secret: 'request-body-secret' },
        }).catch(() => undefined)

        const loggedCalls = errorSpy.mock.calls
        expect(loggedCalls.length).toBeGreaterThan(0)
        expect(loggedCalls.some((call) => inspect(call, { depth: 10 }).includes('request-body-secret'))).toBe(true)
        for (const call of loggedCalls) {
            const written = inspect(loggingUtils.redactConsoleErrorArgs(call), { depth: 10 })
            expect(written).not.toContain('request-body-secret')
        }
    })

    it('leaves other error lines unchanged', () => {
        const args = ['[engine] Worker socket disconnected', { reason: 'io server disconnect' }]
        expect(loggingUtils.redactConsoleErrorArgs(args)).toEqual(args)
    })
})
