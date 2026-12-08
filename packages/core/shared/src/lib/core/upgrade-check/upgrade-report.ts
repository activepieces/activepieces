import { z } from 'zod'
import { BreakingChangeImpact } from '../breaking-change'
import { ReleaseFeedEntry, ReleaseFeedStatus, ReleaseKind, ReleaseMigrations, ReleaseNote, ReleaseTag } from '../release-feed'
import { UpgradeFinding } from './upgrade-finding'
import { UpgradeNoteStatusRecord } from './upgrade-note-status'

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

export const upgradeBuiltInNoteId = {
    databaseChanges: ({ target }: { target: string }): string => `${BuiltInUpgradeCheckId.MIGRATIONS}/target/${target}`,
    isMigrations: ({ noteId }: { noteId: string }): boolean => noteId.startsWith(`${BuiltInUpgradeCheckId.MIGRATIONS}/`),
}

export const UpgradeReportItem = z.object({
    noteId: z.string(),
    release: z.string(),
    title: z.string(),
    impact: z.enum(BreakingChangeImpact).optional(),
    affects: ReleaseNote.shape.affects,
    body: z.string().optional(),
    status: z.enum(UpgradeReportItemStatus),
    reviewReason: z.enum(UpgradeReviewReason).optional(),
    runnableFrom: z.string().optional(),
    migrations: ReleaseMigrations.optional(),
    backupSuggested: z.boolean().optional(),
    findings: z.array(UpgradeFinding),
    noteStatus: UpgradeNoteStatusRecord.optional(),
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
    notes: z.array(ReleaseNote.pick({ id: true, title: true })),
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

export type UpgradeReportItem = z.infer<typeof UpgradeReportItem>
export type UpgradeReportRelease = z.infer<typeof UpgradeReportRelease>
export type UpgradeFeedFreshness = z.infer<typeof UpgradeFeedFreshness>
export type GetUpgradeReportRequest = z.infer<typeof GetUpgradeReportRequest>
export type UpgradeReport = z.infer<typeof UpgradeReport>
