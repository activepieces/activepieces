import { isLengthWithinLimit, Nullable, NullableEnum, OptionalArrayFromQuery, SAFE_EXTERNAL_ID_PATTERN } from '@activepieces/core-utils'
import { z } from 'zod'
import { formErrors } from '../../form-errors'
import { ColorName } from '../../management/project/project'
import { FieldType } from '../tables/field'
import { TableWebhookEventType } from '../tables/table-webhook'
import { TABLE_V2_FILTER_LIMITS, TABLE_V2_OPTION_LIMITS, TABLE_V2_RECORD_LIMITS, TABLE_V2_SORT_LIMITS, TableV2FilterGroupOperator, TableV2FilterOperator, TableV2Record, TableV2SortOrder } from './table-v2'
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
const FilterValue = z.union([z.string(), z.number()])
const ValueCondition = z.object({
    fieldExternalId: z.string(),
    operator: z.enum([
        TableV2FilterOperator.EQ,
        TableV2FilterOperator.NEQ,
        TableV2FilterOperator.GT,
        TableV2FilterOperator.GTE,
        TableV2FilterOperator.LT,
        TableV2FilterOperator.LTE,
        TableV2FilterOperator.CO,
        TableV2FilterOperator.EQ_MATCH_CASE,
        TableV2FilterOperator.NEQ_MATCH_CASE,
        TableV2FilterOperator.CO_MATCH_CASE,
        TableV2FilterOperator.NOT_CO,
        TableV2FilterOperator.NOT_CO_MATCH_CASE,
        TableV2FilterOperator.STARTS_WITH,
        TableV2FilterOperator.STARTS_WITH_MATCH_CASE,
        TableV2FilterOperator.ENDS_WITH,
        TableV2FilterOperator.ENDS_WITH_MATCH_CASE,
    ]),
    value: FilterValue,
})
const OptionListCondition = z.object({
    fieldExternalId: z.string(),
    operator: z.enum([
        TableV2FilterOperator.ANY_OF,
        TableV2FilterOperator.NONE_OF,
        TableV2FilterOperator.ANY_OF_MATCH_CASE,
        TableV2FilterOperator.NONE_OF_MATCH_CASE,
    ]),
    value: z.array(z.string()).min(1, formErrors.required).max(TABLE_V2_OPTION_LIMITS.maxPerField, formErrors.tooManyOptions),
})
const PresenceCondition = z.object({
    fieldExternalId: z.string(),
    operator: z.enum([TableV2FilterOperator.EXISTS, TableV2FilterOperator.NOT_EXISTS]),
})
const CreateFieldBase = z.object({
    name: Name,
    externalId: ExternalId.optional(),
    description: Nullable(z.string()),
})
const UpdateFieldBase = z.object({
    name: Name.optional(),
    description: Nullable(z.string()),
    position: z.number().int().min(0).optional(),
})
const DropdownOptionUpdate = z.object({
    id: z.string().optional(),
    value: OptionValue,
    color: NullableEnum(ColorName),
})
const DropdownSettingsUpdate = z.object({
    options: z.array(DropdownOptionUpdate)
        .max(TABLE_V2_OPTION_LIMITS.maxPerField, formErrors.tooManyOptions)
        .refine((options) => tableV2Values.hasUniqueOptionNames(options.map((option) => option.value)), formErrors.duplicateOptionName)
        .optional(),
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
    folderId: z.string().optional(),
    folderIds: OptionalArrayFromQuery(z.string()),
    sortBy: z.enum(['NAME']).optional(),
    order: z.enum(['ASC', 'DESC']).optional(),
})

export type ListTablesV2Request = z.infer<typeof ListTablesV2Request>

export const CreateTableV2Request = z.object({
    name: Name,
    externalId: ExternalId.optional(),
    folderId: Nullable(z.string()),
})

export type CreateTableV2Request = z.infer<typeof CreateTableV2Request>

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

export const UpdateTableV2FieldRequest = z.discriminatedUnion('type', [
    UpdateFieldBase.extend({ type: z.literal(FieldType.TEXT) }),
    UpdateFieldBase.extend({ type: z.literal(FieldType.NUMBER) }),
    UpdateFieldBase.extend({ type: z.literal(FieldType.DATE) }),
    UpdateFieldBase.extend({ type: z.literal(FieldType.DATETIME) }),
    UpdateFieldBase.extend({
        type: z.literal(FieldType.STATIC_DROPDOWN),
        settings: DropdownSettingsUpdate.optional(),
    }),
])

export type UpdateTableV2FieldRequest = z.infer<typeof UpdateTableV2FieldRequest>

export const TableV2FilterCondition = z.discriminatedUnion('operator', [ValueCondition, OptionListCondition, PresenceCondition])

export type TableV2FilterCondition = z.infer<typeof TableV2FilterCondition>

export const TableV2FilterGroup: z.ZodType<TableV2FilterGroup, TableV2FilterGroup> = z.object({
    operator: z.enum(TableV2FilterGroupOperator),
    get items() {
        return z.array(z.union([TableV2FilterCondition, TableV2FilterGroup]))
    },
})

export const tableV2FilterGroup = {
    conditionsOf,
    depthOf,
    isGroup,
}

export const TableV2SortKey = z.object({
    fieldExternalId: z.string(),
    order: z.enum(TableV2SortOrder),
})

export type TableV2SortKey = z.infer<typeof TableV2SortKey>

export const ListTableV2RecordsRequest = z.object({
    limit: z.number().int(formErrors.wholeNumber).min(1, formErrors.atLeastOne).max(TABLE_V2_RECORD_LIMITS.maxPerRequest, formErrors.atMostTwoHundred).optional(),
    filters: TableV2FilterGroup
        .refine((group) => depthOf(group) <= TABLE_V2_FILTER_LIMITS.maxDepth, formErrors.filterTooDeep)
        .refine((group) => conditionsOf(group).length <= TABLE_V2_FILTER_LIMITS.maxConditions, formErrors.tooManyFilterConditions)
        .optional(),
    sort: z.array(TableV2SortKey).max(TABLE_V2_SORT_LIMITS.maxKeys, formErrors.tooManySortKeys).optional(),
    fieldExternalIds: z.array(z.string()).optional(),
    cursor: z.string().optional(),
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

export const CountTableV2RecordsRequest = ListTableV2RecordsRequest.pick({ filters: true })

export type CountTableV2RecordsRequest = z.infer<typeof CountTableV2RecordsRequest>

export const CountTableV2RecordsResponse = z.object({
    count: z.number(),
})

export type CountTableV2RecordsResponse = z.infer<typeof CountTableV2RecordsResponse>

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

function conditionsOf(group: TableV2FilterGroup): TableV2FilterCondition[] {
    return group.items.flatMap((item) => isGroup(item) ? conditionsOf(item) : [item])
}

function depthOf(group: TableV2FilterGroup): number {
    return 1 + group.items.reduce((depth, item) => isGroup(item) ? Math.max(depth, depthOf(item)) : depth, 0)
}

function isGroup(item: TableV2FilterItem): item is TableV2FilterGroup {
    return 'items' in item
}

export type TableV2FilterGroup = {
    operator: TableV2FilterGroupOperator
    items: TableV2FilterItem[]
}

export type TableV2FilterItem = TableV2FilterCondition | TableV2FilterGroup
