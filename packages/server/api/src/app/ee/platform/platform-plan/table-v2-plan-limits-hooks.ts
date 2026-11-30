import { ActivepiecesError, ErrorCode, isNil, PlatformPlan, PlatformUsageMetric } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { billingProvider } from '../../../platform/billing-provider'
import { TableV2LimitParams, TableV2LimitsHooks } from '../../../tables-v2/table/table-v2-limits-hooks'
import { tableV2Service } from '../../../tables-v2/table/table-v2.service'
import { platformPlanRepo } from './platform-plan.service'

export const tableV2PlanLimitsHooks = (log: FastifyBaseLogger): TableV2LimitsHooks => ({
    async checkTablesExceededLimit({ platformId, manager }: TableV2LimitParams): Promise<void> {
        const plan = await planWhenBillingEnforced({ platformId, manager, log })
        const limit = atMostCeiling({ limit: plan?.tablesLimit, ceiling: TABLES_PER_PLATFORM_CEILING })
        const usage = await tableV2Service.countByPlatform({ platformId, manager })
        if (usage >= limit) {
            throw new ActivepiecesError({
                code: ErrorCode.QUOTA_EXCEEDED,
                params: { metric: PlatformUsageMetric.TABLES, usage, limit },
            })
        }
    },
    async getRecordsPerTableLimit({ platformId, manager }: TableV2LimitParams): Promise<number> {
        const plan = await planWhenBillingEnforced({ platformId, manager, log })
        return atMostCeiling({ limit: plan?.recordsPerTableLimit, ceiling: RECORDS_PER_TABLE_CEILING })
    },
})

async function planWhenBillingEnforced({ platformId, manager, log }: TableV2LimitParams & { log: FastifyBaseLogger }): Promise<PlatformPlan | null> {
    const plan = await platformPlanRepo(manager).findOneBy({ platformId })
    if (isNil(plan) || !await billingProvider.get(log).isBillingEnforced(platformId)) {
        return null
    }
    return plan
}

function atMostCeiling({ limit, ceiling }: { limit: number | null | undefined, ceiling: number }): number {
    return isNil(limit) ? ceiling : Math.min(limit, ceiling)
}

const TABLES_PER_PLATFORM_CEILING = 50
const RECORDS_PER_TABLE_CEILING = 50_000
