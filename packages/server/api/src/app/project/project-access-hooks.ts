import { Permission } from '@activepieces/core-utils'
import { Project } from '@activepieces/shared'
import { hooksFactory } from '../helper/hooks-factory'

export const projectAccessHooks = hooksFactory.create<ProjectAccessHooks>(() => ({
    async filterByPermission({ projects }): Promise<Project[]> {
        return projects
    },
}))

export type FilterProjectsByPermissionParams = {
    projects: Project[]
    platformId: string
    userId: string
    permission: Permission
    isPrivileged: boolean
}

export type ProjectAccessHooks = {
    filterByPermission(params: FilterProjectsByPermissionParams): Promise<Project[]>
}
