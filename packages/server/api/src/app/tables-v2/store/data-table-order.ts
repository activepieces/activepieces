import { FieldType, isNil, TableV2SortOrder } from '@activepieces/shared'
import { COLLATION } from '../../database/database-common'
import { CURSOR_SELECT_PREFIX } from '../../helper/pagination/paginator'
import { dataTableFilter, SqlCondition } from './data-table-filter'
import { sqlNames } from './sql-names'

function buildOrderByExpressions({ sort, direction }: BuildOrderByExpressionsParams): OrderByExpression[] {
    const fieldExpressions = sort.map((sortedField, index) => fieldOrderByExpression({ sortedField, index, direction }))
    const tieBreakers = sort.length === 0 ? [TieBreaker.CREATED, TieBreaker.SEQ] : [TieBreaker.SEQ]
    return [...fieldExpressions, ...tieBreakers.map((tieBreaker) => tieBreakerOrderByExpression({ tieBreaker, direction }))]
}

function fieldOrderByExpression({ sortedField, index, direction }: FieldOrderByExpressionParams): OrderByExpression {
    const order = getOrderByDirection({ order: sortedField.order, direction })
    return {
        sql: fieldOrderBySql(sortedField),
        order,
        emptyValues: order === TableV2SortOrder.ASC ? EmptyValues.FIRST : EmptyValues.LAST,
        alias: cursorAlias(String(index)),
    }
}

function getOrderByDirection({ order, direction }: GetOrderByDirectionParams): TableV2SortOrder {
    if (direction === PageDirection.NEXT) {
        return order
    }
    return order === TableV2SortOrder.ASC ? TableV2SortOrder.DESC : TableV2SortOrder.ASC
}

function fieldOrderBySql({ fieldId, type }: DataSortKey): string {
    const field = `${sqlNames.DATA_ROW_ALIAS}.${sqlNames.field(fieldId)}`
    switch (type) {
        case FieldType.TEXT: {
            const collate = isNil(COLLATION) ? '' : ` COLLATE ${sqlNames.quoteIdentifier(COLLATION)}`
            return `nullif(${field}, '')${collate}`
        }
        case FieldType.STATIC_DROPDOWN:
            return `${sqlNames.optionJoinAlias(fieldId)}."position"`
        case FieldType.NUMBER:
        case FieldType.DATE:
        case FieldType.DATETIME:
            return field
    }
}

function cursorAlias(suffix: string): string {
    return `${CURSOR_SELECT_PREFIX}${suffix}`
}

function tieBreakerOrderByExpression({ tieBreaker, direction }: TieBreakerOrderByExpressionParams): OrderByExpression {
    return {
        sql: `${sqlNames.DATA_ROW_ALIAS}.${sqlNames.quoteIdentifier(tieBreaker)}`,
        order: getOrderByDirection({ order: TableV2SortOrder.ASC, direction }),
        emptyValues: EmptyValues.NONE,
        alias: cursorAlias(tieBreaker),
    }
}

function orderByClause(orderByExpressions: OrderByExpression[]): string {
    return orderByExpressions.map(orderByItem).join(', ')
}

function orderByItem(orderByExpression: OrderByExpression): string {
    switch (orderByExpression.emptyValues) {
        case EmptyValues.FIRST:
            return `${orderByExpression.sql} ${orderByExpression.order} NULLS FIRST`
        case EmptyValues.LAST:
            return `${orderByExpression.sql} ${orderByExpression.order} NULLS LAST`
        case EmptyValues.NONE:
            return `${orderByExpression.sql} ${orderByExpression.order}`
    }
}

function pickCursorFields(orderByExpressions: OrderByExpression[]): string {
    return orderByExpressions.map((orderByExpression) => `(${orderByExpression.sql})::text AS ${sqlNames.quoteIdentifier(orderByExpression.alias)}`).join(', ')
}

function buildCursorCondition({ sort, orderByExpressions, cursorStartAfterValues }: BuildCursorConditionParams): SqlCondition {
    const isDefaultOrder = sort.length === 0
    if (isDefaultOrder) {
        return defaultOrderCursorCondition({ orderByExpressions, cursorStartAfterValues })
    }
    return sortedCursorCondition({ orderByExpressions, cursorStartAfterValues })
}

function defaultOrderCursorCondition({ orderByExpressions, cursorStartAfterValues }: CursorConditionParams): SqlCondition {
    const [created, seq] = orderByExpressions
    return {
        text: `(${created.sql}, ${seq.sql}) ${getOrderOperator(created.order)} ($1, $2)`,
        params: [cursorStartAfterValues.created, cursorStartAfterValues.seq],
    }
}

function getOrderOperator(order: TableV2SortOrder): string {
    return order === TableV2SortOrder.ASC ? '>' : '<'
}

