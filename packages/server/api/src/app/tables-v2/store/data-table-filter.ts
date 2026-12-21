import { assertNotNullOrUndefined, FieldType, isNil, TableV2FilterGroupOperator, TableV2FilterOperator } from '@activepieces/shared'
import { sqlNames } from './sql-names'

function toWhere({ filters, fields }: ToWhereParams): SqlCondition {
    if (isNil(filters)) {
        return TRUE
    }
    const fieldTypesById = new Map(fields.map((field) => [field.id, field.type]))
    return groupCondition({ group: filters, fieldTypesById, parameterPrefix: 'f' })
}

function groupCondition({ group, fieldTypesById, parameterPrefix }: GroupConditionParams): SqlCondition {
    const conditions = group.items.map((item, index) => {
        const parameterName = `${parameterPrefix}_${index}`
        if (isDataFilterGroup(item)) {
            return groupCondition({ group: item, fieldTypesById, parameterPrefix: parameterName })
        }
        const fieldType = fieldTypesById.get(item.fieldId)
        assertNotNullOrUndefined(fieldType, `filter Field ${item.fieldId}`)
        return toCondition({ condition: item, fieldType, parameterName })
    })
    switch (group.operator) {
        case TableV2FilterGroupOperator.AND:
            return and(conditions)
        case TableV2FilterGroupOperator.OR:
            return or(conditions)
    }
}

function isDataFilterGroup(item: DataFilterItem): item is DataFilterGroup {
    return 'items' in item
}

function and(conditions: SqlCondition[]): SqlCondition {
    return conditions.length === 0 ? TRUE : join({ conditions, operator: BooleanOperator.AND })
}

function or(conditions: SqlCondition[]): SqlCondition {
    return conditions.length === 0 ? FALSE : join({ conditions, operator: BooleanOperator.OR })
}

function toCondition({ condition, fieldType, parameterName }: ToConditionParams): SqlCondition {
    switch (fieldType) {
        case FieldType.TEXT:
            return textCondition({ condition, parameterName })
        case FieldType.STATIC_DROPDOWN:
            return dropdownCondition({ condition, parameterName })
        case FieldType.NUMBER:
        case FieldType.DATE:
        case FieldType.DATETIME:
            return comparisonCondition({ condition, fieldType, parameterName })
    }
}

function textCondition({ condition, parameterName }: ConditionParams): SqlCondition {
    const fieldSql = sqlNames.field(condition.fieldId)
    const textSql = `coalesce(${fieldSql}, '')`
    const placeholder = `:${parameterName}`
    switch (condition.operator) {
        case TableV2FilterOperator.EXISTS:
            return { sql: `(${fieldSql} IS NOT NULL AND ${fieldSql} <> '')`, parameters: {} }
        case TableV2FilterOperator.NOT_EXISTS:
            return { sql: `(${fieldSql} IS NULL OR ${fieldSql} = '')`, parameters: {} }
        case TableV2FilterOperator.CO:
            return { sql: `${textSql} ILIKE ${placeholder} ESCAPE '\\'`, parameters: { [parameterName]: containsPattern(condition.value) } }
        case TableV2FilterOperator.CO_MATCH_CASE:
            return { sql: `${textSql} LIKE ${placeholder} ESCAPE '\\'`, parameters: { [parameterName]: containsPattern(condition.value) } }
        case TableV2FilterOperator.NOT_CO:
            return { sql: `${textSql} NOT ILIKE ${placeholder} ESCAPE '\\'`, parameters: { [parameterName]: containsPattern(condition.value) } }
        case TableV2FilterOperator.NOT_CO_MATCH_CASE:
            return { sql: `${textSql} NOT LIKE ${placeholder} ESCAPE '\\'`, parameters: { [parameterName]: containsPattern(condition.value) } }
        case TableV2FilterOperator.STARTS_WITH:
            return { sql: `${textSql} ILIKE ${placeholder} ESCAPE '\\'`, parameters: { [parameterName]: `${sqlNames.escapeLikePattern(condition.value)}%` } }
        case TableV2FilterOperator.STARTS_WITH_MATCH_CASE:
            return { sql: `${textSql} LIKE ${placeholder} ESCAPE '\\'`, parameters: { [parameterName]: `${sqlNames.escapeLikePattern(condition.value)}%` } }
        case TableV2FilterOperator.ENDS_WITH:
            return { sql: `${textSql} ILIKE ${placeholder} ESCAPE '\\'`, parameters: { [parameterName]: `%${sqlNames.escapeLikePattern(condition.value)}` } }
        case TableV2FilterOperator.ENDS_WITH_MATCH_CASE:
            return { sql: `${textSql} LIKE ${placeholder} ESCAPE '\\'`, parameters: { [parameterName]: `%${sqlNames.escapeLikePattern(condition.value)}` } }
        case TableV2FilterOperator.EQ:
        case TableV2FilterOperator.NEQ:
            return { sql: negateIfNegativeOperator({ operator: condition.operator, fieldSql: textSql, matches: `lower(${textSql}) = lower(${placeholder})` }), parameters: { [parameterName]: condition.value } }
        case TableV2FilterOperator.EQ_MATCH_CASE:
        case TableV2FilterOperator.NEQ_MATCH_CASE:
            return { sql: negateIfNegativeOperator({ operator: condition.operator, fieldSql: textSql, matches: `${textSql} = ${placeholder}` }), parameters: { [parameterName]: condition.value } }
        default:
            throw new Error(`operator ${condition.operator} does not apply to a Text Field`)
    }
}

