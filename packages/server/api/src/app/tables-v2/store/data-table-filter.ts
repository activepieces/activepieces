import { assertNotNullOrUndefined, FieldType, TableV2FilterOperator } from '@activepieces/shared'
import { sqlNames } from './sql-names'

function toWhere({ filters, fields }: ToWhereParams): SqlCondition {
    if (filters.length === 0) {
        return TRUE
    }
    const fieldTypesById = new Map(fields.map((field) => [field.id, field.type]))
    const sqlConditionsPerGroup = filters.map((group) => group.map((condition) => {
        const fieldType = fieldTypesById.get(condition.fieldId)
        assertNotNullOrUndefined(fieldType, `filter Field ${condition.fieldId}`)
        return buildSqlCondition({ condition, fieldType })
    }))
    return or(sqlConditionsPerGroup.map((groupSqlConditions) => and(groupSqlConditions)))
}

function and(conditions: SqlCondition[]): SqlCondition {
    return conditions.length === 0 ? TRUE : join({ conditions, separator: ' AND ' })
}

function or(conditions: SqlCondition[]): SqlCondition {
    return conditions.length === 0 ? FALSE : join({ conditions, separator: ' OR ' })
}

function buildSqlCondition({ condition, fieldType }: { condition: DataFilterCondition, fieldType: FieldType }): SqlCondition {
    const field = sqlNames.field(condition.fieldId)
    switch (condition.operator) {
        case TableV2FilterOperator.EXISTS:
        case TableV2FilterOperator.NOT_EXISTS:
            return buildSqlConditionForPresence({ field, operator: condition.operator, fieldType })
        default:
            switch (fieldType) {
                case FieldType.TEXT:
                    return buildSqlConditionForText({ field, operator: condition.operator, value: String(condition.value) })
                case FieldType.STATIC_DROPDOWN:
                    return buildSqlConditionForDropdown({ field, fieldId: condition.fieldId, operator: condition.operator, value: String(condition.value) })
                case FieldType.NUMBER:
                case FieldType.DATE:
                case FieldType.DATETIME:
                    return buildSqlConditionForComparison({ field, operator: condition.operator, fieldType, value: String(condition.value) })
            }
    }
}

function buildSqlConditionForText({ field, operator, value }: TextConditionParams): SqlCondition {
    const text = `coalesce(${field}, '')`
    const sqlValueSlot = '$1'
    switch (operator) {
        case TableV2FilterOperator.CO:
            return { text: `${text} ILIKE ${sqlValueSlot} ESCAPE '\\'`, params: [containsPattern(value)] }
        case TableV2FilterOperator.CO_MATCH_CASE:
            return { text: `${text} LIKE ${sqlValueSlot} ESCAPE '\\'`, params: [containsPattern(value)] }
        case TableV2FilterOperator.EQ:
            return { text: `lower(${text}) = lower(${sqlValueSlot})`, params: [value] }
        case TableV2FilterOperator.NEQ:
            return { text: `lower(${text}) <> lower(${sqlValueSlot})`, params: [value] }
        case TableV2FilterOperator.EQ_MATCH_CASE:
            return { text: `${text} = ${sqlValueSlot}`, params: [value] }
        case TableV2FilterOperator.NEQ_MATCH_CASE:
            return { text: `${text} <> ${sqlValueSlot}`, params: [value] }
        default:
            throw new Error(`operator ${operator} does not apply to a Text Field`)
    }
}

function buildSqlConditionForDropdown({ field, fieldId, operator, value }: DropdownConditionParams): SqlCondition {
    const sqlFieldIdSlot = '$1'
    const sqlValueSlot = '$2'
    const optionIds = (match: string): string => `SELECT "id" FROM "table_v2_field_option" WHERE "fieldId" = ${sqlFieldIdSlot} AND ${match}`
    switch (operator) {
        case TableV2FilterOperator.EQ:
            return { text: `${field} IN (${optionIds(`lower("value") = lower(${sqlValueSlot})`)})`, params: [fieldId, value] }
        case TableV2FilterOperator.EQ_MATCH_CASE:
            return { text: `${field} IN (${optionIds(`"value" = ${sqlValueSlot}`)})`, params: [fieldId, value] }
        case TableV2FilterOperator.NEQ:
            return { text: `(${field} IS NULL OR ${field} NOT IN (${optionIds(`lower("value") = lower(${sqlValueSlot})`)}))`, params: [fieldId, value] }
        case TableV2FilterOperator.NEQ_MATCH_CASE:
            return { text: `(${field} IS NULL OR ${field} NOT IN (${optionIds(`"value" = ${sqlValueSlot}`)}))`, params: [fieldId, value] }
        case TableV2FilterOperator.CO:
            return { text: `${field} IN (${optionIds(`"value" ILIKE ${sqlValueSlot} ESCAPE '\\'`)})`, params: [fieldId, containsPattern(value)] }
        case TableV2FilterOperator.CO_MATCH_CASE:
            return { text: `${field} IN (${optionIds(`"value" LIKE ${sqlValueSlot} ESCAPE '\\'`)})`, params: [fieldId, containsPattern(value)] }
        default:
            throw new Error(`operator ${operator} does not apply to a Dropdown Field`)
    }
}

