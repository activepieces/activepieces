import { apId } from '@activepieces/shared'
import { describe, expect, it } from 'vitest'
import { sqlNames } from '../../../../src/app/tables-v2/store/sql-names'

describe('sqlNames', () => {
    it('quotes a data table and a Field column made from server ids', () => {
        const tableId = apId()
        const fieldId = apId()
        expect(sqlNames.dataTable(tableId)).toBe(`"public"."ut_${tableId}"`)
        expect(sqlNames.dataTablePath(tableId)).toBe(`public.ut_${tableId}`)
        expect(sqlNames.fieldColumn(fieldId)).toBe(`"c_${fieldId}"`)
    })

    it('doubles every double quote inside a name', () => {
        expect(sqlNames.quoteIdentifier('created')).toBe('"created"')
        expect(sqlNames.quoteIdentifier('a"b')).toBe('"a""b"')
        expect(sqlNames.quoteIdentifier('x"; DROP TABLE project; --')).toBe('"x""; DROP TABLE project; --"')
    })

    it.each([
        'short',
        'a'.repeat(22),
        'abcdefghij"klmnopqrst',
        'abcdefghij klmnopqrst',
        'abcdefghij-klmnopqrst',
        'abcdefghij.klmnopqrst',
        '',
    ])('refuses an id that is not a server id: %j', (id) => {
        expect(() => sqlNames.dataTable(id)).toThrow()
        expect(() => sqlNames.dataTablePath(id)).toThrow()
        expect(() => sqlNames.fieldColumn(id)).toThrow()
    })

    it('matches only data table names', () => {
        expect(sqlNames.isDataTableName(`ut_${apId()}`)).toBe(true)
        expect(sqlNames.isDataTableName('ut_short')).toBe(false)
        expect(sqlNames.isDataTableName('project')).toBe(false)
        expect(sqlNames.isDataTableName(`ut_${apId()}; DROP TABLE project`)).toBe(false)
    })
})
