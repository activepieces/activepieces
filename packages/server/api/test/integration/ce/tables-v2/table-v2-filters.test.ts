import { FieldType, TableV2FilterCondition, TableV2FilterGroup, TableV2FilterGroupOperator, TableV2FilterItem, TableV2FilterOperator } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance | null = null

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

describe('Tables v2 record filters', () => {
    it('compares Number values as numbers, not as text', async () => {
        const ctx = await setupTable()

        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'amount', operator: TableV2FilterOperator.GT, value: 9 }) })).toEqual(['Bob 50% off', 'carl'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'amount', operator: TableV2FilterOperator.EQ, value: '10' }) })).toEqual(['Bob 50% off'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'amount', operator: TableV2FilterOperator.NEQ, value: 10 }) })).toEqual(['Ann', '', 'carl'])
    })

    it('compares Date and Date and time values', async () => {
        const ctx = await setupTable()

        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'due', operator: TableV2FilterOperator.LT, value: '2026-02-10' }) })).toEqual(['Ann'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'due', operator: TableV2FilterOperator.GTE, value: '2026-02-10' }) })).toEqual(['Bob 50% off', 'carl'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'at', operator: TableV2FilterOperator.GT, value: '2026-01-01T09:30:00+01:00' }) })).toEqual(['Bob 50% off'])
    })

    it('reads loose date text in Date filters, as typecast writes do', async () => {
        const ctx = await setupTable()

        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'due', operator: TableV2FilterOperator.EQ, value: '02/10/2026' }) })).toEqual(['Bob 50% off'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'due', operator: TableV2FilterOperator.LT, value: 'Feb 10 2026' }) })).toEqual(['Ann'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'due', operator: TableV2FilterOperator.GTE, value: 'March 1, 2026' }) })).toEqual(['carl'])
    })

    it('matches an OR group when any item matches, and an AND group when all items match', async () => {
        const ctx = await setupTable()
        const amountAndStatus = allOf(
            { fieldExternalId: 'amount', operator: TableV2FilterOperator.GTE, value: 10 },
            { fieldExternalId: 'status', operator: TableV2FilterOperator.EQ, value: 'Done' },
        )

        expect(await names({ ctx, filters: anyOf(amountAndStatus, { fieldExternalId: 'name', operator: TableV2FilterOperator.CO, value: 'ANN' }) })).toEqual(['Ann', 'Bob 50% off'])
        expect(await names({ ctx, filters: amountAndStatus })).toEqual(['Bob 50% off'])
    })

    it('runs groups nested 3 levels deep', async () => {
        const ctx = await setupTable()
        const hasAmount: TableV2FilterItem = { fieldExternalId: 'amount', operator: TableV2FilterOperator.EXISTS }
        const filters = allOf(
            hasAmount,
            anyOf(
                { fieldExternalId: 'status', operator: TableV2FilterOperator.EQ, value: 'Open' },
                allOf(
                    { fieldExternalId: 'amount', operator: TableV2FilterOperator.GT, value: 50 },
                    { fieldExternalId: 'name', operator: TableV2FilterOperator.STARTS_WITH, value: 'c' },
                ),
            ),
        )

        expect(await names({ ctx, filters })).toEqual(['Ann', 'carl'])
    })

    it('counts with the same AND and OR groups as the list', async () => {
        const ctx = await setupTable()
        const filters = anyOf(
            { fieldExternalId: 'status', operator: TableV2FilterOperator.EQ, value: 'Open' },
            { fieldExternalId: 'status', operator: TableV2FilterOperator.EQ, value: 'Done' },
            allOf(
                { fieldExternalId: 'amount', operator: TableV2FilterOperator.GTE, value: 100 },
                { fieldExternalId: 'due', operator: TableV2FilterOperator.LT, value: '2026-04-01' },
            ),
        )

        expect(await names({ ctx, filters })).toEqual(['Ann', 'Bob 50% off', 'carl'])
        const counted = await ctx.post('/v1/tables-v2/orders/records/count', { filters }, { query: { projectId: ctx.project.id } })
        expect(counted.statusCode).toBe(StatusCodes.OK)
        expect(counted.json()).toEqual({ count: 3 })
    })

    it('skips empty groups', async () => {
        const ctx = await setupTable()

        expect(await names({ ctx, filters: anyOf(allOf(), { fieldExternalId: 'status', operator: TableV2FilterOperator.EQ, value: 'Done' }, anyOf()) })).toEqual(['Bob 50% off'])
        expect(await names({ ctx, filters: allOf(anyOf(), allOf()) })).toEqual(['Ann', 'Bob 50% off', '', 'carl'])
    })

    it('accepts 300 conditions', async () => {
        const ctx = await setupTable()
        const filters = anyOf(...Array.from({ length: 300 }, (): TableV2FilterItem => ({ fieldExternalId: 'status', operator: TableV2FilterOperator.EQ, value: 'Done' })))

        expect(await names({ ctx, filters })).toEqual(['Bob 50% off'])
    })

    it('finds text with co, ignoring case, and treats % and _ as plain characters', async () => {
        const ctx = await setupTable()

        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'name', operator: TableV2FilterOperator.CO, value: '50%' }) })).toEqual(['Bob 50% off'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'name', operator: TableV2FilterOperator.CO, value: '%' }) })).toEqual(['Bob 50% off'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'name', operator: TableV2FilterOperator.CO, value: '_' }) })).toEqual([])
    })

    it('finds text with nco, sw and ew, ignoring case unless the operator ends in _cs', async () => {
        const ctx = await setupTable()
        const nameFilter = ({ operator, value }: { operator: SingleValueOperator, value: string }): TableV2FilterGroup => ({ operator: TableV2FilterGroupOperator.AND, items: [{ fieldExternalId: 'name', operator, value }] })

        expect(await names({ ctx, filters: nameFilter({ operator: TableV2FilterOperator.NOT_CO, value: 'BOB' }) })).toEqual(['Ann', '', 'carl'])
        expect(await names({ ctx, filters: nameFilter({ operator: TableV2FilterOperator.NOT_CO_MATCH_CASE, value: 'BOB' }) })).toEqual(['Ann', 'Bob 50% off', '', 'carl'])
        expect(await names({ ctx, filters: nameFilter({ operator: TableV2FilterOperator.STARTS_WITH, value: 'C' }) })).toEqual(['carl'])
        expect(await names({ ctx, filters: nameFilter({ operator: TableV2FilterOperator.STARTS_WITH_MATCH_CASE, value: 'C' }) })).toEqual([])
        expect(await names({ ctx, filters: nameFilter({ operator: TableV2FilterOperator.STARTS_WITH, value: '%' }) })).toEqual([])
        expect(await names({ ctx, filters: nameFilter({ operator: TableV2FilterOperator.ENDS_WITH, value: '% OFF' }) })).toEqual(['Bob 50% off'])
        expect(await names({ ctx, filters: nameFilter({ operator: TableV2FilterOperator.ENDS_WITH_MATCH_CASE, value: 'OFF' }) })).toEqual([])
        expect(await names({ ctx, filters: nameFilter({ operator: TableV2FilterOperator.ENDS_WITH, value: '_' }) })).toEqual([])
    })

    it('treats empty text and a missing value as empty', async () => {
        const ctx = await setupTable()
        await ctx.post('/v1/tables-v2/orders/records', { records: [{ fields: {} }] }, { query: { projectId: ctx.project.id } })

        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'name', operator: TableV2FilterOperator.NOT_EXISTS }) })).toEqual(['', null])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'name', operator: TableV2FilterOperator.EQ, value: '' }) })).toEqual(['', null])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'name', operator: TableV2FilterOperator.NEQ, value: 'Ann' }) })).toEqual(['Bob 50% off', '', 'carl', null])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'name', operator: TableV2FilterOperator.NEQ, value: '' }) })).toEqual(['Ann', 'Bob 50% off', 'carl'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'name', operator: TableV2FilterOperator.NEQ_MATCH_CASE, value: '' }) })).toEqual(['Ann', 'Bob 50% off', 'carl'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'amount', operator: TableV2FilterOperator.NOT_EXISTS }) })).toEqual(['', null])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'amount', operator: TableV2FilterOperator.EXISTS }) })).toEqual(['Ann', 'Bob 50% off', 'carl'])
    })

    it('ignores letter case unless the operator ends in _cs', async () => {
        const ctx = await setupTable()

        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'name', operator: TableV2FilterOperator.EQ, value: 'ANN' }) })).toEqual(['Ann'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'name', operator: TableV2FilterOperator.EQ_MATCH_CASE, value: 'ann' }) })).toEqual([])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'name', operator: TableV2FilterOperator.EQ_MATCH_CASE, value: 'Ann' }) })).toEqual(['Ann'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'name', operator: TableV2FilterOperator.NEQ, value: 'ann' }) })).toEqual(['Bob 50% off', '', 'carl'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'name', operator: TableV2FilterOperator.NEQ_MATCH_CASE, value: 'ann' }) })).toEqual(['Ann', 'Bob 50% off', '', 'carl'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'name', operator: TableV2FilterOperator.CO, value: 'BOB' }) })).toEqual(['Bob 50% off'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'name', operator: TableV2FilterOperator.CO_MATCH_CASE, value: 'BOB' }) })).toEqual([])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'name', operator: TableV2FilterOperator.CO_MATCH_CASE, value: '50%' }) })).toEqual(['Bob 50% off'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'status', operator: TableV2FilterOperator.EQ, value: ' done ' }) })).toEqual(['Bob 50% off'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'status', operator: TableV2FilterOperator.EQ_MATCH_CASE, value: 'done' }) })).toEqual([])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'status', operator: TableV2FilterOperator.NEQ, value: 'DONE' }) })).toEqual(['Ann', '', 'carl'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'status', operator: TableV2FilterOperator.NEQ_MATCH_CASE, value: 'DONE' }) })).toEqual(['Ann', 'Bob 50% off', '', 'carl'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'status', operator: TableV2FilterOperator.ANY_OF, value: ['OPEN', 'done'] }) })).toEqual(['Ann', 'Bob 50% off'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'status', operator: TableV2FilterOperator.ANY_OF_MATCH_CASE, value: ['OPEN', 'Done'] }) })).toEqual(['Bob 50% off'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'status', operator: TableV2FilterOperator.NONE_OF, value: ['OPEN'] }) })).toEqual(['Bob 50% off', '', 'carl'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'status', operator: TableV2FilterOperator.NONE_OF_MATCH_CASE, value: ['OPEN'] }) })).toEqual(['Ann', 'Bob 50% off', '', 'carl'])
    })

    it('trims filter values and option names, and compares stored text as written', async () => {
        const ctx = await setupTable()
        const query = { projectId: ctx.project.id }
        await ctx.post('/v1/tables-v2/orders/records', { records: [{ fields: { name: '  Dave  ' } }] }, { query })

        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'name', operator: TableV2FilterOperator.EQ, value: ' ann ' }) })).toEqual(['Ann'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'name', operator: TableV2FilterOperator.EQ, value: ' Dave ' }) })).toEqual([])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'name', operator: TableV2FilterOperator.CO, value: ' dave ' }) })).toEqual(['  Dave  '])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'name', operator: TableV2FilterOperator.CO, value: ' bob ' }) })).toEqual(['Bob 50% off'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'status', operator: TableV2FilterOperator.ANY_OF, value: [' in progress '] }) })).toEqual(['carl'])

        const created = await ctx.post('/v1/tables-v2/orders/fields', { name: 'Priority', type: FieldType.STATIC_DROPDOWN, externalId: 'priority', settings: { options: [' High ', 'Low'] } }, { query })
        expect(created.statusCode).toBe(StatusCodes.CREATED)
        const written = await ctx.post('/v1/tables-v2/orders/records', { records: [{ fields: { priority: 'High' } }] }, { query })
        expect(written.statusCode).toBe(StatusCodes.CREATED)

        const duplicate = await ctx.post('/v1/tables-v2/orders/fields', { name: 'Size', type: FieldType.STATIC_DROPDOWN, externalId: 'size', settings: { options: ['Big', ' Big '] } }, { query })
        expect(duplicate.statusCode).toBe(StatusCodes.BAD_REQUEST)
    })

    it('matches Dropdown values by option text', async () => {
        const ctx = await setupTable()

        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'status', operator: TableV2FilterOperator.EQ, value: 'Done' }) })).toEqual(['Bob 50% off'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'status', operator: TableV2FilterOperator.NEQ, value: 'Done' }) })).toEqual(['Ann', '', 'carl'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'status', operator: TableV2FilterOperator.ANY_OF, value: ['Open', 'Done'] }) })).toEqual(['Ann', 'Bob 50% off'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'status', operator: TableV2FilterOperator.NONE_OF, value: ['Open', 'Done'] }) })).toEqual(['', 'carl'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'status', operator: TableV2FilterOperator.ANY_OF, value: ['Nope'] }) })).toEqual([])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'status', operator: TableV2FilterOperator.NONE_OF, value: ['Nope'] }) })).toEqual(['Ann', 'Bob 50% off', '', 'carl'])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'status', operator: TableV2FilterOperator.EQ, value: 'Nope' }) })).toEqual([])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'status', operator: TableV2FilterOperator.NEQ, value: 'Nope' }) })).toEqual(['Ann', 'Bob 50% off', '', 'carl'])
    })

    it('refuses filters it cannot run with 400', async () => {
        const ctx = await setupTable()
        const refused = [
            { operator: 'and', items: [{ fieldExternalId: 'name', operator: 'starts_with', value: 'A' }] },
            { operator: 'and', items: [{ fieldExternalId: 'missing', operator: TableV2FilterOperator.EQ, value: 'A' }] },
            { operator: 'and', items: [{ fieldExternalId: 'name', operator: TableV2FilterOperator.GT, value: 'A' }] },
            { operator: 'and', items: [{ fieldExternalId: 'amount', operator: TableV2FilterOperator.EQ, value: 'abc' }] },
            { operator: 'and', items: [{ fieldExternalId: 'amount', operator: TableV2FilterOperator.EQ, value: '' }] },
            { operator: 'and', items: [{ fieldExternalId: 'amount', operator: TableV2FilterOperator.CO, value: '1' }] },
            { operator: 'and', items: [{ fieldExternalId: 'amount', operator: TableV2FilterOperator.EQ_MATCH_CASE, value: '1' }] },
            { operator: 'and', items: [{ fieldExternalId: 'due', operator: TableV2FilterOperator.CO_MATCH_CASE, value: '2026' }] },
            { operator: 'and', items: [{ fieldExternalId: 'due', operator: TableV2FilterOperator.EQ, value: 'March' }] },
            { operator: 'and', items: [{ fieldExternalId: 'status', operator: TableV2FilterOperator.CO, value: 'O' }] },
            { operator: 'and', items: [{ fieldExternalId: 'status', operator: TableV2FilterOperator.CO_MATCH_CASE, value: 'O' }] },
            { operator: 'and', items: [{ fieldExternalId: 'name', operator: TableV2FilterOperator.ANY_OF, value: ['Ann'] }] },
            { operator: 'and', items: [{ fieldExternalId: 'amount', operator: TableV2FilterOperator.NONE_OF, value: ['9'] }] },
            { operator: 'and', items: [{ fieldExternalId: 'status', operator: TableV2FilterOperator.ANY_OF, value: [] }] },
            { operator: 'and', items: [{ fieldExternalId: 'status', operator: TableV2FilterOperator.ANY_OF, value: 'Open' }] },
            { operator: 'and', items: [{ fieldExternalId: 'status', operator: TableV2FilterOperator.EQ, value: ['Open'] }] },
            { operator: 'or', items: Array.from({ length: 301 }, () => ({ fieldExternalId: 'name', operator: TableV2FilterOperator.EXISTS })) },
            { operator: 'and', items: [{ operator: 'and', items: [{ operator: 'and', items: [{ operator: 'and', items: [{ fieldExternalId: 'name', operator: TableV2FilterOperator.EXISTS }] }] }] }] },
            { operator: 'xor', items: [{ fieldExternalId: 'name', operator: TableV2FilterOperator.EXISTS }] },
            [[{ fieldExternalId: 'name', operator: TableV2FilterOperator.EXISTS }]],
        ]

        for (const filters of refused) {
            const response = await list({ ctx, filters })
            expect({ filters, status: response.statusCode }).toEqual({ filters, status: StatusCodes.BAD_REQUEST })
        }
    })

    it('matches hostile text as plain text', async () => {
        const ctx = await setupTable()

        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'name', operator: TableV2FilterOperator.EQ, value: '\'; DROP TABLE "user"; --' }) })).toEqual([])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'name', operator: TableV2FilterOperator.CO, value: '\\' }) })).toEqual([])
        expect(await names({ ctx, filters: allOf({ fieldExternalId: 'name', operator: TableV2FilterOperator.EXISTS }) })).toEqual(['Ann', 'Bob 50% off', 'carl'])
    })
})