function buildSqlConditionForComparison({ field, operator, fieldType, value }: ComparisonConditionParams): SqlCondition {
    const sqlValueSlot = '$1'
    switch (operator) {
        case TableV2FilterOperator.EQ:
            return { text: `${field} = ${sqlValueSlot}`, params: [value] }
        case TableV2FilterOperator.NEQ:
            return { text: `${field} IS DISTINCT FROM ${sqlValueSlot}`, params: [value] }
        case TableV2FilterOperator.GT:
            return { text: `${field} > ${sqlValueSlot}`, params: [value] }
        case TableV2FilterOperator.GTE:
            return { text: `${field} >= ${sqlValueSlot}`, params: [value] }
        case TableV2FilterOperator.LT:
            return { text: `${field} < ${sqlValueSlot}`, params: [value] }
        case TableV2FilterOperator.LTE:
            return { text: `${field} <= ${sqlValueSlot}`, params: [value] }
        default:
            throw new Error(`operator ${operator} does not apply to a ${fieldType} Field`)
    }
}

function buildSqlConditionForPresence({ field, operator, fieldType }: PresenceConditionParams): SqlCondition {
    const emptyTextCounts = fieldType === FieldType.TEXT
    if (operator === TableV2FilterOperator.EXISTS) {
        return { text: emptyTextCounts ? `(${field} IS NOT NULL AND ${field} <> '')` : `${field} IS NOT NULL`, params: [] }
    }
    return { text: emptyTextCounts ? `(${field} IS NULL OR ${field} = '')` : `${field} IS NULL`, params: [] }
}

function containsPattern(value: string): string {
    return `%${sqlNames.escapeLikePattern(value)}%`
}

function join({ conditions, separator }: JoinParams): SqlCondition {
    const joined = conditions.reduce<JoinedConditions>(
        (soFar, condition) => {
            const shiftedText = shiftPlaceholders({ text: condition.text, by: soFar.params.length })
            return {
                texts: [...soFar.texts, `(${shiftedText})`],
                params: [...soFar.params, ...condition.params],
            }
        },
        { texts: [], params: [] },
    )
    return { text: joined.texts.join(separator), params: joined.params }
}

function shiftPlaceholders({ text, by }: { text: string, by: number }): string {
    return text.replace(/\$(\d+)/g, (_, number: string) => `$${Number(number) + by}`)
}

const TRUE: SqlCondition = { text: 'TRUE', params: [] }
const FALSE: SqlCondition = { text: 'FALSE', params: [] }

export const dataTableFilter = {
    toWhere,
    and,
    or,
    FALSE,
}

export type SqlCondition = {
    text: string
    params: unknown[]
}

export type DataField = {
    id: string
    type: FieldType
}

export type DataFilterCondition =
    | { fieldId: string, operator: PresenceOperator }
    | { fieldId: string, operator: Exclude<TableV2FilterOperator, PresenceOperator>, value: string }

type JoinParams = {
    conditions: SqlCondition[]
    separator: string
}

type JoinedConditions = {
    texts: string[]
    params: unknown[]
}

type ToWhereParams = {
    filters: DataFilterCondition[][]
    fields: DataField[]
}

type TextConditionParams = {
    field: string
    operator: TableV2FilterOperator
    value: string
}

type DropdownConditionParams = {
    field: string
    fieldId: string
    operator: TableV2FilterOperator
    value: string
}

type ComparisonConditionParams = {
    field: string
    operator: TableV2FilterOperator
    fieldType: FieldType.NUMBER | FieldType.DATE | FieldType.DATETIME
    value: string
}

type PresenceOperator = TableV2FilterOperator.EXISTS | TableV2FilterOperator.NOT_EXISTS

type PresenceConditionParams = {
    field: string
    operator: PresenceOperator
    fieldType: FieldType
}
