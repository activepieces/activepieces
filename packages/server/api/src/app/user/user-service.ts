import { ActivepiecesError, apId, assertNotNullOrUndefined, Cursor, ErrorCode, isNil, PlatformId, ProjectId, SeekPage, spreadIfDefined, UserId } from '@activepieces/core-utils'
import { ApEdition, newMemberSettingsUtils, PlatformRole, ProjectType, User, UserIdentity, UserStatus, UserWithMetaInformation } from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { nanoid } from 'nanoid'
import { EntityManager, In, IsNull, Not, SelectQueryBuilder } from 'typeorm'
import { userIdentityRepository, userIdentityService } from '../authentication/user-identity/user-identity-service'
import { repoFactory } from '../core/db/repo-factory'
import { transaction } from '../core/db/transaction'
import { platformPlanService } from '../ee/platform/platform-plan/platform-plan.service'
import { platformProjectService } from '../ee/projects/platform-project-service'
import { projectMemberRepo } from '../ee/projects/project-role/project-role.service'
import { buildPaginator } from '../helper/pagination/build-paginator'
import { paginationHelper } from '../helper/pagination/pagination-utils'
import { system } from '../helper/system/system'
import { mcpGrantRevocation } from '../mcp/oauth/token/mcp-grant-revocation'
import { platformService } from '../platform/platform.service'
import { projectService } from '../project/project-service'
import { UserEntity, UserSchema } from './user-entity'
import { userHooks } from './user-hooks'


export const userRepo = repoFactory(UserEntity)

