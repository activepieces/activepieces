import { isLengthWithinLimit, Nullable, OptionalArrayFromQuery, SAFE_EXTERNAL_ID_PATTERN } from '@activepieces/core-utils'
import { z } from 'zod'
import { formErrors } from '../../form-errors'
import { FieldType } from '../tables/field'
import { TableWebhookEventType } from '../tables/table-webhook'
import { TABLE_V2_LIST_LIMITS, TABLE_V2_OPTION_LIMITS } from './table-v2'
import { tableV2Values } from './table-v2-values'

const ExternalId = z.string().regex(SAFE_EXTERNAL_ID_PATTERN, formErrors.invalidExternalId)
const Name = z.string().trim().min(1, formErrors.required)
const OptionValue = z.string()
    .trim()
    .min(1, formErrors.required)
    .refine((value) => isLengthWithinLimit({ value, limit: TABLE_V2_OPTION_LIMITS.maxLength }), formErrors.optionTooLong)
const DropdownSettings = z.object({
    options: z.array(OptionValue)
        .max(TABLE_V2_OPTION_LIMITS.maxPerField, formErrors.tooManyOptions)
        .refine(tableV2Values.hasUniqueOptionNames, formErrors.duplicateOptionName)
        .optional(),
})
const CreateFieldBase = z.object({
    name: Name,
    externalId: ExternalId.optional(),
    description: Nullable(z.string()),
})
const UpdateFieldBase = z.object({
    name: Name.optional(),
    position: z.number().int().min(0).optional(),
})

export const TableV2ProjectQuery = z.object({
    projectId: z.string().optional(),
})

export type TableV2ProjectQuery = z.infer<typeof TableV2ProjectQuery>

export const ListTablesV2Request = TableV2ProjectQuery.extend({
    limit: z.coerce.number().int(formErrors.wholeNumber).min(1, formErrors.atLeastOne).max(TABLE_V2_LIST_LIMITS.maxTablesPerPage, formErrors.atMostTenThousand).optional(),
    cursor: z.string().optional(),
    name: z.string().optional(),
    externalIds: OptionalArrayFromQuery(z.string()),
})

export type ListTablesV2Request = z.infer<typeof ListTablesV2Request>

export const UpdateTableV2Request = z.object({
    name: Name.optional(),
    folderId: Nullable(z.string()),
})

export type UpdateTableV2Request = z.infer<typeof UpdateTableV2Request>

export const ClearTableV2Response = z.object({
    deletedCount: z.number(),
})

export type ClearTableV2Response = z.infer<typeof ClearTableV2Response>

export const CreateTableV2FieldRequest = z.discriminatedUnion('type', [
    CreateFieldBase.extend({ type: z.literal(FieldType.TEXT) }),
    CreateFieldBase.extend({ type: z.literal(FieldType.NUMBER) }),
    CreateFieldBase.extend({ type: z.literal(FieldType.DATE) }),
    CreateFieldBase.extend({ type: z.literal(FieldType.DATETIME) }),
    CreateFieldBase.extend({
        type: z.literal(FieldType.STATIC_DROPDOWN),
        settings: DropdownSettings.optional(),
    }),
])

export type CreateTableV2FieldRequest = z.infer<typeof CreateTableV2FieldRequest>

export const CreateTableV2Request = z.object({
    name: Name,
    externalId: ExternalId.optional(),
    folderId: Nullable(z.string()),
    fields: z.array(CreateTableV2FieldRequest).optional(),
})

export type CreateTableV2Request = z.infer<typeof CreateTableV2Request>

export const UpdateTableV2FieldRequest = z.discriminatedUnion('type', [
    UpdateFieldBase.extend({ type: z.literal(FieldType.TEXT) }),
    UpdateFieldBase.extend({ type: z.literal(FieldType.NUMBER) }),
    UpdateFieldBase.extend({ type: z.literal(FieldType.DATE) }),
    UpdateFieldBase.extend({ type: z.literal(FieldType.DATETIME) }),
    UpdateFieldBase.extend({ type: z.literal(FieldType.STATIC_DROPDOWN) }),
])

export type UpdateTableV2FieldRequest = z.infer<typeof UpdateTableV2FieldRequest>

export const CreateTableV2WebhookRequest = z.object({
    events: z.array(z.enum(TableWebhookEventType)).min(1, formErrors.atLeastOne),
    flowId: z.string(),
})

export type CreateTableV2WebhookRequest = z.infer<typeof CreateTableV2WebhookRequest>
