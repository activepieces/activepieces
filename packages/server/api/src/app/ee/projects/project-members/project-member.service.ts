import { ActivepiecesError, ApId, apId, chunk, Cursor, ErrorCode, isNil, Permission, PlatformId, ProjectId, ProjectRole, SeekPage, tryCatch, UserId } from '@activepieces/core-utils'
import { ApEdition, DefaultProjectRole, PlatformRole, ProjectMember, ProjectMemberId, ProjectMemberWithUser, ProjectType, UserStatus } from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { EntityManager, Equal, In } from 'typeorm'
import { repoFactory } from '../../../core/db/repo-factory'
import { distributedLock } from '../../../database/redis-connections'
import { likePattern } from '../../../helper/like-pattern'
import { buildPaginator } from '../../../helper/pagination/build-paginator'
import { paginationHelper } from '../../../helper/pagination/pagination-utils'
import { system } from '../../../helper/system/system'
import { mcpGrantRevocation } from '../../../mcp/oauth/token/mcp-grant-revocation'
import { projectRepo } from '../../../project/project-repo'
import { projectService } from '../../../project/project-service'
import { UserSchema } from '../../../user/user-entity'
import { userService } from '../../../user/user-service'
import { projectRoleService } from '../project-role/project-role.service'
import {
    ProjectMemberEntity,
    ProjectMemberSchema,
} from './project-member.entity'
const repo = repoFactory(ProjectMemberEntity)
const MEMBERSHIP_INSERT_BATCH_SIZE = 50

