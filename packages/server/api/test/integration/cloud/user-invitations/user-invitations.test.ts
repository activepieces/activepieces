import { apId, ProjectRole, RoleType } from '@activepieces/core-utils'
import { ApiKeyResponseWithValue, DefaultProjectRole, InvitationStatus, InvitationType, Platform, PlatformPlan, PlatformRole, PrincipalType, Project, ProjectType, SendUserInvitationRequest, User, UserIdentityProvider, UserInvitation } from '@activepieces/shared'
import { faker } from '@faker-js/faker'
import { FastifyBaseLogger, FastifyInstance, LightMyRequestResponse } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { emailService } from '../../../../src/app/ee/helper/email/email-service'
import { generateMockToken } from '../../../helpers/auth'
import { db } from '../../../helpers/db'
import {
    createMockProject,
    createMockProjectMember,
    createMockProjectRole,
    createMockUserInvitation,
    mockAndSaveBasicSetupWithApiKey,
    mockBasicUser,
} from '../../../helpers/mocks'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance | null = null
let mockLog: FastifyBaseLogger

beforeAll(async () => {
    app = await setupTestEnvironment()
    mockLog = app!.log!
})

afterAll(async () => {
    await teardownTestEnvironment()
})

beforeEach(async () => {
    emailService(mockLog).sendInvitation = vi.fn()
})