function dropdownCondition({ condition, parameterName }: ConditionParams): SqlCondition {
    const fieldSql = sqlNames.field(condition.fieldId)
    switch (condition.operator) {
        case TableV2FilterOperator.EXISTS:
            return { sql: `${fieldSql} IN (${selectNonSoftDeletedOptionIds({ operator: condition.operator, parameterName })})`, parameters: { [optionFieldParameterName(parameterName)]: condition.fieldId } }
        case TableV2FilterOperator.NOT_EXISTS:
            return { sql: `(${fieldSql} IS NULL OR ${fieldSql} NOT IN (${selectNonSoftDeletedOptionIds({ operator: condition.operator, parameterName })}))`, parameters: { [optionFieldParameterName(parameterName)]: condition.fieldId } }
        default: {
            const matches = `${fieldSql} IN (${selectNonSoftDeletedOptionIds({ operator: condition.operator, parameterName })})`
            return {
                sql: negateIfNegativeOperator({ operator: condition.operator, fieldSql, matches }),
                parameters: {
                    [optionFieldParameterName(parameterName)]: condition.fieldId,
                    [parameterName]: 'values' in condition ? condition.values : condition.value,
                },
            }
        }
    }
}

function selectNonSoftDeletedOptionIds({ operator, parameterName }: SelectNonSoftDeletedOptionIdsParams): string {
    const optionText = `${OPTION_ALIAS}."value"`
    const whereConditions = [
        `${OPTION_ALIAS}."fieldId" = :${optionFieldParameterName(parameterName)}`,
        `${OPTION_ALIAS}."deleted" IS NULL`,
    ]
    switch (operator) {
        case TableV2FilterOperator.EXISTS:
        case TableV2FilterOperator.NOT_EXISTS:
            break
        case TableV2FilterOperator.EQ:
        case TableV2FilterOperator.NEQ:
            whereConditions.push(`lower(${optionText}) = lower(:${parameterName})`)
            break
        case TableV2FilterOperator.EQ_MATCH_CASE:
        case TableV2FilterOperator.NEQ_MATCH_CASE:
            whereConditions.push(`${optionText} = :${parameterName}`)
            break
        case TableV2FilterOperator.ANY_OF:
        case TableV2FilterOperator.NONE_OF:
            whereConditions.push(`lower(${optionText}) IN (SELECT lower("listed") FROM unnest(CAST(:${parameterName} AS text[])) AS "listed")`)
            break
        case TableV2FilterOperator.ANY_OF_MATCH_CASE:
        case TableV2FilterOperator.NONE_OF_MATCH_CASE:
            whereConditions.push(`${optionText} = ANY(CAST(:${parameterName} AS text[]))`)
            break
        default:
            throw new Error(`operator ${operator} does not apply to a Dropdown Field`)
    }
    return [
        `SELECT ${OPTION_ALIAS}."id"`,
        `FROM ${sqlNames.quoteIdentifier(sqlNames.OPTION_TABLE)} AS ${OPTION_ALIAS}`,
        `WHERE ${whereConditions.join(' AND ')}`,
    ].join(' ')
}

function optionFieldParameterName(parameterName: string): string {
    return `${parameterName}_field`
}

