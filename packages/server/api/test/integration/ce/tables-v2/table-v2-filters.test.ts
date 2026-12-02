import { FieldType, TableV2FilterCondition, TableV2FilterOperator } from '@activepieces/shared'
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

        expect(await names({ ctx, filters: [[{ fieldExternalId: 'amount', operator: TableV2FilterOperator.GT, value: 9 }]] })).toEqual(['Bob 50% off', 'carl'])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'amount', operator: TableV2FilterOperator.EQ, value: '10' }]] })).toEqual(['Bob 50% off'])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'amount', operator: TableV2FilterOperator.NEQ, value: 10 }]] })).toEqual(['Ann', '', 'carl'])
    })

    it('compares Date and Date and time values', async () => {
        const ctx = await setupTable()

        expect(await names({ ctx, filters: [[{ fieldExternalId: 'due', operator: TableV2FilterOperator.LT, value: '2026-02-10' }]] })).toEqual(['Ann'])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'due', operator: TableV2FilterOperator.GTE, value: '2026-02-10' }]] })).toEqual(['Bob 50% off', 'carl'])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'at', operator: TableV2FilterOperator.GT, value: '2026-01-01T09:30:00+01:00' }]] })).toEqual(['Bob 50% off'])
    })

    it('matches any OR group whose AND conditions all match', async () => {
        const ctx = await setupTable()
        const filters: TableV2FilterCondition[][] = [
            [
                { fieldExternalId: 'amount', operator: TableV2FilterOperator.GTE, value: 10 },
                { fieldExternalId: 'status', operator: TableV2FilterOperator.EQ, value: 'Done' },
            ],
            [{ fieldExternalId: 'name', operator: TableV2FilterOperator.CO, value: 'ANN' }],
        ]

        expect(await names({ ctx, filters })).toEqual(['Ann', 'Bob 50% off'])
        expect(await names({ ctx, filters: [filters[0]] })).toEqual(['Bob 50% off'])
    })

    it('skips empty OR groups', async () => {
        const ctx = await setupTable()

        expect(await names({ ctx, filters: [[], [{ fieldExternalId: 'status', operator: TableV2FilterOperator.EQ, value: 'Done' }], []] })).toEqual(['Bob 50% off'])
        expect(await names({ ctx, filters: [[], []] })).toEqual(['Ann', 'Bob 50% off', '', 'carl'])
    })

    it('accepts 300 conditions', async () => {
        const ctx = await setupTable()
        const filters = Array.from({ length: 300 }, () => [{ fieldExternalId: 'status', operator: TableV2FilterOperator.EQ, value: 'Done' }])

        expect(await names({ ctx, filters })).toEqual(['Bob 50% off'])
    })

    it('finds text with co, ignoring case, and treats % and _ as plain characters', async () => {
        const ctx = await setupTable()

        expect(await names({ ctx, filters: [[{ fieldExternalId: 'name', operator: TableV2FilterOperator.CO, value: '50%' }]] })).toEqual(['Bob 50% off'])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'name', operator: TableV2FilterOperator.CO, value: '%' }]] })).toEqual(['Bob 50% off'])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'name', operator: TableV2FilterOperator.CO, value: '_' }]] })).toEqual([])
    })

    it('treats empty text and a missing value as empty', async () => {
        const ctx = await setupTable()
        await ctx.post('/v1/tables-v2/orders/records', { records: [{ fields: {} }] }, { query: { projectId: ctx.project.id } })

        expect(await names({ ctx, filters: [[{ fieldExternalId: 'name', operator: TableV2FilterOperator.NOT_EXISTS }]] })).toEqual(['', null])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'name', operator: TableV2FilterOperator.EQ, value: '' }]] })).toEqual(['', null])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'name', operator: TableV2FilterOperator.NEQ, value: 'Ann' }]] })).toEqual(['Bob 50% off', '', 'carl', null])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'name', operator: TableV2FilterOperator.NEQ, value: '' }]] })).toEqual(['Ann', 'Bob 50% off', 'carl'])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'name', operator: TableV2FilterOperator.NEQ_MATCH_CASE, value: '' }]] })).toEqual(['Ann', 'Bob 50% off', 'carl'])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'amount', operator: TableV2FilterOperator.NOT_EXISTS }]] })).toEqual(['', null])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'amount', operator: TableV2FilterOperator.EXISTS }]] })).toEqual(['Ann', 'Bob 50% off', 'carl'])
    })

    it('ignores letter case unless the operator ends in _cs', async () => {
        const ctx = await setupTable()

        expect(await names({ ctx, filters: [[{ fieldExternalId: 'name', operator: TableV2FilterOperator.EQ, value: 'ANN' }]] })).toEqual(['Ann'])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'name', operator: TableV2FilterOperator.EQ_MATCH_CASE, value: 'ann' }]] })).toEqual([])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'name', operator: TableV2FilterOperator.EQ_MATCH_CASE, value: 'Ann' }]] })).toEqual(['Ann'])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'name', operator: TableV2FilterOperator.NEQ, value: 'ann' }]] })).toEqual(['Bob 50% off', '', 'carl'])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'name', operator: TableV2FilterOperator.NEQ_MATCH_CASE, value: 'ann' }]] })).toEqual(['Ann', 'Bob 50% off', '', 'carl'])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'name', operator: TableV2FilterOperator.CO, value: 'BOB' }]] })).toEqual(['Bob 50% off'])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'name', operator: TableV2FilterOperator.CO_MATCH_CASE, value: 'BOB' }]] })).toEqual([])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'name', operator: TableV2FilterOperator.CO_MATCH_CASE, value: '50%' }]] })).toEqual(['Bob 50% off'])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'status', operator: TableV2FilterOperator.EQ, value: ' done ' }]] })).toEqual(['Bob 50% off'])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'status', operator: TableV2FilterOperator.EQ_MATCH_CASE, value: 'done' }]] })).toEqual([])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'status', operator: TableV2FilterOperator.NEQ, value: 'DONE' }]] })).toEqual(['Ann', '', 'carl'])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'status', operator: TableV2FilterOperator.NEQ_MATCH_CASE, value: 'DONE' }]] })).toEqual(['Ann', 'Bob 50% off', '', 'carl'])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'status', operator: TableV2FilterOperator.ANY_OF, value: ['OPEN', 'done'] }]] })).toEqual(['Ann', 'Bob 50% off'])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'status', operator: TableV2FilterOperator.ANY_OF_MATCH_CASE, value: ['OPEN', 'Done'] }]] })).toEqual(['Bob 50% off'])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'status', operator: TableV2FilterOperator.NONE_OF, value: ['OPEN'] }]] })).toEqual(['Bob 50% off', '', 'carl'])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'status', operator: TableV2FilterOperator.NONE_OF_MATCH_CASE, value: ['OPEN'] }]] })).toEqual(['Ann', 'Bob 50% off', '', 'carl'])
    })

    it('trims filter values and option names, and compares stored text as written', async () => {
        const ctx = await setupTable()
        const query = { projectId: ctx.project.id }
        await ctx.post('/v1/tables-v2/orders/records', { records: [{ fields: { name: '  Dave  ' } }] }, { query })

        expect(await names({ ctx, filters: [[{ fieldExternalId: 'name', operator: TableV2FilterOperator.EQ, value: ' ann ' }]] })).toEqual(['Ann'])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'name', operator: TableV2FilterOperator.EQ, value: ' Dave ' }]] })).toEqual([])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'name', operator: TableV2FilterOperator.CO, value: ' dave ' }]] })).toEqual(['  Dave  '])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'name', operator: TableV2FilterOperator.CO, value: ' bob ' }]] })).toEqual(['Bob 50% off'])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'status', operator: TableV2FilterOperator.ANY_OF, value: [' in progress '] }]] })).toEqual(['carl'])

        const created = await ctx.post('/v1/tables-v2/orders/fields', { name: 'Priority', type: FieldType.STATIC_DROPDOWN, externalId: 'priority', settings: { options: [' High ', 'Low'] } }, { query })
        expect(created.statusCode).toBe(StatusCodes.CREATED)
        const written = await ctx.post('/v1/tables-v2/orders/records', { records: [{ fields: { priority: 'High' } }] }, { query })
        expect(written.statusCode).toBe(StatusCodes.CREATED)

        const duplicate = await ctx.post('/v1/tables-v2/orders/fields', { name: 'Size', type: FieldType.STATIC_DROPDOWN, externalId: 'size', settings: { options: ['Big', ' Big '] } }, { query })
        expect(duplicate.statusCode).toBe(StatusCodes.CONFLICT)
    })

    it('matches Dropdown values by option text', async () => {
        const ctx = await setupTable()

        expect(await names({ ctx, filters: [[{ fieldExternalId: 'status', operator: TableV2FilterOperator.EQ, value: 'Done' }]] })).toEqual(['Bob 50% off'])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'status', operator: TableV2FilterOperator.NEQ, value: 'Done' }]] })).toEqual(['Ann', '', 'carl'])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'status', operator: TableV2FilterOperator.ANY_OF, value: ['Open', 'Done'] }]] })).toEqual(['Ann', 'Bob 50% off'])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'status', operator: TableV2FilterOperator.NONE_OF, value: ['Open', 'Done'] }]] })).toEqual(['', 'carl'])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'status', operator: TableV2FilterOperator.ANY_OF, value: ['Nope'] }]] })).toEqual([])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'status', operator: TableV2FilterOperator.NONE_OF, value: ['Nope'] }]] })).toEqual(['Ann', 'Bob 50% off', '', 'carl'])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'status', operator: TableV2FilterOperator.EQ, value: 'Nope' }]] })).toEqual([])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'status', operator: TableV2FilterOperator.NEQ, value: 'Nope' }]] })).toEqual(['Ann', 'Bob 50% off', '', 'carl'])
    })

    it('refuses filters it cannot run with 400', async () => {
        const ctx = await setupTable()
        const refused = [
            [[{ fieldExternalId: 'name', operator: 'starts_with', value: 'A' }]],
            [[{ fieldExternalId: 'missing', operator: TableV2FilterOperator.EQ, value: 'A' }]],
            [[{ fieldExternalId: 'name', operator: TableV2FilterOperator.GT, value: 'A' }]],
            [[{ fieldExternalId: 'amount', operator: TableV2FilterOperator.EQ, value: 'abc' }]],
            [[{ fieldExternalId: 'amount', operator: TableV2FilterOperator.EQ, value: '' }]],
            [[{ fieldExternalId: 'amount', operator: TableV2FilterOperator.CO, value: '1' }]],
            [[{ fieldExternalId: 'amount', operator: TableV2FilterOperator.EQ_MATCH_CASE, value: '1' }]],
            [[{ fieldExternalId: 'due', operator: TableV2FilterOperator.CO_MATCH_CASE, value: '2026' }]],
            [[{ fieldExternalId: 'due', operator: TableV2FilterOperator.EQ, value: 'March' }]],
            [[{ fieldExternalId: 'status', operator: TableV2FilterOperator.CO, value: 'O' }]],
            [[{ fieldExternalId: 'status', operator: TableV2FilterOperator.CO_MATCH_CASE, value: 'O' }]],
            [[{ fieldExternalId: 'name', operator: TableV2FilterOperator.ANY_OF, value: ['Ann'] }]],
            [[{ fieldExternalId: 'amount', operator: TableV2FilterOperator.NONE_OF, value: ['9'] }]],
            [[{ fieldExternalId: 'status', operator: TableV2FilterOperator.ANY_OF, value: [] }]],
            [[{ fieldExternalId: 'status', operator: TableV2FilterOperator.ANY_OF, value: 'Open' }]],
            [[{ fieldExternalId: 'status', operator: TableV2FilterOperator.EQ, value: ['Open'] }]],
            Array.from({ length: 301 }, () => [{ fieldExternalId: 'name', operator: TableV2FilterOperator.EXISTS }]),
        ]

        for (const filters of refused) {
            const response = await list({ ctx, filters })
            expect({ filters: filters[0], status: response.statusCode }).toEqual({ filters: filters[0], status: StatusCodes.BAD_REQUEST })
        }
    })

    it('matches hostile text as plain text', async () => {
        const ctx = await setupTable()

        expect(await names({ ctx, filters: [[{ fieldExternalId: 'name', operator: TableV2FilterOperator.EQ, value: '\'; DROP TABLE "user"; --' }]] })).toEqual([])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'name', operator: TableV2FilterOperator.CO, value: '\\' }]] })).toEqual([])
        expect(await names({ ctx, filters: [[{ fieldExternalId: 'name', operator: TableV2FilterOperator.EXISTS }]] })).toEqual(['Ann', 'Bob 50% off', 'carl'])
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

function list({ ctx, filters }: { ctx: TestContext, filters: unknown[][] }): ReturnType<TestContext['post']> {
    return ctx.post('/v1/tables-v2/orders/records/list', { filters }, { query: { projectId: ctx.project.id } })
}

async function names({ ctx, filters }: { ctx: TestContext, filters: TableV2FilterCondition[][] }): Promise<unknown[]> {
    const response = await list({ ctx, filters })
    expect(response.statusCode).toBe(StatusCodes.OK)
    return response.json().data.map((record: { fields: Record<string, unknown> }) => record.fields.name)
}