function sortedCursorCondition({ orderByExpressions, cursorStartAfterValues }: CursorConditionParams): SqlCondition {
    const startAfterValuesInOrder = [...cursorStartAfterValues.fieldValues, cursorStartAfterValues.seq]
    const expressionsWithStartAfterValue = orderByExpressions.map((orderByExpression, index) => ({
        orderByExpression,
        cursorStartAfterValue: startAfterValuesInOrder[index],
    }))
    const branches = expressionsWithStartAfterValue.map((expressionWithStartAfterValue, index) => {
        const earlierExpressionsEqual = expressionsWithStartAfterValue.slice(0, index).map(equalsCursorValue)
        return dataTableFilter.and([...earlierExpressionsEqual, comesAfterCursorValue(expressionWithStartAfterValue)])
    })
    return dataTableFilter.or(branches)
}

function equalsCursorValue({ orderByExpression, cursorStartAfterValue }: ExpressionWithStartAfterValue): SqlCondition {
    if (isNil(cursorStartAfterValue)) {
        return { text: `${orderByExpression.sql} IS NULL`, params: [] }
    }
    return { text: `${orderByExpression.sql} = $1`, params: [cursorStartAfterValue] }
}

function comesAfterCursorValue({ orderByExpression, cursorStartAfterValue }: ExpressionWithStartAfterValue): SqlCondition {
    const { sql, order, emptyValues } = orderByExpression
    const hasLaterValue = { text: `${sql} ${getOrderOperator(order)} $1`, params: [cursorStartAfterValue] }
    const isEmpty = { text: `${sql} IS NULL`, params: [] }
    const isNotEmpty = { text: `${sql} IS NOT NULL`, params: [] }
    switch (emptyValues) {
        case EmptyValues.NONE:
            return hasLaterValue
        case EmptyValues.FIRST:
            return isNil(cursorStartAfterValue) ? isNotEmpty : hasLaterValue
        case EmptyValues.LAST:
            return isNil(cursorStartAfterValue) ? dataTableFilter.FALSE : dataTableFilter.or([hasLaterValue, isEmpty])
    }
}

function readCursorStartAfterValues({ row, sortedFieldCount }: ReadCursorStartAfterValuesParams): CursorStartAfterValues {
    const seq = row[cursorAlias(TieBreaker.SEQ)]
    if (typeof seq !== 'string') {
        throw new Error('the page query did not return seq')
    }
    return {
        fieldValues: Array.from({ length: sortedFieldCount }, (_, index) => readText(row[cursorAlias(String(index))])),
        created: readText(row[cursorAlias(TieBreaker.CREATED)]),
        seq,
    }
}

function readText(value: unknown): string | null {
    return typeof value === 'string' ? value : null
}

export const dataTableOrder = {
    buildOrderByExpressions,
    orderByClause,
    pickCursorFields,
    buildCursorCondition,
    readCursorStartAfterValues,
}

export enum PageDirection {
    NEXT = 'NEXT',
    PREVIOUS = 'PREVIOUS',
}

export enum EmptyValues {
    FIRST = 'FIRST',
    LAST = 'LAST',
    NONE = 'NONE',
}

export type DataSortKey = {
    fieldId: string
    type: FieldType
    order: TableV2SortOrder
}

export type CursorStartAfterValues = {
    fieldValues: (string | null)[]
    created: string | null
    seq: string
}

export type DataPagePosition = {
    direction: PageDirection
    cursorStartAfterValues: CursorStartAfterValues
}

export type OrderByExpression = {
    sql: string
    order: TableV2SortOrder
    emptyValues: EmptyValues
    alias: string
}

enum TieBreaker {
    CREATED = 'created',
    SEQ = 'seq',
}

type BuildOrderByExpressionsParams = {
    sort: DataSortKey[]
    direction: PageDirection
}

type BuildCursorConditionParams = {
    sort: DataSortKey[]
    orderByExpressions: OrderByExpression[]
    cursorStartAfterValues: CursorStartAfterValues
}

type ReadCursorStartAfterValuesParams = {
    row: Record<string, unknown>
    sortedFieldCount: number
}

type FieldOrderByExpressionParams = {
    sortedField: DataSortKey
    index: number
    direction: PageDirection
}

type TieBreakerOrderByExpressionParams = {
    tieBreaker: TieBreaker
    direction: PageDirection
}

type GetOrderByDirectionParams = {
    order: TableV2SortOrder
    direction: PageDirection
}

type CursorConditionParams = {
    orderByExpressions: OrderByExpression[]
    cursorStartAfterValues: CursorStartAfterValues
}

type ExpressionWithStartAfterValue = {
    orderByExpression: OrderByExpression
    cursorStartAfterValue: string | null
}
