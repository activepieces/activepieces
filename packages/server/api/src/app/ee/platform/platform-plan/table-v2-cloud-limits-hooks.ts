import { isNil, PlatformPlan } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { billingProvider } from '../../../platform/billing-provider'
import { TableV2LimitParams, TableV2LimitsHooks } from '../../../tables-v2/table/table-v2-limits-hooks'
import { platformPlanRepo } from './platform-plan.service'

export const tableV2CloudLimitsHooks = (log: FastifyBaseLogger): TableV2LimitsHooks => ({
    async getTableRecordsLimit({ platformId, manager }: TableV2LimitParams): Promise<number> {
        const plan = await planWhenBillingEnforced({ platformId, manager, log })
        const planLimit = plan?.tableRecordsLimit
        return isNil(planLimit) ? TABLE_RECORDS_CEILING : Math.min(planLimit, TABLE_RECORDS_CEILING)
    },
})

async function planWhenBillingEnforced({ platformId, manager, log }: TableV2LimitParams & { log: FastifyBaseLogger }): Promise<PlatformPlan | null> {
    const plan = await platformPlanRepo(manager).findOneBy({ platformId })
    if (isNil(plan) || !await billingProvider.get(log).isBillingEnforced(platformId)) {
        return null
    }
    return plan
}

const TABLE_RECORDS_CEILING = 1_000_000
