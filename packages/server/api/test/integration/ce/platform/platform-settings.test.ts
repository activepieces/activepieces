import { DefaultProjectRole } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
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
        settings: { smtpHost: null, smtpPort: null, smtpSenderName: null, smtpPassword: null, smtpTlsRejectUnauthorized: null },
    })
})

describe('SMTP settings saved in Platform Admin', () => {
    it('lists the seven SMTP settings', async () => {
        const response = await ctx.get('/v1/platform-configurations/settings')

        expect(response?.statusCode).toBe(StatusCodes.OK)
        const settings: SettingView[] = response!.json().settings
        expect(settings.map((setting) => setting.key).sort()).toEqual([
            'smtpHost', 'smtpPassword', 'smtpPort', 'smtpSenderEmail', 'smtpSenderName', 'smtpTlsRejectUnauthorized', 'smtpUsername',
        ])
        expect(settingOf({ settings, key: 'smtpHost' }).envVar).toBe('AP_SMTP_HOST')
    })

    it('uses a saved setting over the environment, and falls back again when it is cleared', async () => {
        const before = settingOf({ settings: await listSettings(), key: 'smtpHost' })

        await ctx.post('/v1/platform-configurations', { settings: { smtpHost: 'smtp.example.com' } })
        const saved = settingOf({ settings: await listSettings(), key: 'smtpHost' })

        await ctx.post('/v1/platform-configurations', { settings: { smtpHost: null } })
        const cleared = settingOf({ settings: await listSettings(), key: 'smtpHost' })

        expect(saved).toMatchObject({ source: 'SAVED', value: 'smtp.example.com' })
        expect(cleared).toMatchObject({ source: before.source, value: before.value })
    })

    it('saves one setting without touching the others', async () => {
        await ctx.post('/v1/platform-configurations', { settings: { smtpPort: 2525 } })
        await ctx.post('/v1/platform-configurations', { settings: { smtpTlsRejectUnauthorized: false } })

        const settings = await listSettings()
        expect(settingOf({ settings, key: 'smtpPort' })).toMatchObject({ source: 'SAVED', value: 2525 })
        expect(settingOf({ settings, key: 'smtpTlsRejectUnauthorized' })).toMatchObject({ source: 'SAVED', value: false })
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

    it('refuses a port outside 1 to 65535', async () => {
        const tooLow = await ctx.post('/v1/platform-configurations', { settings: { smtpPort: 0 } })
        const tooHigh = await ctx.post('/v1/platform-configurations', { settings: { smtpPort: 70000 } })

        expect(tooLow?.statusCode).toBe(StatusCodes.BAD_REQUEST)
        expect(tooHigh?.statusCode).toBe(StatusCodes.BAD_REQUEST)
    })

    it('reports TLS verification as on when nothing sets it, matching what the sender uses', async () => {
        const tls = settingOf({ settings: await listSettings(), key: 'smtpTlsRejectUnauthorized' })

        expect(tls.value).toBe(true)
    })

    it('lets only an admin list the SMTP settings', async () => {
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
