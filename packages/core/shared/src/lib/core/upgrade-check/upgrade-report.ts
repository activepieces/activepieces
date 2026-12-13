import { z } from 'zod'
import { BreakingChangeImpact } from '../breaking-change'
import { BreakingChange, ReleaseFeedEntry, ReleaseFeedStatus, ReleaseKind, ReleaseMigrations, ReleaseTag } from '../release-feed'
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
    PIECE_MIGRATIONS = 'built-in/piece-migrations',
}

export const upgradeBuiltInItemId = {
    databaseChanges: ({ target }: { target: string }): string => `${BuiltInUpgradeCheckId.MIGRATIONS}/target/${target}`,
    isMigrations: ({ itemId }: { itemId: string }): boolean => itemId.startsWith(`${BuiltInUpgradeCheckId.MIGRATIONS}/`),
}

export enum UpgradePieceMoveState {
    PUBLISHED = 'published',
    DRAFT = 'draft',
}

export const UpgradePieceMoveStep = z.object({
    flowId: z.string(),
    flowName: z.string(),
    projectId: z.string().optional(),
    stepName: z.string(),
    stepDisplayName: z.string(),
    states: z.array(z.enum(UpgradePieceMoveState)),
})

export const UpgradePieceMoveGroup = z.object({
    piece: z.string(),
    pieceDisplayName: z.string().optional(),
    from: z.string(),
    to: z.string(),
    release: z.string(),
    targetInCatalogue: z.boolean(),
    stepCount: z.number().int().min(0),
    flowCount: z.number().int().min(0),
    steps: z.array(UpgradePieceMoveStep),
})

export const UpgradePieceMoves = z.object({
    stepCount: z.number().int().min(0),
    flowCount: z.number().int().min(0),
    groups: z.array(UpgradePieceMoveGroup),
})

export const UpgradeReportItem = z.object({
    itemId: z.string(),
    release: z.string(),
    title: z.string(),
    impact: z.enum(BreakingChangeImpact).optional(),
    affects: BreakingChange.shape.affects,
    body: z.string().optional(),
    status: z.enum(UpgradeReportItemStatus),
    reviewReason: z.enum(UpgradeReviewReason).optional(),
    runnableFrom: z.string().optional(),
    migrations: ReleaseMigrations.optional(),
    backupSuggested: z.boolean().optional(),
    pieceMoves: UpgradePieceMoves.optional(),
    findings: z.array(UpgradeFinding),
    itemStatus: UpgradeItemStatusRecord.optional(),
})

export const GetUpgradeReportRequest = z.object({
    target: ReleaseTag.optional(),
})

export const UpgradeReportRelease = z.object({
    tag: z.string(),
    releasedAt: z.string(),
    kind: z.enum(ReleaseKind),
    avoid: ReleaseFeedEntry.shape.avoid,
    releaseNotes: z.string().optional(),
    breakingChanges: z.array(BreakingChange.pick({ id: true, title: true })),
})

export const UpgradeFeedFreshness = z.object({
    fetchedAt: z.iso.datetime().nullable(),
    ageSeconds: z.number().int().min(0).nullable(),
    stale: z.boolean(),
})

export const UpgradeReport = z.object({
    runningTag: z.string(),
    runningImageDigest: z.string().nullable(),
    latestTag: z.string().nullable(),
    hotfixTag: z.string().nullable(),
    target: z.string(),
    checkedAt: z.string(),
    installMethod: z.enum(UpgradeInstallMethod),
    feedStatus: z.enum(ReleaseFeedStatus),
    feedFreshness: UpgradeFeedFreshness,
    items: z.array(UpgradeReportItem),
    releases: z.array(UpgradeReportRelease),
})

export type UpgradePieceMoveStep = z.infer<typeof UpgradePieceMoveStep>
export type UpgradePieceMoveGroup = z.infer<typeof UpgradePieceMoveGroup>
export type UpgradePieceMoves = z.infer<typeof UpgradePieceMoves>
export type UpgradeReportItem = z.infer<typeof UpgradeReportItem>
export type UpgradeReportRelease = z.infer<typeof UpgradeReportRelease>
export type UpgradeFeedFreshness = z.infer<typeof UpgradeFeedFreshness>
export type GetUpgradeReportRequest = z.infer<typeof GetUpgradeReportRequest>
export type UpgradeReport = z.infer<typeof UpgradeReport>
