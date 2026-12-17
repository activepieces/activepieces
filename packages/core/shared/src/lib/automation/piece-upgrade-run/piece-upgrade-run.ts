import { FlowStatus } from '@activepieces/core-execution'
import { BaseModelSchema, Nullable } from '@activepieces/core-utils'
import { z } from 'zod'
import { ExactVersionType } from '../pieces/dto/piece-requests'

export enum PieceUpgradeRunType {
    UPGRADE = 'UPGRADE',
    REVERT = 'REVERT',
}

export enum PieceUpgradeRunStatus {
    RUNNING = 'RUNNING',
    COMPLETED = 'COMPLETED',
    FAILED = 'FAILED',
}

export enum PieceUpgradeFlowOutcome {
    PENDING = 'PENDING',
    UPGRADED = 'UPGRADED',
    SKIPPED = 'SKIPPED',
    FAILED = 'FAILED',
}

export enum PieceUpgradeIssueKind {
    ACTION_REMOVED = 'ACTION_REMOVED',
    TRIGGER_REMOVED = 'TRIGGER_REMOVED',
    CONNECTION_REQUIRED = 'CONNECTION_REQUIRED',
    REQUIRED_FIELDS_EMPTY = 'REQUIRED_FIELDS_EMPTY',
    INVALID_FIELDS = 'INVALID_FIELDS',
    INVALID_SETTINGS = 'INVALID_SETTINGS',
}

export const PieceUpgradeStep = z.object({
    stepName: z.string(),
    fromVersion: ExactVersionType,
})

export const PieceUpgradeStepIssue = z.object({
    stepName: z.string(),
    stepDisplayName: z.string(),
    kind: z.enum(PieceUpgradeIssueKind),
    fields: z.array(z.string()),
})

export const PieceUpgradeFlowResult = z.object({
    flowId: z.string(),
    flowName: z.string(),
    projectId: z.string(),
    projectName: z.string(),
    flowStatus: z.enum(FlowStatus),
    steps: z.array(PieceUpgradeStep),
    outcome: z.enum(PieceUpgradeFlowOutcome),
    reasons: z.array(PieceUpgradeStepIssue),
    error: Nullable(z.string()),
})

const pieceUpgradeRunFields = {
    ...BaseModelSchema,
    platformId: z.string(),
    pieceName: z.string(),
    targetVersion: ExactVersionType,
    type: z.enum(PieceUpgradeRunType),
    revertOf: Nullable(z.string()),
    revertedBy: Nullable(z.string()),
    createdBy: Nullable(z.string()),
    status: z.enum(PieceUpgradeRunStatus),
    total: z.number().int(),
    upgraded: z.number().int(),
    skipped: z.number().int(),
    failed: z.number().int(),
}

export const PieceUpgradeRunSummary = z.object(pieceUpgradeRunFields)

export const PieceUpgradeRun = z.object({
    ...pieceUpgradeRunFields,
    results: z.array(PieceUpgradeFlowResult),
})

export type PieceUpgradeStep = z.infer<typeof PieceUpgradeStep>
export type PieceUpgradeStepIssue = z.infer<typeof PieceUpgradeStepIssue>
export type PieceUpgradeFlowResult = z.infer<typeof PieceUpgradeFlowResult>
export type PieceUpgradeRunSummary = z.infer<typeof PieceUpgradeRunSummary>
export type PieceUpgradeRun = z.infer<typeof PieceUpgradeRun>
