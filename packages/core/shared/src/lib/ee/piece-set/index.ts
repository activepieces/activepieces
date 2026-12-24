import { ApId, BaseModelSchema, isNil, Nullable } from '@activepieces/core-utils'
import { z } from 'zod'
import { formErrors } from '../../form-errors'

export function isPieceVisible({ pieces, name }: { pieces: PieceSelection, name: string }): boolean {
    const listed = pieces.exceptions.includes(name)
    return pieces.mode === PieceSelectionMode.INCLUDE_ALL ? !listed : listed
}

export function isComponentVisible({ selected, name }: { selected: string[] | undefined, name: string }): boolean {
    if (isNil(selected)) {
        return true
    }
    return selected.includes(name)
}

export enum PieceSelectionMode {
    INCLUDE_ALL = 'include_all',
    EXCLUDE_ALL = 'exclude_all',
}

export const PieceSelection = z.object({
    mode: z.enum([PieceSelectionMode.INCLUDE_ALL, PieceSelectionMode.EXCLUDE_ALL]).default(PieceSelectionMode.INCLUDE_ALL),
    exceptions: z.array(z.string()).default([]),
})
export type PieceSelection = z.infer<typeof PieceSelection>

export enum RequiredActionsMode {
    ANY = 'any',
    ALL = 'all',
}

export const RequiredActions = z.object({
    mode: z.enum(RequiredActionsMode).default(RequiredActionsMode.ANY),
    actions: z.record(z.string(), z.array(z.string())).default({}),
})
export type RequiredActions = z.infer<typeof RequiredActions>

export const PieceSetConfig = z.object({
    pieces: PieceSelection.default({ mode: PieceSelectionMode.INCLUDE_ALL, exceptions: [] }),
    selectedActions: z.record(z.string(), z.array(z.string())).default({}),
    selectedTriggers: z.record(z.string(), z.array(z.string())).default({}),
    requiredActions: RequiredActions.default({ mode: RequiredActionsMode.ANY, actions: {} }),
})
export type PieceSetConfig = z.infer<typeof PieceSetConfig>

export const PieceSet = z.object({
    ...BaseModelSchema,
    platformId: ApId,
    name: z.string(),
    key: Nullable(z.string()),
    isDefault: z.boolean(),
    generatedForProjectId: Nullable(ApId),
    config: PieceSetConfig,
})
export type PieceSet = z.infer<typeof PieceSet>

export const ComponentSelection = z.discriminatedUnion('mode', [
    z.object({ mode: z.literal('all') }),
    z.object({ mode: z.literal('selected'), selected: z.array(z.string()) }),
])
export type ComponentSelection = z.infer<typeof ComponentSelection>

export const CreatePieceSetRequestBody = z.object({
    name: z.string().min(1, { message: formErrors.required }),
    key: z.string().optional(),
    pieces: PieceSelection.optional(),
})
export type CreatePieceSetRequestBody = z.infer<typeof CreatePieceSetRequestBody>

export const UpdatePieceSetRequestBody = z.object({
    name: z.string().min(1, { message: formErrors.required }).optional(),
    key: z.string().optional(),
    pieces: PieceSelection.optional(),
    actions: z.record(z.string(), ComponentSelection).optional(),
    triggers: z.record(z.string(), ComponentSelection).optional(),
    requiredActions: z.object({
        mode: z.enum(RequiredActionsMode).optional(),
        actions: z.record(z.string(), z.array(z.string())).optional(),
    }).optional(),
})
export type UpdatePieceSetRequestBody = z.infer<typeof UpdatePieceSetRequestBody>

export const DuplicatePieceSetRequestBody = z.object({
    name: z.string().min(1, { message: formErrors.required }),
})
export type DuplicatePieceSetRequestBody = z.infer<typeof DuplicatePieceSetRequestBody>

export const AssignProjectsRequestBody = z.object({
    projectIds: z.array(ApId).min(1, { message: formErrors.required }),
})
export type AssignProjectsRequestBody = z.infer<typeof AssignProjectsRequestBody>

export const ListPieceSetsRequestQuery = z.object({
    cursor: z.string().optional(),
    limit: z.number().int().min(1).max(100).optional().default(10),
    name: z.string().optional(),
})
export type ListPieceSetsRequestQuery = z.infer<typeof ListPieceSetsRequestQuery>
