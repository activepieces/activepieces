import { z } from 'zod'
import { BreakingChangeImpact } from '../breaking-change'
import { BreakingChange, ReleaseFeedStatus, ReleaseTag } from '../release-feed'
import { UpgradeFinding } from './upgrade-finding'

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

export const UpgradeReportItem = z.object({
    itemId: z.string(),
    release: z.string(),
    title: z.string(),
    impact: z.enum(BreakingChangeImpact).optional(),
    affects: BreakingChange.shape.affects,
    status: z.enum(UpgradeReportItemStatus),
    reviewReason: z.enum(UpgradeReviewReason).optional(),
    runnableFrom: z.string().optional(),
    findings: z.array(UpgradeFinding),
})

export const GetUpgradeReportRequest = z.object({
    target: ReleaseTag,
})

export const UpgradeReport = z.object({
    runningTag: z.string(),
    target: z.string(),
    installMethod: z.enum(UpgradeInstallMethod),
    feedStatus: z.enum(ReleaseFeedStatus),
    items: z.array(UpgradeReportItem),
})

export type UpgradeReportItem = z.infer<typeof UpgradeReportItem>
export type GetUpgradeReportRequest = z.infer<typeof GetUpgradeReportRequest>
export type UpgradeReport = z.infer<typeof UpgradeReport>
