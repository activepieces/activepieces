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
    ACTION_RUN = 'ACTION_RUN',
    API_KEY = 'API_KEY',
}

export const TableV2RecordEventSource = z.discriminatedUnion('type', [
    z.object({ type: z.literal(TableV2RecordEventSourceType.USER), userId: z.string() }),
    z.object({ type: z.literal(TableV2RecordEventSourceType.FLOW), flowId: z.string(), flowRunId: z.string() }),
    z.object({ type: z.literal(TableV2RecordEventSourceType.ACTION_RUN) }),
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

export const TABLE_V2_OPTION_LIMITS = {
    maxLength: 255,
    maxPerField: 1000,
} as const
