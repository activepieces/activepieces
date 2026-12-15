import { adminChangeMeaning, AdminChangeSummary, adminChangeText, AIProviderName, apId } from '@activepieces/core-utils'
import { AiToolCapability, AiToolProvider, FlowTriggerType, PackageType, PieceType, ProjectType } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { encryptUtils } from '../../../../src/app/helper/encryption'
import { adminChange } from '../../../../src/app/mcp/platform-admin/admin-change/admin-change'
import { platformAdminApi } from '../../../../src/app/mcp/platform-admin/platform-admin-api'
import { platformAdminWrites } from '../../../../src/app/mcp/platform-admin/platform-admin-tools'
import { db } from '../../../helpers/db'
import { createMockApiKey, createMockFlow, createMockFlowVersion, createMockPieceMetadata, createMockProject, mockAndSaveAIProvider } from '../../../helpers/mocks'
import { createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance
let ctx: TestContext

beforeAll(async () => {
    app = await setupTestEnvironment()
})

beforeEach(async () => {
    ctx = await createTestContext(app, { plan: { apiKeysEnabled: true, managePiecesEnabled: true, aiProvidersEnabled: true } })
})

describe('describing a platform admin write before asking', () => {
    it('blocks project plan fields the server silently ignores', async () => {
        const described = await describeWrite({ method: 'POST', path: `/api/v1/projects/${ctx.project.id}`, body: { plan: { pieces: ['@activepieces/piece-slack'], piecesFilterType: 'ALLOWED' } } })
        expect(refusalText(described)).toContain('have no effect')
    })

    it('refuses to rename a personal project, which the server would silently skip', async () => {
        const personal = createMockProject({ platformId: ctx.platform.id, ownerId: ctx.user.id, type: ProjectType.PERSONAL, displayName: 'Mo’s project' })
        await db.save('project', personal)
        const described = await describeWrite({ method: 'POST', path: `/api/v1/projects/${personal.id}`, body: { displayName: 'Renamed' } })
        expect(refusalText(described)).toContain('can\'t be renamed')
    })

    it('describes a rename by names, from the current value, without running it', async () => {
        const described = await describeWrite({ method: 'POST', path: `/api/v1/projects/${ctx.project.id}`, body: { displayName: 'Northwind Ops' } })
        const summary = summaryOf(described)
        expect(summary.headline).toEqual({ key: adminChangeText.renameProject, params: { project: ctx.project.displayName, name: 'Northwind Ops' } })
        expect(summary.groups[0].rows[0]).toMatchObject({ from: { type: 'text', text: ctx.project.displayName }, to: { type: 'text', text: 'Northwind Ops' } })
        expect(JSON.stringify(summary)).not.toContain(ctx.project.id)
        expect(await db.findOneBy('project', { id: ctx.project.id })).toMatchObject({ displayName: ctx.project.displayName })
    })

    it('refuses a change that changes nothing', async () => {
        const described = await describeWrite({ method: 'POST', path: `/api/v1/projects/${ctx.project.id}`, body: { displayName: ctx.project.displayName } })
        expect(refusalText(described)).toContain('Nothing would change')
    })

    it('refuses theme colors that would wipe colors the admin pages cannot set back', async () => {
        await db.update('platform', ctx.platform.id, { themeColors: { primary: { dark: '#4c2bb0' }, status: { danger: '#dc2626' } } })
        const wipes = await describeWrite({ method: 'POST', path: `/api/v1/platforms/${ctx.platform.id}`, body: { themeColors: { status: { danger: '#991b1b' } } } })
        expect(refusalText(wipes)).toContain('themeColors replaces every theme color')

        const keeps = summaryOf(await describeWrite({ method: 'POST', path: `/api/v1/platforms/${ctx.platform.id}`, body: { themeColors: { primary: { dark: '#4c2bb0' }, status: { danger: '#991b1b' } } } }))
        expect(keeps.headline.key).toBe(adminChangeText.changeColors)
        expect(keeps.groups[0].rows).toEqual([{ label: { key: adminChangeText.dangerColor }, from: { type: 'color', hex: '#dc2626' }, to: { type: 'color', hex: '#991b1b' } }])
    })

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

    it('refuses deleting a default project only when project roles are on, like the route', async () => {
        const roles = await createTestContext(app, { plan: { projectRolesEnabled: true } })
        await db.update('project', roles.project.id, { isDefault: true })
        const refused = await platformAdminWrites.describe({ userId: roles.user.id, toolInput: { method: 'DELETE', path: `/api/v1/projects/${roles.project.id}` }, log: app.log })
        expect(refusalText(refused)).toContain('default projects')
        const noRoles = await createTestContext(app, { plan: { projectRolesEnabled: false } })
        await db.update('project', noRoles.project.id, { isDefault: true })
        const described = await platformAdminWrites.describe({ userId: noRoles.user.id, toolInput: { method: 'DELETE', path: `/api/v1/projects/${noRoles.project.id}` }, log: app.log })
        expect(summaryOf(described).risk).toBe('destructive')
    })

    it('leads a key delete with what stops working, then the tiers it empties, in plain tier names', async () => {
        const deleted = await mockAndSaveAIProvider({ platformId: ctx.platform.id, provider: AIProviderName.OPENAI })
        const other = await mockAndSaveAIProvider({ platformId: ctx.platform.id, provider: AIProviderName.ANTHROPIC })
        await db.save('platform_model_tier', [
            tierRow({ name: 'Smart', emoji: '🧠', position: 0, isDefault: true, entries: [{ configId: other.id, modelId: 'claude' }, { configId: deleted.id, modelId: 'gpt' }] }),
            tierRow({ name: 'Fast', emoji: '⚡', position: 1, isFast: true, entries: [{ configId: deleted.id, modelId: 'gpt' }] }),
        ])
        const summary = summaryOf(await describeWrite({ method: 'DELETE', path: `/api/v1/ai-providers/${deleted.id}` }))
        expect(summary.warning).toBe(true)
        expect(summary.consequences).toEqual([
            { key: adminChangeText.keyUsersFail },
            { key: adminChangeText.keyEmptiesTiers, params: { count: 1, tiers: 'Fast', replacement: 'Smart' } },
            { key: adminChangeText.keyLeavesTiers, params: { tiers: 'Smart' } },
        ])
    })

    it('shows no warning when a delete affects nothing', async () => {
        const set = { id: apId(), platformId: ctx.platform.id, name: 'Sales', key: 'sales', isDefault: false, generatedForProjectId: null }
        await db.save('piece_set', set)
        const summary = summaryOf(await describeWrite({ method: 'DELETE', path: `/api/v1/piece-sets/${set.id}` }))
        expect(summary.consequences).toEqual([{ key: adminChangeText.setProjectsMove, params: { count: 0 } }])
        expect(summary.warning).toBe(false)
    })

    it('gives the same 404 the real call would for a missing target', async () => {
        const described = await describeWrite({ method: 'DELETE', path: '/api/v1/projects/aaaaaaaaaaaaaaaaaaaaa' })
        expect(refusalText(described)).toMatch(/^HTTP 404/)
    })

    it('gives the plan refusal before any card when the plan lacks the feature', async () => {
        const noKeys = await createTestContext(app, { plan: { apiKeysEnabled: false } })
        const key = createMockApiKey({ platformId: noKeys.platform.id, displayName: 'Zapier sync' })
        await db.save('api_key', key)
        const described = await platformAdminWrites.describe({ userId: noKeys.user.id, toolInput: { method: 'DELETE', path: `/api/v1/api-keys/${key.id}` }, log: app.log })
        expect(refusalText(described)).toMatch(/^HTTP 402/)
        expect(blockedOf(described)).toEqual({ key: adminChangeText.blockedByPlan })
    })

    it('gives the plan refusal before a card that turns personal projects off', async () => {
        const noRoles = await createTestContext(app, { plan: { projectRolesEnabled: false } })
        await db.update('platform', noRoles.platform.id, { autoCreatePersonalProjects: true })
        const described = await platformAdminWrites.describe({ userId: noRoles.user.id, toolInput: { method: 'POST', path: `/api/v1/platforms/${noRoles.platform.id}`, body: { autoCreatePersonalProjects: false } }, log: app.log })
        expect(refusalText(described)).toMatch(/^HTTP 402/)
        expect(blockedOf(described)).toEqual({ key: adminChangeText.blockedByPlan })
    })

    it('shows piece picker tab order and tab icon changes', async () => {
        const tabs = [
            { id: 'explore', kind: 'BUILTIN', builtinTab: 'EXPLORE', hidden: false },
            { id: 'crm', kind: 'CUSTOM', title: 'CRM', icon: 'users', hidden: false, pieceNames: [] },
        ]
        await db.update('platform', ctx.platform.id, { pieceSelectorConfig: { tabs } })
        const path = `/api/v1/platforms/${ctx.platform.id}`
        const reordered = summaryOf(await describeWrite({ method: 'POST', path, body: { pieceSelectorConfig: { tabs: [tabs[1], tabs[0]] } } }))
        expect(reordered.groups[0].rows).toEqual([{ label: { key: adminChangeText.tabOrder }, from: { type: 'list', items: [{ key: adminChangeText.tabExplore }, 'CRM'], total: 2 }, to: { type: 'list', items: ['CRM', { key: adminChangeText.tabExplore }], total: 2 } }])
        const icon = summaryOf(await describeWrite({ method: 'POST', path, body: { pieceSelectorConfig: { tabs: [tabs[0], { ...tabs[1], icon: 'star' }] } } }))
        expect(icon.groups[0].rows).toEqual([{ label: { key: adminChangeText.tabIcon, params: { tab: 'CRM' } }, from: { type: 'text', text: 'users' }, to: { type: 'text', text: 'star' } }])
    })

    it('refuses renaming the Activepieces key, which the server would skip', async () => {
        const key = await mockAndSaveAIProvider({ platformId: ctx.platform.id, provider: AIProviderName.ACTIVEPIECES })
        expect(refusalText(await describeWrite({ method: 'POST', path: `/api/v1/ai-providers/${key.id}`, body: { displayName: 'Renamed' } }))).toMatch(/^HTTP 400[\s\S]*Nothing to change/)
    })

    it('tells the AI an already done change is done, without asking it to retry', async () => {
        const described = await describeWrite({ method: 'POST', path: `/api/v1/projects/${ctx.project.id}`, body: { displayName: ctx.project.displayName } })
        expect(refusalText(described)).toContain('already done')
        expect(refusalText(described)).not.toContain('retry')
        expect(blockedOf(described)).toBeUndefined()
    })

    it('sends a fixable validation error back to the AI to fix, not as blocked', async () => {
        const fast = tierRow({ name: 'Fast', emoji: '⚡', position: 1, entries: [] })
        await db.save('platform_model_tier', [tierRow({ name: 'Smart', emoji: '🧠', position: 0, isDefault: true, isFast: true, entries: [] }), fast])
        const described = await describeWrite({ method: 'POST', path: `/api/v1/platform-model-tiers/${fast.id}`, body: { name: 'Smart' } })
        expect(refusalText(described)).toMatch(/^HTTP 409[\s\S]*already exists[\s\S]*fix this and retry once/)
        expect(blockedOf(described)).toBeUndefined()
    })

    it('gives the plan limit refusal before a create project card', async () => {
        const full = await createTestContext(app, { plan: { billedTeamProjectsLimit: 1 } })
        const described = await platformAdminWrites.describe({ userId: full.user.id, toolInput: { method: 'POST', path: '/api/v1/projects', body: { displayName: 'Marketing Ops' } }, log: app.log })
        expect(refusalText(described)).toMatch(/^HTTP 402[\s\S]*Maximum limit of 1 team project/)
    })

    it('refuses deleting a custom piece that flows use, and says every version goes when none do', async () => {
        const [used, unused] = ['@acme/piece-crm', '@acme/piece-erp'].map((name) => ['0.1.0', '0.2.0'].map((version) => createMockPieceMetadata({ name, displayName: 'Acme', version, platformId: ctx.platform.id, pieceType: PieceType.CUSTOM, packageType: PackageType.REGISTRY })))
        await db.save('piece_metadata', [...used, ...unused])
        const flow = createMockFlow({ projectId: ctx.project.id })
        await db.save('flow', flow)
        await db.save('flow_version', createMockFlowVersion({ flowId: flow.id, displayName: 'Daily sync', trigger: { type: FlowTriggerType.PIECE, name: 'trigger', valid: true, displayName: 'Trigger', settings: { pieceName: used[0].name, pieceVersion: '0.1.0', input: {}, propertySettings: {}, triggerName: 'new_lead' } } }))

        const inUse = await describeWrite({ method: 'DELETE', path: `/api/v1/pieces/${used[0].id}` })
        expect(refusalText(inUse)).toMatch(/^HTTP 409[\s\S]*Daily sync/)
        expect(blockedOf(inUse)).toEqual({ key: adminChangeText.blockedInUse, params: { count: 1 } })
        const summary = summaryOf(await describeWrite({ method: 'DELETE', path: `/api/v1/pieces/${unused[0].id}` }))
        expect(summary.headline).toEqual({ key: adminChangeText.deletePiece, params: { piece: 'Acme' } })
        expect(summary.consequences).toEqual([{ key: adminChangeText.pieceVersionsGone, params: { count: 2 } }])
    })

    it('refuses a capability write that sends no on or off', async () => {
        const id = apId()
        await db.save('ai_tool_config', { id, created: new Date().toISOString(), updated: new Date().toISOString(), platformId: ctx.platform.id, capability: AiToolCapability.WEB_SEARCH, provider: AiToolProvider.AI_PROVIDER, auth: { iv: 'x', data: 'y' }, config: null, enabled: true })
        expect(refusalText(await describeWrite({ method: 'POST', path: `/api/v1/ai-tools/${id}`, body: {} }))).toMatch(/^HTTP 400[\s\S]*Nothing to change/)
    })

    it('says a web scraping reset leaves no fallback, and a web search reset falls back to the AI provider', async () => {
        const scrape = apId()
        const search = apId()
        const row = { created: new Date().toISOString(), updated: new Date().toISOString(), platformId: ctx.platform.id, auth: await encryptUtils.encryptObject({ apiKey: 'k' }), config: null, enabled: true }
        await db.save('ai_tool_config', [{ ...row, id: scrape, capability: AiToolCapability.WEB_SCRAPING, provider: AiToolProvider.FIRECRAWL }, { ...row, id: search, capability: AiToolCapability.WEB_SEARCH, provider: AiToolProvider.TAVILY }])
        expect(summaryOf(await describeWrite({ method: 'DELETE', path: `/api/v1/ai-tools/${scrape}` })).consequences).toEqual([{ key: adminChangeText.capabilityNoFallback }])
        expect(summaryOf(await describeWrite({ method: 'DELETE', path: `/api/v1/ai-tools/${search}` })).consequences).toEqual([{ key: adminChangeText.capabilityBackToDefault }])
    })

    it('keeps the meaning of a key revoke while the key keeps being used', async () => {
        const key = createMockApiKey({ platformId: ctx.platform.id, displayName: 'Zapier sync' })
        await db.save('api_key', key)
        const input = { method: 'DELETE', path: `/api/v1/api-keys/${key.id}` }
        const asked = summaryOf(await describeWrite(input))
        await db.update('api_key', key.id, { lastUsedAt: new Date().toISOString() })
        expect(adminChangeMeaning(summaryOf(await describeWrite(input)))).toEqual(adminChangeMeaning(asked))
    })

    it('sends mixed or large changes back to the AI to split, instead of one big card', async () => {
        const mixed = await describeWrite({ method: 'POST', path: `/api/v1/platforms/${ctx.platform.id}`, body: { name: 'Northwind Cloud', primaryColor: '#2563eb', autoCreatePersonalProjects: true } })
        expect(refusalText(mixed)).toMatch(/^HTTP 400[\s\S]*separate calls/)
        await db.update('platform', ctx.platform.id, { themeColors: { status: { danger: '#dc2626', warning: '#f59e0b', success: '#16a34a' } } })
        const fourColors = await describeWrite({ method: 'POST', path: `/api/v1/platforms/${ctx.platform.id}`, body: { primaryColor: '#2563eb', themeColors: { status: { danger: '#991b1b', warning: '#b45309', success: '#15803d' } } } })
        expect(refusalText(fourColors)).toMatch(/^HTTP 400[\s\S]*at most 3/)
        await db.save('platform_model_tier', [tierRow({ name: 'Smart', emoji: '🧠', position: 0, isDefault: true, isFast: true, entries: [] })])
        const settings = await describeWrite({ method: 'POST', path: '/api/v1/platform-configurations', body: { isProductTelemetryEnabled: true, isInfraSetupTelemetryEnabled: false, maxBarrierSignals: 7, aiSpecificModelsVisible: false } })
        expect(refusalText(settings)).toMatch(/^HTTP 400[\s\S]*at most 3/)
    })

    it('refuses a key scope that would break a tier, before any card', async () => {
        const plan = await createTestContext(app, { plan: { aiProvidersEnabled: true } })
        const key = await mockAndSaveAIProvider({ platformId: plan.platform.id, provider: AIProviderName.OPENAI })
        await db.save('platform_model_tier', [{ ...tierRow({ name: 'Smart', emoji: '🧠', position: 0, isDefault: true, isFast: true, entries: [{ configId: key.id, modelId: 'gpt-5' }] }), platformId: plan.platform.id }])
        const described = await platformAdminWrites.describe({ userId: plan.user.id, toolInput: { method: 'POST', path: `/api/v1/ai-providers/${key.id}`, body: { displayName: 'Prod', modelScope: 'selected', modelIds: ['gpt-5-mini'] } }, log: app.log })
        expect(refusalText(described)).toMatch(/^HTTP 409[\s\S]*used by tiers: Smart/)
    })

    it('shows a piece set key change on the card', async () => {
        const set = { id: apId(), platformId: ctx.platform.id, name: 'Sales', key: 'sales', isDefault: false, generatedForProjectId: null }
        await db.save('piece_set', set)
        const summary = summaryOf(await describeWrite({ method: 'POST', path: `/api/v1/piece-sets/${set.id}`, body: { key: 'sales-eu' } }))
        expect(summary.groups[0].rows).toEqual([{ label: { key: adminChangeText.pieceSetKey }, from: { type: 'text', text: 'sales' }, to: { type: 'text', text: 'sales-eu' } }])
    })

    it('shows a piece set change that only flips access for pieces installed later', async () => {
        const set = { id: apId(), platformId: ctx.platform.id, name: 'Sales', key: 'sales', isDefault: false, generatedForProjectId: null }
        await db.save('piece_set', set)
        const summary = summaryOf(await describeWrite({ method: 'POST', path: `/api/v1/piece-sets/${set.id}`, body: { pieces: { mode: 'exclude_all', exceptions: [] } } }))
        expect(summary.groups[0].rows).toEqual([{ label: { key: adminChangeText.newPieces }, from: { type: 'label', label: { key: adminChangeText.valueShown } }, to: { type: 'label', label: { key: adminChangeText.valueHidden } } }])
    })

    it('shows a piece set action swap that keeps the same count', async () => {
        const set = { id: apId(), platformId: ctx.platform.id, name: 'Sales', key: 'sales', isDefault: false, generatedForProjectId: null }
        await db.save('piece_set', set)
        await db.update('piece_set', set.id, { config: { pieces: { mode: 'include_all', exceptions: [] }, selectedActions: { '@activepieces/piece-slack': ['send_message'] }, selectedTriggers: {}, requiredActions: { mode: 'any', actions: {} } } })
        const summary = summaryOf(await describeWrite({ method: 'POST', path: `/api/v1/piece-sets/${set.id}`, body: { actions: { '@activepieces/piece-slack': { mode: 'selected', selected: ['send_dm'] } } } }))
        expect(summary.groups[0].rows).toHaveLength(1)
        expect(summary.groups[0].rows[0].to).toEqual({ type: 'label', label: { key: adminChangeText.valueSwappedActions, params: { count: 1 } } })
    })

    it('shows clearing a tier description', async () => {
        const tier = tierRow({ name: 'Smart', emoji: '🧠', position: 0, isDefault: true, isFast: true, description: 'Best answers', entries: [] })
        await db.save('platform_model_tier', [tier])
        const summary = summaryOf(await describeWrite({ method: 'POST', path: `/api/v1/platform-model-tiers/${tier.id}`, body: { description: null } }))
        expect(summary.groups[0].rows[0].to).toEqual({ type: 'label', label: { key: adminChangeText.valueNotSet } })
    })

    it('refuses a tier reorder that leaves out a live tier, before any card', async () => {
        const smart = tierRow({ name: 'Smart', emoji: '🧠', position: 0, isDefault: true, entries: [] })
        const fast = tierRow({ name: 'Fast', emoji: '⚡', position: 1, isFast: true, entries: [] })
        await db.save('platform_model_tier', [smart, fast])
        expect(refusalText(await describeWrite({ method: 'POST', path: '/api/v1/platform-model-tiers/reorder', body: { tierIds: [fast.id] } }))).toMatch(/^HTTP 400[\s\S]*every tier exactly once/)
        expect(refusalText(await describeWrite({ method: 'POST', path: '/api/v1/platform-model-tiers/reorder', body: { tierIds: [fast.id, fast.id] } }))).toMatch(/^HTTP 400[\s\S]*every tier exactly once/)
    })

    it('refuses a tier delete that moves its users to the same tier, before any card', async () => {
        const smart = tierRow({ name: 'Smart', emoji: '🧠', position: 0, isDefault: true, entries: [] })
        const fast = tierRow({ name: 'Fast', emoji: '⚡', position: 1, isFast: true, entries: [] })
        await db.save('platform_model_tier', [smart, fast])
        expect(refusalText(await describeWrite({ method: 'DELETE', path: `/api/v1/platform-model-tiers/${fast.id}`, query: { replacedBy: fast.id } }))).toContain('cannot replace itself')
    })

    it('refuses reloading models for a key that has no model list, before any card', async () => {
        const key = await mockAndSaveAIProvider({ platformId: ctx.platform.id, provider: AIProviderName.OPENAI })
        expect(refusalText(await describeWrite({ method: 'POST', path: `/api/v1/ai-providers/${key.id}/refresh-models` }))).toContain('no model list to reload')
    })

    it('shows a piece picker section rename', async () => {
        const tab = { id: 'crm', kind: 'CUSTOM', title: 'CRM', hidden: false, sections: [{ id: 's1', title: 'Sales', pieceNames: [] }] }
        await db.update('platform', ctx.platform.id, { pieceSelectorConfig: { tabs: [tab] } })
        const renamed = summaryOf(await describeWrite({ method: 'POST', path: `/api/v1/platforms/${ctx.platform.id}`, body: { pieceSelectorConfig: { tabs: [{ ...tab, sections: [{ id: 's1', title: 'Deals', pieceNames: [] }] }] } } }))
        expect(renamed.groups[0].rows).toEqual([{ label: { key: adminChangeText.tabNamed, params: { tab: 'CRM' } }, from: { type: 'list', items: ['Sales'], total: 1 }, to: { type: 'list', items: ['Deals'], total: 1 } }])
    })

    it('has a change template for every write the chat can reach', () => {
        const missing = platformAdminApi.exposedRoutes()
            .filter((route) => route.method !== 'GET' && !adminChange.hasTemplate(route))
            .map((route) => `${route.method} ${route.url}`)
        expect(missing, 'Add a template in src/app/mcp/platform-admin/admin-change/ so the admin card can describe this write').toEqual([])
    })
})

function tierRow(fields: Record<string, unknown>): Record<string, unknown> {
    return { id: apId(), created: new Date().toISOString(), updated: new Date().toISOString(), platformId: ctx.platform.id, description: null, isDefault: false, isFast: false, thinkingBudget: null, ...fields }
}

async function describeWrite(toolInput: Record<string, unknown>): Promise<unknown> {
    return platformAdminWrites.describe({ userId: ctx.user.id, toolInput, log: app.log })
}

function summaryOf(described: unknown): AdminChangeSummary {
    return AdminChangeSummary.parse((described as { summary: unknown }).summary)
}

function blockedOf(described: unknown): unknown {
    const [, body] = refusalText(described).split('\n')
    return (JSON.parse(body) as { blocked?: unknown }).blocked
}

function refusalText(described: unknown): string {
    const { refusal } = described as { refusal?: { content: { text: string }[] } }
    return refusal?.content[0]?.text ?? JSON.stringify(described)
}
