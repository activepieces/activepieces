import { isNil } from '@activepieces/core-utils'
import { WorkerGroupScope } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { In, IsNull } from 'typeorm'
import { flowRepo } from '../../../flows/flow/flow.repo'
import { projectRepo } from '../../../project/project-repo'
import { platformWorkerGroupService } from '../../../workers/worker-groups/platform-worker-group.service'
import { workerGroupAssignmentService } from '../../../workers/worker-groups/worker-group-assignment.service'
import { AdminChangeTemplate, kit } from './admin-change-kit'

const { k, text, row, group, summary } = kit
const PAGE = '/platform/workers/groups'

function nowOn(labels: (string | null)[]) {
    const counts = labels.reduce((acc, label) => acc.set(label, (acc.get(label) ?? 0) + 1), new Map<string | null, number>())
    return row(text(k.nowOn), undefined, kit.list([...counts].map(([label, count]) => text(k.valueCountIn, { name: isNil(label) ? { key: k.valueSharedWorkers } : label, count }))))
}

async function assertWorkerGroupsEnabled({ platformId, log }: { platformId: string, log: FastifyBaseLogger }): Promise<void> {
    if (!await platformWorkerGroupService(log).isWorkerGroupsEnabled({ platformId })) {
        kit.refuse('Worker groups are not enabled for this platform. Tell the user.')
    }
}

function moveSummary({ count, group: target, keys, rows }: { count: number, group: string | null, keys: Record<'group' | 'shared', [string, string]>, rows: ReturnType<typeof row>[] }) {
    const [headline, done] = isNil(target) ? keys.shared : keys.group
    const params = { count, group: target ?? '' }
    return summary({ risk: 'setting', page: PAGE, verb: text(k.verbMove), changes: true, headline: text(headline, params), done: text(done, params), groups: [group(undefined, rows)], consequences: [text(k.waitingRunsMove)] })
}

export const workerTemplates: Record<string, AdminChangeTemplate> = {
    'POST /api/v1/worker-groups/assignments/projects': async ({ platformId, body, log }) => {
        const target = body.workerGroupId as string | null
        const projectIds = body.projects as string[]
        await assertWorkerGroupsEnabled({ platformId, log })
        await workerGroupAssignmentService(log).assertProjectsCanMove({ platformId, projectIds, workerGroupId: target })
        const projects = await projectRepo().findBy({ id: In(projectIds), platformId, deleted: IsNull() })
        const moving = projects.filter((project) => project.workerGroupId !== target)
        return moveSummary({
            count: moving.length, group: target,
            keys: { group: [k.moveProjectsToGroup, k.movedProjectsToGroup], shared: [k.moveProjectsToShared, k.movedProjectsToShared] },
            rows: moving.length === 0 ? [] : [
                row(text(k.projects), undefined, kit.list(moving.map((project) => project.displayName))),
                nowOn(moving.map((project) => project.workerGroupId ?? null)),
            ],
        })
    },
    'POST /api/v1/worker-groups/assignments/flows': async ({ platformId, body, log }) => {
        const target = body.workerGroupId as string | null
        const flowIds = body.flows as string[]
        await assertWorkerGroupsEnabled({ platformId, log })
        await workerGroupAssignmentService(log).assertFlowsCanMove({ platformId, flowIds, workerGroupId: target })
        const flows = await flowRepo().createQueryBuilder('flow')
            .innerJoin('project', 'project', 'project.id = flow."projectId"')
            .where({ id: In(flowIds) })
            .andWhere('project."platformId" = :platformId AND project.deleted IS NULL', { platformId })
            .select(['flow."workerGroupId" AS "group"', 'project."displayName" AS project', '(SELECT v."displayName" FROM flow_version v WHERE v."flowId" = flow.id ORDER BY v.created DESC LIMIT 1) AS name'])
            .getRawMany<{ group: string | null, project: string, name: string }>()
        const moving = flows.filter((flow) => flow.group !== target)
        return moveSummary({
            count: moving.length, group: target,
            keys: { group: [k.moveFlowsToGroup, k.movedFlowsToGroup], shared: [k.moveFlowsToShared, k.movedFlowsToShared] },
            rows: moving.length === 0 ? [] : [row(text(k.flows), undefined, kit.list(moving.map((flow) => `${flow.name} (${flow.project})`)))],
        })
    },
    'POST /api/v1/worker-groups/assignments/move-all': async ({ platformId, body, log }) => {
        const { from, to, scope } = body as { from: string, to: string | null, scope: WorkerGroupScope }
        await assertWorkerGroupsEnabled({ platformId, log })
        const service = workerGroupAssignmentService(log)
        await (scope === WorkerGroupScope.PROJECT
            ? service.assertProjectsCanMove({ platformId, projectIds: [], workerGroupId: to })
            : service.assertFlowsCanMove({ platformId, flowIds: [], workerGroupId: to }))
        const overview = await service.overview({ platformId })
        const source = overview.groups.find((item) => item.label === from && item.scope === scope)
        const count = scope === WorkerGroupScope.PROJECT ? source?.projectCount ?? 0 : source?.flowCount ?? 0
        if (count === 0 || from === to) {
            kit.refuse(`Nothing would change: nothing is on the "${from}" worker group. Tell the user.`)
        }
        const params = { count, from, to: isNil(to) ? { key: k.theSharedWorkers } : `“${to}”` }
        const [headline, done] = scope === WorkerGroupScope.PROJECT ? [k.moveAllProjects, k.movedAllProjects] : [k.moveAllFlows, k.movedAllFlows]
        return summary({ risk: 'setting', page: PAGE, verb: text(k.verbMove), headline: text(headline, params), done: text(done, params), consequences: [text(k.waitingRunsMove)] })
    },
}