describe('User Invitation API', () => {
    describe('Invite User', () => {
        it('should return invitation link when smtp is not configured', async () => {
            const { mockApiKey, mockProject } = await createBasicEnvironment({})

            const mockInviteProjectMemberRequest: SendUserInvitationRequest = {
                email: faker.internet.email(),
                type: InvitationType.PLATFORM,
                platformRole: PlatformRole.ADMIN,
            }
            const response = await app?.inject({
                method: 'POST',
                url: '/api/v1/user-invitations',
                headers: { authorization: `Bearer ${mockApiKey.value}` },
                query: { projectId: mockProject.id },
                body: mockInviteProjectMemberRequest,
            })
            expect(response?.statusCode).toBe(StatusCodes.CREATED)
            const responseBody = response?.json()
            expect(responseBody?.link).toBeUndefined()

            const invitation = await db.findOneBy('user_invitation', { id: responseBody?.id })
            expect((invitation as Record<string, unknown>)?.status).toBe(InvitationStatus.ACCEPTED)
        })

        it('should have status pending when inviting a user', async () => {
            const { mockOwnerToken, mockProject } = await createBasicEnvironment({})

            const response = await app?.inject({
                method: 'POST',
                url: '/api/v1/user-invitations',
                headers: { authorization: `Bearer ${mockOwnerToken}` },
                query: { projectId: mockProject.id },
                body: {
                    email: faker.internet.email(),
                    type: InvitationType.PLATFORM,
                    platformRole: PlatformRole.ADMIN,
                },
            })
            expect(response?.statusCode).toBe(StatusCodes.CREATED)
            const responseBody = response?.json()
            const invitation = await db.findOneBy('user_invitation', { id: responseBody?.id })
            expect((invitation as Record<string, unknown>)?.status).toBe(InvitationStatus.PENDING)
        })

        it('Invite user to Platform Member', async () => {
            const { mockApiKey, mockProject } = await createBasicEnvironment({})

            const response = await app?.inject({
                method: 'POST',
                url: '/api/v1/user-invitations',
                headers: { authorization: `Bearer ${mockApiKey.value}` },
                query: { projectId: mockProject.id },
                body: {
                    email: faker.internet.email(),
                    type: InvitationType.PLATFORM,
                    platformRole: PlatformRole.ADMIN,
                },
            })
            expect(response?.statusCode).toBe(StatusCodes.CREATED)
        })

        it('Invite user to other platform project should fail', async () => {
            const { mockApiKey } = await createBasicEnvironment({})
            const { mockProject: mockProject2 } = await createBasicEnvironment({})

            const adminRole = await db.findOneByOrFail<ProjectRole>('project_role', { name: DefaultProjectRole.ADMIN })

            const response = await app?.inject({
                method: 'POST',
                url: '/api/v1/user-invitations',
                headers: { authorization: `Bearer ${mockApiKey.value}` },
                body: {
                    projectRole: adminRole.name,
                    email: faker.internet.email(),
                    projectId: mockProject2.id,
                    type: InvitationType.PROJECT,
                },
            })
            expect(response?.statusCode).toBe(StatusCodes.FORBIDDEN)
            expect(response?.json()?.code).toBe('AUTHORIZATION')
        })

        it('should reject invitation to personal project', async () => {
            const { mockApiKey, mockProject } = await createBasicEnvironment({
                project: { type: ProjectType.PERSONAL },
            })

            const adminRole = await db.findOneByOrFail<ProjectRole>('project_role', { name: DefaultProjectRole.ADMIN })

            const response = await app?.inject({
                method: 'POST',
                url: '/api/v1/user-invitations',
                headers: { authorization: `Bearer ${mockApiKey.value}` },
                body: {
                    projectRole: adminRole.name,
                    email: faker.internet.email(),
                    projectId: mockProject.id,
                    type: InvitationType.PROJECT,
                },
            })

            expect(response?.statusCode).toBe(StatusCodes.CONFLICT)
            const responseBody = response?.json()
            expect(responseBody?.code).toBe('VALIDATION')
            expect(responseBody?.params?.message).toBe('Project must be a team project')
        })

        it('Invite user to Project Member using api key', async () => {
            const { mockApiKey, mockProject } = await createBasicEnvironment({})

            const adminRole = await db.findOneByOrFail<ProjectRole>('project_role', { name: DefaultProjectRole.ADMIN })

            const response = await app?.inject({
                method: 'POST',
                url: '/api/v1/user-invitations',
                headers: { authorization: `Bearer ${mockApiKey.value}` },
                body: {
                    projectRole: adminRole.name,
                    email: faker.internet.email(),
                    projectId: mockProject.id,
                    type: InvitationType.PROJECT,
                },
            })
            expect(response?.statusCode).toBe(StatusCodes.CREATED)
        })

        it('Invite user to Project Member', async () => {
            const { mockOwnerToken, mockProject } = await createBasicEnvironment({})
            const adminRole = await db.findOneByOrFail<ProjectRole>('project_role', { name: DefaultProjectRole.ADMIN })

            const response = await app?.inject({
                method: 'POST',
                url: '/api/v1/user-invitations',
                headers: { authorization: `Bearer ${mockOwnerToken}` },
                body: {
                    projectRole: adminRole.name,
                    email: faker.internet.email(),
                    projectId: mockProject.id,
                    type: InvitationType.PROJECT,
                },
            })
            expect(response?.statusCode).toBe(StatusCodes.CREATED)
        })

        it.each([
            DefaultProjectRole.EDITOR,
            DefaultProjectRole.VIEWER,
        ])('Fails if user role is %s', async (testRole) => {
            const { mockMember, mockProject } = await createBasicEnvironment({})
            const projectRole = await db.findOneByOrFail<ProjectRole>('project_role', { name: testRole })

            const mockProjectMember = createMockProjectMember({
                userId: mockMember.id,
                platformId: mockMember.platformId!,
                projectId: mockProject.id,
                projectRoleId: projectRole.id,
            })
            await db.save('project_member', mockProjectMember)

            const mockToken = await generateMockToken({
                id: mockMember.id,
                type: PrincipalType.USER,
                platform: { id: mockProject.platformId },
            })

            const response = await app?.inject({
                method: 'POST',
                url: '/api/v1/user-invitations',
                headers: { authorization: `Bearer ${mockToken}` },
                body: {
                    projectRole: projectRole.name,
                    email: faker.internet.email(),
                    projectId: mockProject.id,
                    type: InvitationType.PROJECT,
                },
            })
            expect(response?.statusCode).toBe(StatusCodes.FORBIDDEN)
            expect(response?.json()?.code).toBe('PERMISSION_DENIED')
        })
    })

    describe('List User Invitations', () => {
        it('should succeed', async () => {
            const { mockOwnerToken, mockPlatform, mockProject } = await createBasicEnvironment({})

            const adminRole = await db.findOneByOrFail<ProjectRole>('project_role', { name: DefaultProjectRole.ADMIN })

            const mockUserInvitation = createMockUserInvitation({
                email: faker.internet.email(),
                platformId: mockPlatform.id,
                projectId: mockProject.id,
                type: InvitationType.PROJECT,
                projectRole: adminRole,
            })
            await db.save('user_invitation', mockUserInvitation)

            const listResponse = await app?.inject({
                method: 'GET',
                url: '/api/v1/user-invitations',
                query: { type: InvitationType.PROJECT },
                headers: { authorization: `Bearer ${mockOwnerToken}` },
            })
            const responseBody = listResponse?.json()
            expect(listResponse?.statusCode).toBe(StatusCodes.OK)
            expect(responseBody?.data.length).toBe(1)
        })

        it('should succeed with API key', async () => {
            const { mockApiKey, mockPlatform, mockProject } = await createBasicEnvironment({})
            const adminRole = await db.findOneByOrFail<ProjectRole>('project_role', { name: DefaultProjectRole.ADMIN })

            const mockUserInvitation = createMockUserInvitation({
                email: faker.internet.email(),
                platformId: mockPlatform.id,
                projectId: mockProject.id,
                type: InvitationType.PROJECT,
                status: InvitationStatus.PENDING,
                projectRole: adminRole,
            })
            await db.save('user_invitation', mockUserInvitation)

            const listResponse = await app?.inject({
                method: 'GET',
                url: '/api/v1/user-invitations',
                query: { type: InvitationType.PROJECT },
                headers: { authorization: `Bearer ${mockApiKey.value}` },
            })
            const responseBody = listResponse?.json()
            expect(listResponse?.statusCode).toBe(StatusCodes.OK)
            expect(responseBody?.data.length).toBe(1)
        })

        it('should return empty list with API key from another platform', async () => {
            const { mockPlatform, mockProject } = await createBasicEnvironment({})

            const adminRole = await db.findOneByOrFail<ProjectRole>('project_role', { name: DefaultProjectRole.ADMIN })

            const mockUserInvitation = createMockUserInvitation({
                email: faker.internet.email(),
                platformId: mockPlatform.id,
                projectId: mockProject.id,
                type: InvitationType.PROJECT,
                projectRole: adminRole,
            })
            await db.save('user_invitation', mockUserInvitation)

            const { mockApiKey: anotherApiKey } = await createBasicEnvironment({})

            const listResponse = await app?.inject({
                method: 'GET',
                url: '/api/v1/user-invitations',
                query: { type: InvitationType.PROJECT },
                headers: { authorization: `Bearer ${anotherApiKey.value}` },
            })
            const responseBody = listResponse?.json()
            expect(listResponse?.statusCode).toBe(StatusCodes.OK)
            expect(responseBody?.data.length).toBe(0)
        })

        it('should return forbidden when listing invitations for a project owned by another platform using API key', async () => {
            const { mockApiKey: apiKey1 } = await createBasicEnvironment({})
            const { mockProject: project2 } = await createBasicEnvironment({})

            const adminRole = await db.findOneByOrFail<ProjectRole>('project_role', { name: DefaultProjectRole.ADMIN })

            const mockUserInvitation = createMockUserInvitation({
                email: faker.internet.email(),
                platformId: project2.platformId,
                projectId: project2.id,
                type: InvitationType.PROJECT,
                status: InvitationStatus.PENDING,
                projectRole: adminRole,
            })
            await db.save('user_invitation', mockUserInvitation)

            const listResponse = await app?.inject({
                method: 'GET',
                url: '/api/v1/user-invitations',
                query: { projectId: project2.id, type: InvitationType.PROJECT },
                headers: { authorization: `Bearer ${apiKey1.value}` },
            })

            expect(listResponse?.statusCode).toBe(StatusCodes.FORBIDDEN)
            expect(listResponse?.json()?.code).toBe('AUTHORIZATION')
        })

        it.each([
            DefaultProjectRole.EDITOR,
            DefaultProjectRole.VIEWER,
            DefaultProjectRole.ADMIN,
        ])('Succeed if user role is %s', async (testRole) => {
            const { mockMember, mockProject } = await createBasicEnvironment({})
            const projectRole = await db.findOneByOrFail<ProjectRole>('project_role', { name: testRole })

            const mockProjectMember = createMockProjectMember({
                userId: mockMember.id,
                platformId: mockMember.platformId!,
                projectId: mockProject.id,
                projectRoleId: projectRole.id,
            })
            await db.save('project_member', mockProjectMember)

            const mockToken = await generateMockToken({
                id: mockMember.id,
                type: PrincipalType.USER,
                platform: { id: mockProject.platformId },
            })

            const response = await app?.inject({
                method: 'GET',
                url: '/api/v1/user-invitations',
                headers: { authorization: `Bearer ${mockToken}` },
                query: { type: InvitationType.PROJECT, projectId: mockProject.id },
            })
            expect(response?.statusCode).toBe(StatusCodes.OK)
        })
    })

    describe('List platform invitations', () => {
        it('lets the platform admin list platform invitations', async () => {
            const { mockOwnerToken, mockPlatform } = await createBasicEnvironment({})
            const email = await savePendingAdminInvitation({ platformId: mockPlatform.id, projectId: null })

            const response = await listInvitations({ token: mockOwnerToken, type: InvitationType.PLATFORM })

            expect(response.statusCode).toBe(StatusCodes.OK)
            expect(response.json().data).toEqual([expect.objectContaining({ email, platformRole: PlatformRole.ADMIN })])
        })

        it('lets an API key list platform invitations', async () => {
            const { mockApiKey, mockPlatform } = await createBasicEnvironment({})
            const email = await savePendingAdminInvitation({ platformId: mockPlatform.id, projectId: null })

            const response = await listInvitations({ token: mockApiKey.value, type: InvitationType.PLATFORM })

            expect(response.statusCode).toBe(StatusCodes.OK)
            expect(response.json().data).toEqual([expect.objectContaining({ email })])
        })

        it.each([PlatformRole.MEMBER, PlatformRole.OPERATOR])('refuses a %s listing platform invitations without a project', async (platformRole) => {
            const { mockPlatform } = await createBasicEnvironment({})
            await savePendingAdminInvitation({ platformId: mockPlatform.id, projectId: null })
            const { mockUser } = await mockBasicUser({ user: { platformId: mockPlatform.id, platformRole } })
            const token = await generateMockToken({ id: mockUser.id, type: PrincipalType.USER, platform: { id: mockPlatform.id } })

            const response = await listInvitations({ token, type: InvitationType.PLATFORM })

            expect(response.statusCode).toBe(StatusCodes.FORBIDDEN)
        })

        it('refuses an embedded user listing platform invitations without a project', async () => {
            const { mockPlatform } = await createBasicEnvironment({})
            await savePendingAdminInvitation({ platformId: mockPlatform.id, projectId: null })
            const { mockUser } = await mockBasicUser({
                userIdentity: { provider: UserIdentityProvider.JWT },
                user: { platformId: mockPlatform.id, platformRole: PlatformRole.MEMBER },
            })
            const token = await generateMockToken({ id: mockUser.id, type: PrincipalType.USER, platform: { id: mockPlatform.id } })

            const response = await listInvitations({ token, type: InvitationType.PLATFORM })

            expect(response.statusCode).toBe(StatusCodes.FORBIDDEN)
        })

        it('still lets a project member list the platform invitations of their project', async () => {
            const { mockMember, mockPlatform, mockProject } = await createBasicEnvironment({})
            const viewerRole = await db.findOneByOrFail<ProjectRole>('project_role', { name: DefaultProjectRole.VIEWER })
            await db.save('project_member', createMockProjectMember({
                userId: mockMember.id,
                platformId: mockPlatform.id,
                projectId: mockProject.id,
                projectRoleId: viewerRole.id,
            }))
            const email = await savePendingAdminInvitation({ platformId: mockPlatform.id, projectId: mockProject.id })
            const token = await generateMockToken({ id: mockMember.id, type: PrincipalType.USER, platform: { id: mockPlatform.id } })

            const response = await listInvitations({ token, type: InvitationType.PLATFORM, projectId: mockProject.id })

            expect(response.statusCode).toBe(StatusCodes.OK)
            expect(response.json().data).toEqual([expect.objectContaining({ email })])
        })
    })

    describe('List project invitations', () => {
        it('refuses a member listing project invitations across the platform', async () => {
            const { mockMember, mockPlatform, mockProject } = await createBasicEnvironment({})
            await saveProjectMember({ userId: mockMember.id, platformId: mockPlatform.id, projectId: mockProject.id, roleName: DefaultProjectRole.ADMIN })
            const token = await generateMockToken({ id: mockMember.id, type: PrincipalType.USER, platform: { id: mockPlatform.id } })

            const response = await listInvitations({ token, type: InvitationType.PROJECT })

            expect(response.statusCode).toBe(StatusCodes.FORBIDDEN)
        })

        it('refuses a member listing project invitations of a project they are not in', async () => {
            const { mockOwner, mockMember, mockPlatform, mockProject } = await createBasicEnvironment({})
            await saveProjectMember({ userId: mockMember.id, platformId: mockPlatform.id, projectId: mockProject.id, roleName: DefaultProjectRole.ADMIN })
            const otherProject = createMockProject({ ownerId: mockOwner.id, platformId: mockPlatform.id, type: ProjectType.TEAM })
            await db.save('project', otherProject)
            await saveProjectInvitation({ platformId: mockPlatform.id, projectId: otherProject.id })
            const token = await generateMockToken({ id: mockMember.id, type: PrincipalType.USER, platform: { id: mockPlatform.id } })

            const response = await listInvitations({ token, type: InvitationType.PROJECT, projectId: otherProject.id })

            expect(response.statusCode).toBe(StatusCodes.FORBIDDEN)
        })

        it('refuses a member listing platform invitations of a project they are not in', async () => {
            const { mockOwner, mockMember, mockPlatform, mockProject } = await createBasicEnvironment({})
            await saveProjectMember({ userId: mockMember.id, platformId: mockPlatform.id, projectId: mockProject.id, roleName: DefaultProjectRole.ADMIN })
            const otherProject = createMockProject({ ownerId: mockOwner.id, platformId: mockPlatform.id, type: ProjectType.TEAM })
            await db.save('project', otherProject)
            await savePendingAdminInvitation({ platformId: mockPlatform.id, projectId: otherProject.id })
            const token = await generateMockToken({ id: mockMember.id, type: PrincipalType.USER, platform: { id: mockPlatform.id } })

            const response = await listInvitations({ token, type: InvitationType.PLATFORM, projectId: otherProject.id })

            expect(response.statusCode).toBe(StatusCodes.FORBIDDEN)
        })

        it('refuses a project member whose role lacks the read invitation permission', async () => {
            const { mockMember, mockPlatform, mockProject } = await createBasicEnvironment({ plan: { customRolesEnabled: true } })
            const restrictedRole = createMockProjectRole({ name: `no-invitations-${apId()}`, platformId: mockPlatform.id, type: RoleType.CUSTOM, permissions: [] })
            await db.save('project_role', restrictedRole)
            await db.save('project_member', createMockProjectMember({ userId: mockMember.id, platformId: mockPlatform.id, projectId: mockProject.id, projectRoleId: restrictedRole.id }))
            const token = await generateMockToken({ id: mockMember.id, type: PrincipalType.USER, platform: { id: mockPlatform.id } })

            const response = await listInvitations({ token, type: InvitationType.PROJECT, projectId: mockProject.id })

            expect(response.statusCode).toBe(StatusCodes.FORBIDDEN)
        })

        it('returns only the invitations of the requested project to its member', async () => {
            const { mockOwner, mockMember, mockPlatform, mockProject } = await createBasicEnvironment({})
            await saveProjectMember({ userId: mockMember.id, platformId: mockPlatform.id, projectId: mockProject.id, roleName: DefaultProjectRole.VIEWER })
            const otherProject = createMockProject({ ownerId: mockOwner.id, platformId: mockPlatform.id, type: ProjectType.TEAM })
            await db.save('project', otherProject)
            const { email: ownEmail } = await saveProjectInvitation({ platformId: mockPlatform.id, projectId: mockProject.id })
            await saveProjectInvitation({ platformId: mockPlatform.id, projectId: otherProject.id })
            const token = await generateMockToken({ id: mockMember.id, type: PrincipalType.USER, platform: { id: mockPlatform.id } })

            const response = await listInvitations({ token, type: InvitationType.PROJECT, projectId: mockProject.id })

            expect(response.statusCode).toBe(StatusCodes.OK)
            expect(response.json().data).toEqual([expect.objectContaining({ email: ownEmail, projectId: mockProject.id })])
        })

        it('lets a platform operator list the invitations of any team project', async () => {
            const { mockPlatform, mockProject } = await createBasicEnvironment({})
            const { email } = await saveProjectInvitation({ platformId: mockPlatform.id, projectId: mockProject.id })
            const { mockUser: operator } = await mockBasicUser({ user: { platformId: mockPlatform.id, platformRole: PlatformRole.OPERATOR } })
            const token = await generateMockToken({ id: operator.id, type: PrincipalType.USER, platform: { id: mockPlatform.id } })

            const response = await listInvitations({ token, type: InvitationType.PROJECT, projectId: mockProject.id })

            expect(response.statusCode).toBe(StatusCodes.OK)
            expect(response.json().data).toEqual([expect.objectContaining({ email })])
        })

        it('lets an embedded user list the invitations of their own project', async () => {
            const { mockPlatform, mockProject } = await createBasicEnvironment({})
            const { mockUser: embeddedUser } = await mockBasicUser({
                userIdentity: { provider: UserIdentityProvider.JWT },
                user: { platformId: mockPlatform.id, platformRole: PlatformRole.MEMBER },
            })
            await saveProjectMember({ userId: embeddedUser.id, platformId: mockPlatform.id, projectId: mockProject.id, roleName: DefaultProjectRole.EDITOR })
            const { email } = await saveProjectInvitation({ platformId: mockPlatform.id, projectId: mockProject.id })
            const token = await generateMockToken({ id: embeddedUser.id, type: PrincipalType.USER, platform: { id: mockPlatform.id } })

            const response = await listInvitations({ token, type: InvitationType.PROJECT, projectId: mockProject.id })

            expect(response.statusCode).toBe(StatusCodes.OK)
            expect(response.json().data).toEqual([expect.objectContaining({ email })])
        })

        it('searches the invitations of the requested project by email, ignoring case', async () => {
            const { mockOwner, mockOwnerToken, mockPlatform, mockProject } = await createBasicEnvironment({})
            const otherProject = createMockProject({ ownerId: mockOwner.id, platformId: mockPlatform.id, type: ProjectType.TEAM })
            await db.save('project', otherProject)
            const adminRole = await db.findOneByOrFail<ProjectRole>('project_role', { name: DefaultProjectRole.ADMIN })
            const invitations = [
                { email: 'amelia.ross@northwind.co', projectId: mockProject.id },
                { email: 'bruno@northwind.co', projectId: mockProject.id },
                { email: 'amelia.ross@northwind.co', projectId: otherProject.id },
            ].map(({ email, projectId }) => createMockUserInvitation({
                email,
                platformId: mockPlatform.id,
                projectId,
                type: InvitationType.PROJECT,
                status: InvitationStatus.PENDING,
                projectRole: adminRole,
            }))
            await db.save('user_invitation', invitations)

            const response = await app!.inject({
                method: 'GET',
                url: '/api/v1/user-invitations',
                headers: { authorization: `Bearer ${mockOwnerToken}` },
                query: { type: InvitationType.PROJECT, projectId: mockProject.id, search: 'AMELIA' },
            })

            expect(response.statusCode).toBe(StatusCodes.OK)
            expect(response.json().data.map((invitation: UserInvitation) => invitation.id)).toEqual([invitations[0].id])
        })

        it('refuses a user from another platform naming this platform project', async () => {
            const { mockProject } = await createBasicEnvironment({})
            const { mockOwnerToken: foreignOwnerToken } = await createBasicEnvironment({})

            const response = await listInvitations({ token: foreignOwnerToken, type: InvitationType.PROJECT, projectId: mockProject.id })

            expect(response.statusCode).toBe(StatusCodes.FORBIDDEN)
        })
    })

    describe('Delete User Invitation', () => {
        it('Delete User Invitation', async () => {
            const { mockOwnerToken, mockPlatform } = await createBasicEnvironment({})
            const mockUserInvitation = createMockUserInvitation({
                email: faker.internet.email(),
                platformId: mockPlatform.id,
                type: InvitationType.PLATFORM,
                platformRole: PlatformRole.ADMIN,
            })
            await db.save('user_invitation', mockUserInvitation)
            const deleteResponse = await app?.inject({
                method: 'DELETE',
                url: `/api/v1/user-invitations/${mockUserInvitation.id}`,
                headers: { authorization: `Bearer ${mockOwnerToken}` },
            })
            expect(deleteResponse?.statusCode).toBe(StatusCodes.NO_CONTENT)
        })

        it('Delete User Invitation with API key', async () => {
            const { mockApiKey, mockPlatform } = await createBasicEnvironment({})
            const mockUserInvitation = createMockUserInvitation({
                email: faker.internet.email(),
                platformId: mockPlatform.id,
                type: InvitationType.PLATFORM,
                platformRole: PlatformRole.ADMIN,
            })
            await db.save('user_invitation', mockUserInvitation)
            const deleteResponse = await app?.inject({
                method: 'DELETE',
                url: `/api/v1/user-invitations/${mockUserInvitation.id}`,
                headers: { authorization: `Bearer ${mockApiKey.value}` },
            })
            expect(deleteResponse?.statusCode).toBe(StatusCodes.NO_CONTENT)
        })

        it('lets a platform admin delete a project invitation when the plan has no project roles', async () => {
            const { mockOwnerToken, mockPlatform, mockProject } = await createBasicEnvironment({ plan: { projectRolesEnabled: false } })
            const invitation = await saveProjectInvitation({ platformId: mockPlatform.id, projectId: mockProject.id })

            const deleteResponse = await app?.inject({
                method: 'DELETE',
                url: `/api/v1/user-invitations/${invitation.id}`,
                headers: { authorization: `Bearer ${mockOwnerToken}` },
            })

            expect(deleteResponse?.statusCode).toBe(StatusCodes.NO_CONTENT)
            expect(await db.findOneBy<UserInvitation>('user_invitation', { id: invitation.id })).toBeNull()
        })

        it('refuses a project admin deleting a project invitation when the plan has no project roles', async () => {
            const { mockMember, mockPlatform, mockProject } = await createBasicEnvironment({ plan: { projectRolesEnabled: false } })
            const adminRole = await db.findOneByOrFail<ProjectRole>('project_role', { name: DefaultProjectRole.ADMIN })
            await db.save('project_member', createMockProjectMember({
                userId: mockMember.id,
                platformId: mockPlatform.id,
                projectId: mockProject.id,
                projectRoleId: adminRole.id,
            }))
            const invitation = await saveProjectInvitation({ platformId: mockPlatform.id, projectId: mockProject.id })
            const memberToken = await generateMockToken({
                id: mockMember.id,
                type: PrincipalType.USER,
                platform: { id: mockPlatform.id },
            })

            const deleteResponse = await app?.inject({
                method: 'DELETE',
                url: `/api/v1/user-invitations/${invitation.id}`,
                headers: { authorization: `Bearer ${memberToken}` },
            })

            expect(deleteResponse?.statusCode).toBe(StatusCodes.PAYMENT_REQUIRED)
            expect(await db.findOneBy<UserInvitation>('user_invitation', { id: invitation.id })).not.toBeNull()
        })
    })
})

