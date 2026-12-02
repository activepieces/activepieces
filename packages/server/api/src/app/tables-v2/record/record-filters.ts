import { ActivepiecesError, FieldType, isNil, TableV2Field, TableV2FilterCondition, TableV2FilterOperator } from '@activepieces/shared'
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
    switch (condition.operator) {
        case TableV2FilterOperator.EXISTS:
        case TableV2FilterOperator.NOT_EXISTS:
            return { fieldId: field.id, operator: condition.operator }
        case TableV2FilterOperator.EQ:
        case TableV2FilterOperator.NEQ:
        case TableV2FilterOperator.EQ_MATCH_CASE:
        case TableV2FilterOperator.NEQ_MATCH_CASE:
            return { fieldId: field.id, operator: condition.operator, value: toTextFilterValue({ field, operator: condition.operator, value: condition.value }) }
        case TableV2FilterOperator.CO:
        case TableV2FilterOperator.CO_MATCH_CASE:
            return { fieldId: field.id, operator: condition.operator, value: toContainsFilterValue({ field, operator: condition.operator, value: condition.value }) }
        case TableV2FilterOperator.ANY_OF:
        case TableV2FilterOperator.NONE_OF:
        case TableV2FilterOperator.ANY_OF_MATCH_CASE:
        case TableV2FilterOperator.NONE_OF_MATCH_CASE:
            return { fieldId: field.id, operator: condition.operator, values: toOptionFilterValues({ field, operator: condition.operator, values: condition.value }) }
        case TableV2FilterOperator.GT:
        case TableV2FilterOperator.GTE:
        case TableV2FilterOperator.LT:
        case TableV2FilterOperator.LTE:
            return { fieldId: field.id, operator: condition.operator, value: toComparableFilterValue({ field, operator: condition.operator, value: condition.value }) }
    }
}

function toTextFilterValue({ field, operator, value }: OperatorParams): string {
    switch (field.type) {
        case FieldType.TEXT:
        case FieldType.STATIC_DROPDOWN:
            return String(value).trim()
        case FieldType.NUMBER:
        case FieldType.DATE:
        case FieldType.DATETIME:
            if (operator === TableV2FilterOperator.EQ || operator === TableV2FilterOperator.NEQ) {
                return toComparableFilterValue({ field, operator, value })
            }
            throw unsupportedOperator({ field, operator })
    }
}

function toContainsFilterValue({ field, operator, value }: OperatorParams): string {
    switch (field.type) {
        case FieldType.TEXT:
            return String(value).trim()
        case FieldType.STATIC_DROPDOWN:
        case FieldType.NUMBER:
        case FieldType.DATE:
        case FieldType.DATETIME:
            throw unsupportedOperator({ field, operator })
    }
}

function toOptionFilterValues({ field, operator, values }: OptionListParams): string[] {
    switch (field.type) {
        case FieldType.STATIC_DROPDOWN:
            return values.map((value) => value.trim())
        case FieldType.TEXT:
        case FieldType.NUMBER:
        case FieldType.DATE:
        case FieldType.DATETIME:
            throw unsupportedOperator({ field, operator })
    }
}

function toComparableFilterValue({ field, operator, value }: OperatorParams): string {
    switch (field.type) {
        case FieldType.TEXT:
        case FieldType.STATIC_DROPDOWN:
            throw unsupportedOperator({ field, operator })
        case FieldType.NUMBER:
        case FieldType.DATE:
        case FieldType.DATETIME: {
            const result = recordValues.toFieldValue({ field, options: [], value, typecast: false })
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

export const recordFilters = {
    withInternalFieldIds,
}

type WithInternalFieldIdsParams = {
    filters: TableV2FilterCondition[][]
    fields: TableV2Field[]
}

type OperatorParams = {
    field: TableV2Field
    operator: TableV2FilterOperator
    value: string | number
}

type OptionListParams = {
    field: TableV2Field
    operator: TableV2FilterOperator
    values: string[]
}
