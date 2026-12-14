import { z } from 'zod'
import { ApId } from '@activepieces/core-utils'
import { FlowRunStatus } from './execution/flow-execution'
import { FlowRetryStrategy } from './flow-run'

export const TestFlowRunRequestBody = z.object({
    flowVersionId: ApId,
})

export type TestFlowRunRequestBody = z.infer<typeof TestFlowRunRequestBody>

export const RetryFlowRequestBody = z.object({
    strategy: z.nativeEnum(FlowRetryStrategy),
    projectId: ApId,
})

export type RetryFlowRequestBody = z.infer<typeof RetryFlowRequestBody>


export const BulkActionOnRunsRequestBody = z.object({
    projectId: ApId,
    flowRunIds: z.array(ApId).optional(),
    excludeFlowRunIds: z.array(ApId).optional(),
    strategy: z.nativeEnum(FlowRetryStrategy),
    status: z.array(z.nativeEnum(FlowRunStatus)).optional(),
    flowId: z.array(ApId).optional(),
    createdAfter: z.string().optional(),
    createdBefore: z.string().optional(),
    failedStepName: z.string().optional(),
    failedStepMessage: z.string().optional(),
    includeArchived: z.boolean().optional(),
})

export type BulkActionOnRunsRequestBody = z.infer<typeof BulkActionOnRunsRequestBody>

export const BulkCancelFlowRequestBody = z.object({
    projectId: ApId,
    flowRunIds: z.array(ApId).optional(),
    excludeFlowRunIds: z.array(ApId).optional(),
    status: z.array(z.union([
        z.literal(FlowRunStatus.PAUSED),
        z.literal(FlowRunStatus.QUEUED),
    ])).optional(),
    flowId: z.array(ApId).optional(),
    createdAfter: z.string().optional(),
    createdBefore: z.string().optional(),
    failedStepName: z.string().optional(),
    failedStepMessage: z.string().optional(),
    includeArchived: z.boolean().optional(),
})

export type BulkCancelFlowRequestBody = z.infer<typeof BulkCancelFlowRequestBody>

export const BulkArchiveActionOnRunsRequestBody = z.object({
    projectId: ApId,
    flowRunIds: z.array(ApId).optional(),
    excludeFlowRunIds: z.array(ApId).optional(),
    status: z.array(z.nativeEnum(FlowRunStatus)).optional(),
    flowId: z.array(ApId).optional(),
    createdAfter: z.string().optional(),
    createdBefore: z.string().optional(),
    failedStepName: z.string().optional(),
    failedStepMessage: z.string().optional(),
    includeArchived: z.boolean().optional(),
})

export type BulkArchiveActionOnRunsRequestBody = z.infer<typeof BulkArchiveActionOnRunsRequestBody>