async function saveProjectInvitation({ platformId, projectId }: { platformId: string, projectId: string }): Promise<UserInvitation> {
    const adminRole = await db.findOneByOrFail<ProjectRole>('project_role', { name: DefaultProjectRole.ADMIN })
    const invitation = createMockUserInvitation({
        email: faker.internet.email(),
        platformId,
        projectId,
        type: InvitationType.PROJECT,
        status: InvitationStatus.PENDING,
        projectRole: adminRole,
    })
    await db.save('user_invitation', invitation)
    return invitation
}

async function savePendingAdminInvitation({ platformId, projectId }: { platformId: string, projectId: string | null }): Promise<string> {
    const email = faker.internet.email().toLowerCase()
    await db.save('user_invitation', createMockUserInvitation({
        email,
        platformId,
        projectId,
        platformRole: PlatformRole.ADMIN,
        status: InvitationStatus.PENDING,
        type: InvitationType.PLATFORM,
    }))
    return email
}

async function saveProjectMember({ userId, platformId, projectId, roleName }: { userId: string, platformId: string, projectId: string, roleName: DefaultProjectRole }): Promise<void> {
    const role = await db.findOneByOrFail<ProjectRole>('project_role', { name: roleName })
    await db.save('project_member', createMockProjectMember({ userId, platformId, projectId, projectRoleId: role.id }))
}

async function listInvitations({ token, type, projectId }: { token: string, type: InvitationType, projectId?: string }): Promise<LightMyRequestResponse> {
    return app!.inject({
        method: 'GET',
        url: '/api/v1/user-invitations',
        headers: { authorization: `Bearer ${token}` },
        query: { type, ...(projectId ? { projectId } : {}) },
    })
}

async function createBasicEnvironment({ platform, project, plan }: { platform?: Partial<Platform>, project?: Partial<Project>, plan?: Partial<PlatformPlan> }): Promise<{
    mockOwner: User
    mockPlatform: Platform
    mockProject: Project
    mockApiKey: ApiKeyResponseWithValue
    mockOwnerToken: string
    mockMember: User
}> {
    const { mockOwner, mockPlatform, mockProject, mockApiKey } = await mockAndSaveBasicSetupWithApiKey({
        platform: { ...platform },
        project: { ...project },
        plan: { projectRolesEnabled: true, auditLogEnabled: false, ...plan },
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
