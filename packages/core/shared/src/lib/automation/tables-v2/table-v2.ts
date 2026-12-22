import { BaseModelSchema, Nullable, NullableEnum } from '@activepieces/core-utils'
import { z } from 'zod'
import { ColorName } from '../../management/project/project'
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
    color: NullableEnum(ColorName),
    position: z.number(),
})

export type TableV2FieldOption = z.infer<typeof TableV2FieldOption>

export const TableV2FieldOptionResponse = TableV2FieldOption.pick({ id: true, value: true, color: true })

export type TableV2FieldOptionResponse = z.infer<typeof TableV2FieldOptionResponse>

export const TableV2FieldResponse = z.discriminatedUnion('type', [
    TableV2Field.extend({ type: z.literal(FieldType.TEXT) }),
    TableV2Field.extend({ type: z.literal(FieldType.NUMBER) }),
    TableV2Field.extend({ type: z.literal(FieldType.DATE) }),
    TableV2Field.extend({ type: z.literal(FieldType.DATETIME) }),
    TableV2Field.extend({ type: z.literal(FieldType.STATIC_DROPDOWN), options: z.array(TableV2FieldOptionResponse) }),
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

export enum TableV2RecordEventSourceType {
    USER = 'USER',
    FLOW = 'FLOW',
    API_KEY = 'API_KEY',
}

export const TableV2RecordEventSource = z.discriminatedUnion('type', [
    z.object({ type: z.literal(TableV2RecordEventSourceType.USER), userId: z.string() }),
    z.object({ type: z.literal(TableV2RecordEventSourceType.FLOW), flowId: Nullable(z.string()), flowRunId: Nullable(z.string()) }),
    z.object({ type: z.literal(TableV2RecordEventSourceType.API_KEY), apiKeyId: z.string() }),
])

export type TableV2RecordEventSource = z.infer<typeof TableV2RecordEventSource>

export const TableV2RecordEvent = z.object({
    record: TableV2Record,
    metadata: z.object({
        source: TableV2RecordEventSource,
    }),
})

export type TableV2RecordEvent = z.infer<typeof TableV2RecordEvent>

export const TABLE_V2_RECORD_LIMITS = {
    maxPerRequest: 200,
} as const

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
    NOT_CO = 'nco',
    NOT_CO_MATCH_CASE = 'nco_cs',
    STARTS_WITH = 'sw',
    STARTS_WITH_MATCH_CASE = 'sw_cs',
    ENDS_WITH = 'ew',
    ENDS_WITH_MATCH_CASE = 'ew_cs',
    ANY_OF = 'any_of',
    NONE_OF = 'none_of',
    ANY_OF_MATCH_CASE = 'any_of_cs',
    NONE_OF_MATCH_CASE = 'none_of_cs',
}

export enum TableV2FilterGroupOperator {
    AND = 'and',
    OR = 'or',
}

export enum TableV2SortOrder {
    ASC = 'ASC',
    DESC = 'DESC',
}

export const TABLE_V2_FILTER_LIMITS = {
    maxConditions: 300,
    maxDepth: 3,
} as const

const PRESENCE_FILTER_OPERATORS = [TableV2FilterOperator.EXISTS, TableV2FilterOperator.NOT_EXISTS]

const COMPARISON_FILTER_OPERATORS = [
    ...PRESENCE_FILTER_OPERATORS,
    TableV2FilterOperator.EQ,
    TableV2FilterOperator.NEQ,
    TableV2FilterOperator.GT,
    TableV2FilterOperator.GTE,
    TableV2FilterOperator.LT,
    TableV2FilterOperator.LTE,
]

export const TABLE_V2_FILTER_OPERATORS_BY_FIELD_TYPE: Record<FieldType, TableV2FilterOperator[]> = {
    [FieldType.TEXT]: [
        ...PRESENCE_FILTER_OPERATORS,
        TableV2FilterOperator.EQ,
        TableV2FilterOperator.NEQ,
        TableV2FilterOperator.EQ_MATCH_CASE,
        TableV2FilterOperator.NEQ_MATCH_CASE,
        TableV2FilterOperator.CO,
        TableV2FilterOperator.CO_MATCH_CASE,
        TableV2FilterOperator.NOT_CO,
        TableV2FilterOperator.NOT_CO_MATCH_CASE,
        TableV2FilterOperator.STARTS_WITH,
        TableV2FilterOperator.STARTS_WITH_MATCH_CASE,
        TableV2FilterOperator.ENDS_WITH,
        TableV2FilterOperator.ENDS_WITH_MATCH_CASE,
    ],
    [FieldType.STATIC_DROPDOWN]: [
        ...PRESENCE_FILTER_OPERATORS,
        TableV2FilterOperator.EQ,
        TableV2FilterOperator.NEQ,
        TableV2FilterOperator.EQ_MATCH_CASE,
        TableV2FilterOperator.NEQ_MATCH_CASE,
        TableV2FilterOperator.ANY_OF,
        TableV2FilterOperator.NONE_OF,
        TableV2FilterOperator.ANY_OF_MATCH_CASE,
        TableV2FilterOperator.NONE_OF_MATCH_CASE,
    ],
    [FieldType.NUMBER]: COMPARISON_FILTER_OPERATORS,
    [FieldType.DATE]: COMPARISON_FILTER_OPERATORS,
    [FieldType.DATETIME]: COMPARISON_FILTER_OPERATORS,
}

export const TABLE_V2_SORT_LIMITS = {
    maxKeys: 10,
} as const

export const TABLE_V2_OPTION_LIMITS = {
    maxLength: 255,
    maxPerField: 1000,
} as const
