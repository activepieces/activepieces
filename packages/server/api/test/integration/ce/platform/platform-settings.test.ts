import { DefaultProjectRole } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { system } from '../../../../src/app/helper/system/system'
import { AppSystemProp } from '../../../../src/app/helper/system/system-props'
import { createMemberContext, createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance | null = null
let ctx: TestContext

beforeAll(async () => {
    app = await setupTestEnvironment({ fresh: true })
    ctx = await createTestContext(app)
})

afterAll(async () => {
    await teardownTestEnvironment()
})

afterEach(async () => {
    await ctx.post('/v1/platform-configurations', {
        settings: { webhookTimeoutSeconds: null, maxRecordsPerTable: null, allowOpenSignUp: null, smtpPassword: null, appWebhookSecrets: null },
    })
})

describe('platform settings saved in Platform Admin', () => {
    it('lists every env-backed setting with the value in effect before anything is saved', async () => {
        const response = await ctx.get('/v1/platform-configurations/settings')

        expect(response?.statusCode).toBe(StatusCodes.OK)
        const settings: SettingView[] = response!.json().settings
        expect(settings).toHaveLength(29)
        const maxRecords = settingOf({ settings, key: 'maxRecordsPerTable' })
        expect(maxRecords.envVar).toBe('AP_MAX_RECORDS_PER_TABLE')
        expect(maxRecords.source).not.toBe('SAVED')
        expect(maxRecords.value).toBe(system.getNumberOrThrow(AppSystemProp.MAX_RECORDS_PER_TABLE))
    })

    it('uses a saved setting over the environment, and falls back again when it is cleared', async () => {
        const before = settingOf({ settings: await listSettings(), key: 'webhookTimeoutSeconds' })

        await ctx.post('/v1/platform-configurations', { settings: { webhookTimeoutSeconds: 123 } })
        const saved = settingOf({ settings: await listSettings(), key: 'webhookTimeoutSeconds' })

        await ctx.post('/v1/platform-configurations', { settings: { webhookTimeoutSeconds: null } })
        const cleared = settingOf({ settings: await listSettings(), key: 'webhookTimeoutSeconds' })

        expect(saved).toMatchObject({ source: 'SAVED', value: 123 })
        expect(cleared).toMatchObject({ source: before.source, value: before.value })
    })

    it('saves one setting without touching the others', async () => {
        await ctx.post('/v1/platform-configurations', { settings: { maxRecordsPerTable: 5000 } })
        await ctx.post('/v1/platform-configurations', { settings: { allowOpenSignUp: true } })

        const settings = await listSettings()
        expect(settingOf({ settings, key: 'maxRecordsPerTable' })).toMatchObject({ source: 'SAVED', value: 5000 })
        expect(settingOf({ settings, key: 'allowOpenSignUp' })).toMatchObject({ source: 'SAVED', value: true })
    })

    it('never returns the SMTP password, only whether one is set, and keeps its spaces', async () => {
        await ctx.post('/v1/platform-configurations', { settings: { smtpPassword: ' super secret ' } })

        const settingsResponse = await ctx.get('/v1/platform-configurations/settings')
        const configurationResponse = await ctx.get('/v1/platform-configurations')
        const password = settingOf({ settings: settingsResponse!.json().settings, key: 'smtpPassword' })
        expect(password).toMatchObject({ source: 'SAVED', value: null, isSet: true })
        expect(settingsResponse!.body).not.toContain('super secret')
        expect(configurationResponse!.json().smtpPassword).toBeUndefined()
    })

    it('refuses app webhook secrets that are not a JSON object, and never returns saved ones', async () => {
        const refused = await ctx.post('/v1/platform-configurations', { settings: { appWebhookSecrets: 'not json' } })
        await ctx.post('/v1/platform-configurations', { settings: { appWebhookSecrets: '{"slack":{"webhookSecret":"shh-secret"}}' } })

        const settingsResponse = await ctx.get('/v1/platform-configurations/settings')
        expect(refused?.statusCode).toBe(StatusCodes.CONFLICT)
        expect(settingOf({ settings: settingsResponse!.json().settings, key: 'appWebhookSecrets' })).toMatchObject({ source: 'SAVED', value: null, isSet: true })
        expect(settingsResponse!.body).not.toContain('shh-secret')
    })

    it('refuses a setting of the wrong shape', async () => {
        const response = await ctx.post('/v1/platform-configurations', { settings: { smtpPort: 0 } })

        expect(response?.statusCode).toBe(StatusCodes.BAD_REQUEST)
    })

    it('lists the rate-limiter switch but not execution data retention, which stays an environment variable', async () => {
        const keys = settingsKeys(await listSettings())

        expect(keys).not.toContain('executionDataRetentionDays')
        expect(keys).toContain('projectRateLimiterEnabled')
    })

    it('lets only an admin list the env-backed settings', async () => {
        const memberCtx = await createMemberContext(app!, ctx, {
            projectRole: DefaultProjectRole.EDITOR,
        })

        const response = await memberCtx.get('/v1/platform-configurations/settings')

        expect(response?.statusCode).toBe(StatusCodes.FORBIDDEN)
    })
})

async function listSettings(): Promise<SettingView[]> {
    return (await ctx.get('/v1/platform-configurations/settings'))!.json().settings
}

function settingsKeys(settings: SettingView[]): string[] {
    return settings.map((setting) => setting.key)
}

function settingOf({ settings, key }: { settings: SettingView[], key: string }): SettingView {
    const setting = settings.find((candidate) => candidate.key === key)
    if (setting === undefined) {
        throw new Error(`Setting ${key} is not listed`)
    }
    return setting
}

type SettingView = {
    key: string
    envVar: string
    source: string
    value: string | number | boolean | null
    isSet: boolean
}
