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
        [AppSystemProp.FLOW_TIMEOUT_SECONDS, '0'],
        [AppSystemProp.FLOW_TIMEOUT_SECONDS, '30s'],
        [AppSystemProp.MAX_FILE_SIZE_MB, '10.5'],
        [AppSystemProp.SMTP_PORT, '70000'],
        [AppSystemProp.NETWORK_MODE, 'strict'],
        [AppSystemProp.INTERNAL_URL, 'api:3000'],
        [AppSystemProp.ALLOWED_EMBED_ORIGINS, 'https://app.example.com/'],
        [AppSystemProp.LOG_SAMPLE_RATE_INFO, '50%'],
    ])('refuses to start when AP_%s is %s, and names the variable', async (prop, value) => {
        stubProps({ [prop]: value })

        await expect(validateEnvPropsOnStartup(log)).rejects.toThrow(prop)
    })

    it('refuses an upper-case boolean on a Postgres variable when the database is Postgres', async () => {
        stubProps({
            [AppSystemProp.DB_TYPE]: 'POSTGRES',
            [AppSystemProp.POSTGRES_URL]: 'postgres://user:pass@db:5432/activepieces',
            [AppSystemProp.POSTGRES_USE_SSL]: 'TRUE',
        })

        await expect(validateEnvPropsOnStartup(log)).rejects.toThrow(AppSystemProp.POSTGRES_USE_SSL)
    })

    it('refuses a Sentinel host without a port when Redis is Sentinel', async () => {
        stubProps({
            [AppSystemProp.REDIS_TYPE]: 'SENTINEL',
            [AppSystemProp.REDIS_SENTINEL_NAME]: 'mymaster',
            [AppSystemProp.REDIS_SENTINEL_HOSTS]: 'sentinel-1',
        })

        await expect(validateEnvPropsOnStartup(log)).rejects.toThrow(AppSystemProp.REDIS_SENTINEL_HOSTS)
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

    it.each([
        ['a Sentinel role while Redis is not Sentinel', { [AppSystemProp.REDIS_TYPE]: 'MEMORY', [AppSystemProp.REDIS_SENTINEL_ROLE]: 'primary' }],
        ['an S3 endpoint while files are stored in the database', { [AppSystemProp.FILE_STORAGE_LOCATION]: 'DB', [AppSystemProp.S3_ENDPOINT]: 'minio:9000' }],
        ['a Postgres URL while the database is PGLite', { [AppSystemProp.DB_TYPE]: 'PGLITE', [AppSystemProp.POSTGRES_URL]: 'db:5432' }],
    ])('starts when an invalid value is left on a variable the current mode never reads: %s', async (_name, values) => {
        stubProps(values)

        await expect(validateEnvPropsOnStartup(log)).resolves.toBeUndefined()
    })

    it.each([
        ['a Postgres port while AP_POSTGRES_URL is set', { [AppSystemProp.DB_TYPE]: 'POSTGRES', [AppSystemProp.POSTGRES_URL]: 'postgres://user:pass@db:5432/activepieces', [AppSystemProp.POSTGRES_PORT]: '5432/tcp' }],
        ['an SSL CA while Postgres SSL is off', { [AppSystemProp.DB_TYPE]: 'POSTGRES', [AppSystemProp.POSTGRES_URL]: 'postgres://user:pass@db:5432/activepieces', [AppSystemProp.POSTGRES_USE_SSL]: 'false', [AppSystemProp.POSTGRES_SSL_CA]: '/path/ca.pem' }],
        ['a Redis port while AP_REDIS_URL is set', { [AppSystemProp.REDIS_TYPE]: 'STANDALONE', [AppSystemProp.REDIS_URL]: 'redis://redis:6379', [AppSystemProp.REDIS_PORT]: 'six' }],
    ])('starts when the invalid value sits next to the setting that replaces it: %s', async (_name, values) => {
        stubProps(values)

        await expect(validateEnvPropsOnStartup(log)).resolves.toBeUndefined()
    })

    it('does not refuse a variable that is set to an empty value', async () => {
        stubProps({
            [AppSystemProp.SMTP_USERNAME]: '',
            [AppSystemProp.TELEMETRY_ENABLED]: '',
            [AppSystemProp.QUEUE_UI_PASSWORD]: '',
        })

        await expect(validateEnvPropsOnStartup(log)).resolves.toBeUndefined()
    })

    it('accepts the fatal log level', async () => {
        stubProps({ [AppSystemProp.LOG_LEVEL]: 'fatal' })

        await expect(validateEnvPropsOnStartup(log)).resolves.toBeUndefined()
    })
})

describe('system.get', () => {
    afterEach(() => {
        vi.unstubAllEnvs()
    })

    it('returns an empty value as an empty string, as it always did', () => {
        vi.stubEnv('AP_SMTP_USERNAME', '')

        expect(system.get(AppSystemProp.SMTP_USERNAME)).toBe('')
    })

    it('drops empty entries from a comma list', () => {
        vi.stubEnv('AP_ALLOWED_EMBED_ORIGINS', 'https://a.example.com,,https://b.example.com,')

        expect(system.getList(AppSystemProp.ALLOWED_EMBED_ORIGINS)).toEqual(['https://a.example.com', 'https://b.example.com'])
    })

    it('returns a value exactly as set, without trimming', () => {
        vi.stubEnv('AP_JWT_SECRET', 'secret\n')

        expect(system.get(AppSystemProp.JWT_SECRET)).toBe('secret\n')
    })

    it('reads the older AP_REDIS_TYPE=DEFAULT as STANDALONE', () => {
        vi.stubEnv('AP_REDIS_TYPE', 'DEFAULT')

        expect(system.get(AppSystemProp.REDIS_TYPE)).toBe('STANDALONE')
    })
})
