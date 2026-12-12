import { z } from 'zod'
import { BreakingChangeImpact } from '../breaking-change'

export enum UpgradeCheckStatus {
    PASS = 'pass',
    AFFECTED = 'affected',
    UNSUPPORTED = 'unsupported',
    ERROR = 'error',
}

export enum UpgradeFindingLevel {
    AFFECTED = 'affected',
    UNSUPPORTED = 'unsupported',
    ERROR = 'error',
}

export const UpgradeFindingSubject = z.strictObject({
    flowId: z.string().optional(),
    stepName: z.string().optional(),
    connectionId: z.string().optional(),
    projectId: z.string().optional(),
    workerId: z.string().optional(),
    pieceName: z.string().optional(),
    projectId: z.string().optional(),
    envVar: z.string().optional(),
    setting: z.string().optional(),
})

export const UpgradeFinding = z.object({
    noteId: z.string(),
    checkId: z.string(),
    impact: z.enum(BreakingChangeImpact).optional(),
    level: z.enum(UpgradeFindingLevel),
    subject: UpgradeFindingSubject,
    detail: z.string(),
})

export const UpgradeCheckResult = z.object({
    noteId: z.string(),
    status: z.enum(UpgradeCheckStatus),
    runnableFrom: z.string().optional(),
    findings: z.array(UpgradeFinding),
})

export type UpgradeFindingSubject = z.infer<typeof UpgradeFindingSubject>
export type UpgradeFinding = z.infer<typeof UpgradeFinding>
export type UpgradeCheckResult = z.infer<typeof UpgradeCheckResult>
