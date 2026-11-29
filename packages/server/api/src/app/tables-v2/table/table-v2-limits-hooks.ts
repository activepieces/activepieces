import { PlatformId } from '@activepieces/shared'
import { EntityManager } from 'typeorm'
import { hooksFactory } from '../../helper/hooks-factory'

export const tableV2LimitsHooks = hooksFactory.create<TableV2LimitsHooks>(() => ({
    async checkTablesExceededLimit(): Promise<void> {
        return
    },
}))

export type TableV2LimitsHooks = {
    checkTablesExceededLimit(params: TableV2LimitParams): Promise<void>
}

export type TableV2LimitParams = {
    platformId: PlatformId
    manager: EntityManager
}
