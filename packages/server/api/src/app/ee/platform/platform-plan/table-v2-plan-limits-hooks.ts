import { ActivepiecesError, ErrorCode, isNil, PlatformUsageMetric } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { billingProvider } from '../../../platform/billing-provider'
import { CheckTablesExceededLimitParams, TableV2LimitsHooks } from '../../../tables-v2/table/table-v2-limits-hooks'
import { tableV2Service } from '../../../tables-v2/table/table-v2.service'
import { platformPlanRepo } from './platform-plan.service'

export const tableV2PlanLimitsHooks = (log: FastifyBaseLogger): TableV2LimitsHooks => ({
    async checkTablesExceededLimit({ platformId, manager }: CheckTablesExceededLimitParams): Promise<void> {
        const plan = await platformPlanRepo(manager).findOneBy({ platformId })
        const planApplies = !isNil(plan) && await billingProvider.get(log).isBillingEnforced(platformId)
        const limit = atMostCeiling({ limit: planApplies ? plan.tablesLimit : null, ceiling: TABLES_PER_PLATFORM_CEILING })
        const usage = await tableV2Service.countByPlatform({ platformId, manager })
        if (usage >= limit) {
            throw new ActivepiecesError({
                code: ErrorCode.QUOTA_EXCEEDED,
                params: { metric: PlatformUsageMetric.TABLES, usage, limit },
            })
        }
    },
})

function atMostCeiling({ limit, ceiling }: { limit: number | null | undefined, ceiling: number }): number {
    return isNil(limit) ? ceiling : Math.min(limit, ceiling)
}

const TABLES_PER_PLATFORM_CEILING = 50
