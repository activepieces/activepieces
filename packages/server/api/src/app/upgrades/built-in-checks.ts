import { BuiltInUpgradeCheckId, ReleaseFeedEntry, UpgradeReportItem } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { migrationsCheck } from './built-in/migrations-check'
import { statementTimeoutCheck } from './built-in/statement-timeout-check'

export const BUILT_IN_UPGRADE_CHECKS: BuiltInUpgradeCheck[] = [migrationsCheck, statementTimeoutCheck]

export type BuiltInUpgradeCheckParams = {
    platformId: string
    runningTag: string
    runningEntry: ReleaseFeedEntry | undefined
    target: string
    entries: ReleaseFeedEntry[]
    log: FastifyBaseLogger
}

export type BuiltInUpgradeCheck = {
    id: BuiltInUpgradeCheckId
    run(params: BuiltInUpgradeCheckParams): Promise<UpgradeReportItem[]>
}
