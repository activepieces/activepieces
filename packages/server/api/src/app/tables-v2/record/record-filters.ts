import { ActivepiecesError, ErrorCode, FieldType, isNil, TableV2Field, TableV2FilterCondition, TableV2FilterOperator } from '@activepieces/shared'
import { recordValues } from './record-values'

function toColumnFilter({ filters, fields }: ToColumnFilterParams): TableV2FilterCondition[][] {
    const fieldsByExternalId = new Map(fields.map((field) => [field.externalId, field]))
    return filters.filter((group) => group.length > 0).map((group) => group.map((condition) => {
        const field = fieldsByExternalId.get(condition.fieldId)
        if (isNil(field)) {
            throw invalidFilter(`filters name the Field "${condition.fieldId}", which is not in this Table.`)
        }
        return buildCondition({ condition, field })
    }))
}

function buildCondition({ condition, field }: { condition: TableV2FilterCondition, field: TableV2Field }): TableV2FilterCondition {
    switch (condition.operator) {
        case TableV2FilterOperator.EXISTS:
        case TableV2FilterOperator.NOT_EXISTS:
            return { fieldId: field.id, operator: condition.operator }
        case TableV2FilterOperator.EQ:
        case TableV2FilterOperator.NEQ:
        case TableV2FilterOperator.EQ_MATCH_CASE:
        case TableV2FilterOperator.NEQ_MATCH_CASE:
        case TableV2FilterOperator.CO:
        case TableV2FilterOperator.CO_MATCH_CASE:
            return { fieldId: field.id, operator: condition.operator, value: buildTextOperator({ field, operator: condition.operator, value: condition.value }) }
        case TableV2FilterOperator.GT:
        case TableV2FilterOperator.GTE:
        case TableV2FilterOperator.LT:
        case TableV2FilterOperator.LTE:
            return { fieldId: field.id, operator: condition.operator, value: buildComparisonOperator({ field, operator: condition.operator, value: condition.value }) }
    }
}

function buildTextOperator({ field, operator, value }: OperatorParams): string {
    switch (field.type) {
        case FieldType.TEXT:
        case FieldType.STATIC_DROPDOWN:
            return String(value).trim()
        case FieldType.NUMBER:
        case FieldType.DATE:
        case FieldType.DATETIME:
            if (operator === TableV2FilterOperator.EQ || operator === TableV2FilterOperator.NEQ) {
                return buildComparisonOperator({ field, operator, value })
            }
            throw unsupportedOperator({ field, operator })
    }
}

function buildComparisonOperator({ field, operator, value }: OperatorParams): string {
    switch (field.type) {
        case FieldType.TEXT:
        case FieldType.STATIC_DROPDOWN:
            throw unsupportedOperator({ field, operator })
        case FieldType.NUMBER:
        case FieldType.DATE:
        case FieldType.DATETIME: {
            const result = recordValues.toColumnValue({ field, options: [], value, typecast: false })
            if (!isNil(result.error)) {
                throw invalidFilter(`filter on Field "${field.name}": ${recordValues.valueErrorMessage(result.error)}`)
            }
            if (isNil(result.data)) {
                throw invalidFilter(`filter on Field "${field.name}": the value is empty. Use exists or not_exists to find empty values.`)
            }
            return result.data
        }
    }
}

function unsupportedOperator({ field, operator }: { field: TableV2Field, operator: TableV2FilterOperator }): ActivepiecesError {
    return invalidFilter(`filter on Field "${field.name}": the operator ${operator} does not work on a ${field.type} Field.`)
}

function invalidFilter(message: string): ActivepiecesError {
    return new ActivepiecesError({ code: ErrorCode.TABLES_INVALID_FILTER, params: { message } })
}

export const recordFilters = {
    toColumnFilter,
}

type ToColumnFilterParams = {
    filters: TableV2FilterCondition[][]
    fields: TableV2Field[]
}

type OperatorParams = {
    field: TableV2Field
    operator: TableV2FilterOperator
    value: string | number
}