export const userService = (log: FastifyBaseLogger) => ({
    async create(params: CreateParams): Promise<User> {
        const isActive = params.isActive ?? true
        const user: NewUser = {
            id: apId(),
            identityId: params.identityId,
            platformRole: params.platformRole,
            status: isActive ? UserStatus.ACTIVE : UserStatus.INACTIVE,
            externalId: params.externalId,
            platformId: params.platformId,
        }
        return userRepo(params.entityManager).save(user)
    },
    async getOrCreateWithProject({ identity, platformId, platformRole }: GetOrCreateWithProjectParams): Promise<GetOrCreateWithProjectResult> {
        const user = await this.getOneByIdentityAndPlatform({
            identityId: identity.id,
            platformId,
        })
        if (isNil(user)) {
            const platform = await platformService(log).getOneWithPlanOrThrow(platformId)
            const defaultProjectIds = newMemberSettingsUtils.activeDefaultProjectIds({
                defaultProjectIds: await platformService(log).listDefaultProjectIds({ platformId }),
                projectRolesEnabled: platform.plan.projectRolesEnabled,
            })
            const createsPersonalProject = newMemberSettingsUtils.personalProjectsActive({
                autoCreatePersonalProjects: platform.autoCreatePersonalProjects,
                projectRolesEnabled: platform.plan.projectRolesEnabled,
            })
            const { newUser, personalProject } = await transaction(async (entityManager) => {
                const createdUser = await this.create({
                    identityId: identity.id,
                    platformId,
                    platformRole: platformRole ?? PlatformRole.MEMBER,
                    entityManager,
                })
                const createdPersonalProject = createsPersonalProject
                    ? await projectService(log).create({
                        displayName: identity.firstName + '\'s Project',
                        ownerId: createdUser.id,
                        platformId,
                        type: ProjectType.PERSONAL,
                        entityManager,
                        callPostCreateHooks: false,
                    })
                    : null
                await userHooks.get(log).postCreate({ user: createdUser, email: identity.email, platformId, defaultProjectIds, platformRoleAssigned: !isNil(platformRole), entityManager })
                return { newUser: createdUser, personalProject: createdPersonalProject }
            })
            if (!isNil(personalProject)) {
                await projectService(log).callProjectPostCreateHooks(personalProject)
            }
            return { user: newUser, created: true }
        }
        return { user, created: false }
    },
    async updateLastActiveDate({ id }: UpdateLastActiveDateParams): Promise<void> {
        await userRepo().update({ id }, { lastActiveDate: dayjs().toISOString() })
    },
    async update({ id, status, platformId, platformRole, externalId, actorId }: UpdateParams): Promise<UserWithMetaInformation> {
        const user = await this.getOrThrow({ id })
        assertNotNullOrUndefined(user.platformId, 'platformId')

        if (user.platformId !== platformId) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: {
                    entityType: 'user',
                    entityId: id,
                },
            })
        }

        const platform = await platformService(log).getOneOrThrow(user.platformId)
        if (!isNil(actorId)) {
            assertActorCanUpdate({ actorId, ownerId: platform.ownerId, user, platformRole, status })
        }
        if (platform.ownerId === user.id && status === UserStatus.INACTIVE) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: {
                    message: 'Admin cannot be deactivated',
                },
            })
        }

        const applyUpdate = (entityManager?: EntityManager): Promise<unknown> => userRepo(entityManager).update({
            id,
            platformId,
        }, {
            ...spreadIfDefined('status', status),
            ...spreadIfDefined('platformRole', platformRole),
            ...spreadIfDefined('externalId', externalId),
        })

        const isReactivation = user.status === UserStatus.INACTIVE && status === UserStatus.ACTIVE
        if (isReactivation) {
            const reactivatingPlatformId = user.platformId
            await transaction(async (entityManager) => {
                await platformPlanService(log).checkUsersExceededLimit({ platformId: reactivatingPlatformId, entityManager })
                await applyUpdate(entityManager)
            })
        }
        else {
            await applyUpdate()
        }
        if (status === UserStatus.INACTIVE) {
            await mcpGrantRevocation.revokeActiveGrants({ scope: { userId: id, platformId }, log })
        }

        return this.getMetaInformation({ id })
    },
    async getUsersByIdentityId({ identityId }: GetUsersByIdentityIdParams): Promise<Pick<User, 'id' | 'platformId'>[]> {
        return userRepo().find({ where: { identityId } }).then((users) => users.map((user) => ({ id: user.id, platformId: user.platformId })))
    },
    async countByPlatformId(platformId: string): Promise<number> {
        return userRepo().countBy({ platformId })
    },
    async countActiveByPlatformId({ platformId, entityManager }: ActiveByPlatformIdParams): Promise<number> {
        return userRepo(entityManager).countBy({ platformId, status: UserStatus.ACTIVE })
    },
    activeUsersQuery({ platformId, entityManager }: ActiveByPlatformIdParams): SelectQueryBuilder<UserSchema> {
        return userRepo(entityManager)
            .createQueryBuilder('user')
            .where('user.platformId = :platformId', { platformId })
            .andWhere('user.status = :status', { status: UserStatus.ACTIVE })
    },
    async lockActiveByPlatformId({ platformId, entityManager }: ActiveByPlatformIdParams): Promise<void> {
        await this.activeUsersQuery({ platformId, entityManager }).setLock('for_no_key_update').select('user.id').getMany()
    },
    async list({ platformId, externalId, cursorRequest, limit }: ListParams): Promise<SeekPage<UserWithMetaInformation>> {
        const decodedCursor = paginationHelper.decodeCursor(cursorRequest)
        const paginator = buildPaginator({
            entity: UserEntity,
            query: {
                limit,
                afterCursor: decodedCursor.nextCursor,
                beforeCursor: decodedCursor.previousCursor,
            },
        })
        const { data, cursor } = await paginator.paginate(userRepo().createQueryBuilder('user').where({
            platformId,
            ...spreadIfDefined('externalId', externalId),
        }))

        const [usersWithMetaInformation, userIdsWithProjects] = await Promise.all([
            Promise.all(data.map(this.getMetaInformation)),
            projectService(log).listUserIdsWithProjects({ platformId, userIds: data.map((user) => user.id) }),
        ])
        return paginationHelper.createPage<UserWithMetaInformation>(usersWithMetaInformation.map((user) => ({
            ...user,
            hasProjects: userIdsWithProjects.includes(user.id),
        })), cursor)
    },
    async getByIdentityId({ identityId }: GetByIdentityId): Promise<UserSchema[]> {
        return userRepo().find({ where: { identityId } })
    },
    async hasProvisionedMembership({ identityId }: GetByIdentityId): Promise<boolean> {
        return userRepo().existsBy({ identityId, externalId: Not(IsNull()) })
    },
    async getOneByIdentityAndPlatform({ identityId, platformId }: GetOneByIdentityIdParams): Promise<User | null> {
        return userRepo().findOneBy({ identityId, platformId: isNil(platformId) ? IsNull() : platformId })
    },
    async get({ id }: IdParams): Promise<User | null> {
        return userRepo().findOneBy({ id })
    },
    async getOrThrow({ id }: IdParams): Promise<User> {
        const user = await userRepo().findOneBy({ id })
        if (isNil(user)) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityType: 'user', entityId: id },
            })
        }
        return user
    },
    async getOneOrFail({ id }: IdParams): Promise<User> {
        return userRepo().findOneOrFail({ where: { id } })
    },
    async getOneByIdAndPlatformIdOrThrow({ id, platformId }: GetOneByIdAndPlatformIdParams): Promise<UserWithMetaInformation> {
        const user = await userRepo().findOne({ where: { id, platformId } })
        if (isNil(user)) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityType: 'user', entityId: id },
            })
        }
        return this.getMetaInformation({ id })
    },
    async delete({ id, platformId }: DeleteParams): Promise<void> {
        await assertNotPlatformOwner({ id, platformId, log })
        const user = await userRepo().findOneBy({ id, platformId })
        if (isNil(user)) {
            return
        }
        await platformProjectService(log).deletePersonalProjectForUser({
            userId: id,
            platformId,
        })
        await transaction(async (entityManager) => {
            await userRepo(entityManager).delete({
                id,
                platformId,
            })
            await deleteIdentityIfOrphaned({ identityId: user.identityId, entityManager })
        })
        await mcpGrantRevocation.revokeActiveGrants({ scope: { userId: id, platformId }, log })
    },
    async removeFromPlatform({ id, platformId }: DeleteParams): Promise<void> {
        await assertNotPlatformOwner({ id, platformId, log })
        const user = await this.getOneOrFail({ id })
        await platformProjectService(log).deletePersonalProjectForUser({
            userId: id,
            platformId,
        })
        await userRepo().update({
            id,
            platformId,
        }, {
            platformId: null,
        })
        await userIdentityRepository().update(user.identityId, {
            tokenVersion: nanoid(),
        })
        await userIdentityRepository().update({
            id: user.identityId,
            lastLoggedInPlatformId: platformId,
        }, {
            lastLoggedInPlatformId: null,
        })
        await mcpGrantRevocation.revokeActiveGrants({ scope: { userId: id, platformId }, log })
    },

    async getByPlatformRole(id: PlatformId, role: PlatformRole): Promise<UserSchema[]> {
        return userRepo().find({ where: { platformId: id, platformRole: role }, relations: { identity: true } })
    },
    async listProjectUsers({ platformId, projectId }: ListUsersForProjectParams): Promise<UserWithMetaInformation[]> {
        const users = await getUsersForProject(platformId, projectId)
        const usersWithMetaInformation = await userRepo().find({ where: { platformId, id: In(users) }, relations: { identity: true } }).then((users) => users.map(this.getMetaInformation))
        return Promise.all(usersWithMetaInformation)
    },
    async getByPlatformAndExternalId({
        platformId,
        externalId,
    }: GetByPlatformAndExternalIdParams): Promise<User | null> {
        return userRepo().findOneBy({
            platformId,
            externalId,
        })
    },
    async getMetaInformation({ id }: IdParams): Promise<UserWithMetaInformation> {
        const user = await userRepo().findOneByOrFail({ id })
        const identity = await userIdentityService(log).getBasicInformation(user.identityId)
        return {
            id: user.id,
            email: identity.email,
            firstName: identity.firstName,
            lastName: identity.lastName,
            platformId: user.platformId,
            platformRole: user.platformRole,
            status: user.status,
            externalId: user.externalId,
            created: user.created,
            updated: user.updated,
            lastActiveDate: user.lastActiveDate,
            imageUrl: identity.imageUrl,
        }
    },

    async addOwnerToPlatform({
        id,
        platformId,
    }: UpdatePlatformIdParams): Promise<void> {
        await userRepo().update(id, {
            updated: dayjs().toISOString(),
            platformRole: PlatformRole.ADMIN,
            platformId,
        })
    },

    isActive({ user, identity }: IsActiveParams): boolean {
        return user.status === UserStatus.ACTIVE && identity.verified
    },
    async isActiveOnPlatform({ id, platformId }: GetOneByIdAndPlatformIdParams): Promise<boolean> {
        const user = await userRepo().findOne({
            where: { id, platformId },
            relations: { identity: true },
            select: { id: true, status: true, identity: { id: true, verified: true } },
        })
        if (isNil(user)) {
            return false
        }
        return this.isActive({ user, identity: user.identity })
    },
    isUserPrivileged(user: User): boolean {
        return user.platformRole === PlatformRole.ADMIN || user.platformRole === PlatformRole.OPERATOR
    },
})

