import { isNil } from '@activepieces/core-utils'
import { ProjectType, ProjectWithLimits, UpdateProjectPlatformRequest } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { personalProjectsService } from '../../../ee/projects/personal-projects/personal-projects.service'
import { assertMaximumNumberOfProjectsReachedByEdition } from '../../../ee/projects/platform-project-controller'
import { platformProjectService } from '../../../ee/projects/platform-project-service'
import { platformService } from '../../../platform/platform.service'
import { projectRepo } from '../../../project/project-repo'
import { AdminChangeTemplate, kit } from './admin-change-kit'

const { k, text, row, group, summary, value } = kit

async function projectOf({ platformId, id, log }: { platformId: string, id: string, log: FastifyBaseLogger }): Promise<ProjectWithLimits> {
    await kit.found(projectRepo().findOneBy({ id, platformId }), 'Project')
    return platformProjectService(log).getWithPlanAndUsageOrThrow(id)
}

export const projectTemplates: Record<string, AdminChangeTemplate> = {
    'POST /api/v1/projects': async ({ platformId, body, log }) => {
        await assertMaximumNumberOfProjectsReachedByEdition(platformId, log)
        const names = { project: String(body.displayName) }
        return summary({
            risk: 'setting', page: '/platform/projects', verb: text(k.verbCreate),
            headline: text(k.createProject, names), done: text(k.createdProject, names),
            groups: [group(undefined, [row(text(k.concurrentJobs), undefined, kit.defined(body.maxConcurrentJobs as number | null | undefined, value.limit))])],
        })
    },
    'POST /api/v1/projects/:id': async ({ platformId, params, body, log }) => {
        const project = await projectOf({ platformId, id: params.id, log })
        const request = body as UpdateProjectPlatformRequest
        if (!isNil(request.plan?.pieces) || !isNil(request.plan?.piecesFilterType)) {
            kit.refuse('plan.pieces and plan.piecesFilterType have no effect. To choose which pieces a project can use, put it on a piece set: POST /v1/piece-sets/:id/projects.')
        }
        if (project.type === ProjectType.PERSONAL && (!isNil(request.displayName) || !isNil(request.icon))) {
            kit.refuse('Personal projects can\'t be renamed or recolored. Tell the user.')
        }
        const limitIgnored = request.plan?.activeFlowsLimit !== undefined && (await platformService(log).getOneWithPlanOrThrow(platformId)).plan.billedTeamProjectsLimit === 0
        if (limitIgnored) {
            kit.refuse('The active flows limit has no effect on this platform\'s plan. Tell the user it can\'t be set.')
        }
        const changed = group(undefined, [
            row(text(k.projectName), value.text(project.displayName), kit.defined(request.displayName, value.text)),
            row(text(k.projectColor), { type: 'projectColor', color: project.icon.color }, kit.defined(request.icon, (icon) => ({ type: 'projectColor', color: icon.color }))),
            row(text(k.releases), value.on(project.releasesEnabled), kit.defined(request.releasesEnabled, value.on)),
            row(text(k.failureEmails), value.on(project.notifyFlowOwnerOnFailure), kit.defined(request.notifyFlowOwnerOnFailure, value.on)),
            row(text(k.activeFlowsLimit), value.limit(project.plan.activeFlowsLimit), kit.defined(request.plan?.activeFlowsLimit, value.limit)),
            row(text(k.concurrentJobs), value.limit(project.maxConcurrentJobs), kit.defined(request.maxConcurrentJobs, value.limit)),
        ])
        const rows = changed?.rows ?? []
        const params2 = { project: project.displayName, name: request.displayName ?? '' }
        const renameOnly = rows.length === 1 && rows[0].label.key === k.projectName
        return summary({
            risk: 'setting', page: '/platform/projects', verb: text(k.verbSave), changes: true, groups: [changed],
            ...renameOnly
                ? { headline: text(k.renameProject, params2), done: text(k.renamedProject, params2) }
                : kit.settingsHeadline({ rows, params: { project: project.displayName }, keys: PROJECT_KEYS }),
        })
    },
    'DELETE /api/v1/projects/:id': async ({ platformId, params, log }) => {
        const project = await projectOf({ platformId, id: params.id, log })
        if (project.isDefault && (await platformService(log).getOneWithPlanOrThrow(platformId)).plan.projectRolesEnabled) {
            kit.refuse('Remove this project from default projects before deleting it.')
        }
        const names = { project: project.displayName }
        return summary({
            risk: 'destructive', page: '/platform/projects', verb: text(k.verbDelete),
            headline: text(k.deleteProject, names), done: text(k.deletedProject, names),
            consequences: [
                text(k.projectDataGone, { flows: project.analytics.totalFlows, active: project.analytics.activeFlows }),
                project.analytics.totalUsers > 0 && text(k.projectMembersLose, { count: project.analytics.totalUsers }),
            ],
        })
    },
    'POST /api/v1/personal-projects/create-missing': async ({ platformId, log }) => {
        const [{ membersWithoutPersonalProject: count }, platform] = await Promise.all([personalProjectsService(log).summary({ platformId }), platformService(log).getOneOrThrow(platformId)])
        if (count === 0 && platform.autoCreatePersonalProjects) {
            kit.refuse('Nothing would change: every member already has a personal project and new members get one. Tell the user it is already done.')
        }
        const [headline, done] = count === 0 ? [k.turnOnPersonal, k.turnedOnPersonal] : [k.createPersonal, k.createdPersonal]
        return summary({
            risk: 'setting', page: '/platform/users/roles', verb: text(k.verbCreate),
            headline: text(headline, { count }), done: text(done, { count }),
            consequences: [count > 0 && !platform.autoCreatePersonalProjects && text(k.newMembersGetOne)],
        })
    },
}

const PROJECT_KEYS: Record<'change' | 'on' | 'off' | 'many', [string, string]> = {
    change: [k.changeProjectSetting, k.changedProjectSetting],
    on: [k.turnOnProjectSetting, k.turnedOnProjectSetting],
    off: [k.turnOffProjectSetting, k.turnedOffProjectSetting],
    many: [k.changeProject, k.changedProject],
}
