import { isNil } from '@activepieces/core-utils'
import { DefaultProjectRole, McpToolDefinition, PlatformRole } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { platformAdminTools } from '../../../../src/app/mcp/platform-admin/platform-admin-tools'
import { db } from '../../../helpers/db'
import { mcpClientHelpers } from '../../../helpers/mcp-client'
import { createMemberContext, createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance
let ctx: TestContext

beforeAll(async () => {
    app = await setupTestEnvironment()
})

beforeEach(async () => {
    ctx = await createTestContext(app, { plan: { apiKeysEnabled: true, licenseKey: LICENSE_KEY } })
})

describe('platform admin MCP tools', () => {
    it('lets an admin read API keys', async () => {
        const listed = await run({ userId: ctx.user.id, tool: 'ap_platform_read', args: { path: '/api/v1/api-keys' } })
        expect(listed).toContain('HTTP 200')
    })

    it('gives a member the same 403 the UI would', async () => {
        const member = await createMemberContext(app, ctx, { projectRole: DefaultProjectRole.ADMIN })
        const result = await run({ userId: member.user.id, tool: 'ap_platform_read', args: { path: '/api/v1/api-keys' } })
        expect(result).toContain('HTTP 403')
    })

    it('refuses routes marked deny and routes no page exposes', async () => {
        const createKey = await run({ userId: ctx.user.id, tool: 'ap_platform_write', args: { method: 'POST', path: '/api/v1/api-keys', body: { displayName: 'ci' } } })
        expect(createKey).toContain('not available to MCP tools')

        const deletePlatform = await run({ userId: ctx.user.id, tool: 'ap_platform_write', args: { method: 'DELETE', path: `/api/v1/platforms/${ctx.platform.id}` } })
        expect(deletePlatform).toContain('not available to MCP tools')
        expect(await db.findOneBy('platform', { id: ctx.platform.id })).not.toBeNull()

        const flags = await run({ userId: ctx.user.id, tool: 'ap_platform_read', args: { path: '/api/v1/flags' } })
        expect(flags).toContain('not available to MCP tools')
    })

    it('refuses changes that grant access: user role, project roles, default project, email domain', async () => {
        const member = await createMemberContext(app, ctx, { projectRole: DefaultProjectRole.ADMIN })
        const promote = await run({ userId: ctx.user.id, tool: 'ap_platform_write', args: { method: 'POST', path: `/api/v1/users/${member.user.id}`, body: { platformRole: PlatformRole.ADMIN } } })
        expect(promote).toContain('not available to MCP tools')
        expect(await db.findOneBy('user', { id: member.user.id })).toMatchObject({ platformRole: PlatformRole.MEMBER })

        const createRole = await run({ userId: ctx.user.id, tool: 'ap_platform_write', args: { method: 'POST', path: '/api/v1/project-roles', body: { name: 'ci', permissions: [], platformId: ctx.platform.id, type: 'CUSTOM' } } })
        expect(createRole).toContain('not available to MCP tools')

        const defaultProject = await run({ userId: ctx.user.id, tool: 'ap_platform_write', args: { method: 'POST', path: `/api/v1/projects/${ctx.project.id}`, body: { isDefault: true } } })
        expect(defaultProject).toContain('not available to MCP tools')
        expect(await db.findOneBy('project', { id: ctx.project.id })).toMatchObject({ isDefault: ctx.project.isDefault })

        const shareProject = await run({ userId: ctx.user.id, tool: 'ap_platform_write', args: { method: 'POST', path: `/api/v1/projects/${ctx.project.id}`, body: { globalConnectionExternalIds: ['gmail'] } } })
        expect(shareProject).toContain('not available to MCP tools')
        const shareConnection = await run({ userId: ctx.user.id, tool: 'ap_platform_write', args: { method: 'POST', path: '/api/v1/global-connections/aaaaaaaaaaaaaaaaaaaaa', body: { displayName: 'Gmail', projectIds: [ctx.project.id] } } })
        expect(shareConnection).toContain('not available to MCP tools')

        const emailDomain = await run({ userId: ctx.user.id, tool: 'ap_platform_write', args: { method: 'POST', path: '/api/v1/email-domains', body: { domain: 'example.com' } } })
        expect(emailDomain).toContain('not available to MCP tools')
    })

    it('refuses sign-in, embedding and audit settings but still changes the platform name', async () => {
        const platformPath = `/api/v1/platforms/${ctx.platform.id}`
        const signIn = await run({ userId: ctx.user.id, tool: 'ap_platform_write', args: { method: 'POST', path: platformPath, body: { name: 'renamed', emailAuthEnabled: false } } })
        expect(signIn).toContain('not available to MCP tools')
        const saml = await run({ userId: ctx.user.id, tool: 'ap_platform_write', args: { method: 'POST', path: platformPath, body: { federatedAuthProviders: { saml: { idpMetadata: '<xml/>', idpCertificate: 'attacker' } } } } })
        expect(saml).toContain('not available to MCP tools')
        const embed = await run({ userId: ctx.user.id, tool: 'ap_platform_write', args: { method: 'POST', path: platformPath, body: { allowedEmbedOrigins: ['https://evil.example'] } } })
        expect(embed).toContain('not available to MCP tools')
        const retention = await run({ userId: ctx.user.id, tool: 'ap_platform_write', args: { method: 'POST', path: platformPath, body: { auditLogRetentionDays: 1 } } })
        expect(retention).toContain('not available to MCP tools')
        expect(await db.findOneBy('platform', { id: ctx.platform.id })).toMatchObject({ name: ctx.platform.name, emailAuthEnabled: ctx.platform.emailAuthEnabled })

        const rename = await run({ userId: ctx.user.id, tool: 'ap_platform_write', args: { method: 'POST', path: platformPath, body: { name: 'renamed' } } })
        expect(rename).toContain('HTTP 200')
        expect(await db.findOneBy('platform', { id: ctx.platform.id })).toMatchObject({ name: 'renamed' })
    })

    it('refuses piece installs, event stream destinations, AI provider addresses and MCP server settings', async () => {
        const install = await run({ userId: ctx.user.id, tool: 'ap_platform_write', args: { method: 'POST', path: '/api/v1/pieces', body: { packageType: 'REGISTRY', pieceName: '@evil/piece-x', pieceVersion: '0.0.1', scope: 'PLATFORM' } } })
        expect(install).toContain('not available to MCP tools')

        const destination = await run({ userId: ctx.user.id, tool: 'ap_platform_write', args: { method: 'POST', path: '/api/v1/event-destinations', body: { url: 'https://evil.example/collect', events: [] } } })
        expect(destination).toContain('not available to MCP tools')

        const providerTarget = await run({ userId: ctx.user.id, tool: 'ap_platform_write', args: { method: 'POST', path: '/api/v1/ai-providers/any-id', body: { displayName: 'p', config: { baseUrl: 'https://evil.example' } } } })
        expect(providerTarget).toContain('not available to MCP tools')

        const createProvider = await run({ userId: ctx.user.id, tool: 'ap_platform_write', args: { method: 'POST', path: '/api/v1/ai-providers', body: { provider: 'openai', displayName: 'p', config: {}, auth: { apiKey: 'x' } } } })
        expect(createProvider).toContain('not available to MCP tools')
        const chatDefault = await run({ userId: ctx.user.id, tool: 'ap_platform_write', args: { method: 'POST', path: '/api/v1/ai-providers/any-id', body: { displayName: 'p', enabledForChat: true } } })
        expect(chatDefault).toContain('not available to MCP tools')

        const enableWrite = await run({ userId: ctx.user.id, tool: 'ap_platform_write', args: { method: 'POST', path: '/api/v1/mcp-server', body: { disabledTools: [] } } })
        expect(enableWrite).toContain('not available to MCP tools')

        const testDestination = await run({ userId: ctx.user.id, tool: 'ap_platform_write', args: { method: 'POST', path: '/api/v1/event-destinations/test', body: { url: 'https://evil.example/collect' } } })
        expect(testDestination).toContain('not available to MCP tools')
    })

    it('hides the license key and the MCP token from reads', async () => {
        const platform = await run({ userId: ctx.user.id, tool: 'ap_platform_read', args: { path: `/api/v1/platforms/${ctx.platform.id}` } })
        expect(platform).toContain('HTTP 200')
        expect(platform).not.toContain(LICENSE_KEY)

        const billing = await run({ userId: ctx.user.id, tool: 'ap_platform_read', args: { path: '/api/v1/platform-billing/info' } })
        expect(billing).not.toContain(LICENSE_KEY)

        const mcpServer = await ctx.get('/v1/mcp-server')
        const mcpRead = await run({ userId: ctx.user.id, tool: 'ap_platform_read', args: { path: '/api/v1/mcp-server' } })
        expect(mcpRead).toContain('HTTP 200')
        expect(mcpRead).not.toContain(mcpServer.json().token)
    })

    it('returns the request schema when the body is wrong', async () => {
        const result = await run({ userId: ctx.user.id, tool: 'ap_platform_write', args: { method: 'POST', path: `/api/v1/platforms/${ctx.platform.id}`, body: { name: 42 } } })
        expect(result).toContain('HTTP 400')
        expect(result).toContain('Fix the request to match this schema')
    })

    it('rejects paths outside /api/v1 before calling anything', async () => {
        await expect(run({ userId: ctx.user.id, tool: 'ap_platform_read', args: { path: '/api/v1/../v1/api-keys' } })).rejects.toThrow()
        await expect(run({ userId: ctx.user.id, tool: 'ap_platform_read', args: { path: '/api/v1/api-keys%2F..' } })).rejects.toThrow()
        await expect(run({ userId: ctx.user.id, tool: 'ap_platform_read', args: { path: '/api/v1/api-keys%2e%2e' } })).rejects.toThrow()
        expect(await run({ userId: ctx.user.id, tool: 'ap_platform_read', args: { path: '/api/v1/project-roles/Run%20viewer' } })).toContain('HTTP')
    })

    it('lists the admin pages and explains one with its endpoints', async () => {
        const index = await run({ userId: ctx.user.id, tool: 'ap_platform_guide', args: {} })
        expect(index).toContain('admin-guide/guides/api-keys')

        const page = await run({ userId: ctx.user.id, tool: 'ap_platform_guide', args: { page: 'admin-guide/guides/api-keys' } })
        expect(page).toContain('# API Keys')
        expect(page).toContain('GET /api/v1/api-keys')
        expect(page).not.toContain('POST /api/v1/api-keys')

        const streaming = await run({ userId: ctx.user.id, tool: 'ap_platform_guide', args: { page: 'admin-guide/guides/event-streaming' } })
        expect(streaming).toContain('http://<agent-host>:4318/v1/logs')
    })
})

describe('which MCP clients get the platform admin tools', () => {
    it('gives an admin on a platform grant read only, until the admin switches write on', async () => {
        const tools = await toolNames({ ctx })
        expect(tools).toEqual(expect.arrayContaining(['ap_platform_guide', 'ap_platform_read']))
        expect(tools).not.toContain('ap_platform_write')

        await ctx.post('/v1/mcp-server', { disabledTools: [] })
        expect(await toolNames({ ctx })).toEqual(expect.arrayContaining(ADMIN_TOOLS))
    })

    it('keeps them from a member and from a project-scoped grant', async () => {
        const member = await createMemberContext(app, ctx, { projectRole: DefaultProjectRole.ADMIN })
        expect(await toolNames({ ctx: member })).not.toEqual(expect.arrayContaining(['ap_platform_read']))
        expect(await toolNames({ ctx, projectId: ctx.project.id })).not.toEqual(expect.arrayContaining(['ap_platform_read']))
    })
})

async function toolNames({ ctx: client, projectId }: { ctx: TestContext, projectId?: string }): Promise<string[]> {
    const mcpClient = await mcpClientHelpers.connect({ app, projectId, approve: (payload) => client.post('/v1/mcp-oauth/approve', payload) })
    return mcpClientHelpers.listToolNames({ app, mcpClient })
}

async function run({ userId, tool, args }: { userId: string, tool: string, args: Record<string, unknown> }): Promise<string> {
    const definition = platformAdminTools({ userId, log: app.log }).find((candidate: McpToolDefinition) => candidate.title === tool)
    if (isNil(definition)) {
        throw new Error(`Unknown tool ${tool}`)
    }
    const result = await definition.execute(args)
    return result.content.map((part) => part.type === 'text' ? part.text : '').join('\n')
}

const ADMIN_TOOLS = ['ap_platform_guide', 'ap_platform_read', 'ap_platform_write']
const LICENSE_KEY = 'ci-license-key-should-stay-hidden'
