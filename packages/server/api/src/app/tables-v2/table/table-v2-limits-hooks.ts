import { PlatformId } from '@activepieces/shared'
import { EntityManager } from 'typeorm'
import { hooksFactory } from '../../helper/hooks-factory'

export const tableV2LimitsHooks = hooksFactory.create<TableV2LimitsHooks>(() => ({
    async checkTablesExceededLimit(): Promise<void> {
        return
    },
}))

export type TableV2LimitsHooks = {
    checkTablesExceededLimit(params: CheckTablesExceededLimitParams): Promise<void>
}

export type CheckTablesExceededLimitParams = {
    platformId: PlatformId
    manager: EntityManager
}
