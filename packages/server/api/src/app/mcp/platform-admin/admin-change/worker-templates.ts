import { isNil } from '@activepieces/core-utils'
import { WorkerGroupScope } from '@activepieces/shared'
import { workerGroupAssignmentService } from '../../../workers/worker-groups/worker-group-assignment.service'
import { AdminChangeTemplate, kit } from './admin-change-kit'

const { k, text, summary } = kit
const PAGE = '/platform/workers/groups'

export const workerTemplates: Record<string, AdminChangeTemplate> = {
    'POST /api/v1/worker-groups/assignments/move-all': async ({ platformId, body, log }) => {
        const { from, to, scope } = body as { from: string, to: string | null, scope: WorkerGroupScope }
        const overview = await workerGroupAssignmentService(log).overview({ platformId })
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