async function setupTable(): Promise<TestContext> {
    const ctx = await createTestContext(app!)
    const query = { projectId: ctx.project.id }
    await ctx.post('/v1/tables-v2', { name: 'Orders', externalId: 'orders' }, { query })
    const fields = [
        { name: 'Name', type: FieldType.TEXT, externalId: 'name' },
        { name: 'Amount', type: FieldType.NUMBER, externalId: 'amount' },
        { name: 'Due', type: FieldType.DATE, externalId: 'due' },
        { name: 'At', type: FieldType.DATETIME, externalId: 'at' },
        { name: 'Status', type: FieldType.STATIC_DROPDOWN, externalId: 'status', settings: { options: ['Open', 'Done', 'In progress'] } },
    ]
    for (const field of fields) {
        await ctx.post('/v1/tables-v2/orders/fields', field, { query })
    }
    const records = [
        { name: 'Ann', amount: 9, due: '2026-01-05', at: '2026-01-01T08:00:00Z', status: 'Open' },
        { name: 'Bob 50% off', amount: 10, due: '2026-02-10', at: '2026-01-01T09:00:00Z', status: 'Done' },
        { name: '', amount: null, due: null, at: null, status: null },
        { name: 'carl', amount: 100, due: '2026-03-01', at: '2026-01-01T08:30:00Z', status: 'In progress' },
    ]
    for (const fields of records) {
        await ctx.post('/v1/tables-v2/orders/records', { records: [{ fields }] }, { query })
    }
    return ctx
}

function list({ ctx, filters }: { ctx: TestContext, filters: unknown }): ReturnType<TestContext['post']> {
    return ctx.post('/v1/tables-v2/orders/records/list', { filters }, { query: { projectId: ctx.project.id } })
}

async function names({ ctx, filters }: { ctx: TestContext, filters: TableV2FilterGroup }): Promise<unknown[]> {
    const response = await list({ ctx, filters })
    expect(response.statusCode).toBe(StatusCodes.OK)
    return response.json().data.map((record: { fields: Record<string, unknown> }) => record.fields.name)
}

function allOf(...items: TableV2FilterItem[]): TableV2FilterGroup {
    return { operator: TableV2FilterGroupOperator.AND, items }
}

function anyOf(...items: TableV2FilterItem[]): TableV2FilterGroup {
    return { operator: TableV2FilterGroupOperator.OR, items }
}

type SingleValueOperator = Extract<TableV2FilterCondition, { value: string | number }>['operator']
