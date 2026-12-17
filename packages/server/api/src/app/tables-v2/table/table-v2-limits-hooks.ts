import { PlatformId } from '@activepieces/shared'
import { EntityManager } from 'typeorm'
import { hooksFactory } from '../../helper/hooks-factory'

export const tableV2LimitsHooks = hooksFactory.create<TableV2LimitsHooks>(() => ({
    async getTableRecordsLimit(): Promise<number | null> {
        return null
    },
}))

export type TableV2LimitsHooks = {
    getTableRecordsLimit(params: TableV2LimitParams): Promise<number | null>
}

export type TableV2LimitParams = {
    platformId: PlatformId
    manager: EntityManager
}
