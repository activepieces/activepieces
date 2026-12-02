import { BaseModelSchema, Nullable, NullableEnum } from '@activepieces/core-utils'
import { z } from 'zod'
import { FieldType } from '../tables/field'
import { TableAutomationStatus, TableAutomationTrigger } from '../tables/table'
import { TableWebhookEventType } from '../tables/table-webhook'

export const TableV2 = z.object({
    ...BaseModelSchema,
    projectId: z.string(),
    folderId: Nullable(z.string()),
    externalId: z.string(),
    name: z.string(),
    trigger: NullableEnum(TableAutomationTrigger),
    status: NullableEnum(TableAutomationStatus),
    recordCount: z.number(),
    sourceTableId: Nullable(z.string()),
})

export type TableV2 = z.infer<typeof TableV2>

export const TableV2Field = z.object({
    ...BaseModelSchema,
    tableId: z.string(),
    externalId: z.string(),
    name: z.string(),
    type: z.enum(FieldType),
    description: Nullable(z.string()),
    position: z.number(),
})

export type TableV2Field = z.infer<typeof TableV2Field>

export const TableV2FieldOption = z.object({
    ...BaseModelSchema,
    fieldId: z.string(),
    value: z.string(),
    color: Nullable(z.string()),
    position: z.number(),
})

export type TableV2FieldOption = z.infer<typeof TableV2FieldOption>

export const TableV2DropdownOption = TableV2FieldOption.pick({ id: true, value: true, color: true })

export type TableV2DropdownOption = z.infer<typeof TableV2DropdownOption>

export const TableV2FieldResponse = z.discriminatedUnion('type', [
    TableV2Field.extend({ type: z.literal(FieldType.TEXT) }),
    TableV2Field.extend({ type: z.literal(FieldType.NUMBER) }),
    TableV2Field.extend({ type: z.literal(FieldType.DATE) }),
    TableV2Field.extend({ type: z.literal(FieldType.DATETIME) }),
    TableV2Field.extend({ type: z.literal(FieldType.STATIC_DROPDOWN), options: z.array(TableV2DropdownOption) }),
])

export type TableV2FieldResponse = z.infer<typeof TableV2FieldResponse>

export const TableV2Record = z.object({
    id: z.string(),
    created: z.string(),
    updated: z.string(),
    fields: z.record(z.string(), z.unknown()),
})

export type TableV2Record = z.infer<typeof TableV2Record>

export const TableV2Webhook = z.object({
    ...BaseModelSchema,
    tableId: z.string(),
    flowId: z.string(),
    events: z.array(z.enum(TableWebhookEventType)),
})

export type TableV2Webhook = z.infer<typeof TableV2Webhook>

export enum TableV2FilterOperator {
    EQ = 'eq',
    NEQ = 'neq',
    GT = 'gt',
    GTE = 'gte',
    LT = 'lt',
    LTE = 'lte',
    CO = 'co',
    EXISTS = 'exists',
    NOT_EXISTS = 'not_exists',
    EQ_MATCH_CASE = 'eq_cs',
    NEQ_MATCH_CASE = 'neq_cs',
    CO_MATCH_CASE = 'co_cs',
    ANY_OF = 'any_of',
    NONE_OF = 'none_of',
    ANY_OF_MATCH_CASE = 'any_of_cs',
    NONE_OF_MATCH_CASE = 'none_of_cs',
}

export enum TableV2SortOrder {
    ASC = 'ASC',
    DESC = 'DESC',
}

export const TABLE_V2_FILTER_LIMITS = {
    maxConditions: 300,
} as const

export const TABLE_V2_SORT_LIMITS = {
    maxKeys: 10,
} as const

export const TABLE_V2_OPTION_LIMITS = {
    maxLength: 255,
    maxPerField: 1000,
} as const
