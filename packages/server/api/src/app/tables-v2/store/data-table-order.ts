import { FieldType, isNil, TableV2SortOrder } from '@activepieces/shared'
import { COLLATION } from '../../database/database-common'
import { sqlNames } from './sql-names'

function buildOrderByExpressions({ sort, position }: BuildOrderByExpressionsParams): OrderByExpression[] {
    const direction = position?.direction ?? PageDirection.NEXT
    const fieldExpressions = sort.map((sortedField) => fieldOrderByExpression({ sortedField, direction }))
    const seq = { tieBreaker: TieBreaker.SEQ, startAfterValue: position?.seq ?? null }
    const tieBreakers = sort.length === 0
        ? [{ tieBreaker: TieBreaker.CREATED, startAfterValue: position?.created ?? null }, seq]
        : [seq]
    return [...fieldExpressions, ...tieBreakers.map(({ tieBreaker, startAfterValue }) => tieBreakerOrderByExpression({ tieBreaker, startAfterValue, direction }))]
}

function fieldOrderByExpression({ sortedField, direction }: FieldOrderByExpressionParams): OrderByExpression {
    const order = getOrderByDirection({ order: sortedField.order, direction })
    return {
        sql: fieldOrderBySql(sortedField),
        order,
        emptyValues: order === TableV2SortOrder.ASC ? EmptyValues.FIRST : EmptyValues.LAST,
        alias: sqlNames.cursorAlias(sqlNames.fieldName(sortedField.fieldId)),
        startAfterValue: sortedField.startAfterValue ?? null,
    }
}

function tieBreakerOrderByExpression({ tieBreaker, startAfterValue, direction }: TieBreakerOrderByExpressionParams): OrderByExpression {
    return {
        sql: `${sqlNames.DATA_ROW_ALIAS}.${sqlNames.quoteIdentifier(tieBreaker)}`,
        order: getOrderByDirection({ order: TableV2SortOrder.ASC, direction }),
        alias: sqlNames.cursorAlias(tieBreaker),
        startAfterValue,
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
    startAfterValue?: string | null
}

export type DataPagePosition = {
    direction: PageDirection
    created: string | null
    seq: string
}

export type OrderByExpression = {
    sql: string
    order: TableV2SortOrder
    emptyValues?: EmptyValues
    alias: string
    startAfterValue: string | null
}

type BuildOrderByExpressionsParams = {
    sort: DataSortKey[]
    position: DataPagePosition | null
}

type FieldOrderByExpressionParams = {
    sortedField: DataSortKey
    direction: PageDirection
}

type TieBreakerOrderByExpressionParams = {
    tieBreaker: TieBreaker
    startAfterValue: string | null
    direction: PageDirection
}

type GetOrderByDirectionParams = {
    order: TableV2SortOrder
    direction: PageDirection
}