export const projectMemberService = (log: FastifyBaseLogger) => ({
    async upsert({
        userId,
        projectId,
        projectRoleName,
        entityManager,
    }: UpsertParams): Promise<ProjectMember> {
        const { platformId } = await projectService(log).getOneOrThrow(projectId)
        const existingProjectMember = await repo(entityManager).findOneBy({
            projectId,
            userId,
            platformId,
        })
        const projectMemberId = existingProjectMember?.id ?? apId()

        const projectRole = await projectRoleService.getOneOrThrow({
            name: projectRoleName,
            platformId,
        })

        const projectMember: NewProjectMember = {
            id: projectMemberId,
            updated: dayjs().toISOString(),
            userId,
            platformId,
            projectId,
            projectRoleId: projectRole.id,
        }

        await repo(entityManager).upsert(projectMember, [
            'projectId',
            'userId',
            'platformId',
        ])

        return repo(entityManager).findOneOrFail({
            where: {
                id: projectMemberId,
            },
        })
    },
    async addToTeamProjects({ userId, platformId, projectIds, projectRoleName, entityManager }: AddToTeamProjectsParams): Promise<void> {
        const liveTeamProjects = await projectRepo(entityManager).find({
            select: { id: true },
            where: { id: In(projectIds), platformId, type: ProjectType.TEAM },
        })
        if (liveTeamProjects.length === 0) {
            return
        }
        const projectRole = await projectRoleService.getOneOrThrow({ name: projectRoleName, platformId, entityManager })
        const now = dayjs().toISOString()
        const projectMembers: NewProjectMember[] = liveTeamProjects.map((project) => ({
            id: apId(),
            updated: now,
            userId,
            platformId,
            projectId: project.id,
            projectRoleId: projectRole.id,
        }))
        for (const batch of chunk(projectMembers, MEMBERSHIP_INSERT_BATCH_SIZE)) {
            await repo(entityManager)
                .createQueryBuilder()
                .insert()
                .values(batch)
                .orIgnore()
                .execute()
        }
    },
    async list(
        {
            platformId,
            projectId,
            cursorRequest,
            limit,
            projectRoleId,
            search,
            includeLastProject = false,
        }: ListParams,
    ): Promise<SeekPage<ProjectMemberWithUser>> {
        const decodedCursor = paginationHelper.decodeCursor(cursorRequest)
        const paginator = buildPaginator({
            entity: ProjectMemberEntity,
            query: {
                limit,
                order: 'ASC',
                afterCursor: decodedCursor.nextCursor,
                beforeCursor: decodedCursor.previousCursor,
            },
        })
        // Eager-load every relation the response needs (user + its identity, project
        // role, project) in a single query. These are all many-to-one, so there is no
        // row fan-out and the cursor LIMIT stays correct. This avoids the previous N+1
        // that ran ~5 queries per returned member.
        const queryBuilder = repo()
            .createQueryBuilder('project_member')
            .leftJoinAndSelect('project_member.user', 'user')
            .leftJoinAndSelect('user.identity', 'identity')
            .leftJoinAndSelect('project_member.projectRole', 'projectRole')
            .leftJoinAndSelect('project_member.project', 'project')
            .where({ platformId })

        if (projectId) {
            queryBuilder.andWhere({ projectId })
        }

        if (projectRoleId) {
            queryBuilder.andWhere({ projectRoleId })
        }

        if (search) {
            queryBuilder.andWhere(
                '(CONCAT(identity."firstName", \' \', identity."lastName") ILIKE :search OR identity.email ILIKE :search)',
                { search: likePattern(search) },
            )
        }

        const { data, cursor } = await paginator.paginate(queryBuilder)
        const members = data
            .map(toProjectMemberWithUser)
            .filter((member): member is ProjectMemberWithUser => !isNil(member))
        if (!includeLastProject) {
            return paginationHelper.createPage<ProjectMemberWithUser>(members, cursor)
        }
        const memberUserIds = members
            .filter((member) => isGuardedUser(member.user))
            .map((member) => member.userId)
        const projectCounts = await countProjectsOfUsers({ userIds: memberUserIds, platformId })
        const enrichedData = members.map((member) => ({
            ...member,
            isLastProject: isGuardedUser(member.user) && (projectCounts.get(member.userId) ?? 0) <= 1,
        }))
        return paginationHelper.createPage<ProjectMemberWithUser>(enrichedData, cursor)
    },
    async getRole({
        userId,
        projectId,
    }: {
        projectId: ProjectId
        userId: UserId
    }): Promise<ProjectRole | null> {
        const project = await projectService(log).getOneOrThrow(projectId)
        const user = await userService(log).getOneOrFail({
            id: userId,
        })

        if (user.id === project.ownerId) {
            return projectRoleService.getOneOrThrow({ name: DefaultProjectRole.ADMIN, platformId: project.platformId })
        }
        if (project.platformId === user.platformId && user.platformRole === PlatformRole.ADMIN) {
            return projectRoleService.getOneOrThrow({ name: DefaultProjectRole.ADMIN, platformId: project.platformId })
        }
        if (project.platformId === user.platformId && user.platformRole === PlatformRole.OPERATOR) {
            return projectRoleService.getOneOrThrow({ name: DefaultProjectRole.EDITOR, platformId: project.platformId })
        }
        const member = await repo().findOneBy({
            projectId,
            userId,
        })

        if (!member) {
            return null
        }

        const projectRole = await projectRoleService.getOneOrThrowById({
            id: member.projectRoleId,
        })

        return projectRole
    },
    async update(params: UpdateMemberRole): Promise<ProjectMember> {
        const projectRole = await projectRoleService.getOneOrThrow({
            name: params.role,
            platformId: params.platformId,
        })

        const projectMember = await repo().findOneBy({
            id: params.id,
        })

        if (
            isNil(projectMember)
            || projectMember.projectId !== params.projectId
            || projectMember.platformId !== params.platformId
        ) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityType: 'project_member', entityId: params.id, message: 'Project member not found' },
            })
        }

        await repo().update({
            id: params.id,
            projectId: params.projectId,
        }, {
            projectRoleId: projectRole.id,
        })
        return {
            ...projectMember,
            projectRoleId: projectRole.id,
            updated: dayjs().toISOString(),
        }
    },
    async getIdsOfProjects({
        userId,
        platformId,
    }: GetIdsOfProjectsParams): Promise<string[]> {
        const edition = system.getEdition()
        if (edition === ApEdition.COMMUNITY) {
            return []
        }
        const members = await repo().findBy({
            userId,
            platformId: Equal(platformId),
        })
        return members.map((member) => member.projectId)
    },
    async removeFromProject({ projectId, memberId, enforceLastProjectGuard }: RemoveFromProjectParams): Promise<void> {
        const member = await repo().findOneBy({ projectId, id: memberId })
        if (isNil(member)) {
            return
        }
        await distributedLock(log).runExclusive({
            key: `project-member-removal-${member.userId}`,
            timeoutInSeconds: 30,
            fn: async () => {
                const currentMember = await repo().findOneBy({ projectId, id: memberId })
                if (isNil(currentMember)) {
                    return
                }
                if (enforceLastProjectGuard) {
                    await assertMemberKeepsAProject({ member: currentMember, log })
                }
                await this.delete(projectId, memberId)
            },
        })
    },
    async delete(
        projectId: ProjectId,
        invitationId: ProjectMemberId,
    ): Promise<void> {
        const member = await repo().findOneBy({ projectId, id: invitationId })
        await repo().delete({ projectId, id: invitationId })
        if (isNil(member)) {
            return
        }
        const { data: role } = await tryCatch(() => this.getRole({ userId: member.userId, projectId }))
        if (isNil(role)) {
            await mcpGrantRevocation.revokeActiveGrants({ scope: { userId: member.userId, projectId, platformId: member.platformId }, log })
        }
    },
    async countTotalUsersByProjects(projectIds: ProjectId[]): Promise<Map<ProjectId, number>> {
        if (projectIds.length === 0) return new Map()
        
        const result = await repo()
            .createQueryBuilder('project_member')
            .select('project_member.projectId', 'projectId')
            .addSelect('COUNT(*)', 'count')
            .where('project_member.projectId IN (:...projectIds)', { projectIds })
            .groupBy('project_member.projectId')
            .getRawMany()
        
        return new Map(result.map(r => [r.projectId, parseInt(r.count)]))
    },
    async hasPermissionOnAnyProject(params: HasPermissionOnAnyProjectParams): Promise<boolean> {
        const projectIds = await this.listProjectIdsWithPermission(params)
        return projectIds.length > 0
    },
    async listProjectIdsWithPermission({ userId, platformId, permission }: HasPermissionOnAnyProjectParams): Promise<ProjectId[]> {
        const rows = await repo()
            .createQueryBuilder('project_member')
            .select('project_member.projectId', 'projectId')
            .innerJoin('project_member.projectRole', 'project_role')
            .innerJoin('project_member.project', 'project')
            .where('project_member.userId = :userId', { userId })
            .andWhere('project_member.platformId = :platformId', { platformId })
            .andWhere(':permission = ANY(project_role.permissions)', { permission })
            .andWhere('project.deleted IS NULL')
            .getRawMany<{ projectId: ProjectId }>()
        return rows.map((row) => row.projectId)
    },
    async listProjectMemberUserIds({ projectId }: { projectId: ProjectId }): Promise<UserId[]> {
        const rows = await repo()
            .createQueryBuilder('project_member')
            .select('project_member.userId', 'userId')
            .where('project_member.projectId = :projectId', { projectId })
            .getRawMany<{ userId: UserId }>()
        return rows.map((row) => row.userId)
    },
    async countActiveUsersByProjects(projectIds: ProjectId[]): Promise<Map<ProjectId, number>> {
        if (projectIds.length === 0) return new Map()
        
        const result = await repo()
            .createQueryBuilder('project_member')
            .select('project_member.projectId', 'projectId')
            .addSelect('COUNT(DISTINCT user.id)', 'count')
            .leftJoin('user', 'user', '"user"."id" = "project_member"."userId"')
            .where('project_member.projectId IN (:...projectIds)', { projectIds })
            .andWhere('user.status = :activeStatus', { activeStatus: UserStatus.ACTIVE })
            .groupBy('project_member.projectId')
            .getRawMany()
        
        return new Map(result.map(r => [r.projectId, parseInt(r.count)]))
    },
})

