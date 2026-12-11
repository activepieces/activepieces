import { UpgradeReportItem } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'

export const BUILT_IN_UPGRADE_CHECKS: BuiltInUpgradeCheck[] = []

export type BuiltInUpgradeCheck = {
    id: string
    run(params: { platformId: string, runningTag: string, target: string, log: FastifyBaseLogger }): Promise<UpgradeReportItem[]>
}
