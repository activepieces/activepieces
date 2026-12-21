import { apId, FieldType, TableV2SortOrder } from '@activepieces/shared'
import { describe, expect, it } from 'vitest'
import { dataTableCursor } from '../../../../src/app/tables-v2/store/data-table-cursor'
import { DataSortKey, dataTableOrder, PageDirection } from '../../../../src/app/tables-v2/store/data-table-order'
import { sqlNames } from '../../../../src/app/tables-v2/store/sql-names'

describe('dataTableCursor.buildCursorCondition', () => {
    const amountId = apId()
    const dueId = apId()
    const sort: DataSortKey[] = [
        { fieldId: amountId, type: FieldType.NUMBER, order: TableV2SortOrder.ASC },
        { fieldId: dueId, type: FieldType.DATE, order: TableV2SortOrder.DESC },
    ]
    const orderByExpressions = dataTableOrder.buildOrderByExpressions({ sort, pageDirection: PageDirection.NEXT })
    const amount = `r.${sqlNames.field(amountId)}`
    const due = `r.${sqlNames.field(dueId)}`
    const amountAlias = sqlNames.cursorAlias(sqlNames.fieldName(amountId))
    const dueAlias = sqlNames.cursorAlias(sqlNames.fieldName(dueId))
    const seqAlias = sqlNames.cursorAlias('seq')

    it('seeks past a two-key sort with a value on every key', () => {
        const condition = dataTableCursor.buildCursorCondition({
            sort,
            orderByExpressions,
            startAfterValues: { fieldValues: { [amountId]: '10', [dueId]: '2026-01-01' }, created: null, seq: '5' },
        })

        expect(condition.sql).toBe(
            `(${amount} > :${amountAlias}) OR ((${amount} = :${amountAlias}) AND `
            + `((${due} < :${dueAlias} OR ${due} IS NULL) OR ((${due} = :${dueAlias}) AND (r."seq" > :${seqAlias}))))`,
        )
        expect(condition.parameters).toEqual({ [amountAlias]: '10', [dueAlias]: '2026-01-01', [seqAlias]: '5' })
    })

    it('seeks past empty start values: empty values come first when ascending and last when descending', () => {
        const condition = dataTableCursor.buildCursorCondition({
            sort,
            orderByExpressions,
            startAfterValues: { fieldValues: { [amountId]: null, [dueId]: null }, created: null, seq: '5' },
        })

        expect(condition.sql).toBe(
            `(${amount} IS NOT NULL) OR ((${amount} IS NULL) AND `
            + `((FALSE) OR ((${due} IS NULL) AND (r."seq" > :${seqAlias}))))`,
        )
    })

    it('seeks back on a previous page with each order and its empty values reversed', () => {
        const condition = dataTableCursor.buildCursorCondition({
            sort,
            orderByExpressions: dataTableOrder.buildOrderByExpressions({ sort, pageDirection: PageDirection.PREVIOUS }),
            startAfterValues: { fieldValues: { [amountId]: '10', [dueId]: '2026-01-01' }, created: null, seq: '5' },
        })

        expect(condition.sql).toBe(
            `(${amount} < :${amountAlias} OR ${amount} IS NULL) OR ((${amount} = :${amountAlias}) AND `
            + `((${due} > :${dueAlias}) OR ((${due} = :${dueAlias}) AND (r."seq" < :${seqAlias}))))`,
        )
    })
})
