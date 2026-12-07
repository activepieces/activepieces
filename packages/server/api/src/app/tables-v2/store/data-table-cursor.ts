import { isNil, TableV2SortOrder } from '@activepieces/shared'
import { SqlCondition } from './data-table-filter'
import { CursorStartAfterValues, DataSortKey, EmptyValues, OrderByExpression, TieBreaker } from './data-table-order'
import { sqlNames } from './sql-names'

function buildCursorCondition({ sort, orderByExpressions, startAfterValues }: BuildCursorConditionParams): SqlCondition {
    const startAfterValueByAlias = toStartAfterValueByAlias(startAfterValues)
    const seekKeys = orderByExpressions.map((expression) => ({ expression, startAfterValue: startAfterValueByAlias[expression.alias] ?? null }))
    const parameters = Object.fromEntries(seekKeys.map(({ expression, startAfterValue }) => [expression.alias, startAfterValue]))
    const isDefaultOrder = sort.length === 0
    if (isDefaultOrder) {
        const [created, seq] = orderByExpressions
        return { sql: `(${created.sql}, ${seq.sql}) ${getOrderOperator(created.order)} (:${created.alias}, :${seq.alias})`, parameters }
    }
    return { sql: createSqlForCursorConditionInWhereClause(seekKeys), parameters }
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

function toStartAfterValueByAlias({ fieldValues, created, seq }: CursorStartAfterValues): Record<string, string | null> {
    const fieldEntries = Object.entries(fieldValues).map(([fieldId, value]) => [sqlNames.cursorAlias(sqlNames.fieldName(fieldId)), value])
    return {
        ...Object.fromEntries(fieldEntries),
        [sqlNames.cursorAlias(TieBreaker.CREATED)]: created,
        [sqlNames.cursorAlias(TieBreaker.SEQ)]: seq,
    }
}

function createSqlForCursorConditionInWhereClause([seekKey, ...laterSeekKeys]: SeekKey[]): string {
    const sortKeyAfterCursorValue = createSqlForSortKeyAfterCursorValue(seekKey)
    if (laterSeekKeys.length === 0) {
        return sortKeyAfterCursorValue
    }
    const sortKeyEqualToCursorValue = createSqlForSortKeyEqualToCursorValue(seekKey)
    const laterSortKeysAfterCursor = createSqlForCursorConditionInWhereClause(laterSeekKeys)
    return `(${sortKeyAfterCursorValue}) OR ((${sortKeyEqualToCursorValue}) AND (${laterSortKeysAfterCursor}))`
}

function createSqlForSortKeyEqualToCursorValue({ expression: { sql, alias }, startAfterValue }: SeekKey): string {
    return isNil(startAfterValue) ? `${sql} IS NULL` : `${sql} = :${alias}`
}

function createSqlForSortKeyAfterCursorValue({ expression: { sql, order, emptyValues, alias }, startAfterValue }: SeekKey): string {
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

type BuildCursorConditionParams = {
    sort: DataSortKey[]
    orderByExpressions: OrderByExpression[]
    startAfterValues: CursorStartAfterValues
}

type SeekKey = {
    expression: OrderByExpression
    startAfterValue: string | null
}

type ReadCursorStartAfterValuesParams = {
    row: Record<string, unknown>
    sort: DataSortKey[]
}
