import { z } from 'zod'
import { OptionalArrayFromQuery, OptionalBooleanFromQuery } from '@activepieces/core-utils'
import { Cursor } from '@activepieces/core-utils'
import { FlowStatus } from '../flow'
import { FlowVersionState } from '../flow-version'

export const ListFlowsRequest = z.object({
    folderId: z.string().optional(),
    folderIds: OptionalArrayFromQuery(z.string()),
    limit: z.coerce.number().optional(),
    cursor: z.string().optional(),
    status: OptionalArrayFromQuery(z.enum(FlowStatus)),
    projectId: z.string().optional(),
    name: z.string().optional(),
    agentExternalIds: OptionalArrayFromQuery(z.string()),
    versionState: z.enum(FlowVersionState).optional(),
    connectionExternalIds: OptionalArrayFromQuery(z.string()),
    externalIds: OptionalArrayFromQuery(z.string()),
    sortBy: z.enum(['NAME']).optional(),
    order: z.enum(['ASC', 'DESC']).optional(),
    summary: OptionalBooleanFromQuery,
})

export type ListFlowsRequest = Omit<z.infer<typeof ListFlowsRequest>, 'cursor'> & { cursor: Cursor | undefined }

export const GetFlowQueryParamsRequest = z.object({
    versionId: z.string().optional(),
})

export type GetFlowQueryParamsRequest = z.infer<typeof GetFlowQueryParamsRequest>

export const ListFlowVersionRequest = z.object({
    limit: z.coerce.number().optional(),
    cursor: z.string().optional(),
})

export type ListFlowVersionRequest = Omit<z.infer<typeof ListFlowVersionRequest>, 'cursor'> & { cursor: Cursor | undefined }
