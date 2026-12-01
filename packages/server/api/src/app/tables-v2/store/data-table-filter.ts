import { assertNotNullOrUndefined, FieldType, TableV2FilterCondition, TableV2FilterOperator } from '@activepieces/shared'
import { sqlNames } from './sql-names'

function toWhere({ filter, columns }: ToWhereParams): SqlCondition {
    if (filter.length === 0) {
        return { text: 'TRUE', params: [] }
    }
    const fieldTypesById = new Map(columns.map((column) => [column.id, column.type]))
    const sqlPerGroup = filter.reduce<SqlCondition[]>((sqlSoFar, group) => [
        ...sqlSoFar,
        buildSqlConditionForGroup({ group, fieldTypesById, usedSlotCount: countUsedSlots(sqlSoFar) }),
    ], [])
    return { text: sqlPerGroup.map((sql) => sql.text).join(' OR '), params: sqlPerGroup.flatMap((sql) => sql.params) }
}

function buildSqlConditionForGroup({ group, fieldTypesById, usedSlotCount }: { group: TableV2FilterCondition[], fieldTypesById: Map<string, FieldType>, usedSlotCount: number }): SqlCondition {
    const sqlPerCondition = group.reduce<SqlCondition[]>((sqlSoFar, condition) => {
        const fieldType = fieldTypesById.get(condition.fieldId)
        assertNotNullOrUndefined(fieldType, `filter Field ${condition.fieldId}`)
        return [...sqlSoFar, buildSqlCondition({ condition, fieldType, usedSlotCount: usedSlotCount + countUsedSlots(sqlSoFar) })]
    }, [])
    return { text: `(${sqlPerCondition.map((sql) => sql.text).join(' AND ')})`, params: sqlPerCondition.flatMap((sql) => sql.params) }
}

function countUsedSlots(sqlConditions: SqlCondition[]): number {
    return sqlConditions.reduce((count, sql) => count + sql.params.length, 0)
}

function buildSqlCondition({ condition, fieldType, usedSlotCount }: { condition: TableV2FilterCondition, fieldType: FieldType, usedSlotCount: number }): SqlCondition {
    const column = sqlNames.fieldColumn(condition.fieldId)
    switch (condition.operator) {
        case TableV2FilterOperator.EXISTS:
        case TableV2FilterOperator.NOT_EXISTS:
            return buildSqlConditionForPresence({ column, operator: condition.operator, fieldType })
        default:
            switch (fieldType) {
                case FieldType.TEXT:
                    return buildSqlConditionForText({ column, operator: condition.operator, value: String(condition.value), usedSlotCount })
                case FieldType.STATIC_DROPDOWN:
                    return buildSqlConditionForDropdown({ column, fieldId: condition.fieldId, operator: condition.operator, value: String(condition.value), usedSlotCount })
                case FieldType.NUMBER:
                case FieldType.DATE:
                case FieldType.DATETIME:
                    return buildSqlConditionForComparison({ column, operator: condition.operator, fieldType, value: String(condition.value), usedSlotCount })
            }
    }
}

