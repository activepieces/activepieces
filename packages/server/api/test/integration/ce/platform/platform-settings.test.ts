import { ApplicationEventName, DefaultProjectRole, PrincipalType } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import * as applicationEventsModule from '../../../../src/app/helper/application-events'
import { generateMockToken } from '../../../helpers/auth'
import { createMemberContext, createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance | null = null
let ctx: TestContext
const originalApplicationEvents = applicationEventsModule.applicationEvents

beforeAll(async () => {
    app = await setupTestEnvironment({ fresh: true })
    ctx = await createTestContext(app)
})

afterAll(async () => {
    await teardownTestEnvironment()
})

afterEach(async () => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    await ctx.post('/v1/platform-configurations', {
        settings: { smtpHost: null, smtpPort: null, smtpUsername: null, smtpPassword: null, smtpTlsRejectUnauthorized: null, smtpSenderName: null, smtpSenderEmail: null },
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

    it('uses a saved connection over the environment, and falls back again when it is cleared', async () => {
        vi.stubEnv('AP_SMTP_HOST', 'env.example.com')
        const before = settingOf({ settings: await listSettings(), key: 'smtpHost' })

        await ctx.post('/v1/platform-configurations', { settings: SAVED_CONNECTION })
        const saved = settingOf({ settings: await listSettings(), key: 'smtpHost' })

        await ctx.post('/v1/platform-configurations', { settings: CLEARED_CONNECTION })
        const cleared = settingOf({ settings: await listSettings(), key: 'smtpHost' })

        expect(before).toMatchObject({ source: 'ENV', value: 'env.example.com' })
        expect(saved).toMatchObject({ source: 'SAVED', value: 'smtp.example.com' })
        expect(cleared).toMatchObject({ source: 'ENV', value: 'env.example.com' })
    })

    it('refuses to save a host without the port, username and password, so env credentials never reach a new host', async () => {
        vi.stubEnv('AP_SMTP_USERNAME', 'env-user')
        vi.stubEnv('AP_SMTP_PASSWORD', 'env-password')

        const response = await ctx.post('/v1/platform-configurations', { settings: { smtpHost: 'other.example.com' } })

        expect(response?.statusCode).not.toBe(StatusCodes.OK)
        expect(response?.body).toContain('Missing: smtpPort, smtpUsername, smtpPassword')
        expect(settingOf({ settings: await listSettings(), key: 'smtpHost' }).source).not.toBe('SAVED')
    })

    it('ignores the environment for every connection setting once the connection is saved', async () => {
        vi.stubEnv('AP_SMTP_TLS_REJECT_UNAUTHORIZED', 'false')
        await ctx.post('/v1/platform-configurations', { settings: SAVED_CONNECTION })

        const tls = settingOf({ settings: await listSettings(), key: 'smtpTlsRejectUnauthorized' })

        expect(tls).toMatchObject({ source: 'DEFAULT', value: true })
    })

    it('refuses to clear one connection setting while the rest stay saved', async () => {
        await ctx.post('/v1/platform-configurations', { settings: SAVED_CONNECTION })

        const response = await ctx.post('/v1/platform-configurations', { settings: { smtpPassword: null } })

        expect(response?.statusCode).not.toBe(StatusCodes.OK)
        expect(settingOf({ settings: await listSettings(), key: 'smtpPassword' })).toMatchObject({ source: 'SAVED', isSet: true })
    })

    it('changes one saved connection setting without touching the others', async () => {
        await ctx.post('/v1/platform-configurations', { settings: SAVED_CONNECTION })
        await ctx.post('/v1/platform-configurations', { settings: { smtpPort: 2525 } })

        const settings = await listSettings()
        expect(settingOf({ settings, key: 'smtpPort' })).toMatchObject({ source: 'SAVED', value: 2525 })
        expect(settingOf({ settings, key: 'smtpHost' })).toMatchObject({ source: 'SAVED', value: 'smtp.example.com' })
    })

    it('saves the sender name on its own, leaving the connection on the environment', async () => {
        const response = await ctx.post('/v1/platform-configurations', { settings: { smtpSenderName: 'Acme' } })

        const settings = await listSettings()
        expect(response?.statusCode).toBe(StatusCodes.OK)
        expect(settingOf({ settings, key: 'smtpSenderName' })).toMatchObject({ source: 'SAVED', value: 'Acme' })
        expect(settingOf({ settings, key: 'smtpHost' }).source).not.toBe('SAVED')
    })

    it('never returns the SMTP password, only whether one is set, and keeps its spaces', async () => {
        await ctx.post('/v1/platform-configurations', { settings: { ...SAVED_CONNECTION, smtpPassword: ' super secret ' } })

        const settingsResponse = await ctx.get('/v1/platform-configurations/settings')
        const configurationResponse = await ctx.get('/v1/platform-configurations')
        const password = settingOf({ settings: settingsResponse!.json().settings, key: 'smtpPassword' })
        expect(password).toMatchObject({ source: 'SAVED', value: null, isSet: true })
        expect(settingsResponse!.body).not.toContain('super secret')
        expect(configurationResponse!.json().smtpPassword).toBeUndefined()
    })

    it('refuses a port outside 1 to 65535', async () => {
        const tooLow = await ctx.post('/v1/platform-configurations', { settings: { ...SAVED_CONNECTION, smtpPort: 0 } })
        const tooHigh = await ctx.post('/v1/platform-configurations', { settings: { ...SAVED_CONNECTION, smtpPort: 70000 } })

        expect(tooLow?.statusCode).toBe(StatusCodes.BAD_REQUEST)
        expect(tooHigh?.statusCode).toBe(StatusCodes.BAD_REQUEST)
    })

    it('refuses a sender email that is not an email address', async () => {
        const response = await ctx.post('/v1/platform-configurations', { settings: { smtpSenderEmail: 'noreply' } })

        expect(response?.statusCode).toBe(StatusCodes.BAD_REQUEST)
        expect(settingOf({ settings: await listSettings(), key: 'smtpSenderEmail' }).source).not.toBe('SAVED')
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

    it('refuses SMTP settings sent with an API key, and saves nothing', async () => {
        const apiKeyToken = await generateMockToken({
            type: PrincipalType.SERVICE,
            id: 'test_api_key',
            platform: { id: ctx.platform.id },
        })

        const response = await app!.inject({
            method: 'POST',
            url: '/api/v1/platform-configurations',
            headers: { authorization: `Bearer ${apiKeyToken}` },
            body: { settings: SAVED_CONNECTION },
        })

        expect(response.statusCode).toBe(StatusCodes.FORBIDDEN)
        expect(settingOf({ settings: await listSettings(), key: 'smtpHost' }).source).not.toBe('SAVED')
    })

    it('records an audit event naming the changed settings, without their values', async () => {
        const sendUserEventSpy = vi.fn()
        vi.spyOn(applicationEventsModule, 'applicationEvents').mockImplementation((log) => ({
            ...originalApplicationEvents(log),
            sendUserEvent: sendUserEventSpy,
        }))

        await ctx.post('/v1/platform-configurations', { settings: SAVED_CONNECTION })

        const smtpEvents = sendUserEventSpy.mock.calls
            .map(([, event]) => event)
            .filter((event) => event.action === ApplicationEventName.SMTP_SETTINGS_UPDATED)
        expect(smtpEvents).toEqual([{
            action: ApplicationEventName.SMTP_SETTINGS_UPDATED,
            data: { fields: ['smtpHost', 'smtpPort', 'smtpUsername', 'smtpPassword'] },
        }])
        expect(JSON.stringify(smtpEvents)).not.toContain('saved-password')
    })
})

const SAVED_CONNECTION = {
    smtpHost: 'smtp.example.com',
    smtpPort: 587,
    smtpUsername: 'saved-user',
    smtpPassword: 'saved-password',
}

const CLEARED_CONNECTION = {
    smtpHost: null,
    smtpPort: null,
    smtpUsername: null,
    smtpPassword: null,
    smtpTlsRejectUnauthorized: null,
}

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