function isGuardedUser({ platformRole, status }: { platformRole: PlatformRole, status: UserStatus }): boolean {
    return platformRole === PlatformRole.MEMBER && status === UserStatus.ACTIVE
}

async function assertMemberKeepsAProject({ member, log }: AssertMemberKeepsAProjectParams): Promise<void> {
    const user = await userService(log).getOneOrFail({ id: member.userId })
    if (!isGuardedUser(user)) {
        return
    }
    const projectCounts = await countProjectsOfUsers({ userIds: [member.userId], platformId: member.platformId })
    if ((projectCounts.get(member.userId) ?? 0) <= 1) {
        throw new ActivepiecesError({
            code: ErrorCode.LAST_PROJECT,
            params: {},
        })
    }
}

async function countProjectsOfUsers({ userIds, platformId }: CountProjectsOfUsersParams): Promise<Map<UserId, number>> {
    if (userIds.length === 0) {
        return new Map()
    }
    const [memberships, personalProjects] = await Promise.all([
        repo()
            .createQueryBuilder('project_member')
            .innerJoin('project', 'project', 'project.id = project_member."projectId" AND project.deleted IS NULL')
            .select('project_member."userId"', 'userId')
            .addSelect('COUNT(*)', 'count')
            .where('project_member."userId" IN (:...userIds)', { userIds })
            .andWhere('project_member."platformId" = :platformId', { platformId })
            .groupBy('project_member."userId"')
            .getRawMany<{ userId: UserId, count: string }>(),
        projectRepo()
            .createQueryBuilder('project')
            .select('project."ownerId"', 'userId')
            .addSelect('COUNT(*)', 'count')
            .where('project."ownerId" IN (:...userIds)', { userIds })
            .andWhere('project."platformId" = :platformId', { platformId })
            .andWhere('project.type = :type', { type: ProjectType.PERSONAL })
            .groupBy('project."ownerId"')
            .getRawMany<{ userId: UserId, count: string }>(),
    ])
    const counts = new Map<UserId, number>()
    for (const row of [...memberships, ...personalProjects]) {
        counts.set(row.userId, (counts.get(row.userId) ?? 0) + Number(row.count))
    }
    return counts
}