function buildSqlConditionForText({ column, operator, value, usedSlotCount }: TextConditionParams): SqlCondition {
    const text = `coalesce(${column}, '')`
    const sqlValueSlot = `$${usedSlotCount + 1}`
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

function buildSqlConditionForDropdown({ column, fieldId, operator, value, usedSlotCount }: DropdownConditionParams): SqlCondition {
    const sqlFieldIdSlot = `$${usedSlotCount + 1}`
    const sqlValueSlot = `$${usedSlotCount + 2}`
    const optionIds = (match: string): string => `SELECT "id" FROM "table_v2_field_option" WHERE "fieldId" = ${sqlFieldIdSlot} AND ${match}`
    switch (operator) {
        case TableV2FilterOperator.EQ:
            return { text: `${column} IN (${optionIds(`lower("value") = lower(${sqlValueSlot})`)})`, params: [fieldId, value] }
        case TableV2FilterOperator.EQ_MATCH_CASE:
            return { text: `${column} IN (${optionIds(`"value" = ${sqlValueSlot}`)})`, params: [fieldId, value] }
        case TableV2FilterOperator.NEQ:
            return { text: `(${column} IS NULL OR ${column} NOT IN (${optionIds(`lower("value") = lower(${sqlValueSlot})`)}))`, params: [fieldId, value] }
        case TableV2FilterOperator.NEQ_MATCH_CASE:
            return { text: `(${column} IS NULL OR ${column} NOT IN (${optionIds(`"value" = ${sqlValueSlot}`)}))`, params: [fieldId, value] }
        case TableV2FilterOperator.CO:
            return { text: `${column} IN (${optionIds(`"value" ILIKE ${sqlValueSlot} ESCAPE '\\'`)})`, params: [fieldId, containsPattern(value)] }
        case TableV2FilterOperator.CO_MATCH_CASE:
            return { text: `${column} IN (${optionIds(`"value" LIKE ${sqlValueSlot} ESCAPE '\\'`)})`, params: [fieldId, containsPattern(value)] }
        default:
            throw new Error(`operator ${operator} does not apply to a Dropdown Field`)
    }
}

function buildSqlConditionForComparison({ column, operator, fieldType, value, usedSlotCount }: ComparisonConditionParams): SqlCondition {
    const sqlValueSlot = `$${usedSlotCount + 1}::${SQL_CAST[fieldType]}`
    switch (operator) {
        case TableV2FilterOperator.EQ:
            return { text: `${column} = ${sqlValueSlot}`, params: [value] }
        case TableV2FilterOperator.NEQ:
            return { text: `${column} IS DISTINCT FROM ${sqlValueSlot}`, params: [value] }
        case TableV2FilterOperator.GT:
            return { text: `${column} > ${sqlValueSlot}`, params: [value] }
        case TableV2FilterOperator.GTE:
            return { text: `${column} >= ${sqlValueSlot}`, params: [value] }
        case TableV2FilterOperator.LT:
            return { text: `${column} < ${sqlValueSlot}`, params: [value] }
        case TableV2FilterOperator.LTE:
            return { text: `${column} <= ${sqlValueSlot}`, params: [value] }
        default:
            throw new Error(`operator ${operator} does not apply to a ${fieldType} Field`)
    }
}

function buildSqlConditionForPresence({ column, operator, fieldType }: PresenceConditionParams): SqlCondition {
    const emptyTextCounts = fieldType === FieldType.TEXT
    if (operator === TableV2FilterOperator.EXISTS) {
        return { text: emptyTextCounts ? `(${column} IS NOT NULL AND ${column} <> '')` : `${column} IS NOT NULL`, params: [] }
    }
    return { text: emptyTextCounts ? `(${column} IS NULL OR ${column} = '')` : `${column} IS NULL`, params: [] }
}

function containsPattern(value: string): string {
    return `%${sqlNames.escapeLikePattern(value)}%`
}

const SQL_CAST: Record<FieldType.NUMBER | FieldType.DATE | FieldType.DATETIME, string> = {
    [FieldType.NUMBER]: 'double precision',
    [FieldType.DATE]: 'date',
    [FieldType.DATETIME]: 'timestamptz',
}

export const dataTableFilter = {
    toWhere,
}

export type SqlCondition = {
    text: string
    params: unknown[]
}

export type DataColumn = {
    id: string
    type: FieldType
}

type ToWhereParams = {
    filter: TableV2FilterCondition[][]
    columns: DataColumn[]
}

type TextConditionParams = {
    column: string
    operator: TableV2FilterOperator
    value: string
    usedSlotCount: number
}

type DropdownConditionParams = {
    column: string
    fieldId: string
    operator: TableV2FilterOperator
    value: string
    usedSlotCount: number
}

type ComparisonConditionParams = {
    column: string
    operator: TableV2FilterOperator
    fieldType: FieldType.NUMBER | FieldType.DATE | FieldType.DATETIME
    value: string
    usedSlotCount: number
}

type PresenceConditionParams = {
    column: string
    operator: TableV2FilterOperator.EXISTS | TableV2FilterOperator.NOT_EXISTS
    fieldType: FieldType
}
