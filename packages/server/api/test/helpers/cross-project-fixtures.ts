import { apId, Permission, RoleType } from '@activepieces/core-utils'
import { Flow, FlowStatus, FlowVersionState, PlatformRole, PrincipalType, Project, ProjectType, Table, UserIdentityProvider } from '@activepieces/shared'
import { generateMockToken } from './auth'
import { db } from './db'
import { createMockField, createMockFlow, createMockFlowVersion, createMockPieceTrigger, createMockProject, createMockProjectMember, createMockProjectRole, createMockRecord, createMockTable, mockBasicUser } from './mocks'
import { TestContext } from './test-context'

async function saveProject({ ctx, displayName, type, ownerId }: SaveProjectParams): Promise<Project> {
    const project = createMockProject({
        platformId: ctx.platform.id,
        ownerId: ownerId ?? ctx.user.id,
        displayName,
        type: type ?? ProjectType.TEAM,
    })
    await db.save('project', project)
    return project
}

async function saveFlow({ projectId, displayName, status, triggerInput }: SaveFlowParams): Promise<Flow> {
    const flow = createMockFlow({ projectId, status: status ?? FlowStatus.DISABLED })
    await db.save('flow', flow)
    const trigger = createMockPieceTrigger({ pieceName: '@activepieces/piece-webhook', triggerName: 'catch_webhook' })
    await db.save('flow_version', createMockFlowVersion({
        flowId: flow.id,
        displayName,
        state: FlowVersionState.DRAFT,
        trigger: { ...trigger, settings: { ...trigger.settings, input: triggerInput ?? {} } },
    }))
    return flow
}

async function saveTable({ projectId, name }: SaveTableParams): Promise<Table> {
    const table = { ...createMockTable({ projectId }), name }
    await db.save('table', table)
    return table
}

async function saveRecords({ projectId, tableId, count }: SaveRecordsParams): Promise<void> {
    const records = Array.from({ length: count }, () => createMockRecord({ projectId, tableId }))
    await db.save('record', records)
}

async function saveFields({ projectId, tableId, fields }: SaveFieldsParams): Promise<void> {
    await db.save('field', fields.map(({ name, position }) => ({ ...createMockField({ projectId, tableId }), name, position })))
}

async function userToken({ ctx, embedded, permissions, projectId }: UserTokenParams): Promise<string> {
    const { mockUser } = await mockBasicUser({
        userIdentity: { provider: embedded ? UserIdentityProvider.JWT : UserIdentityProvider.EMAIL, verified: true },
        user: { platformId: ctx.platform.id, platformRole: PlatformRole.MEMBER },
    })
    if (permissions.length > 0) {
        const role = createMockProjectRole({
            platformId: ctx.platform.id,
            name: `embed-role-${apId()}`,
            permissions,
            type: RoleType.CUSTOM,
        })
        await db.save('project_role', role)
        await db.save('project_member', createMockProjectMember({
            userId: mockUser.id,
            platformId: ctx.platform.id,
            projectId: projectId ?? ctx.project.id,
            projectRoleId: role.id,
        }))
    }
    return generateMockToken({
        id: mockUser.id,
        type: PrincipalType.USER,
        platform: { id: ctx.platform.id },
    })
}

export const crossProjectFixtures = {
    saveProject,
    saveFlow,
    saveTable,
    saveRecords,
    saveFields,
    userToken,
}

type SaveProjectParams = {
    ctx: TestContext
    displayName: string
    type?: ProjectType
    ownerId?: string
}

type SaveFlowParams = {
    projectId: string
    displayName: string
    status?: FlowStatus
    triggerInput?: Record<string, unknown>
}

type SaveTableParams = {
    projectId: string
    name: string
}

type SaveRecordsParams = {
    projectId: string
    tableId: string
    count: number
}

type SaveFieldsParams = {
    projectId: string
    tableId: string
    fields: { name: string, position: number }[]
}

type UserTokenParams = {
    ctx: TestContext
    embedded: boolean
    permissions: Permission[]
    projectId?: string
}
