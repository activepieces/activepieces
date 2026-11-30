import { PlatformId } from '@activepieces/shared'
import { EntityManager } from 'typeorm'
import { hooksFactory } from '../../helper/hooks-factory'

export const tableV2LimitsHooks = hooksFactory.create<TableV2LimitsHooks>(() => ({
    async checkTablesExceededLimit(): Promise<void> {
        return
    },
    async getRecordsPerTableLimit(): Promise<number | null> {
        return null
    },
}))

export type TableV2LimitsHooks = {
    checkTablesExceededLimit(params: TableV2LimitParams): Promise<void>
    getRecordsPerTableLimit(params: TableV2LimitParams): Promise<number | null>
}

export type TableV2LimitParams = {
    platformId: PlatformId
    manager: EntityManager
}
