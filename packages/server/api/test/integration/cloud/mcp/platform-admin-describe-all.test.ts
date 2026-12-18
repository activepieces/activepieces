import { AdminChangeSummary, adminChangeText, AIProviderName, apId } from '@activepieces/core-utils'
import { AiToolCapability, AiToolProvider, AppConnectionScope, AppConnectionType, PackageType, PieceType, ProjectType, WorkerGroupScope } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { beforeAll, describe, expect, it } from 'vitest'
import { platformAdminApi } from '../../../../src/app/mcp/platform-admin/platform-admin-api'
import { platformAdminWrites } from '../../../../src/app/mcp/platform-admin/platform-admin-tools'
import { db } from '../../../helpers/db'
import { createMockApiKey, createMockConnection, createMockEventDestination, createMockFlow, createMockFlowVersion, createMockOAuthApp, createMockPieceMetadata, createMockProject, createMockSigningKey, mockAndSaveAIProvider } from '../../../helpers/mocks'
import { createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance
let ctx: TestContext
let cases: Record<string, WriteCase>
const ids: string[] = []
const secrets: string[] = []

beforeAll(async () => {
    app = await setupTestEnvironment()
    ctx = await createTestContext(app, { plan: FULL_PLAN })
    cases = await seed()
})

describe('every admin write the chat can reach', () => {
    it('has a realistic case in this table', () => {
        const writes = platformAdminApi.exposedRoutes().filter((route) => route.method !== 'GET').map((route) => `${route.method} ${route.url}`)
        expect(Object.keys(cases).sort()).toEqual(writes.sort())
        expect(writes).toHaveLength(33)
    })

    it.each(ROUTES)('%s shows its effect by name, with no ids or secrets', async (route) => {
        const described = await platformAdminWrites.describe({ userId: ctx.user.id, toolInput: cases[route], log: app.log }) as { summary?: unknown, refusal?: unknown }
        expect(described.refusal).toBeUndefined()
        const summary = AdminChangeSummary.parse(described.summary)
        const json = JSON.stringify(summary)
        expect(textKeysOf(summary).filter((key) => !KNOWN_KEYS.has(key))).toEqual([])
        expect(summary.groups.flatMap((group) => group.rows).length).toBeLessThanOrEqual(3)
        expect(ids.filter((id) => json.includes(id))).toEqual([])
        expect(secrets.filter((secret) => json.includes(secret))).toEqual([])
        expect(json).not.toMatch(/""|@[a-z]+\/piece-/)
    })

    it.each(WORKER_ROUTES)('%s is refused before any card, as worker groups are off on cloud', async (route) => {
        const described = await platformAdminWrites.describe({ userId: ctx.user.id, toolInput: cases[route], log: app.log })
        expect(JSON.stringify(described)).toContain('Worker groups are not enabled')
    })
})

async function seed(): Promise<Record<string, WriteCase>> {
    const platformId = ctx.platform.id
    const openai = await mockAndSaveAIProvider({ platformId, provider: AIProviderName.OPENAI, displayName: 'Prod' })
    const anthropic = await mockAndSaveAIProvider({ platformId, provider: AIProviderName.ANTHROPIC, displayName: 'Research' })
    const gateway = await mockAndSaveAIProvider({ platformId, provider: AIProviderName.LITELLM, displayName: 'Gateway' })
    const [smart, fast] = [
        tierRow({ name: 'Smart', emoji: '🧠', position: 0, isDefault: true, entries: [{ configId: anthropic.id, modelId: 'claude-sonnet-4-5' }] }),
        tierRow({ name: 'Fast', emoji: '⚡', position: 1, isFast: true, entries: [{ configId: openai.id, modelId: 'gpt-5-mini' }] }),
    ]
    await db.save('platform_model_tier', [smart, fast])
    const capability = { id: apId(), created: now(), updated: now(), platformId, capability: AiToolCapability.WEB_SEARCH, provider: AiToolProvider.AI_PROVIDER, auth: { iv: 'x', data: 'y' }, config: null, enabled: true }
    await db.save('ai_tool_config', capability)

    const sales = { id: apId(), platformId, name: 'Sales', key: 'sales', isDefault: false, generatedForProjectId: null }
    const marketing = { id: apId(), platformId, name: 'Marketing', key: 'marketing', isDefault: false, generatedForProjectId: null }
    await db.save('piece_set', [sales, marketing])
    const northwind = { ...createMockProject({ platformId, ownerId: ctx.user.id, type: ProjectType.TEAM, displayName: 'Northwind Trading', workerGroupId: 'cpu-heavy' }), pieceSetId: marketing.id }
    const acme = { ...createMockProject({ platformId, ownerId: ctx.user.id, type: ProjectType.TEAM, displayName: 'Acme Ops' }), pieceSetId: sales.id }
    await db.save('project', [northwind, acme])
    const flow = createMockFlow({ projectId: northwind.id })
    await db.save('flow', flow)
    await db.save('flow_version', createMockFlowVersion({ flowId: flow.id, displayName: 'Daily sync' }))

    const piece = createMockPieceMetadata({ name: '@acme/piece-crm', displayName: 'Acme CRM', version: '0.3.1', platformId, pieceType: PieceType.CUSTOM, packageType: PackageType.REGISTRY })
    await db.save('piece_metadata', piece)
    const connection = { ...createMockConnection({ platformId, displayName: 'Slack – Sales' }, ctx.user.id), scope: AppConnectionScope.PLATFORM, value: { type: AppConnectionType.SECRET_TEXT, secret_text: 'conn_SECRET_slack_sales' } }
    await db.save('app_connection', connection)
    const apiKey = createMockApiKey({ platformId, displayName: 'Zapier sync' })
    const signingKey = createMockSigningKey({ platformId, displayName: 'Portal prod' })
    const oauthApp = await createMockOAuthApp({ platformId, pieceName: '@activepieces/piece-slack', clientId: 'client-id-secret-123' })
    const destination = createMockEventDestination({ platformId, url: 'https://hooks.example.com/in/tok_SECRET123' })
    await db.save('api_key', apiKey)
    await db.save('signing_key', signingKey)
    await db.save('oauth_app', oauthApp)
    await db.save('event_destination', destination)

    ids.push(openai.id, anthropic.id, gateway.id, smart.id, fast.id, capability.id, sales.id, marketing.id, northwind.id, acme.id, ctx.project.id, flow.id, piece.id, connection.id, apiKey.id, signingKey.id, oauthApp.id, destination.id, platformId)
    secrets.push(apiKey.value, apiKey.hashedValue, oauthApp.clientId, signingKey.publicKey, connection.value.secret_text, 'tok_SECRET123')

    return {
        'POST /api/v1/platforms/:id': write('POST', `/api/v1/platforms/${platformId}`, { name: 'Northwind Cloud' }),
        'POST /api/v1/platform-configurations': write('POST', '/api/v1/platform-configurations', { maxBarrierSignals: 777 }),
        'POST /api/v1/ai-providers/:id': write('POST', `/api/v1/ai-providers/${openai.id}`, { displayName: 'Prod EU' }),
        'POST /api/v1/ai-providers/:id/recheck': write('POST', `/api/v1/ai-providers/${openai.id}/recheck`),
        'POST /api/v1/ai-providers/:id/refresh-models': write('POST', `/api/v1/ai-providers/${gateway.id}/refresh-models`),
        'DELETE /api/v1/ai-providers/:id': write('DELETE', `/api/v1/ai-providers/${openai.id}`),
        'POST /api/v1/platform-model-tiers': write('POST', '/api/v1/platform-model-tiers', { name: 'Cheap', emoji: '💸', entries: [{ configId: openai.id, modelId: 'gpt-5-nano' }] }),
        'POST /api/v1/platform-model-tiers/reorder': write('POST', '/api/v1/platform-model-tiers/reorder', { tierIds: [fast.id, smart.id] }),
        'POST /api/v1/platform-model-tiers/:id': write('POST', `/api/v1/platform-model-tiers/${fast.id}`, { isDefault: true }),
        'DELETE /api/v1/platform-model-tiers/:id': { method: 'DELETE', path: `/api/v1/platform-model-tiers/${fast.id}`, query: { replacedBy: smart.id } },
        'POST /api/v1/ai-tools/:id': write('POST', `/api/v1/ai-tools/${capability.id}`, { enabled: false }),
        'DELETE /api/v1/ai-tools/:id': write('DELETE', `/api/v1/ai-tools/${capability.id}`),
        'POST /api/v1/projects': write('POST', '/api/v1/projects', { displayName: 'Marketing Ops' }),
        'POST /api/v1/projects/:id': write('POST', `/api/v1/projects/${northwind.id}`, { displayName: 'Northwind Ops' }),
        'DELETE /api/v1/projects/:id': write('DELETE', `/api/v1/projects/${northwind.id}`),
        'POST /api/v1/personal-projects/create-missing': write('POST', '/api/v1/personal-projects/create-missing'),
        'POST /api/v1/piece-sets': write('POST', '/api/v1/piece-sets', { name: 'Sales EU' }),
        'POST /api/v1/piece-sets/:id': write('POST', `/api/v1/piece-sets/${sales.id}`, { name: 'Sales West', key: 'sales-west' }),
        'DELETE /api/v1/piece-sets/:id': write('DELETE', `/api/v1/piece-sets/${sales.id}`),
        'POST /api/v1/piece-sets/:id/duplicate': write('POST', `/api/v1/piece-sets/${sales.id}/duplicate`, { name: 'Sales EU' }),
        'POST /api/v1/piece-sets/:id/projects': write('POST', `/api/v1/piece-sets/${sales.id}/projects`, { projectIds: [northwind.id] }),
        'DELETE /api/v1/piece-sets/:id/projects/:projectId': write('DELETE', `/api/v1/piece-sets/${sales.id}/projects/${acme.id}`),
        'DELETE /api/v1/pieces/:id': write('DELETE', `/api/v1/pieces/${piece.id}`),
        'POST /api/v1/global-connections/:id': write('POST', `/api/v1/global-connections/${connection.id}`, { displayName: 'Slack – Sales team' }),
        'DELETE /api/v1/global-connections/:id': write('DELETE', `/api/v1/global-connections/${connection.id}`),
        'DELETE /api/v1/api-keys/:id': write('DELETE', `/api/v1/api-keys/${apiKey.id}`),
        'DELETE /api/v1/signing-keys/:id': write('DELETE', `/api/v1/signing-keys/${signingKey.id}`),
        'DELETE /api/v1/oauth-apps/:id': write('DELETE', `/api/v1/oauth-apps/${oauthApp.id}`),
        'DELETE /api/v1/event-destinations/:id': write('DELETE', `/api/v1/event-destinations/${destination.id}`),
        'DELETE /api/v1/secret-managers/cache': write('DELETE', '/api/v1/secret-managers/cache'),
        'POST /api/v1/worker-groups/assignments/projects': write('POST', '/api/v1/worker-groups/assignments/projects', { projects: [acme.id], workerGroupId: 'gpu' }),
        'POST /api/v1/worker-groups/assignments/flows': write('POST', '/api/v1/worker-groups/assignments/flows', { flows: [flow.id], workerGroupId: 'gpu' }),
        'POST /api/v1/worker-groups/assignments/move-all': write('POST', '/api/v1/worker-groups/assignments/move-all', { from: 'cpu-heavy', to: null, scope: WorkerGroupScope.PROJECT }),
    }
}

function write(method: 'POST' | 'DELETE', path: string, body?: Record<string, unknown>): WriteCase {
    return body === undefined ? { method, path } : { method, path, body }
}

function textKeysOf(value: unknown): string[] {
    if (Array.isArray(value)) {
        return value.flatMap(textKeysOf)
    }
    if (typeof value !== 'object' || value === null) {
        return []
    }
    const own = 'key' in value && typeof value.key === 'string' ? [value.key] : []
    return [...own, ...Object.values(value).flatMap(textKeysOf)]
}

function tierRow(fields: Record<string, unknown>): { id: string } & Record<string, unknown> {
    return { id: apId(), created: now(), updated: now(), platformId: ctx.platform.id, description: null, isDefault: false, isFast: false, thinkingBudget: null, ...fields }
}

function now(): string {
    return new Date().toISOString()
}

const ROUTES = [
    'POST /api/v1/platforms/:id', 'POST /api/v1/platform-configurations',
    'POST /api/v1/ai-providers/:id', 'POST /api/v1/ai-providers/:id/recheck', 'POST /api/v1/ai-providers/:id/refresh-models', 'DELETE /api/v1/ai-providers/:id',
    'POST /api/v1/platform-model-tiers', 'POST /api/v1/platform-model-tiers/reorder', 'POST /api/v1/platform-model-tiers/:id', 'DELETE /api/v1/platform-model-tiers/:id',
    'POST /api/v1/ai-tools/:id', 'DELETE /api/v1/ai-tools/:id',
    'POST /api/v1/projects', 'POST /api/v1/projects/:id', 'DELETE /api/v1/projects/:id', 'POST /api/v1/personal-projects/create-missing',
    'POST /api/v1/piece-sets', 'POST /api/v1/piece-sets/:id', 'DELETE /api/v1/piece-sets/:id', 'POST /api/v1/piece-sets/:id/duplicate',
    'POST /api/v1/piece-sets/:id/projects', 'DELETE /api/v1/piece-sets/:id/projects/:projectId', 'DELETE /api/v1/pieces/:id',
    'POST /api/v1/global-connections/:id', 'DELETE /api/v1/global-connections/:id', 'DELETE /api/v1/api-keys/:id', 'DELETE /api/v1/signing-keys/:id',
    'DELETE /api/v1/oauth-apps/:id', 'DELETE /api/v1/event-destinations/:id', 'DELETE /api/v1/secret-managers/cache',
]

const WORKER_ROUTES = [
    'POST /api/v1/worker-groups/assignments/projects', 'POST /api/v1/worker-groups/assignments/flows', 'POST /api/v1/worker-groups/assignments/move-all',
]

const KNOWN_KEYS = new Set<string>(Object.values(adminChangeText))

const FULL_PLAN = {
    apiKeysEnabled: true, managePiecesEnabled: true, customPiecesEnabled: true, aiProvidersEnabled: true, embeddingEnabled: true, globalConnectionsEnabled: true,
    eventStreamingEnabled: true, secretManagersEnabled: true, projectRolesEnabled: true, billedTeamProjectsLimit: null,
}

type WriteCase = { method: 'POST' | 'DELETE', path: string, body?: Record<string, unknown>, query?: Record<string, string> }
