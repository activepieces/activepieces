import { assertNotNullOrUndefined, ErrorCode, FieldType, isNil, TableV2FieldResponse, TableV2FilterOperator, TableV2Record, tableV2RecordOrder, TableV2SortKey, TableV2SortOrder } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { COLLATION } from '../../../../src/app/database/database-common'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance | null = null

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

describe('Tables v2 record sort, fieldExternalIds and cursor', () => {
    it('sorts each Field type with empty values last in both orders', async () => {
        const ctx = await setupTable()

        expect(await names({ ctx, body: { sort: [{ fieldExternalId: 'name', order: TableV2SortOrder.ASC }] } })).toEqual(['ann', 'bob', 'carl', 'dan', '', null])
        expect(await names({ ctx, body: { sort: [{ fieldExternalId: 'name', order: TableV2SortOrder.DESC }] } })).toEqual(['dan', 'carl', 'bob', 'ann', '', null])
        expect(await names({ ctx, body: { sort: [{ fieldExternalId: 'amount', order: TableV2SortOrder.ASC }] } })).toEqual(['carl', 'ann', 'dan', 'bob', '', null])
        expect(await names({ ctx, body: { sort: [{ fieldExternalId: 'amount', order: TableV2SortOrder.DESC }] } })).toEqual(['bob', 'dan', 'ann', 'carl', '', null])
        expect(await names({ ctx, body: { sort: [{ fieldExternalId: 'due', order: TableV2SortOrder.ASC }] } })).toEqual(['bob', 'ann', 'dan', 'carl', '', null])
        expect(await names({ ctx, body: { sort: [{ fieldExternalId: 'at', order: TableV2SortOrder.DESC }] } })).toEqual(['ann', 'carl', 'dan', 'bob', '', null])
    })

    it('gives the same order as tableV2RecordOrder, which the web app uses to place an edited record', async () => {
        const ctx = await setupOrderTable()

        await expectSameOrderAsServer({
            ctx,
            sorts: [
                ...['amount', 'due', 'at', 'status'].flatMap((fieldExternalId) => bothOrders({ fieldExternalId })),
                [{ fieldExternalId: 'status', order: TableV2SortOrder.ASC }, { fieldExternalId: 'amount', order: TableV2SortOrder.DESC }],
            ],
        })
    })

    it.skipIf(isNil(COLLATION))('gives the same Text order as tableV2RecordOrder where the server has the en_natural collation, which PGlite lacks', async () => {
        const ctx = await setupOrderTable()

        await expectSameOrderAsServer({
            ctx,
            sorts: [
                ...bothOrders({ fieldExternalId: 'name' }),
                [{ fieldExternalId: 'status', order: TableV2SortOrder.DESC }, { fieldExternalId: 'name', order: TableV2SortOrder.ASC }],
            ],
        })
    })

    it('sorts a Dropdown by option order, not by option text', async () => {
        const ctx = await setupTable()

        expect(await names({ ctx, body: { sort: [{ fieldExternalId: 'status', order: TableV2SortOrder.ASC }] } })).toEqual(['ann', 'dan', 'bob', 'carl', '', null])
        expect(await names({ ctx, body: { sort: [{ fieldExternalId: 'status', order: TableV2SortOrder.DESC }] } })).toEqual(['carl', 'bob', 'ann', 'dan', '', null])
    })

    it('breaks ties with the next sort key, then with the order records were added', async () => {
        const ctx = await setupTable()
        const query = { projectId: ctx.project.id }
        await ctx.post('/v1/tables-v2/orders/records', { records: [{ fields: { name: 'eve', status: 'Open' } }, { fields: { name: 'abe', status: 'Open' } }] }, { query })

        expect(await names({ ctx, body: { sort: [{ fieldExternalId: 'status', order: TableV2SortOrder.ASC }] } })).toEqual(['ann', 'dan', 'eve', 'abe', 'bob', 'carl', '', null])
        expect(await names({ ctx, body: { sort: [{ fieldExternalId: 'status', order: TableV2SortOrder.ASC }, { fieldExternalId: 'name', order: TableV2SortOrder.DESC }] } })).toEqual(['eve', 'dan', 'ann', 'abe', 'bob', 'carl', '', null])
    })

    it('returns only the Fields in fieldExternalIds, and every one of them', async () => {
        const ctx = await setupTable()

        const response = await list({ ctx, body: { fieldExternalIds: ['status', 'name'], limit: 1 } })

        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(response.json().data[0].fields).toEqual({ name: 'ann', status: 'Open' })
    })

    it('pages next to the end and previous back to the start with the cursor', async () => {
        const ctx = await setupTable()
        const sorts = [
            [],
            [{ fieldExternalId: 'name', order: TableV2SortOrder.ASC }],
            [{ fieldExternalId: 'amount', order: TableV2SortOrder.DESC }],
            [{ fieldExternalId: 'status', order: TableV2SortOrder.ASC }, { fieldExternalId: 'due', order: TableV2SortOrder.DESC }],
            [
                { fieldExternalId: 'status', order: TableV2SortOrder.DESC },
                { fieldExternalId: 'due', order: TableV2SortOrder.ASC },
                { fieldExternalId: 'name', order: TableV2SortOrder.DESC },
                { fieldExternalId: 'amount', order: TableV2SortOrder.ASC },
                { fieldExternalId: 'at', order: TableV2SortOrder.DESC },
            ],
        ]

        for (const sort of sorts) {
            const all = await names({ ctx, body: { sort } })
            const forward = await pageThrough({ ctx, body: { sort, limit: 2 }, direction: 'next' })
            expect({ sort, pages: forward.pages.flat() }).toEqual({ sort, pages: all })
            expect(forward.pages.map((page) => page.length)).toEqual([2, 2, 2])

            const backward = await pageThrough({ ctx, body: { sort, limit: 2, cursor: forward.lastPrevious }, direction: 'previous' })
            expect({ sort, pages: backward.pages.reverse().flat() }).toEqual({ sort, pages: all.slice(0, 4) })
        }
    })

    it('pages across the boundary between values and empty values without a skip or a repeat', async () => {
        const ctx = await setupTable()
        const query = { projectId: ctx.project.id }
        await ctx.post('/v1/tables-v2/orders/records', { records: [{ fields: { name: 'eve', amount: 9 } }, { fields: { name: 'fay' } }] }, { query })
        const sorts = [
            ...['name', 'amount', 'due', 'at', 'status'].flatMap((fieldExternalId) => bothOrders({ fieldExternalId })),
            [{ fieldExternalId: 'amount', order: TableV2SortOrder.DESC }, { fieldExternalId: 'name', order: TableV2SortOrder.ASC }],
            [{ fieldExternalId: 'status', order: TableV2SortOrder.ASC }, { fieldExternalId: 'amount', order: TableV2SortOrder.ASC }],
        ]

        for (const sort of sorts) {
            const all = await names({ ctx, body: { sort } })
            for (const limit of [1, 3]) {
                const forward = await pageThrough({ ctx, body: { sort, limit }, direction: 'next' })
                expect({ sort, limit, pages: forward.pages.flat() }).toEqual({ sort, limit, pages: all })

                const backward = await pageThrough({ ctx, body: { sort, limit, cursor: forward.lastPrevious }, direction: 'previous' })
                expect({ sort, limit, pages: backward.pages.reverse().flat() }).toEqual({ sort, limit, pages: forward.pages.slice(0, -1).flat() })
            }
        }
    })

    it('pages a filtered list', async () => {
        const ctx = await setupTable()
        const body = { filters: { operator: 'and', items: [{ fieldExternalId: 'amount', operator: TableV2FilterOperator.EXISTS }] }, sort: [{ fieldExternalId: 'name', order: TableV2SortOrder.DESC }], limit: 3 }

        const first = await list({ ctx, body })
        expect(first.json().data.map(nameOf)).toEqual(['dan', 'carl', 'bob'])
        expect(first.json().previous).toBeNull()
        const second = await list({ ctx, body: { ...body, cursor: first.json().next } })
        expect(second.json().data.map(nameOf)).toEqual(['ann'])
        expect(second.json().next).toBeNull()
    })

    it('refuses a sort or fieldExternalIds it cannot use with 400', async () => {
        const ctx = await setupTable()
        const refused = [
            { sort: [{ fieldExternalId: 'missing', order: TableV2SortOrder.ASC }] },
            { sort: [{ fieldExternalId: 'name', order: 'UP' }] },
            { sort: [{ fieldExternalId: 'name', order: TableV2SortOrder.ASC }, { fieldExternalId: 'name', order: TableV2SortOrder.DESC }] },
            { sort: Array.from({ length: 11 }, (_, index) => ({ fieldExternalId: index % 2 === 0 ? 'name' : 'amount', order: TableV2SortOrder.ASC })) },
            { fieldExternalIds: ['name', 'missing'] },
            { fieldExternalIds: Array.from({ length: 101 }, () => 'name') },
        ]

        for (const body of refused) {
            const response = await list({ ctx, body })
            expect({ body, status: response.statusCode }).toEqual({ body, status: StatusCodes.BAD_REQUEST })
        }
    })

    it('returns only id, created, updated and the asked Fields when it sorts by a Field it does not return', async () => {
        const ctx = await setupTable()

        const response = await list({ ctx, body: { sort: [{ fieldExternalId: 'amount', order: TableV2SortOrder.DESC }], fieldExternalIds: ['name'], limit: 2 } })

        expect(response.statusCode).toBe(StatusCodes.OK)
        for (const record of response.json().data) {
            expect(Object.keys(record).sort()).toEqual(['created', 'fields', 'id', 'updated'])
        }
        expect(response.json().data.map((record: { fields: unknown }) => record.fields)).toEqual([{ name: 'bob' }, { name: 'dan' }])
    })

    it('puts each sort value next to its Field in the cursor, then created when unsorted, then seq', async () => {
        const ctx = await setupTable()

        const sorted = await list({ ctx, body: { sort: [{ fieldExternalId: 'amount', order: TableV2SortOrder.DESC }, { fieldExternalId: 'name', order: TableV2SortOrder.ASC }], limit: 1 } })
        const unsorted = await list({ ctx, body: { limit: 1 } })

        expect(readCursor(sorted.json().next)).toEqual({
            tableExternalId: 'orders',
            sort: [
                { fieldExternalId: 'amount', order: TableV2SortOrder.DESC, value: '100' },
                { fieldExternalId: 'name', order: TableV2SortOrder.ASC, value: 'bob' },
            ],
            seq: expect.stringMatching(/^\d+$/),
        })
        expect(readCursor(unsorted.json().next)).toEqual({
            tableExternalId: 'orders',
            sort: [],
            created: expect.any(String),
            seq: expect.stringMatching(/^\d+$/),
        })
    })

    it('refuses a cursor it cannot use with 400', async () => {
        const ctx = await setupTable()
        const amountSort = [{ fieldExternalId: 'amount', order: TableV2SortOrder.DESC }]
        const nameSort = [{ fieldExternalId: 'name', order: TableV2SortOrder.ASC }]
        const first = await list({ ctx, body: { sort: amountSort, limit: 2 } })
        const cursor: string = first.json().next
        const unusable = [
            { cursor: 'not-a-cursor', sort: amountSort },
            { cursor, sort: nameSort },
            { cursor, sort: [{ fieldExternalId: 'amount', order: TableV2SortOrder.ASC }] },
            { cursor: editCursor({ cursor, edit: (cursorParam) => ({ ...cursorParam, sort: [{ ...amountSort[0], value: 'abc' }] }) }), sort: amountSort },
            { cursor: editCursor({ cursor, edit: (cursorParam) => ({ ...cursorParam, seq: undefined }) }), sort: amountSort },
            { cursor: editCursor({ cursor, edit: (cursorParam) => ({ ...cursorParam, sort: [{ ...amountSort[0] }] }) }), sort: amountSort },
        ]

        for (const body of unusable) {
            const response = await list({ ctx, body: { ...body, limit: 2 } })
            expect({ body, status: response.statusCode, code: response.json().code }).toEqual({ body, status: StatusCodes.BAD_REQUEST, code: ErrorCode.TABLES_INVALID_LIST_REQUEST })
        }
    })

    it('accepts a cursor sent with other filters or fieldExternalIds', async () => {
        const ctx = await setupTable()
        const first = await list({ ctx, body: { limit: 2 } })
        const cursor: string = first.json().next

        const filtered = await list({ ctx, body: { cursor, filters: { operator: 'and', items: [{ fieldExternalId: 'amount', operator: TableV2FilterOperator.EXISTS }] } } })
        expect(filtered.json().data.map(nameOf)).toEqual(['carl', 'dan'])
        const narrowed = await list({ ctx, body: { cursor, fieldExternalIds: ['name'], limit: 1 } })
        expect(narrowed.json().data[0].fields).toEqual({ name: '' })
    })

    it('refuses a cursor from another Table with 400', async () => {
        const ctx = await setupTable()
        const query = { projectId: ctx.project.id }
        await ctx.post('/v1/tables-v2', { name: 'Other', externalId: 'other' }, { query })
        await ctx.post('/v1/tables-v2/other/records', { records: [{ fields: {} }] }, { query })
        const first = await list({ ctx, body: { limit: 2 } })

        const response = await ctx.post('/v1/tables-v2/other/records/list', { cursor: first.json().next }, { query })

        expect(response.statusCode).toBe(StatusCodes.BAD_REQUEST)
        expect(response.json().code).toBe(ErrorCode.TABLES_INVALID_LIST_REQUEST)
    })

    it('reads the next page of an unsorted list through the (created, seq) index', async () => {
        const ctx = await setupTable()
        const firstPage = await list({ ctx, body: { limit: 2 } })
        const logQuery = vi.spyOn(databaseConnection().logger, 'logQuery')
        await list({ ctx, body: { limit: 2, cursor: firstPage.json().next } })
        const pageQuery = logQuery.mock.calls.find(([sql]) => sql.includes('ap_cursor_seq'))
        logQuery.mockRestore()
        assertNotNullOrUndefined(pageQuery, 'the next page query')

        const plan = await explainWithoutSequentialScan({ sql: pageQuery[0], parameters: pageQuery[1] })

        expect(plan).toContain('_created_seq')
        expect(plan).toMatch(/Index Cond: .*created.*seq/)
    })

    it('pages without a skip or a repeat when values differ only in the 17th digit or in letter case', async () => {
        const ctx = await setupTable()
        const query = { projectId: ctx.project.id }
        await ctx.post('/v1/tables-v2/orders/records', {
            records: [
                { fields: { name: 'a10', amount: 0.3 } },
                { fields: { name: 'A10', amount: 0.30000000000000004 } },
                { fields: { name: 'a2', amount: 0.30000000000000004 } },
            ],
        }, { query })
        const sorts = [
            [{ fieldExternalId: 'amount', order: TableV2SortOrder.ASC }],
            [{ fieldExternalId: 'amount', order: TableV2SortOrder.DESC }],
            [{ fieldExternalId: 'name', order: TableV2SortOrder.ASC }],
            [{ fieldExternalId: 'name', order: TableV2SortOrder.DESC }],
        ]

        for (const sort of sorts) {
            const all = await names({ ctx, body: { sort } })
            const forward = await pageThrough({ ctx, body: { sort, limit: 1 }, direction: 'next' })
            expect({ sort, pages: forward.pages.flat() }).toEqual({ sort, pages: all })

            const backward = await pageThrough({ ctx, body: { sort, limit: 1, cursor: forward.lastPrevious }, direction: 'previous' })
            expect({ sort, pages: backward.pages.reverse().flat() }).toEqual({ sort, pages: all.slice(0, -1) })
        }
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
        { name: 'ann', amount: 9, due: '2026-02-01', at: '2026-01-01T12:00:00Z', status: 'Open' },
        { name: 'bob', amount: 100, due: '2026-01-15', at: '2026-01-01T08:00:00Z', status: 'Done' },
        { name: '', amount: null, due: null, at: null, status: null },
        { name: 'carl', amount: -2.5, due: '2026-03-01', at: '2026-01-01T11:00:00Z', status: 'In progress' },
        { name: 'dan', amount: 10, due: '2026-02-20', at: '2026-01-01T09:00:00Z', status: 'Open' },
        {},
    ]
    for (const fields of records) {
        await ctx.post('/v1/tables-v2/orders/records', { records: [{ fields }] }, { query })
    }
    return ctx
}

async function setupOrderTable(): Promise<TestContext> {
    const ctx = await setupTable()
    await ctx.post('/v1/tables-v2/orders/records', {
        records: [{ name: 'Row 10' }, { name: 'Row 2' }, { name: 'A10', status: 'Done' }, { name: 'a10', amount: 9 }, { name: 'a2', due: '2026-02-01' }].map((fields) => ({ fields })),
    }, { query: { projectId: ctx.project.id } })
    return ctx
}

async function expectSameOrderAsServer({ ctx, sorts }: { ctx: TestContext, sorts: TableV2SortKey[][] }): Promise<void> {
    const fields: TableV2FieldResponse[] = (await ctx.get('/v1/tables-v2/orders/fields', { projectId: ctx.project.id })).json()
    const unsorted: TableV2Record[] = (await list({ ctx, body: {} })).json().data
    for (const sort of sorts) {
        const serverOrder = (await list({ ctx, body: { sort } })).json().data.map(nameOf)
        const browserOrder = tableV2RecordOrder.moveEditedRecordsToSortedPlace({
            loadedRecordsFromServer: unsorted,
            editedRecordIds: new Set(unsorted.map((record) => record.id)),
            sort,
            fields,
            hasLoadedAllRecordsFromServer: true,
        }).map(nameOf)
        expect({ sort, order: browserOrder }).toEqual({ sort, order: serverOrder })
    }
}

function bothOrders({ fieldExternalId }: { fieldExternalId: string }): TableV2SortKey[][] {
    return [[{ fieldExternalId, order: TableV2SortOrder.ASC }], [{ fieldExternalId, order: TableV2SortOrder.DESC }]]
}

async function pageThrough({ ctx, body, direction }: { ctx: TestContext, body: Record<string, unknown>, direction: 'next' | 'previous' }): Promise<PagedNames> {
    const pages: unknown[][] = []
    const visit = async (cursor: unknown, lastPrevious: string | null): Promise<PagedNames> => {
        const response = await list({ ctx, body: { ...body, cursor } })
        expect(response.statusCode).toBe(StatusCodes.OK)
        const page = response.json()
        pages.push(page.data.map(nameOf))
        const following = page[direction]
        return following === null ? { pages, lastPrevious: page.previous ?? lastPrevious } : visit(following, page.previous)
    }
    return visit(body.cursor, null)
}

function list({ ctx, body }: { ctx: TestContext, body: Record<string, unknown> }): ReturnType<TestContext['post']> {
    return ctx.post('/v1/tables-v2/orders/records/list', body, { query: { projectId: ctx.project.id } })
}

async function names({ ctx, body }: { ctx: TestContext, body: Record<string, unknown> }): Promise<unknown[]> {
    const response = await list({ ctx, body })
    expect(response.statusCode).toBe(StatusCodes.OK)
    return response.json().data.map(nameOf)
}

function editCursor({ cursor, edit }: { cursor: string, edit: (cursorParam: Record<string, unknown>) => Record<string, unknown> }): string {
    const [direction] = Buffer.from(cursor, 'base64').toString('binary').split('_')
    const editedCursorText = Buffer.from(JSON.stringify(edit(readCursor(cursor)))).toString('base64')
    return Buffer.from(`${direction}_${editedCursorText}`, 'binary').toString('base64')
}

function readCursor(cursor: string): Record<string, unknown> {
    const [, cursorText] = Buffer.from(cursor, 'base64').toString('binary').split('_')
    return JSON.parse(Buffer.from(cursorText, 'base64').toString())
}

async function explainWithoutSequentialScan({ sql, parameters }: { sql: string, parameters: unknown[] | undefined }): Promise<string> {
    return databaseConnection().transaction(async (manager) => {
        await manager.query('SET LOCAL enable_seqscan = off')
        const planRows: Record<string, string>[] = await manager.query(`EXPLAIN ${sql}`, parameters)
        return planRows.map((planRow) => Object.values(planRow).join('')).join('\n')
    })
}

function nameOf(record: { fields: Record<string, unknown> }): unknown {
    return record.fields.name
}

type PagedNames = {
    pages: unknown[][]
    lastPrevious: string | null
}
