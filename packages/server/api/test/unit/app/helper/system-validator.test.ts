import Fastify from 'fastify'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { system } from '../../../../src/app/helper/system/system'
import { AppSystemProp } from '../../../../src/app/helper/system/system-props'
import { validateEnvPropsOnStartup } from '../../../../src/app/helper/system-validator'

const FRONTEND_URL = 'https://example.com/activepieces'
const log = Fastify().log

function stubUrls({ mcpUrl }: { mcpUrl: string | undefined }): void {
    const realGet = system.get.bind(system)
    vi.spyOn(system, 'get').mockImplementation((prop) => {
        if (prop === AppSystemProp.MCP_URL) {
            return mcpUrl
        }
        if (prop === AppSystemProp.FRONTEND_URL) {
            return FRONTEND_URL
        }
        return realGet(prop)
    })
}

describe('validateEnvPropsOnStartup with AP_MCP_URL', () => {
    afterEach(() => {
        vi.restoreAllMocks()
    })

    it.each([
        ['the frontend host root', 'https://example.com'],
        ['another path on the frontend host', 'https://example.com/mcp'],
        ['the frontend host in another case', 'https://EXAMPLE.com'],
    ])('refuses to start when AP_MCP_URL shares the frontend hostname at %s', async (_name, mcpUrl) => {
        stubUrls({ mcpUrl })

        await expect(validateEnvPropsOnStartup(log)).rejects.toThrow('AP_MCP_URL and AP_FRONTEND_URL share a hostname')
    })

    it.each([
        ['its own hostname', 'https://mcp.example.com'],
        ['the same value as AP_FRONTEND_URL', `${FRONTEND_URL}/`],
        ['nothing', undefined],
    ])('starts when AP_MCP_URL is set to %s', async (_name, mcpUrl) => {
        stubUrls({ mcpUrl })

        await expect(validateEnvPropsOnStartup(log)).resolves.toBeUndefined()
    })
})

function stubProps(values: Partial<Record<AppSystemProp, string | undefined>>): void {
    const realGet = system.get.bind(system)
    vi.spyOn(system, 'get').mockImplementation((prop) => {
        return prop in values ? values[prop] : realGet(prop)
    })
}

describe('validateEnvPropsOnStartup with invalid values', () => {
    afterEach(() => {
        vi.restoreAllMocks()
    })

    it.each([
        [AppSystemProp.POSTGRES_USE_SSL, 'TRUE'],
        [AppSystemProp.FLOW_TIMEOUT_SECONDS, '0'],
        [AppSystemProp.FLOW_TIMEOUT_SECONDS, '30s'],
        [AppSystemProp.MAX_FILE_SIZE_MB, '10.5'],
        [AppSystemProp.SMTP_PORT, '70000'],
        [AppSystemProp.NETWORK_MODE, 'strict'],
        [AppSystemProp.INTERNAL_URL, 'api:3000'],
        [AppSystemProp.ALLOWED_EMBED_ORIGINS, 'https://app.example.com/'],
        [AppSystemProp.REDIS_SENTINEL_HOSTS, 'sentinel-1'],
        [AppSystemProp.LOG_SAMPLE_RATE_INFO, '50%'],
    ])('refuses to start when AP_%s is %s, and names the variable', async (prop, value) => {
        stubProps({ [prop]: value })

        await expect(validateEnvPropsOnStartup(log)).rejects.toThrow(prop)
    })

    it('does not print the value of a secret that fails validation', async () => {
        stubProps({ [AppSystemProp.APP_WEBHOOK_SECRETS]: 'not-json-secret' })

        const failure = await validateEnvPropsOnStartup(log).then(() => null, (error: Error) => error.message)

        expect(failure).toContain(AppSystemProp.APP_WEBHOOK_SECRETS)
        expect(failure).not.toContain('not-json-secret')
    })

    it('refuses to start when Redis Sentinel is selected without its hosts, and names what is missing', async () => {
        stubProps({
            [AppSystemProp.REDIS_TYPE]: 'SENTINEL',
            [AppSystemProp.REDIS_SENTINEL_HOSTS]: undefined,
            [AppSystemProp.REDIS_SENTINEL_NAME]: 'mymaster',
        })

        await expect(validateEnvPropsOnStartup(log)).rejects.toThrow('AP_REDIS_SENTINEL_HOSTS must be set with AP_REDIS_TYPE=SENTINEL')
    })

    it('warns, and still starts, when SMTP is only partly set', async () => {
        stubProps({
            [AppSystemProp.SMTP_HOST]: 'smtp.example.com',
            [AppSystemProp.SMTP_PORT]: undefined,
            [AppSystemProp.SMTP_USERNAME]: undefined,
            [AppSystemProp.SMTP_PASSWORD]: undefined,
        })
        const warn = vi.spyOn(log, 'warn')

        await expect(validateEnvPropsOnStartup(log)).resolves.toBeUndefined()

        expect(JSON.stringify(warn.mock.calls)).toContain('AP_SMTP_PORT, AP_SMTP_USERNAME, AP_SMTP_PASSWORD is not set, so emails are not sent')
    })
})
