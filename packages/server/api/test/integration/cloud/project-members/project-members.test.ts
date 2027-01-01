import { Permission, ProjectRole, RoleType } from '@activepieces/core-utils'
import { DefaultProjectRole, PlatformRole, PrincipalType, ProjectType, UpdateProjectMemberRoleRequestBody, UserStatus } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { generateMockToken } from '../../../helpers/auth'
import { db } from '../../../helpers/db'
import {
    createMockProject,
    createMockProjectMember,
    createMockProjectRole,
    mockAndSaveBasicSetup,
    mockAndSaveBasicSetupWithApiKey,
    mockBasicUser,
} from '../../../helpers/mocks'
import { describeRolePermissions } from '../../../helpers/permission-test'
import { createTestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance | null = null

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

describe('Project Member API', () => {
    describe('Update project member role', () => {
        it('should update a project role for a member', async () => {
            const ctx = await createTestContext(app!, {
                plan: { projectRolesEnabled: true, auditLogEnabled: false },
            })

            const projectRole = createMockProjectRole({
                platformId: ctx.platform.id,
                type: RoleType.CUSTOM,
                permissions: [Permission.WRITE_PROJECT_MEMBER],
            })
            await db.save('project_role', projectRole)

            const mockProjectMember = createMockProjectMember({
                platformId: ctx.platform.id,
                projectId: ctx.project.id,
                projectRoleId: projectRole.id,
                userId: ctx.user.id,
            })
            await db.save('project_member', mockProjectMember)

            const request: UpdateProjectMemberRoleRequestBody = {
                role: 'VIEWER',
            }

            const response = await ctx.post(`/v1/project-members/${mockProjectMember.id}`, request)
            expect(response?.statusCode).toBe(StatusCodes.OK)
        })

        it('should fail to update project role when user does not have permission', async () => {
            const { mockPlatform: mockPlatformOne, mockProject: mockProjectOne } = await mockAndSaveBasicSetup({
                plan: { projectRolesEnabled: true, auditLogEnabled: false },
            })

            const { mockUser: viewerUser } = await mockBasicUser({
                user: {
                    platformId: mockPlatformOne.id,
                    platformRole: PlatformRole.MEMBER,
                },
            })

            const mockProjectTwo = createMockProject({
                platformId: mockPlatformOne.id,
                ownerId: viewerUser.id,
            })
            await db.save('project', mockProjectTwo)

            const testToken = await generateMockToken({
                type: PrincipalType.USER,
                id: viewerUser.id,
                platform: { id: mockPlatformOne.id },
            })

            const projectRole = await db.findOneByOrFail<ProjectRole>('project_role', {
                name: DefaultProjectRole.VIEWER,
            })

            const mockProjectMember = createMockProjectMember({
                platformId: mockPlatformOne.id,
                projectId: mockProjectOne.id,
                projectRoleId: projectRole.id,
                userId: viewerUser.id,
            })
            await db.save('project_member', mockProjectMember)

            const request: UpdateProjectMemberRoleRequestBody = {
                role: DefaultProjectRole.ADMIN,
            }

            const response = await app?.inject({
                method: 'POST',
                url: `/api/v1/project-members/${mockProjectMember.id}`,
                body: request,
                headers: { authorization: `Bearer ${testToken}` },
            })

            expect(response?.statusCode).toBe(StatusCodes.FORBIDDEN)
        })

        it('should fail to update project role when user is admin of another project', async () => {
            const { mockProject: projectOne, mockPlatform } = await mockAndSaveBasicSetup({
                plan: { projectRolesEnabled: true, auditLogEnabled: false },
            })

            const { mockUser: adminOfProjectTwo } = await mockBasicUser({
                user: {
                    platformId: mockPlatform.id,
                    platformRole: PlatformRole.MEMBER,
                },
            })

            const projectTwo = createMockProject({
                ownerId: adminOfProjectTwo.id,
                platformId: mockPlatform.id,
            })
            await db.save('project', projectTwo)

            const testToken = await generateMockToken({
                type: PrincipalType.USER,
                id: adminOfProjectTwo.id,
                platform: { id: mockPlatform.id },
            })

            const { mockUser: memberToModify } = await mockBasicUser({
                user: {
                    platformId: mockPlatform.id,
                    platformRole: PlatformRole.MEMBER,
                },
            })

            const viewerRole = await db.findOneByOrFail<ProjectRole>('project_role', {
                name: DefaultProjectRole.VIEWER,
            })

            const projectMember = createMockProjectMember({
                platformId: mockPlatform.id,
                projectId: projectOne.id,
                projectRoleId: viewerRole.id,
                userId: memberToModify.id,
            })
            await db.save('project_member', projectMember)

            const request: UpdateProjectMemberRoleRequestBody = {
                role: DefaultProjectRole.ADMIN,
            }

            const response = await app?.inject({
                method: 'POST',
                url: `/api/v1/project-members/${projectMember.id}`,
                body: request,
                headers: { authorization: `Bearer ${testToken}` },
            })
            expect(response?.statusCode).toBe(StatusCodes.FORBIDDEN)
        })
    })

    describe('List project members Endpoint', () => {
        describe('List project members from api', () => {
            it('should return project members', async () => {
                const { mockApiKey, mockProject, mockMember, mockPlatform } = await createBasicEnvironment()

                const projectRole = await db.findOneByOrFail<ProjectRole>('project_role', { name: DefaultProjectRole.VIEWER })

                const mockProjectMember = createMockProjectMember({
                    projectId: mockProject.id,
                    userId: mockMember.id,
                    projectRoleId: projectRole.id,
                    platformId: mockPlatform.id,
                })
                await db.save('project_member', mockProjectMember)

                const response = await app?.inject({
                    method: 'GET',
                    url: `/api/v1/project-members?projectId=${mockProject.id}`,
                    headers: { authorization: `Bearer ${mockApiKey.value}` },
                })
                expect(response?.statusCode).toBe(StatusCodes.OK)
                const responseBody = response?.json()
                expect(responseBody.data).toHaveLength(1)
                expect(responseBody.data[0].id).toBe(mockProjectMember.id)
            })

            it('Lists project members for non owner project', async () => {
                const { mockApiKey, mockMember } = await createBasicEnvironment()
                const { mockProject: mockProject2 } = await mockAndSaveBasicSetup({
                    plan: { projectRolesEnabled: true, auditLogEnabled: false },
                })

                const projectRole = await db.findOneByOrFail<ProjectRole>('project_role', { name: DefaultProjectRole.VIEWER })

                const mockProjectMember = createMockProjectMember({
                    projectId: mockProject2.id,
                    userId: mockMember.id,
                    projectRoleId: projectRole.id,
                })
                await db.save('project_member', mockProjectMember)

                const response = await app?.inject({
                    method: 'GET',
                    url: `/api/v1/project-members?projectId=${mockProject2.id}`,
                    headers: { authorization: `Bearer ${mockApiKey.value}` },
                })
                expect(response?.statusCode).toBe(StatusCodes.FORBIDDEN)
            })
        })

        describe('List project members by user', () => {
            describeRolePermissions({
                app: () => app!,
                request: (memberCtx, ownerCtx) => {
                    return memberCtx.get(`/v1/project-members?projectId=${ownerCtx.project.id}`)
                },
                allowedRoles: [DefaultProjectRole.ADMIN, DefaultProjectRole.EDITOR, DefaultProjectRole.VIEWER],
                forbiddenRoles: [],
            })
        })

        describe('Search project members', () => {
            it.each([
                ['first name', 'amel'],
                ['full name', 'Amelia Chen'],
                ['email', 'CHEN@NORTH'],
            ])('finds members of this project only, by %s', async (_label, search) => {
                const { mockApiKey, mockProject, mockPlatform } = await createBasicEnvironment()
                const viewerRole = await db.findOneByOrFail<ProjectRole>('project_role', { name: DefaultProjectRole.VIEWER })
                const otherProject = createMockProject({ platformId: mockPlatform.id, ownerId: mockProject.ownerId })
                await db.save('project', otherProject)
                const people = [
                    { firstName: 'Amelia', lastName: 'Chen', email: `amelia.chen@northwind-${mockProject.id}.co`, projectId: mockProject.id },
                    { firstName: 'Bruno', lastName: 'Stone', email: `bruno@northwind-${mockProject.id}.co`, projectId: mockProject.id },
                    { firstName: 'Amelia', lastName: 'Chen', email: `amelia.chen@northwind-${otherProject.id}.co`, projectId: otherProject.id },
                ]
                const memberIds = await Promise.all(people.map(async ({ projectId, ...identity }) => {
                    const { mockUser } = await mockBasicUser({
                        userIdentity: identity,
                        user: { platformId: mockPlatform.id, platformRole: PlatformRole.MEMBER },
                    })
                    const member = createMockProjectMember({ projectId, userId: mockUser.id, projectRoleId: viewerRole.id, platformId: mockPlatform.id })
                    await db.save('project_member', member)
                    return member.id
                }))

                const response = await app?.inject({
                    method: 'GET',
                    url: '/api/v1/project-members',
                    query: { projectId: mockProject.id, search },
                    headers: { authorization: `Bearer ${mockApiKey.value}` },
                })

                expect(response?.statusCode).toBe(StatusCodes.OK)
                expect(response?.json().data.map((member: { id: string }) => member.id)).toEqual([memberIds[0]])
            })

            it('treats % and _ as plain text', async () => {
                const { mockApiKey, mockProject, mockPlatform } = await createBasicEnvironment()
                const viewerRole = await db.findOneByOrFail<ProjectRole>('project_role', { name: DefaultProjectRole.VIEWER })
                const { mockUser } = await mockBasicUser({
                    userIdentity: { firstName: 'Ana', lastName: 'Lee' },
                    user: { platformId: mockPlatform.id, platformRole: PlatformRole.MEMBER },
                })
                await db.save('project_member', createMockProjectMember({ projectId: mockProject.id, userId: mockUser.id, projectRoleId: viewerRole.id, platformId: mockPlatform.id }))

                const response = await app?.inject({
                    method: 'GET',
                    url: '/api/v1/project-members',
                    query: { projectId: mockProject.id, search: 'A_a' },
                    headers: { authorization: `Bearer ${mockApiKey.value}` },
                })

                expect(response?.json().data).toEqual([])
            })
        })
    })

    describe('Delete project member Endpoint', () => {
        it('Deletes project member', async () => {
            const ctx = await createTestContext(app!, {
                plan: { projectRolesEnabled: true, auditLogEnabled: false },
            })
            const { mockUser: mockMember } = await mockBasicUser({
                user: {
                    platformId: ctx.platform.id,
                    platformRole: PlatformRole.MEMBER,
                },
            })

            const projectRole = await db.findOneByOrFail<ProjectRole>('project_role', { name: DefaultProjectRole.ADMIN })

            await savePersonalProject({ userId: mockMember.id, platformId: ctx.platform.id })
            const mockProjectMember = createMockProjectMember({
                projectId: ctx.project.id,
                platformId: ctx.platform.id,
                userId: mockMember.id,
                projectRoleId: projectRole.id,
            })
            await db.save('project_member', mockProjectMember)

            const response = await ctx.delete(`/v1/project-members/${mockProjectMember.id}`)
            expect(response?.statusCode).toBe(StatusCodes.NO_CONTENT)
        })

        it.each([
            DefaultProjectRole.EDITOR,
            DefaultProjectRole.VIEWER,
        ])('Fails if user role is %s', async (testRole) => {
            const { mockPlatform, mockProject, mockMember } = await createBasicEnvironment()

            const projectRole = await db.findOneByOrFail<ProjectRole>('project_role', { name: testRole })

            const mockProjectMember = createMockProjectMember({
                userId: mockMember.id,
                platformId: mockPlatform.id,
                projectId: mockProject.id,
                projectRoleId: projectRole.id,
            })
            await db.save('project_member', mockProjectMember)

            const mockToken = await generateMockToken({
                id: mockMember.id,
                type: PrincipalType.USER,
                platform: { id: mockPlatform.id },
            })

            const response = await app?.inject({
                method: 'DELETE',
                url: `/api/v1/project-members/${mockProjectMember.id}`,
                headers: { authorization: `Bearer ${mockToken}` },
            })

            expect(response?.statusCode).toBe(StatusCodes.FORBIDDEN)
            const responseBody = response?.json()
            expect(responseBody?.code).toBe('PERMISSION_DENIED')
            expect(responseBody?.params?.userId).toBe(mockMember.id)
            expect(responseBody?.params?.projectId).toBe(mockProject.id)
        })

        it('Delete project member from api', async () => {
            const { mockApiKey, mockProject, mockMember, mockPlatform } = await createBasicEnvironment()

            const projectRole = await db.findOneByOrFail<ProjectRole>('project_role', { name: DefaultProjectRole.ADMIN })
            await savePersonalProject({ userId: mockMember.id, platformId: mockPlatform.id })

            const mockProjectMember = createMockProjectMember({
                projectId: mockProject.id,
                platformId: mockPlatform.id,
                userId: mockMember.id,
                projectRoleId: projectRole.id,
            })
            await db.save('project_member', mockProjectMember)

            const response = await app?.inject({
                method: 'DELETE',
                url: `/api/v1/project-members/${mockProjectMember.id}`,
                headers: { authorization: `Bearer ${mockApiKey.value}` },
            })
            expect(response?.statusCode).toBe(StatusCodes.NO_CONTENT)
        })

        it('Delete project member from api for non owner project', async () => {
            const { mockApiKey, mockMember } = await createBasicEnvironment()
            const { mockProject: mockProject2 } = await mockAndSaveBasicSetup({
                plan: { projectRolesEnabled: true, auditLogEnabled: false },
            })

            const projectRole = await db.findOneByOrFail<ProjectRole>('project_role', { name: DefaultProjectRole.ADMIN })

            const mockProjectMember = createMockProjectMember({
                projectId: mockProject2.id,
                platformId: mockProject2.platformId,
                userId: mockMember.id,
                projectRoleId: projectRole.id,
            })
            await db.save('project_member', mockProjectMember)

            const response = await app?.inject({
                method: 'DELETE',
                url: `/api/v1/project-members/${mockProjectMember.id}`,
                headers: { authorization: `Bearer ${mockApiKey.value}` },
            })
            expect(response?.statusCode).toBe(StatusCodes.FORBIDDEN)
        })
    })
})

describe('Removing someone from their last project', () => {
    it('refuses removing a member from the only project they have', async () => {
        const { mockPlatform, mockProject, mockMember, mockOwnerToken } = await createBasicEnvironment()
        const member = await saveMembership({ userId: mockMember.id, projectId: mockProject.id, platformId: mockPlatform.id })

        const response = await removeMembership({ memberId: member.id, token: mockOwnerToken })

        expect(response?.statusCode).toBe(StatusCodes.CONFLICT)
        expect(response?.json().code).toBe('LAST_PROJECT')
        expect(await db.findOneBy('project_member', { id: member.id })).not.toBeNull()
    })

    it('lets an API key remove a member from their only project', async () => {
        const { mockPlatform, mockProject, mockMember, mockApiKey } = await createBasicEnvironment()
        const member = await saveMembership({ userId: mockMember.id, projectId: mockProject.id, platformId: mockPlatform.id })

        const response = await removeMembership({ memberId: member.id, token: mockApiKey.value })

        expect(response?.statusCode).toBe(StatusCodes.NO_CONTENT)
        expect(await db.findOneBy('project_member', { id: member.id })).toBeNull()
    })

    it('removes a member who is also in another team project', async () => {
        const { mockPlatform, mockProject, mockMember, mockOwner, mockOwnerToken } = await createBasicEnvironment()
        const otherProject = createMockProject({ platformId: mockPlatform.id, ownerId: mockOwner.id })
        await db.save('project', otherProject)
        await saveMembership({ userId: mockMember.id, projectId: otherProject.id, platformId: mockPlatform.id })
        const member = await saveMembership({ userId: mockMember.id, projectId: mockProject.id, platformId: mockPlatform.id })

        const response = await removeMembership({ memberId: member.id, token: mockOwnerToken })

        expect(response?.statusCode).toBe(StatusCodes.NO_CONTENT)
    })

    it('still refuses when the only other project is being deleted', async () => {
        const { mockPlatform, mockProject, mockMember, mockOwner, mockOwnerToken } = await createBasicEnvironment()
        const deletedProject = createMockProject({ platformId: mockPlatform.id, ownerId: mockOwner.id })
        await db.save('project', deletedProject)
        await saveMembership({ userId: mockMember.id, projectId: deletedProject.id, platformId: mockPlatform.id })
        await db.update('project', deletedProject.id, { deleted: new Date().toISOString() })
        const member = await saveMembership({ userId: mockMember.id, projectId: mockProject.id, platformId: mockPlatform.id })

        const response = await removeMembership({ memberId: member.id, token: mockOwnerToken })

        expect(response?.statusCode).toBe(StatusCodes.CONFLICT)
    })

    it('still refuses when their personal project is deleted', async () => {
        const { mockPlatform, mockProject, mockMember, mockOwnerToken } = await createBasicEnvironment()
        const personalProject = await savePersonalProject({ userId: mockMember.id, platformId: mockPlatform.id })
        await db.update('project', personalProject.id, { deleted: new Date().toISOString() })
        const member = await saveMembership({ userId: mockMember.id, projectId: mockProject.id, platformId: mockPlatform.id })

        const response = await removeMembership({ memberId: member.id, token: mockOwnerToken })

        expect(response?.statusCode).toBe(StatusCodes.CONFLICT)
    })

    it('removes a deactivated member from their only project', async () => {
        const { mockPlatform, mockProject, mockMember, mockOwnerToken } = await createBasicEnvironment()
        await db.update('user', mockMember.id, { status: UserStatus.INACTIVE })
        const member = await saveMembership({ userId: mockMember.id, projectId: mockProject.id, platformId: mockPlatform.id })

        const response = await removeMembership({ memberId: member.id, token: mockOwnerToken })

        expect(response?.statusCode).toBe(StatusCodes.NO_CONTENT)
    })

    it('removes an operator from their only project, since they see every project anyway', async () => {
        const { mockPlatform, mockProject, mockOwnerToken } = await createBasicEnvironment()
        const { mockUser: operator } = await mockBasicUser({ user: { platformId: mockPlatform.id, platformRole: PlatformRole.OPERATOR } })
        const member = await saveMembership({ userId: operator.id, projectId: mockProject.id, platformId: mockPlatform.id })

        const response = await removeMembership({ memberId: member.id, token: mockOwnerToken })

        expect(response?.statusCode).toBe(StatusCodes.NO_CONTENT)
    })
})

describe('Members list marks who has no other project', () => {
    it('leaves the flag out for an API key, which the guard never stops', async () => {
        const { mockPlatform, mockProject, mockMember, mockApiKey } = await createBasicEnvironment()
        await saveMembership({ userId: mockMember.id, projectId: mockProject.id, platformId: mockPlatform.id })

        const response = await app?.inject({
            method: 'GET',
            url: `/api/v1/project-members?projectId=${mockProject.id}&limit=50`,
            headers: { authorization: `Bearer ${mockApiKey.value}` },
        })

        expect(response?.statusCode).toBe(StatusCodes.OK)
        expect(response?.json().data.every((member: { isLastProject?: boolean }) => member.isLastProject === undefined)).toBe(true)
    })

    it('does not flag a deactivated member, who can still be removed', async () => {
        const { mockPlatform, mockProject, mockMember, mockOwnerToken } = await createBasicEnvironment()
        await db.update('user', mockMember.id, { status: UserStatus.INACTIVE })
        await saveMembership({ userId: mockMember.id, projectId: mockProject.id, platformId: mockPlatform.id })

        const response = await app?.inject({
            method: 'GET',
            url: `/api/v1/project-members?projectId=${mockProject.id}&limit=50`,
            headers: { authorization: `Bearer ${mockOwnerToken}` },
        })

        const flags = Object.fromEntries(response?.json().data.map((member: { userId: string, isLastProject: boolean }) => [member.userId, member.isLastProject]))
        expect(flags[mockMember.id]).toBe(false)
    })

    it('flags a member whose only project this is, and nobody else', async () => {
        const { mockPlatform, mockProject, mockMember, mockOwner, mockOwnerToken } = await createBasicEnvironment()
        const { mockUser: withPersonal } = await mockBasicUser({ user: { platformId: mockPlatform.id, platformRole: PlatformRole.MEMBER } })
        const { mockUser: withOtherTeam } = await mockBasicUser({ user: { platformId: mockPlatform.id, platformRole: PlatformRole.MEMBER } })
        const { mockUser: operator } = await mockBasicUser({ user: { platformId: mockPlatform.id, platformRole: PlatformRole.OPERATOR } })
        await savePersonalProject({ userId: withPersonal.id, platformId: mockPlatform.id })
        const otherProject = createMockProject({ platformId: mockPlatform.id, ownerId: mockOwner.id })
        await db.save('project', otherProject)
        await saveMembership({ userId: withOtherTeam.id, projectId: otherProject.id, platformId: mockPlatform.id })
        for (const userId of [mockMember.id, withPersonal.id, withOtherTeam.id, operator.id]) {
            await saveMembership({ userId, projectId: mockProject.id, platformId: mockPlatform.id })
        }

        const response = await app?.inject({
            method: 'GET',
            url: `/api/v1/project-members?projectId=${mockProject.id}&limit=50`,
            headers: { authorization: `Bearer ${mockOwnerToken}` },
        })

        expect(response?.statusCode).toBe(StatusCodes.OK)
        const flags = Object.fromEntries(response?.json().data.map((member: { userId: string, isLastProject: boolean }) => [member.userId, member.isLastProject]))
        expect(flags).toStrictEqual({
            [mockMember.id]: true,
            [withPersonal.id]: false,
            [withOtherTeam.id]: false,
            [operator.id]: false,
        })
    })
})

async function savePersonalProject({ userId, platformId }: { userId: string, platformId: string }) {
    const project = createMockProject({ ownerId: userId, platformId, type: ProjectType.PERSONAL })
    await db.save('project', project)
    return project
}

async function saveMembership({ userId, projectId, platformId }: { userId: string, projectId: string, platformId: string }) {
    const editorRole = await db.findOneByOrFail<ProjectRole>('project_role', { name: DefaultProjectRole.EDITOR })
    const member = createMockProjectMember({ userId, projectId, platformId, projectRoleId: editorRole.id })
    await db.save('project_member', member)
    return member
}

async function removeMembership({ memberId, token }: { memberId: string, token: string }) {
    return app?.inject({
        method: 'DELETE',
        url: `/api/v1/project-members/${memberId}`,
        headers: { authorization: `Bearer ${token}` },
    })
}

async function createBasicEnvironment() {
    const { mockOwner, mockPlatform, mockProject, mockApiKey } = await mockAndSaveBasicSetupWithApiKey({
        plan: { projectRolesEnabled: true, auditLogEnabled: false },
    })

    await db.update('user', mockOwner.id, {
        platformId: mockPlatform.id,
        platformRole: PlatformRole.ADMIN,
    })

    const mockOwnerToken = await generateMockToken({
        id: mockOwner.id,
        type: PrincipalType.USER,
        platform: { id: mockPlatform.id },
    })

    const { mockUser: mockMember } = await mockBasicUser({
        user: {
            platformId: mockPlatform.id,
            platformRole: PlatformRole.MEMBER,
        },
    })

    return { mockOwner, mockPlatform, mockProject, mockApiKey, mockOwnerToken, mockMember }
}
