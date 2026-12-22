import { DefaultProjectRole, Template, TemplateType } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { db } from '../../../helpers/db'
import { createMockTemplate } from '../../../helpers/mocks'
import { createMemberContext, createTestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

describe('Show official templates setting', () => {
    it('is off for a new platform, and an admin can turn it on and off', async () => {
        const ctx = await createTestContext(app)
        const url = `/v1/platforms/${ctx.platform.id}`

        expect((await ctx.get(url)).json().showOfficialTemplates).toBe(false)

        const turnedOn = await ctx.post(url, { showOfficialTemplates: true })
        expect(turnedOn.statusCode).toBe(StatusCodes.OK)
        expect(turnedOn.json().showOfficialTemplates).toBe(true)
        expect((await ctx.get(url)).json().showOfficialTemplates).toBe(true)

        await ctx.post(url, { name: 'renamed' })
        expect((await ctx.get(url)).json().showOfficialTemplates).toBe(true)

        await ctx.post(url, { showOfficialTemplates: false })
        expect((await ctx.get(url)).json().showOfficialTemplates).toBe(false)
    })

    it('cannot be changed by a member who is not an admin', async () => {
        const ctx = await createTestContext(app)
        const member = await createMemberContext(app, ctx, { projectRole: DefaultProjectRole.EDITOR })

        const response = await member.post(`/v1/platforms/${ctx.platform.id}`, { showOfficialTemplates: true })

        expect(response.statusCode).toBe(StatusCodes.FORBIDDEN)
        expect((await ctx.get(`/v1/platforms/${ctx.platform.id}`)).json().showOfficialTemplates).toBe(false)
    })
})

describe('GET /v1/templates without a type', () => {
    it('lists the platform\'s own templates before the official ones, and never another platform\'s', async () => {
        const ctx = await createTestContext(app, { plan: { manageTemplatesEnabled: true } })
        const otherPlatform = await createTestContext(app, { plan: { manageTemplatesEnabled: true } })
        await saveTemplate({ name: 'official', type: TemplateType.OFFICIAL, platformId: null })
        await saveTemplate({ name: 'own', type: TemplateType.CUSTOM, platformId: ctx.platform.id })
        await saveTemplate({ name: 'other platform', type: TemplateType.CUSTOM, platformId: otherPlatform.platform.id })
        await saveTemplate({ name: 'shared link', type: TemplateType.SHARED, platformId: null })

        const response = await ctx.get('/v1/templates')

        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(response.json().data.map((template: Template) => template.name)).toEqual(['own', 'official'])
    })
})

async function saveTemplate({ name, type, platformId }: Pick<Template, 'name' | 'type' | 'platformId'>): Promise<void> {
    await db.save('template', { ...createMockTemplate({ name, type }), platformId })
}
