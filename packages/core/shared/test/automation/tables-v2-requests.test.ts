import { ListTablesV2Request, TABLE_V2_LIST_LIMITS } from '../../src'

describe('ListTablesV2Request', () => {
    it.each(['-1', '0', '1.5', String(TABLE_V2_LIST_LIMITS.maxTablesPerPage + 1)])('refuses limit %s', (limit) => {
        expect(ListTablesV2Request.safeParse({ limit }).success).toBe(false)
    })

    it.each(['1', '1500', String(TABLE_V2_LIST_LIMITS.maxTablesPerPage)])('accepts limit %s', (limit) => {
        expect(ListTablesV2Request.parse({ limit }).limit).toBe(Number(limit))
    })

    it('leaves limit empty when none is sent', () => {
        expect(ListTablesV2Request.parse({}).limit).toBeUndefined()
    })
})
