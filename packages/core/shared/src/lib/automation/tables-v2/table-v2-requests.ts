import { isLengthWithinLimit, Nullable, OptionalArrayFromQuery, SAFE_EXTERNAL_ID_PATTERN } from '@activepieces/core-utils'
import { z } from 'zod'
import { formErrors } from '../../form-errors'
import { FieldType } from '../tables/field'
import { TableWebhookEventType } from '../tables/table-webhook'
import { TABLE_V2_OPTION_LIMITS, TABLE_V2_RECORD_LIMITS, TableV2Record } from './table-v2'
import { tableV2Values } from './table-v2-values'

const ExternalId = z.string().regex(SAFE_EXTERNAL_ID_PATTERN, formErrors.invalidExternalId)
const Name = z.string().trim().min(1, formErrors.required)
const RecordFields = z.record(z.string(), z.unknown())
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
    limit: z.coerce.number().optional(),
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

export const ListTableV2RecordsRequest = TableV2ProjectQuery.extend({
    limit: z.coerce.number().int(formErrors.wholeNumber).min(1, formErrors.atLeastOne).max(TABLE_V2_RECORD_LIMITS.maxPerRequest, formErrors.atMostTwoHundred).optional(),
})

export type ListTableV2RecordsRequest = z.infer<typeof ListTableV2RecordsRequest>

export const InsertTableV2RecordsRequest = z.object({
    records: z.array(z.object({ fields: RecordFields })).min(1, formErrors.atLeastOne).max(TABLE_V2_RECORD_LIMITS.maxPerRequest, formErrors.atMostTwoHundred),
    typecast: z.boolean().optional(),
})

export type InsertTableV2RecordsRequest = z.infer<typeof InsertTableV2RecordsRequest>

export const InsertTableV2RecordsResponse = z.object({
    records: z.array(TableV2Record),
})

export type InsertTableV2RecordsResponse = z.infer<typeof InsertTableV2RecordsResponse>

export const UpdateTableV2RecordsRequest = z.object({
    records: z.array(z.object({ id: z.string(), fields: RecordFields })).min(1, formErrors.atLeastOne).max(TABLE_V2_RECORD_LIMITS.maxPerRequest, formErrors.atMostTwoHundred),
    typecast: z.boolean().optional(),
})

export type UpdateTableV2RecordsRequest = z.infer<typeof UpdateTableV2RecordsRequest>

export const UpdateTableV2RecordsResponse = InsertTableV2RecordsResponse

export type UpdateTableV2RecordsResponse = z.infer<typeof UpdateTableV2RecordsResponse>

export const DeleteTableV2RecordsRequest = z.object({
    ids: z.array(z.string()).min(1, formErrors.atLeastOne).max(TABLE_V2_RECORD_LIMITS.maxPerRequest, formErrors.atMostTwoHundred),
})

export type DeleteTableV2RecordsRequest = z.infer<typeof DeleteTableV2RecordsRequest>

export const DeleteTableV2RecordsResponse = z.object({
    records: z.array(z.object({ id: z.string(), deleted: z.literal(true) })),
})

export type DeleteTableV2RecordsResponse = z.infer<typeof DeleteTableV2RecordsResponse>

export const CreateTableV2WebhookRequest = z.object({
    events: z.array(z.enum(TableWebhookEventType)).min(1, formErrors.atLeastOne),
    flowId: z.string(),
})

export type CreateTableV2WebhookRequest = z.infer<typeof CreateTableV2WebhookRequest>
