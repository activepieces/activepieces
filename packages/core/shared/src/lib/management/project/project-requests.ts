import { Metadata, Nullable, OptionalArrayFromQuery, SAFE_STRING_PATTERN } from '@activepieces/core-utils'
import { z } from 'zod'
import { PiecesFilterType, ProjectIcon, ProjectType } from './project'

export const UpdateProjectPlatformRequest = z.object({
    releasesEnabled: z.boolean().optional(),
    notifyFlowOwnerOnFailure: z.boolean().optional(),
    displayName: z.string().trim().min(1).regex(new RegExp(SAFE_STRING_PATTERN)).optional(),
    externalId: z.string().optional(),
    metadata: z.optional(Metadata),
    icon: ProjectIcon.optional(),
    plan: z.object({
        pieces: z.array(z.string()).optional(),
        piecesFilterType: z.nativeEnum(PiecesFilterType).optional(),
        activeFlowsLimit: z.optional(Nullable(z.number().int().positive())),
    }).optional(),
    globalConnectionExternalIds: z.array(z.string()).optional(),
    maxConcurrentJobs: z.optional(Nullable(z.number().int().positive())),
    executionDataRetentionDays: z.optional(Nullable(z.number().int().positive())),
    sensitive: z.boolean().optional(),
    isDefault: z.boolean().optional(),
})

export type UpdateProjectPlatformRequest = z.infer<typeof UpdateProjectPlatformRequest>

export const CreatePlatformProjectRequest = z.object({
    displayName: z.string().trim().min(1).regex(new RegExp(SAFE_STRING_PATTERN)),
    externalId: Nullable(z.string()),
    metadata: Nullable(Metadata),
    maxConcurrentJobs: Nullable(z.number()),
    globalConnectionExternalIds: z.array(z.string()).optional(),
    alertReceiverEmail: z.email().nullable().optional(),
    sensitive: z.boolean().optional(),
    pieceSetId: z.string().optional(),
})

export type CreatePlatformProjectRequest = z.infer<typeof CreatePlatformProjectRequest>

export const ListProjectRequestForPlatformQueryParams = z.object({
    externalId: z.string().optional(),
    externalUserId: z.string().optional(),
    limit: z.coerce.number().optional(),
    cursor: z.string().optional(),
    displayName: z.string().optional(),
    types: OptionalArrayFromQuery(z.nativeEnum(ProjectType)),
})

export type ListProjectRequestForPlatformQueryParams = z.infer<typeof ListProjectRequestForPlatformQueryParams>
