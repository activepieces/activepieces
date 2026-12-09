import { AxiosError, AxiosResponse, InternalAxiosRequestConfig } from 'axios'
import Fastify from 'fastify'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { mockLogError } = vi.hoisted(() => ({
    mockLogError: vi.fn(),
}))

vi.mock('../../../../../src/app/helper/system/system', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../../../../../src/app/helper/system/system')>()
    const secrets: Record<string, string> = {
        CONSOLE_API_SECRET_KEY: 'console-secret',
        AUTUMN_CONSOLE_URL: 'https://console.activepieces.com',
    }
    type SystemProp = Parameters<typeof actual.system.get>[0]
    return {
        system: {
            ...actual.system,
            get: (prop: SystemProp) => secrets[prop] ?? actual.system.get(prop),
            getOrThrow: (prop: SystemProp) => secrets[prop] ?? actual.system.getOrThrow(prop),
            globalLogger: () => ({ error: mockLogError, warn: vi.fn(), info: vi.fn() }),
        },
    }
})

const PLATFORM_ID = 'platform-1'
const CREDS = { autumnCustomerId: 'cus_123', autumnApiKey: 'am_sk_customer' }
const PREVIOUS = 'owner@old.com'
const NEXT = 'owner@new.com'
const RETRIES_TIMEOUT_MS = 15000

beforeEach(() => {
    vi.restoreAllMocks()
    mockLogError.mockReset()
})

afterEach(async () => {
    const { safeHttp } = await import('@activepieces/server-utils')
    safeHttp.retryingAxios.defaults.adapter = undefined
})

describe('updateCustomerEmail', () => {
    it('asks the console to move the platform\'s billing customer with the Cloud secret', async () => {
        const { provider, requests } = await setup({ statuses: [200] })

        await provider.updateCustomerEmail({ platformId: PLATFORM_ID, previousEmail: PREVIOUS, email: NEXT })

        expect(requests).toHaveLength(1)
        expect(requests[0].url).toBe('https://console.activepieces.com/api/v1/billing/update-email')
        expect(JSON.parse(String(requests[0].data))).toEqual({ autumnCustomerId: CREDS.autumnCustomerId, previousEmail: PREVIOUS, email: NEXT })
        expect(requests[0].headers.Authorization).toBe('Bearer console-secret')
    })

    it('calls nothing for a platform that has no billing customer yet', async () => {
        const { provider, requests } = await setup({ creds: null, statuses: [200] })

        await provider.updateCustomerEmail({ platformId: PLATFORM_ID, previousEmail: PREVIOUS, email: NEXT })

        expect(requests).toHaveLength(0)
    })

    it('retries when the console fails for a moment and then succeeds', async () => {
        const { provider, requests } = await setup({ statuses: [503, 200] })

        await expect(provider.updateCustomerEmail({ platformId: PLATFORM_ID, previousEmail: PREVIOUS, email: NEXT })).resolves.toBeUndefined()

        expect(requests).toHaveLength(2)
    }, RETRIES_TIMEOUT_MS)
})

async function setup({ creds = CREDS, statuses }: SetupParams) {
    const { autumnConsole } = await import('../../../../../src/app/ee/platform/platform-plan/billing-providers/autumn-utils')
    const { autumnBillingProvider } = await import('../../../../../src/app/ee/platform/platform-plan/billing-providers/autumn-billing')
    const { safeHttp } = await import('@activepieces/server-utils')
    vi.spyOn(autumnConsole, 'getCreds').mockResolvedValue(creds)
    const requests: InternalAxiosRequestConfig[] = []
    safeHttp.retryingAxios.defaults.adapter = async (config) => {
        const status = statuses[requests.length] ?? 500
        requests.push(config)
        return consoleAnswer({ config, status })
    }
    return { provider: autumnBillingProvider(Fastify({ logger: false }).log), requests }
}

function consoleAnswer({ config, status }: ConsoleAnswerParams): AxiosResponse {
    const response: AxiosResponse = {
        data: { success: status === 200, data: { changed: true } },
        status,
        statusText: String(status),
        headers: {},
        config,
    }
    if (status === 200) {
        return response
    }
    throw new AxiosError(`Request failed with status code ${status}`, AxiosError.ERR_BAD_RESPONSE, config, null, response)
}

type SetupParams = {
    creds?: typeof CREDS | null
    statuses: number[]
}

type ConsoleAnswerParams = {
    config: InternalAxiosRequestConfig
    status: number
}
