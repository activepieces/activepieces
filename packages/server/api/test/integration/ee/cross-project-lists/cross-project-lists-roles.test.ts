import { Permission, RoleType } from '@activepieces/core-utils'
import { apId, DefaultProjectRole, Project } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { crossProjectFixtures } from '../../../helpers/cross-project-fixtures'
import { db } from '../../../helpers/db'
import { createMockProjectMember, createMockProjectRole } from '../../../helpers/mocks'
import { createMemberContext, createServiceContext, createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

describe('cross-project lists respect project roles', () => {
    it('lists only flows from projects whose role grants READ_FLOW', async () => {
        const { member, readable, withoutRole, notMember } = await setupMemberAcrossProjects({ rolePermissions: [Permission.READ_TABLE] })
        const readableFlow = await crossProjectFixtures.saveFlow({ projectId: readable.id, displayName: 'Readable' })
        await crossProjectFixtures.saveFlow({ projectId: withoutRole.id, displayName: 'Role lacks READ_FLOW' })
        await crossProjectFixtures.saveFlow({ projectId: notMember.id, displayName: 'Not a member' })

        const response = await member.get('/v1/flows')

        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(idsOf(response.json().data)).toEqual(new Set([readableFlow.id]))
    })

    it('lists only tables from projects whose role grants READ_TABLE', async () => {
        const { member, readable, withoutRole, notMember } = await setupMemberAcrossProjects({ rolePermissions: [Permission.READ_FLOW] })
        const readableTable = await crossProjectFixtures.saveTable({ projectId: readable.id, name: 'Readable' })
        await crossProjectFixtures.saveTable({ projectId: withoutRole.id, name: 'Role lacks READ_TABLE' })
        await crossProjectFixtures.saveTable({ projectId: notMember.id, name: 'Not a member' })

        const response = await member.get('/v1/tables')

        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(idsOf(response.json().data)).toEqual(new Set([readableTable.id]))
    })

    it('lists everything for a platform admin', async () => {
        const owner = await createTestContext(app, { plan: { projectRolesEnabled: true } })
        const second = await crossProjectFixtures.saveProject({ ctx: owner, displayName: 'Second' })
        const first = await crossProjectFixtures.saveFlow({ projectId: owner.project.id, displayName: 'First' })
        const other = await crossProjectFixtures.saveFlow({ projectId: second.id, displayName: 'Second' })

        const response = await owner.get('/v1/flows')

        expect(idsOf(response.json().data)).toEqual(new Set([first.id, other.id]))
    })

    it('keeps the per-project check when projectId is given', async () => {
        const { member, withoutRole, notMember } = await setupMemberAcrossProjects({ rolePermissions: [Permission.READ_TABLE] })

        const lacksRole = await member.get('/v1/flows', { projectId: withoutRole.id })
        const notAMember = await member.get('/v1/flows', { projectId: notMember.id })

        expect(lacksRole.statusCode).toBe(StatusCodes.FORBIDDEN)
        expect(notAMember.statusCode).toBe(StatusCodes.FORBIDDEN)
    })
})

describe('cross-project lists and non-user principals', () => {
    it('rejects an API key without projectId but serves one with projectId', async () => {
        const owner = await createTestContext(app, { plan: { projectRolesEnabled: true } })
        const service = await createServiceContext(app, owner)
        const flow = await crossProjectFixtures.saveFlow({ projectId: owner.project.id, displayName: 'Mine' })

        const without = await service.get('/v1/flows')
        const withProject = await service.get('/v1/flows', { projectId: owner.project.id })

        expect(without.statusCode).toBe(StatusCodes.FORBIDDEN)
        expect(withProject.statusCode).toBe(StatusCodes.OK)
        expect(idsOf(withProject.json().data)).toEqual(new Set([flow.id]))
    })

    it('refuses an embedded user without projectId even when a role grants the read', async () => {
        const owner = await createTestContext(app, { plan: { projectRolesEnabled: true } })
        const flow = await crossProjectFixtures.saveFlow({ projectId: owner.project.id, displayName: 'Mine' })
        await crossProjectFixtures.saveTable({ projectId: owner.project.id, name: 'Mine' })
        const token = await crossProjectFixtures.userToken({
            ctx: owner,
            embedded: true,
            permissions: [Permission.READ_FLOW, Permission.READ_TABLE],
        })
        const headers = { authorization: `Bearer ${token}` }

        const flowsWithout = await app.inject({ method: 'GET', url: '/api/v1/flows', headers })
        const tablesWithout = await app.inject({ method: 'GET', url: '/api/v1/tables', headers })
        const flowsWith = await app.inject({ method: 'GET', url: '/api/v1/flows', headers, query: { projectId: owner.project.id } })

        expect(flowsWithout.statusCode).toBe(StatusCodes.FORBIDDEN)
        expect(tablesWithout.statusCode).toBe(StatusCodes.FORBIDDEN)
        expect(flowsWith.statusCode).toBe(StatusCodes.OK)
        expect(idsOf(flowsWith.json().data)).toEqual(new Set([flow.id]))
    })
})

async function setupMemberAcrossProjects({ rolePermissions }: { rolePermissions: Permission[] }): Promise<MemberAcrossProjects> {
    const owner = await createTestContext(app, { plan: { projectRolesEnabled: true } })
    const member = await createMemberContext(app, owner, { projectRole: DefaultProjectRole.VIEWER })
    const withoutRole = await crossProjectFixtures.saveProject({ ctx: owner, displayName: 'Role without read' })
    const notMember = await crossProjectFixtures.saveProject({ ctx: owner, displayName: 'Not a member' })
    const limitedRole = createMockProjectRole({
        platformId: owner.platform.id,
        name: `limited-${apId()}`,
        type: RoleType.CUSTOM,
        permissions: rolePermissions,
    })
    await db.save('project_role', limitedRole)
    await db.save('project_member', createMockProjectMember({
        userId: member.user.id,
        platformId: owner.platform.id,
        projectId: withoutRole.id,
        projectRoleId: limitedRole.id,
    }))
    return { member, readable: owner.project, withoutRole, notMember }
}

function idsOf(rows: { id: string }[]): Set<string> {
    return new Set(rows.map((row) => row.id))
}

type MemberAcrossProjects = {
    member: TestContext
    readable: Project
    withoutRole: Project
    notMember: Project
}
