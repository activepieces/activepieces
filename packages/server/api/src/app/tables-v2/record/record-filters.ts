import { ActivepiecesError, FieldType, isNil, TABLE_V2_FILTER_OPERATORS_BY_FIELD_TYPE, TableV2Field, TableV2FilterCondition, TableV2FilterGroup, tableV2FilterGroup, TableV2FilterOperator, TableV2ValueErrorReason, tableV2Values } from '@activepieces/shared'
import { DataFilterCondition, DataFilterGroup, DataFilterItem } from '../store/data-table-filter'
import { ListRequestPart, tableV2Errors } from '../table-v2-errors'
import { recordValues } from './record-values'

function validateAndCast({ filters, fields }: ValidateAndCastParams): DataFilterGroup | undefined {
    if (isNil(filters)) {
        return undefined
    }
    const fieldsByExternalId = new Map(fields.map((field) => [field.externalId, field]))
    return validateAndCastGroup({ group: filters, fieldsByExternalId })
}

function validateAndCastGroup({ group, fieldsByExternalId }: ValidateAndCastGroupParams): DataFilterGroup | undefined {
    const items = group.items.flatMap((item): DataFilterItem[] => {
        if (tableV2FilterGroup.isGroup(item)) {
            const nestedGroup = validateAndCastGroup({ group: item, fieldsByExternalId })
            return isNil(nestedGroup) ? [] : [nestedGroup]
        }
        const field = fieldsByExternalId.get(item.fieldExternalId)
        if (isNil(field)) {
            throw tableV2Errors.fieldNotInTable({ requestPart: ListRequestPart.FILTER, fieldExternalId: item.fieldExternalId })
        }
        return [buildCondition({ condition: item, field })]
    })
    return items.length === 0 ? undefined : { operator: group.operator, items }
}

function buildCondition({ condition, field }: { condition: TableV2FilterCondition, field: TableV2Field }): DataFilterCondition {
    if (!TABLE_V2_FILTER_OPERATORS_BY_FIELD_TYPE[field.type].includes(condition.operator)) {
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
        case TableV2FilterOperator.NOT_CO:
        case TableV2FilterOperator.NOT_CO_MATCH_CASE:
        case TableV2FilterOperator.STARTS_WITH:
        case TableV2FilterOperator.STARTS_WITH_MATCH_CASE:
        case TableV2FilterOperator.ENDS_WITH:
        case TableV2FilterOperator.ENDS_WITH_MATCH_CASE:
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
        case FieldType.DATETIME:
            return castFilterValue({ field, value })
    }
}

function castFilterValue({ field, value }: { field: TableV2Field, value: string | number }): string {
    const result = tableV2Values.parseCellValueForDatabase({ type: field.type, options: [], value, typecast: true })
    if (!isNil(result.error)) {
        throw tableV2Errors.invalidListRequest(`filter on Field "${field.name}": ${filterValueErrorMessage(result.error)}`)
    }
    if (isNil(result.data)) {
        throw tableV2Errors.invalidListRequest(`filter on Field "${field.name}": the value is empty. Use exists or not_exists to find empty values.`)
    }
    return result.data
}

function filterValueErrorMessage(reason: TableV2ValueErrorReason): string {
    switch (reason) {
        case TableV2ValueErrorReason.NOT_A_NUMBER:
            return 'the value must be a number, such as 12.5 or "12.5".'
        case TableV2ValueErrorReason.NOT_A_DATE:
            return 'the value must be a date, such as 2026-03-04, 2026-03-04T10:00:00Z, 03/04/2026 or Mar 4 2026. A date without a time zone is read as UTC.'
        default:
            return recordValues.valueErrorMessage(reason)
    }
}

function unsupportedOperator({ field, operator }: { field: TableV2Field, operator: TableV2FilterOperator }): ActivepiecesError {
    return tableV2Errors.invalidListRequest(`filter on Field "${field.name}": the operator ${operator} does not work on a ${field.type} Field.`)
}

export const recordFilters = {
    validateAndCast,
}

type ValidateAndCastParams = {
    filters: TableV2FilterGroup | undefined
    fields: TableV2Field[]
}

type ValidateAndCastGroupParams = {
    group: TableV2FilterGroup
    fieldsByExternalId: Map<string, TableV2Field>
}

