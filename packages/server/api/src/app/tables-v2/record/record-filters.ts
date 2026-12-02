import { ActivepiecesError, FieldType, isNil, TableV2Field, TableV2FilterCondition, TableV2FilterOperator, tableV2Values } from '@activepieces/shared'
import { DataFilterCondition } from '../store/data-table-filter'
import { tableV2Errors } from '../table-v2-errors'
import { recordValues } from './record-values'

function withInternalFieldIds({ filters, fields }: WithInternalFieldIdsParams): DataFilterCondition[][] {
    const fieldsByExternalId = new Map(fields.map((field) => [field.externalId, field]))
    return filters.filter((group) => group.length > 0).map((group) => group.map((condition) => {
        const field = fieldsByExternalId.get(condition.fieldExternalId)
        if (isNil(field)) {
            throw tableV2Errors.invalidListRequest(`The Field "${condition.fieldExternalId}" is not in this Table.`)
        }
        return buildCondition({ condition, field })
    }))
}

function buildCondition({ condition, field }: { condition: TableV2FilterCondition, field: TableV2Field }): DataFilterCondition {
    if (!FILTER_OPERATORS_BY_FIELD_TYPE[field.type].includes(condition.operator)) {
        throw unsupportedOperator({ field, operator: condition.operator })
    }
    switch (condition.operator) {
        case TableV2FilterOperator.EXISTS:
        case TableV2FilterOperator.NOT_EXISTS:
            return { fieldId: field.id, operator: condition.operator }
        case TableV2FilterOperator.ANY_OF:
        case TableV2FilterOperator.NONE_OF:
        case TableV2FilterOperator.ANY_OF_MATCH_CASE:
        case TableV2FilterOperator.NONE_OF_MATCH_CASE:
            return { fieldId: field.id, operator: condition.operator, values: condition.value.map((value) => value.trim()) }
        case TableV2FilterOperator.EQ:
        case TableV2FilterOperator.NEQ:
        case TableV2FilterOperator.EQ_MATCH_CASE:
        case TableV2FilterOperator.NEQ_MATCH_CASE:
        case TableV2FilterOperator.CO:
        case TableV2FilterOperator.CO_MATCH_CASE:
        case TableV2FilterOperator.GT:
        case TableV2FilterOperator.GTE:
        case TableV2FilterOperator.LT:
        case TableV2FilterOperator.LTE:
            return { fieldId: field.id, operator: condition.operator, value: toFilterValue({ field, value: condition.value }) }
    }
}

function toFilterValue({ field, value }: { field: TableV2Field, value: string | number }): string {
    switch (field.type) {
        case FieldType.TEXT:
        case FieldType.STATIC_DROPDOWN:
            return String(value).trim()
        case FieldType.NUMBER:
        case FieldType.DATE:
        case FieldType.DATETIME: {
            const result = tableV2Values.toFieldValue({ type: field.type, options: [], value, typecast: false })
            if (!isNil(result.error)) {
                throw tableV2Errors.invalidListRequest(`filter on Field "${field.name}": ${recordValues.valueErrorMessage(result.error)}`)
            }
            if (isNil(result.data)) {
                throw tableV2Errors.invalidListRequest(`filter on Field "${field.name}": the value is empty. Use exists or not_exists to find empty values.`)
            }
            return result.data
        }
    }
}

function unsupportedOperator({ field, operator }: { field: TableV2Field, operator: TableV2FilterOperator }): ActivepiecesError {
    return tableV2Errors.invalidListRequest(`filter on Field "${field.name}": the operator ${operator} does not work on a ${field.type} Field.`)
}

const PRESENCE_OPERATORS = [TableV2FilterOperator.EXISTS, TableV2FilterOperator.NOT_EXISTS]
const COMPARISON_OPERATORS = [
    ...PRESENCE_OPERATORS,
    TableV2FilterOperator.EQ,
    TableV2FilterOperator.NEQ,
    TableV2FilterOperator.GT,
    TableV2FilterOperator.GTE,
    TableV2FilterOperator.LT,
    TableV2FilterOperator.LTE,
]
const FILTER_OPERATORS_BY_FIELD_TYPE: Record<FieldType, TableV2FilterOperator[]> = {
    [FieldType.TEXT]: [
        ...PRESENCE_OPERATORS,
        TableV2FilterOperator.EQ,
        TableV2FilterOperator.NEQ,
        TableV2FilterOperator.EQ_MATCH_CASE,
        TableV2FilterOperator.NEQ_MATCH_CASE,
        TableV2FilterOperator.CO,
        TableV2FilterOperator.CO_MATCH_CASE,
    ],
    [FieldType.STATIC_DROPDOWN]: [
        ...PRESENCE_OPERATORS,
        TableV2FilterOperator.EQ,
        TableV2FilterOperator.NEQ,
        TableV2FilterOperator.EQ_MATCH_CASE,
        TableV2FilterOperator.NEQ_MATCH_CASE,
        TableV2FilterOperator.ANY_OF,
        TableV2FilterOperator.NONE_OF,
        TableV2FilterOperator.ANY_OF_MATCH_CASE,
        TableV2FilterOperator.NONE_OF_MATCH_CASE,
    ],
    [FieldType.NUMBER]: COMPARISON_OPERATORS,
    [FieldType.DATE]: COMPARISON_OPERATORS,
    [FieldType.DATETIME]: COMPARISON_OPERATORS,
}

export const recordFilters = {
    withInternalFieldIds,
}

type WithInternalFieldIdsParams = {
    filters: TableV2FilterCondition[][]
    fields: TableV2Field[]
}