export function mapToUserWithMetaInformation(user: (User & { identity?: UserIdentity }) | null): UserWithMetaInformation | null {
    if (isNil(user)) {
        return null
    }
    const identity = user.identity
    if (isNil(identity)) {
        return null
    }
    return {
        id: user.id,
        email: identity.email,
        firstName: identity.firstName,
        lastName: identity.lastName,
        platformId: user.platformId,
        platformRole: user.platformRole,
        status: user.status,
        externalId: user.externalId,
        created: user.created,
        updated: user.updated,
        lastActiveDate: user.lastActiveDate,
        imageUrl: identity.imageUrl,
    }
}

async function assertNotPlatformOwner({ id, platformId, log }: DeleteParams & { log: FastifyBaseLogger }): Promise<void> {
    const platform = await platformService(log).getOneOrThrow(platformId)
    if (platform.ownerId === id) {
        throw new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: {
                message: 'Platform owner cannot be deleted',
            },
        })
    }
}

function assertActorCanUpdate({ actorId, ownerId, user, platformRole, status }: AssertActorCanUpdateParams): void {
    if (user.id === ownerId && actorId !== ownerId) {
        throw new ActivepiecesError({
            code: ErrorCode.AUTHORIZATION,
            params: {
                message: 'Only the platform owner can update the platform owner',
            },
        })
    }
    const changesOwnRole = !isNil(platformRole) && platformRole !== user.platformRole
    if (user.id === actorId && (changesOwnRole || status === UserStatus.INACTIVE)) {
        throw new ActivepiecesError({
            code: ErrorCode.AUTHORIZATION,
            params: {
                message: 'Users cannot change their own platform role or deactivate themselves',
            },
        })
    }
}

