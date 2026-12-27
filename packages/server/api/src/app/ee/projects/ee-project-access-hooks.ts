import { Project } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { ProjectAccessHooks } from '../../project/project-access-hooks'
import { projectMemberService } from './project-members/project-member.service'

export const projectAccessEnterpriseHooks = (log: FastifyBaseLogger): ProjectAccessHooks => ({
    async filterByPermission({ projects, platformId, userId, permission, isPrivileged }): Promise<Project[]> {
        if (isPrivileged) {
            return projects
        }
        const projectIdsGrantingPermission = new Set(await projectMemberService(log).listProjectIdsWithPermission({ userId, platformId, permission }))
        return projects.filter((project) => project.ownerId === userId || projectIdsGrantingPermission.has(project.id))
    },
})
