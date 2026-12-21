import { FieldType, isNil, TableV2SortOrder } from '@activepieces/shared'
import { COLLATION } from '../../database/database-common'
import { sqlNames } from './sql-names'

function buildOrderByExpressions({ sort, pageDirection }: BuildOrderByExpressionsParams): OrderByExpression[] {
    const fieldExpressions = sort.map((sortedField) => fieldOrderByExpression({ sortedField, pageDirection }))
    const tieBreakers = sort.length === 0 ? [TieBreaker.CREATED, TieBreaker.SEQ] : [TieBreaker.SEQ]
    return [...fieldExpressions, ...tieBreakers.map((tieBreaker) => tieBreakerOrderByExpression({ tieBreaker, pageDirection }))]
}

function fieldOrderByExpression({ sortedField, pageDirection }: FieldOrderByExpressionParams): OrderByExpression {
    const order = orderForPage({ order: sortedField.order, pageDirection })
    return {
        sql: fieldOrderBySql(sortedField),
        order,
        emptyValues: order === TableV2SortOrder.ASC ? EmptyValues.FIRST : EmptyValues.LAST,
        alias: sqlNames.cursorAlias(sqlNames.fieldName(sortedField.fieldId)),
    }
}

function tieBreakerOrderByExpression({ tieBreaker, pageDirection }: TieBreakerOrderByExpressionParams): OrderByExpression {
    return {
        sql: `${sqlNames.DATA_ROW_ALIAS}.${sqlNames.quoteIdentifier(tieBreaker)}`,
        order: orderForPage({ order: TableV2SortOrder.ASC, pageDirection }),
        alias: sqlNames.cursorAlias(tieBreaker),
    }
}

function orderForPage({ order, pageDirection }: OrderForPageParams): TableV2SortOrder {
    if (pageDirection === PageDirection.NEXT) {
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

export const dataTableOrder = {
    buildOrderByExpressions,
}

export enum PageDirection {
    NEXT = 'NEXT',
    PREVIOUS = 'PREVIOUS',
}

export enum EmptyValues {
    FIRST = 'NULLS FIRST',
    LAST = 'NULLS LAST',
}

export enum TieBreaker {
    CREATED = 'created',
    SEQ = 'seq',
}

export type DataSortKey = {
    fieldId: string
    type: FieldType
    order: TableV2SortOrder
}

export type DataPagePosition = {
    pageDirection: PageDirection
    startAfterValues: CursorStartAfterValues
}

export type CursorStartAfterValues = {
    fieldValues: Record<string, string | null>
    created: string | null
    seq: string
}

export type OrderByExpression = {
    sql: string
    order: TableV2SortOrder
    emptyValues?: EmptyValues
    alias: string
}

type BuildOrderByExpressionsParams = {
    sort: DataSortKey[]
    pageDirection: PageDirection
}

type FieldOrderByExpressionParams = {
    sortedField: DataSortKey
    pageDirection: PageDirection
}

type TieBreakerOrderByExpressionParams = {
    tieBreaker: TieBreaker
    pageDirection: PageDirection
}

type OrderForPageParams = {
    order: TableV2SortOrder
    pageDirection: PageDirection
}
