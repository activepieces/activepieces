import { ActivepiecesError, ErrorCode, Permission } from '@activepieces/core-utils'
import { Principal, PrincipalType, Project, ProjectType } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { userService } from '../user/user-service'
import { projectAccessHooks } from './project-access-hooks'
import { projectService } from './project-service'

export const projectAccess = (log: FastifyBaseLogger): ProjectAccess => ({
    async listReadable({ platformId, userId, permission }: ListReadableParams): Promise<Project[]> {
        const user = await userService(log).getOneOrFail({ id: userId })
        const isPrivileged = userService(log).isUserPrivileged(user)
        const allProjects = await projectService(log).getAllForUser({ platformId, userId, isPrivileged })
        const visibleProjects = allProjects.filter((project) => isVisibleToUser({ project, userId }))
        if (visibleProjects.length === 0) {
            return []
        }
        return projectAccessHooks.get(log).filterByPermission({
            projects: visibleProjects,
            platformId,
            userId,
            permission,
            isPrivileged,
        })
    },
    async listReadableIds(params: ListReadableParams): Promise<string[]> {
        const projects = await this.listReadable(params)
        return projects.map((project) => project.id)
    },
    async listReadableIdsForUser({ principal, permission }: ListReadableIdsForUserParams): Promise<string[]> {
        if (principal.type !== PrincipalType.USER) {
            throw new ActivepiecesError({
                code: ErrorCode.AUTHORIZATION,
                params: { message: 'Project ID is required' },
            })
        }
        return this.listReadableIds({ platformId: principal.platform.id, userId: principal.id, permission })
    },
})

function isVisibleToUser({ project, userId }: { project: Project, userId: string }): boolean {
    return project.type !== ProjectType.PERSONAL || project.ownerId === userId
}

export const CROSS_PROJECT_MAX_PAGE_SIZE = 1000

type ProjectAccess = {
    listReadable(params: ListReadableParams): Promise<Project[]>
    listReadableIds(params: ListReadableParams): Promise<string[]>
    listReadableIdsForUser(params: ListReadableIdsForUserParams): Promise<string[]>
}

type ListReadableParams = {
    platformId: string
    userId: string
    permission: Permission
}

type ListReadableIdsForUserParams = {
    principal: Principal
    permission: Permission
}
