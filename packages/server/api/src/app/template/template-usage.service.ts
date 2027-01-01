import { FlowOperationStatus, PopularTemplate } from '@activepieces/shared'
import { flowRepo } from '../flows/flow/flow.repo'

export const templateUsageService = {
    async listPopular({ platformId }: ListPopularParams): Promise<PopularTemplate[]> {
        return flowRepo().createQueryBuilder('flow')
            .innerJoin('project', 'project', 'project.id = flow."projectId"')
            .where('project."platformId" = :platformId', { platformId })
            .andWhere('flow."templateId" IS NOT NULL')
            .andWhere('flow."operationStatus" != :deleting', { deleting: FlowOperationStatus.DELETING })
            .select('flow."templateId"', 'templateId')
            .addSelect('COUNT(*)::int', 'count')
            .groupBy('flow."templateId"')
            .orderBy('count', 'DESC')
            .addOrderBy('flow."templateId"', 'ASC')
            .limit(POPULAR_LIMIT)
            .getRawMany<PopularTemplate>()
    },
}

const POPULAR_LIMIT = 500

type ListPopularParams = {
    platformId: string
}