function comparisonCondition({ condition, fieldType, parameterName }: ComparisonConditionParams): SqlCondition {
    const fieldSql = sqlNames.field(condition.fieldId)
    const placeholder = `:${parameterName}`
    switch (condition.operator) {
        case TableV2FilterOperator.EXISTS:
            return { sql: `${fieldSql} IS NOT NULL`, parameters: {} }
        case TableV2FilterOperator.NOT_EXISTS:
            return { sql: `${fieldSql} IS NULL`, parameters: {} }
        case TableV2FilterOperator.EQ:
        case TableV2FilterOperator.NEQ:
            return { sql: negateIfNegativeOperator({ operator: condition.operator, fieldSql, matches: `${fieldSql} = ${placeholder}` }), parameters: { [parameterName]: condition.value } }
        case TableV2FilterOperator.GT:
            return { sql: `${fieldSql} > ${placeholder}`, parameters: { [parameterName]: condition.value } }
        case TableV2FilterOperator.GTE:
            return { sql: `${fieldSql} >= ${placeholder}`, parameters: { [parameterName]: condition.value } }
        case TableV2FilterOperator.LT:
            return { sql: `${fieldSql} < ${placeholder}`, parameters: { [parameterName]: condition.value } }
        case TableV2FilterOperator.LTE:
            return { sql: `${fieldSql} <= ${placeholder}`, parameters: { [parameterName]: condition.value } }
        default:
            throw new Error(`operator ${condition.operator} does not apply to a ${fieldType} Field`)
    }
}

function negateIfNegativeOperator({ operator, fieldSql, matches }: NegateIfNegativeOperatorParams): string {
    return NEGATIVE_OPERATORS.has(operator) ? `(${fieldSql} IS NULL OR NOT (${matches}))` : matches
}

function containsPattern(value: string): string {
    return `%${sqlNames.escapeLikePattern(value)}%`
}

function join({ conditions, operator }: JoinParams): SqlCondition {
    return {
        sql: conditions.map((condition) => `(${condition.sql})`).join(` ${operator} `),
        parameters: mergeParameters(conditions.map((condition) => condition.parameters)),
    }
}

function mergeParameters(parameterSets: SqlParameters[]): SqlParameters {
    return parameterSets.reduce<SqlParameters>((merged, parameters) => {
        const boundTwice = Object.keys(parameters).find((name) => Object.hasOwn(merged, name))
        if (!isNil(boundTwice)) {
            throw new Error(`the SQL parameter ${boundTwice} is bound twice`)
        }
        return { ...merged, ...parameters }
    }, {})
}

const NEGATIVE_OPERATORS: ReadonlySet<TableV2FilterOperator> = new Set([
    TableV2FilterOperator.NEQ,
    TableV2FilterOperator.NEQ_MATCH_CASE,
    TableV2FilterOperator.NONE_OF,
    TableV2FilterOperator.NONE_OF_MATCH_CASE,
])
const OPTION_ALIAS = sqlNames.quoteIdentifier('option')
const TRUE: SqlCondition = { sql: 'TRUE', parameters: {} }
const FALSE: SqlCondition = { sql: 'FALSE', parameters: {} }

export const dataTableFilter = {
    toWhere,
    and,
}

type SqlParameters = Record<string, unknown>

export type SqlCondition = {
    sql: string
    parameters: SqlParameters
}

export type DataField = {
    id: string
    type: FieldType
}

export type DataFilterGroup = {
    operator: TableV2FilterGroupOperator
    items: DataFilterItem[]
}

export type DataFilterItem = DataFilterCondition | DataFilterGroup

export type DataFilterCondition =
    | { fieldId: string, operator: PresenceOperator }
    | { fieldId: string, operator: OptionListOperator, values: string[] }
    | { fieldId: string, operator: Exclude<TableV2FilterOperator, PresenceOperator | OptionListOperator>, value: string }

enum BooleanOperator {
    AND = 'AND',
    OR = 'OR',
}

type JoinParams = {
    conditions: SqlCondition[]
    operator: BooleanOperator
}

type ToWhereParams = {
    filters: DataFilterGroup | undefined
    fields: DataField[]
}

type GroupConditionParams = {
    group: DataFilterGroup
    fieldTypesById: Map<string, FieldType>
    parameterPrefix: string
}

type ToConditionParams = {
    condition: DataFilterCondition
    fieldType: FieldType
    parameterName: string
}

type ConditionParams = {
    condition: DataFilterCondition
    parameterName: string
}

type ComparisonConditionParams = ConditionParams & {
    fieldType: FieldType.NUMBER | FieldType.DATE | FieldType.DATETIME
}

type PresenceOperator = TableV2FilterOperator.EXISTS | TableV2FilterOperator.NOT_EXISTS

type OptionListOperator =
    | TableV2FilterOperator.ANY_OF
    | TableV2FilterOperator.NONE_OF
    | TableV2FilterOperator.ANY_OF_MATCH_CASE
    | TableV2FilterOperator.NONE_OF_MATCH_CASE

type SelectNonSoftDeletedOptionIdsParams = {
    operator: TableV2FilterOperator
    parameterName: string
}

type NegateIfNegativeOperatorParams = {
    operator: TableV2FilterOperator
    fieldSql: string
    matches: string
}
