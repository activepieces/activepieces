import { BuiltInUpgradeCheckId, ReleaseFeedEntry, UpgradeReportItem } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { DataSource } from 'typeorm'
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
    statementTimeouts?: Map<DataSource, Promise<StatementTimeout>>
}

export type BuiltInUpgradeCheck = {
    id: BuiltInUpgradeCheckId
    run(params: BuiltInUpgradeCheckParams): Promise<UpgradeReportItem[]>
}

export type StatementTimeout = {
    where: string
    raw: string
    ms: number | null
}
