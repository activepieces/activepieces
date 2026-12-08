import { AdminChangeSummary, adminChangeText } from '@activepieces/core-utils'
import { FastifyInstance } from 'fastify'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { adminChange } from '../../../../src/app/mcp/platform-admin/admin-change/admin-change'
import { platformAdminApi } from '../../../../src/app/mcp/platform-admin/platform-admin-api'
import { platformAdminWrites } from '../../../../src/app/mcp/platform-admin/platform-admin-tools'
import { db } from '../../../helpers/db'
import { createMockApiKey } from '../../../helpers/mocks'
import { createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance
let ctx: TestContext

beforeAll(async () => {
    app = await setupTestEnvironment()
})

beforeEach(async () => {
    ctx = await createTestContext(app, { plan: { apiKeysEnabled: true } })
})

describe('describing a platform admin write before asking', () => {
    it('describes revoking an API key by name and masked tail, never its id', async () => {
        const key = createMockApiKey({ platformId: ctx.platform.id, displayName: 'Zapier sync' })
        await db.save('api_key', key)
        const summary = summaryOf(await describeWrite({ method: 'DELETE', path: `/api/v1/api-keys/${key.id}` }))
        expect(summary).toMatchObject({ risk: 'destructive', headline: { key: adminChangeText.revokeApiKey, params: { name: 'Zapier sync' } } })
        expect(summary.groups[0].rows[0].to).toEqual({ type: 'secret', last4: key.truncatedValue.slice(-4) })
        expect(JSON.stringify(summary)).not.toContain(key.id)
        expect(await db.findOneBy('api_key', { id: key.id })).not.toBeNull()
    })

    it('describes deleting a project with what is lost, by name, without deleting it', async () => {
        const summary = summaryOf(await describeWrite({ method: 'DELETE', path: `/api/v1/projects/${ctx.project.id}` }))
        expect(summary).toMatchObject({ risk: 'destructive', headline: { key: adminChangeText.deleteProject, params: { project: ctx.project.displayName } } })
        expect(summary.consequences[0]).toEqual({ key: adminChangeText.projectDataGone, params: { flows: 0, active: 0 } })
        expect(JSON.stringify(summary)).not.toContain(ctx.project.id)
        expect(await db.findOneBy('project', { id: ctx.project.id })).toMatchObject({ deleted: null })
    })

    it('gives the same 404 the real call would for a missing target', async () => {
        const described = await describeWrite({ method: 'DELETE', path: '/api/v1/projects/aaaaaaaaaaaaaaaaaaaaa' })
        expect(refusalText(described)).toMatch(/^HTTP 404/)
    })

    it('has a change template for every write the chat can reach', () => {
        const missing = platformAdminApi.exposedRoutes()
            .filter((route) => route.method !== 'GET' && !adminChange.hasTemplate(route) && !DESCRIBED_IN_NEXT_PR.includes(`${route.method} ${route.url}`))
            .map((route) => `${route.method} ${route.url}`)
        expect(missing, 'Add a template in src/app/mcp/platform-admin/admin-change/ so the admin card can describe this write').toEqual([])
    })
})

const DESCRIBED_IN_NEXT_PR = [
    'POST /api/v1/platforms/:id',
    'POST /api/v1/platform-configurations',
    'POST /api/v1/ai-providers/:id',
    'POST /api/v1/platform-model-tiers',
    'POST /api/v1/platform-model-tiers/reorder',
    'POST /api/v1/platform-model-tiers/:id',
    'POST /api/v1/projects/:id',
    'POST /api/v1/piece-sets/:id',
    'POST /api/v1/piece-sets/:id/projects',
    'POST /api/v1/worker-groups/assignments/projects',
    'POST /api/v1/worker-groups/assignments/flows',
]

async function describeWrite(toolInput: Record<string, unknown>): Promise<unknown> {
    return platformAdminWrites.describe({ userId: ctx.user.id, toolInput, log: app.log })
}

function summaryOf(described: unknown): AdminChangeSummary {
    return AdminChangeSummary.parse((described as { summary: unknown }).summary)
}

function refusalText(described: unknown): string {
    const { refusal } = described as { refusal?: { content: { text: string }[] } }
    return refusal?.content[0]?.text ?? JSON.stringify(described)
}
