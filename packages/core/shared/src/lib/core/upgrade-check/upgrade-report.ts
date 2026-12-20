import { z } from 'zod'
import { BreakingChangeImpact } from '../breaking-change'
import { BreakingChange, ReleaseFeedStatus, ReleaseMigrations, ReleaseTag } from '../release-feed'
import { UpgradeFinding } from './upgrade-finding'
import { UpgradeItemStatusRecord } from './upgrade-item-status'

export enum UpgradeInstallMethod {
    KUBERNETES = 'kubernetes',
    ECS = 'ecs',
    NOMAD = 'nomad',
    COMPOSE = 'compose',
    OTHER = 'other',
}

export enum UpgradeReportItemStatus {
    PASS = 'pass',
    AFFECTED = 'affected',
    ERROR = 'error',
    REVIEW = 'review',
}

export enum UpgradeReviewReason {
    NO_CHECK = 'no-check',
    UNSUPPORTED = 'unsupported',
    CHECK_LIMIT = 'check-limit',
}

export enum BuiltInUpgradeCheckId {
    MIGRATIONS = 'built-in/migrations',
    STATEMENT_TIMEOUT = 'built-in/statement-timeout',
}

export const upgradeBuiltInItemId = {
    databaseChanges: ({ target }: { target: string }): string => `${BuiltInUpgradeCheckId.MIGRATIONS}/target/${target}`,
    isMigrations: ({ itemId }: { itemId: string }): boolean => itemId.startsWith(`${BuiltInUpgradeCheckId.MIGRATIONS}/`),
}

export const UpgradeReportItem = z.object({
    itemId: z.string(),
    release: z.string(),
    title: z.string(),
    impact: z.enum(BreakingChangeImpact).optional(),
    affects: BreakingChange.shape.affects,
    status: z.enum(UpgradeReportItemStatus),
    reviewReason: z.enum(UpgradeReviewReason).optional(),
    runnableFrom: z.string().optional(),
    migrations: ReleaseMigrations.optional(),
    backupSuggested: z.boolean().optional(),
    findings: z.array(UpgradeFinding),
    itemStatus: UpgradeItemStatusRecord.optional(),
})

export const GetUpgradeReportRequest = z.object({
    target: ReleaseTag,
})

export const UpgradeFeedFreshness = z.object({
    fetchedAt: z.iso.datetime().nullable(),
    ageSeconds: z.number().int().min(0).nullable(),
    stale: z.boolean(),
})

export const UpgradeReport = z.object({
    runningTag: z.string(),
    target: z.string(),
    checkedAt: z.string(),
    installMethod: z.enum(UpgradeInstallMethod),
    feedStatus: z.enum(ReleaseFeedStatus),
    feedFreshness: UpgradeFeedFreshness,
    items: z.array(UpgradeReportItem),
})

export type UpgradeReportItem = z.infer<typeof UpgradeReportItem>
export type UpgradeFeedFreshness = z.infer<typeof UpgradeFeedFreshness>
export type GetUpgradeReportRequest = z.infer<typeof GetUpgradeReportRequest>
export type UpgradeReport = z.infer<typeof UpgradeReport>
