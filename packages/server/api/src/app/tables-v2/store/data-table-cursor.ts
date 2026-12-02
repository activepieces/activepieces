import { isNil, TableV2SortOrder } from '@activepieces/shared'
import { SqlCondition } from './data-table-filter'
import { DataSortKey, EmptyValues, OrderByExpression, TieBreaker } from './data-table-order'
import { sqlNames } from './sql-names'

function buildCursorCondition({ sort, orderByExpressions }: BuildCursorConditionParams): SqlCondition {
    const parameters = Object.fromEntries(orderByExpressions.map(({ alias, startAfterValue }) => [alias, startAfterValue]))
    const isDefaultOrder = sort.length === 0
    if (isDefaultOrder) {
        const [created, seq] = orderByExpressions
        return { sql: `(${created.sql}, ${seq.sql}) ${getOrderOperator(created.order)} (:${created.alias}, :${seq.alias})`, parameters }
    }
    return { sql: createSqlForCursorConditionInWhereClause(orderByExpressions), parameters }
}

function readCursorStartAfterValues({ row, sort }: ReadCursorStartAfterValuesParams): CursorStartAfterValues {
    const seq = row[sqlNames.cursorAlias(TieBreaker.SEQ)]
    if (typeof seq !== 'string') {
        throw new Error('the page query did not return seq')
    }
    const fieldValueEntries = sort.map(({ fieldId }) => {
        const cursorColumn = sqlNames.cursorAlias(sqlNames.fieldName(fieldId))
        const fieldValue = nullifyNonStringValues(row[cursorColumn])
        return [fieldId, fieldValue]
    })
    return {
        fieldValues: Object.fromEntries(fieldValueEntries),
        created: nullifyNonStringValues(row[sqlNames.cursorAlias(TieBreaker.CREATED)]),
        seq,
    }
}

function createSqlForCursorConditionInWhereClause([orderByExpression, ...laterOrderByExpressions]: OrderByExpression[]): string {
    const sortKeyAfterCursorValue = createSqlForSortKeyAfterCursorValue(orderByExpression)
    if (laterOrderByExpressions.length === 0) {
        return sortKeyAfterCursorValue
    }
    const sortKeyEqualToCursorValue = createSqlForSortKeyEqualToCursorValue(orderByExpression)
    const laterSortKeysAfterCursor = createSqlForCursorConditionInWhereClause(laterOrderByExpressions)
    return `(${sortKeyAfterCursorValue}) OR ((${sortKeyEqualToCursorValue}) AND (${laterSortKeysAfterCursor}))`
}

function createSqlForSortKeyEqualToCursorValue({ sql, alias, startAfterValue }: OrderByExpression): string {
    return isNil(startAfterValue) ? `${sql} IS NULL` : `${sql} = :${alias}`
}

function createSqlForSortKeyAfterCursorValue({ sql, order, emptyValues, alias, startAfterValue }: OrderByExpression): string {
    const hasLaterValue = `${sql} ${getOrderOperator(order)} :${alias}`
    if (isNil(emptyValues)) {
        return hasLaterValue
    }
    switch (emptyValues) {
        case EmptyValues.FIRST:
            return isNil(startAfterValue) ? `${sql} IS NOT NULL` : hasLaterValue
        case EmptyValues.LAST:
            return isNil(startAfterValue) ? 'FALSE' : `${hasLaterValue} OR ${sql} IS NULL`
    }
}

function getOrderOperator(order: TableV2SortOrder): string {
    return order === TableV2SortOrder.ASC ? '>' : '<'
}

function nullifyNonStringValues(value: unknown): string | null {
    return typeof value === 'string' ? value : null
}

export const dataTableCursor = {
    buildCursorCondition,
    readCursorStartAfterValues,
}

export type CursorStartAfterValues = {
    fieldValues: Record<string, string | null>
    created: string | null
    seq: string
}

type BuildCursorConditionParams = {
    sort: DataSortKey[]
    orderByExpressions: OrderByExpression[]
}

type ReadCursorStartAfterValuesParams = {
    row: Record<string, unknown>
    sort: DataSortKey[]
}