type ListParams = {
    platformId: PlatformId
    projectId?: ProjectId
    cursorRequest: Cursor | null
    limit: number
    projectRoleId?: string
    search?: string
    includeLastProject?: boolean
}

type GetIdsOfProjectsParams = {
    userId: UserId
    platformId: PlatformId
}

type UpsertParams = {
    userId: string
    projectId: ProjectId
    projectRoleName: string
    entityManager?: EntityManager
}

type AddToTeamProjectsParams = {
    userId: UserId
    platformId: PlatformId
    projectIds: ProjectId[]
    projectRoleName: string
    entityManager?: EntityManager
}

type RemoveFromProjectParams = {
    projectId: ProjectId
    memberId: ProjectMemberId
    enforceLastProjectGuard: boolean
}

type CountProjectsOfUsersParams = {
    userIds: UserId[]
    platformId: PlatformId
}

type AssertMemberKeepsAProjectParams = {
    member: ProjectMemberSchema
    log: FastifyBaseLogger
}

type NewProjectMember = Omit<ProjectMember, 'created' | 'projectRole'>

type UpdateMemberRole = {
    id: ApId
    projectId: ProjectId
    platformId: PlatformId
    role: string
}

type HasPermissionOnAnyProjectParams = {
    userId: UserId
    platformId: PlatformId
    permission: Permission
}

function toProjectMemberWithUser(
    member: ProjectMemberSchema,
): ProjectMemberWithUser | null {
    const { project, projectRole } = member
    // Skip members whose project has been soft-deleted (matches the prior behaviour).
    if (isNil(project) || !isNil(project.deleted)) {
        return null
    }

    const user = member.user as UserSchema
    if (isNil(user) || isNil(user.identity)) {
        return null
    }
    const { identity } = user
    return {
        id: member.id,
        created: member.created,
        updated: member.updated,
        platformId: member.platformId,
        projectId: member.projectId,
        userId: member.userId,
        projectRoleId: member.projectRoleId,
        projectRole,
        project: {
            id: project.id,
            displayName: project.displayName,
        },
        user: {
            platformId: user.platformId,
            platformRole: user.platformRole,
            status: user.status,
            externalId: user.externalId,
            email: identity.email,
            id: user.id,
            firstName: identity.firstName,
            lastName: identity.lastName,
            created: user.created,
            updated: user.updated,
        },
    }
}