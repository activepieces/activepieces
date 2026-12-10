import { apId, ProjectRole } from '@activepieces/core-utils'
import { DefaultProjectRole, PlatformRole, PrincipalType, User, UserIdentityProvider } from '@activepieces/shared'
import { FastifyInstance, LightMyRequestResponse } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { generateMockToken } from '../../../helpers/auth'
import { db } from '../../../helpers/db'
import { createMockProjectMember, createMockUser, mockAndSaveBasicSetup, mockBasicUser } from '../../../helpers/mocks'
import { createServiceContext, createTestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance | null = null

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

describe('User Profile API', () => {
    describe('GET /v1/users/:id', () => {
        it('should get user by id', async () => {
            const ctx = await createTestContext(app!)

            const response = await ctx.get(`/v1/users/${ctx.user.id}`)

            expect(response?.statusCode).toBe(StatusCodes.OK)
            const body = response?.json()
            expect(body.id).toBe(ctx.user.id)
            expect(body.platformId).toBe(ctx.platform.id)
            expect(body.email).toBe(ctx.userIdentity.email)
            expect(body.firstName).toBe(ctx.userIdentity.firstName)
            expect(body.lastName).toBe(ctx.userIdentity.lastName)
        })

        it('should return 404 for non-existent user', async () => {
            const ctx = await createTestContext(app!)

            const response = await ctx.get(`/v1/users/${apId()}`)

            expect(response?.statusCode).toBe(StatusCodes.NOT_FOUND)
        })

        it('should return 404 for user on different platform', async () => {
            const ctx1 = await createTestContext(app!)
            const ctx2 = await createTestContext(app!)

            const response = await ctx2.get(`/v1/users/${ctx1.user.id}`)

            expect(response?.statusCode).toBe(StatusCodes.NOT_FOUND)
        })

        it('should allow API-key (SERVICE) callers to fetch a user on their platform', async () => {
            const ctx = await createTestContext(app!)
            const serviceCtx = await createServiceContext(app!, ctx)

            const response = await serviceCtx.get(`/v1/users/${ctx.user.id}`)

            expect(response?.statusCode).toBe(StatusCodes.OK)
            const body = response?.json()
            expect(body.id).toBe(ctx.user.id)
            expect(body.platformId).toBe(ctx.platform.id)
            expect(body.email).toBe(ctx.userIdentity.email)
        })

        it('should return 404 when an API-key tries to fetch a user on a different platform', async () => {
            const ctx1 = await createTestContext(app!)
            const ctx2 = await createTestContext(app!)
            const serviceCtx2 = await createServiceContext(app!, ctx2)

            const response = await serviceCtx2.get(`/v1/users/${ctx1.user.id}`)

            expect(response?.statusCode).toBe(StatusCodes.NOT_FOUND)
        })

        it('returns 404 when an embedded user reads the platform owner they share no project with', async () => {
            const { mockOwner, mockPlatform } = await mockAndSaveBasicSetup()
            const { token } = await saveEmbeddedUser({ platformId: mockPlatform.id })

            const response = await getUser({ token, userId: mockOwner.id })

            expect(response.statusCode).toBe(StatusCodes.NOT_FOUND)
        })

        it('returns 404 when an embedded user reads a member they share no project with', async () => {
            const { mockPlatform } = await mockAndSaveBasicSetup()
            const { token } = await saveEmbeddedUser({ platformId: mockPlatform.id })
            const { mockUser: member } = await mockBasicUser({ user: { platformId: mockPlatform.id, platformRole: PlatformRole.MEMBER } })

            const response = await getUser({ token, userId: member.id })

            expect(response.statusCode).toBe(StatusCodes.NOT_FOUND)
        })

        it('lets an embedded user read their own record', async () => {
            const { mockPlatform } = await mockAndSaveBasicSetup()
            const { embeddedUser, token } = await saveEmbeddedUser({ platformId: mockPlatform.id })

            const response = await getUser({ token, userId: embeddedUser.id })

            expect(response.statusCode).toBe(StatusCodes.OK)
            expect(response.json().id).toBe(embeddedUser.id)
        })

        it('lets an embedded user read a member of a project they share', async () => {
            const { mockPlatform, mockProject } = await mockAndSaveBasicSetup()
            const { embeddedUser, token } = await saveEmbeddedUser({ platformId: mockPlatform.id })
            const { mockUser: teammate } = await mockBasicUser({ user: { platformId: mockPlatform.id, platformRole: PlatformRole.MEMBER } })
            const editorRole = await db.findOneByOrFail<ProjectRole>('project_role', { name: DefaultProjectRole.EDITOR })
            await db.save('project_member', [
                createMockProjectMember({ userId: embeddedUser.id, platformId: mockPlatform.id, projectId: mockProject.id, projectRoleId: editorRole.id }),
                createMockProjectMember({ userId: teammate.id, platformId: mockPlatform.id, projectId: mockProject.id, projectRoleId: editorRole.id }),
            ])

            const response = await getUser({ token, userId: teammate.id })

            expect(response.statusCode).toBe(StatusCodes.OK)
            expect(response.json().id).toBe(teammate.id)
        })

        it('still lets a non-embedded member read another user on the platform', async () => {
            const { mockOwner, mockPlatform } = await mockAndSaveBasicSetup()
            const { mockUser: member } = await mockBasicUser({ user: { platformId: mockPlatform.id, platformRole: PlatformRole.MEMBER } })
            const token = await generateMockToken({ id: member.id, type: PrincipalType.USER, platform: { id: mockPlatform.id } })

            const response = await getUser({ token, userId: mockOwner.id })

            expect(response.statusCode).toBe(StatusCodes.OK)
        })
    })

    describe('DELETE /v1/users/me/profile-picture', () => {
        it('should delete profile picture', async () => {
            const ctx = await createTestContext(app!)

            const response = await ctx.delete('/v1/users/me/profile-picture')

            expect(response?.statusCode).toBe(StatusCodes.OK)
            const body = response?.json()
            expect(body.success).toBe(true)
        })
    })

    describe('POST /v1/users/me/name', () => {
        it('saves a trimmed first and last name', async () => {
            const ctx = await createTestContext(app!)

            const response = await ctx.post('/v1/users/me/name', { firstName: '  Maya ', lastName: 'Rahman-Ali' })
            const fetched = await ctx.get(`/v1/users/${ctx.user.id}`)

            expect(response?.statusCode).toBe(StatusCodes.OK)
            expect(response?.json().firstName).toBe('Maya')
            expect(fetched?.json().lastName).toBe('Rahman-Ali')
        })

        it.each([
            { firstName: '', lastName: 'Rahman' },
            { firstName: 'Maya', lastName: '   ' },
            { firstName: 'Maya.', lastName: 'Rahman' },
            { firstName: 'Maya', lastName: 'Rah/man' },
            { firstName: 'M'.repeat(101), lastName: 'Rahman' },
        ])('rejects $firstName / $lastName', async (body) => {
            const ctx = await createTestContext(app!)

            const response = await ctx.post('/v1/users/me/name', body)
            const fetched = await ctx.get(`/v1/users/${ctx.user.id}`)

            expect(response?.statusCode).toBe(StatusCodes.BAD_REQUEST)
            expect(fetched?.json().firstName).toBe(ctx.userIdentity.firstName)
            expect(fetched?.json().lastName).toBe(ctx.userIdentity.lastName)
        })

        it('refuses users managed by SCIM or JWT', async () => {
            const ctx = await createTestContext(app!)
            await databaseConnection().getRepository('user').update({ id: ctx.user.id }, { externalId: apId() })

            const response = await ctx.post('/v1/users/me/name', { firstName: 'Maya', lastName: 'Rahman' })
            const fetched = await ctx.get(`/v1/users/${ctx.user.id}`)

            expect(response?.statusCode).toBe(StatusCodes.FORBIDDEN)
            expect(fetched?.json().firstName).toBe(ctx.userIdentity.firstName)
        })

        it('refuses a user provisioned on another platform', async () => {
            const ctx = await createTestContext(app!)
            const { mockPlatform: otherPlatform } = await mockAndSaveBasicSetup()
            await databaseConnection().getRepository('user').save(createMockUser({
                identityId: ctx.user.identityId,
                platformId: otherPlatform.id,
                externalId: apId(),
            }))

            const response = await ctx.post('/v1/users/me/name', { firstName: 'Maya', lastName: 'Rahman' })
            const fetched = await ctx.get(`/v1/users/${ctx.user.id}`)

            expect(response?.statusCode).toBe(StatusCodes.FORBIDDEN)
            expect(fetched?.json().firstName).toBe(ctx.userIdentity.firstName)
        })
    })
})

async function saveEmbeddedUser({ platformId }: { platformId: string }): Promise<{ embeddedUser: User, token: string }> {
    const { mockUser: embeddedUser } = await mockBasicUser({
        userIdentity: { provider: UserIdentityProvider.JWT },
        user: { platformId, platformRole: PlatformRole.MEMBER },
    })
    const token = await generateMockToken({ id: embeddedUser.id, type: PrincipalType.USER, platform: { id: platformId } })
    return { embeddedUser, token }
}

async function getUser({ token, userId }: { token: string, userId: string }): Promise<LightMyRequestResponse> {
    return app!.inject({
        method: 'GET',
        url: `/api/v1/users/${userId}`,
        headers: { authorization: `Bearer ${token}` },
    })
}