async function deleteIdentityIfOrphaned({ identityId, entityManager }: { identityId: string, entityManager: EntityManager }): Promise<void> {
    const identityStillReferenced = await userRepo(entityManager).existsBy({ identityId })
    if (!identityStillReferenced) {
        await userIdentityRepository(entityManager).delete({ id: identityId })
    }
}

async function getUsersForProject(platformId: PlatformId, projectId: string): Promise<UserId[]> {
    const platformAdmins = await userRepo().find({ where: { platformId, platformRole: PlatformRole.ADMIN } }).then((users) => users.map((user) => user.id))
    const edition = system.getEdition()
    if (edition === ApEdition.COMMUNITY) {
        return platformAdmins
    }
    const projectMembers = await projectMemberRepo().find({ where: { projectId, platformId } }).then((members) => members.map((member) => member.userId))
    return [...platformAdmins, ...projectMembers]
}

type UpdateLastActiveDateParams = {
    id: UserId
}

type GetOneByIdAndPlatformIdParams = {
    id: UserId
    platformId: PlatformId
}
type ListUsersForProjectParams = {
    projectId: ProjectId
    platformId: PlatformId
}

type DeleteParams = {
    id: UserId
    platformId: PlatformId
}


type ListParams = {
    platformId: PlatformId
    externalId?: string
    cursorRequest: Cursor
    limit?: number
}

type GetByIdentityId = {
    identityId: string
}


type GetOneByIdentityIdParams = {
    identityId: string
    platformId: PlatformId | null
}

type UpdateParams = {
    id: UserId
    status?: UserStatus
    platformId: PlatformId
    platformRole?: PlatformRole
    externalId?: string
    actorId?: string
}

type AssertActorCanUpdateParams = {
    actorId: string
    ownerId: string
    user: User
    platformRole?: PlatformRole
    status?: UserStatus
}

type CreateParams = {
    identityId: string
    platformId: string | null
    externalId?: string
    platformRole: PlatformRole
    isActive?: boolean
    entityManager?: EntityManager
}
type GetUsersByIdentityIdParams = {
    identityId: string
}

type ActiveByPlatformIdParams = {
    platformId: string
    entityManager?: EntityManager
}

type NewUser = Omit<User, 'created' | 'updated'>

type GetByPlatformAndExternalIdParams = {
    platformId: string
    externalId: string
}

type IdParams = {
    id: UserId
}

type UpdatePlatformIdParams = {
    id: UserId
    platformId: string
}

type GetOrCreateWithProjectParams = {
    identity: UserIdentity
    platformId: string
    platformRole?: PlatformRole
}

type IsActiveParams = {
    user: Pick<User, 'status'>
    identity: Pick<UserIdentity, 'verified'>
}

type GetOrCreateWithProjectResult = {
    user: User
    created: boolean
}
