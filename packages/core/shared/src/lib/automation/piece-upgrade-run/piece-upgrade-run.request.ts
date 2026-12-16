import { FlowStatus } from '@activepieces/core-execution'
import { z } from 'zod'
import { ExactVersionType } from '../pieces/dto/piece-requests'
import { PieceUpgradeStep, PieceUpgradeStepIssue } from './piece-upgrade-run'

export enum PieceUpgradeFlowVerdict {
    UPGRADE = 'UPGRADE',
    SKIP = 'SKIP',
}

export const PreviewPieceUpgradeRequestBody = z.object({
    pieceName: z.string(),
    targetVersion: ExactVersionType,
})

export const PieceUpgradeFlowPlan = z.object({
    flowId: z.string(),
    flowName: z.string(),
    projectId: z.string(),
    projectName: z.string(),
    status: z.enum(FlowStatus),
    published: z.boolean(),
    steps: z.array(PieceUpgradeStep),
    crossesMinorOrMajor: z.boolean(),
    verdict: z.enum(PieceUpgradeFlowVerdict),
    reasons: z.array(PieceUpgradeStepIssue),
})

export const PieceUpgradePreview = z.object({
    targetVersion: ExactVersionType,
    alreadyUpToDate: z.number().int(),
    flows: z.array(PieceUpgradeFlowPlan),
})

export const StartPieceUpgradeRunRequestBody = z.object({
    pieceName: z.string(),
    targetVersion: ExactVersionType,
    flowIds: z.array(z.string()).optional(),
})

export const ListPieceUpgradeRunsRequestQuery = z.object({
    pieceName: z.string(),
    cursor: z.string().optional(),
    limit: z.coerce.number().default(10).optional(),
})

export type PreviewPieceUpgradeRequestBody = z.infer<typeof PreviewPieceUpgradeRequestBody>
export type PieceUpgradeFlowPlan = z.infer<typeof PieceUpgradeFlowPlan>
export type PieceUpgradePreview = z.infer<typeof PieceUpgradePreview>
export type StartPieceUpgradeRunRequestBody = z.infer<typeof StartPieceUpgradeRunRequestBody>
export type ListPieceUpgradeRunsRequestQuery = z.infer<typeof ListPieceUpgradeRunsRequestQuery>
