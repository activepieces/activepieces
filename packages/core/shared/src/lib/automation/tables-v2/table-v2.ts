import { FieldType, TableV2Field } from '@activepieces/core-piece-types'
import { BaseModelSchema, NullableEnum } from '@activepieces/core-utils'
import { z } from 'zod'
import { ColorName } from '../../management/project/project'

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

export {
    TABLE_V2_FILTER_LIMITS,
    TABLE_V2_FILTER_OPERATORS_BY_FIELD_TYPE,
    TABLE_V2_LIST_FILTER_OPERATORS,
    TABLE_V2_OPTION_LIMITS,
    TABLE_V2_RECORD_LIMITS,
    TABLE_V2_SORT_LIMITS,
    TableV2,
    TableV2Field,
    TableV2FilterGroupOperator,
    TableV2FilterOperator,
    TableV2Record,
    TableV2RecordEvent,
    TableV2RecordEventSource,
    TableV2RecordEventSourceType,
    TableV2SortOrder,
    TableV2Webhook,
} from '@activepieces/core-piece-types'
