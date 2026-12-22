import { apId, ColorName, DefaultProjectRole, FieldType, TableV2FilterOperator, TableV2RecordEventSourceType, TableWebhookEventType, UncategorizedFolderId } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { accessTokenManager } from '../../../../src/app/authentication/lib/access-token-manager'
import { webhookService } from '../../../../src/app/webhooks/webhook.service'
import { db } from '../../../helpers/db'
import { createMockFlow, createMockFolder } from '../../../helpers/mocks'
import { createMemberContext, createServiceContext, createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance | null = null

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

afterEach(() => {
    vi.restoreAllMocks()
})

describe('Tables v2 routes', () => {
    describe('Tables', () => {
        it('creates, lists, gets, renames and deletes a Table', async () => {
            const ctx = await createTestContext(app!)
            const query = { projectId: ctx.project.id }

            const created = await ctx.post('/v1/tables-v2', { name: 'Orders', externalId: 'orders' }, { query })
            const listed = await ctx.get('/v1/tables-v2', query)
            const renamed = await ctx.post('/v1/tables-v2/orders', { name: 'Sales' }, { query })
            const deleted = await ctx.delete('/v1/tables-v2/orders', query)
            const gone = await ctx.get('/v1/tables-v2/orders', query)

            expect(created.statusCode).toBe(StatusCodes.CREATED)
            expect(created.json()).toMatchObject({ name: 'Orders', externalId: 'orders', projectId: ctx.project.id, recordCount: 0 })
            expect(listed.json().data.map((table: { externalId: string }) => table.externalId)).toEqual(['orders'])
            expect(renamed.json()).toMatchObject({ name: 'Sales', externalId: 'orders' })
            expect(deleted.statusCode).toBe(StatusCodes.NO_CONTENT)
            expect(gone.statusCode).toBe(StatusCodes.NOT_FOUND)
        })

        it('finds Tables by name, treating % and _ as plain characters', async () => {
            const ctx = await createTestContext(app!)
            const query = { projectId: ctx.project.id }
            await ctx.post('/v1/tables-v2', { name: '50% off' }, { query })
            await ctx.post('/v1/tables-v2', { name: '500 items' }, { query })

            const found = await ctx.get('/v1/tables-v2', { ...query, name: '50%' })

            expect(found.json().data.map((table: { name: string }) => table.name)).toEqual(['50% off'])
        })

        it('lists the Tables of one folder, of no folder with the uncategorized id, and of several folders', async () => {
            const ctx = await createTestContext(app!)
            const query = { projectId: ctx.project.id }
            const folderA = createMockFolder({ projectId: ctx.project.id })
            const folderB = createMockFolder({ projectId: ctx.project.id })
            await db.save('folder', folderA)
            await db.save('folder', folderB)
            await ctx.post('/v1/tables-v2', { name: 'In A', externalId: 'in-a', folderId: folderA.id }, { query })
            await ctx.post('/v1/tables-v2', { name: 'In B', externalId: 'in-b', folderId: folderB.id }, { query })
            await ctx.post('/v1/tables-v2', { name: 'Loose', externalId: 'loose' }, { query })

            const inA = await ctx.get('/v1/tables-v2', { ...query, folderId: folderA.id })
            const uncategorized = await ctx.get('/v1/tables-v2', { ...query, folderId: UncategorizedFolderId })
            const inBoth = await ctx.get('/v1/tables-v2', { ...query, folderIds: [folderA.id, folderB.id] })

            expect(externalIdsOf(inA)).toEqual(['in-a'])
            expect(externalIdsOf(uncategorized)).toEqual(['loose'])
            expect(externalIdsOf(inBoth).sort()).toEqual(['in-a', 'in-b'])
        })

        it('sorts Tables by name ignoring letter case, in both orders, and refuses a sort with a cursor', async () => {
            const ctx = await createTestContext(app!)
            const query = { projectId: ctx.project.id }
            for (const name of ['banana', 'Cherry', 'Apple']) {
                await ctx.post('/v1/tables-v2', { name, externalId: name.toLowerCase() }, { query })
            }

            const ascending = await ctx.get('/v1/tables-v2', { ...query, sortBy: 'NAME' })
            const descending = await ctx.get('/v1/tables-v2', { ...query, sortBy: 'NAME', order: 'DESC' })
            const withCursor = await ctx.get('/v1/tables-v2', { ...query, sortBy: 'NAME', cursor: 'abc' })

            expect(externalIdsOf(ascending)).toEqual(['apple', 'banana', 'cherry'])
            expect(externalIdsOf(descending)).toEqual(['cherry', 'banana', 'apple'])
            expect(ascending.json().next).toBeNull()
            expect(withCursor.statusCode).toBe(StatusCodes.BAD_REQUEST)
        })

        it('refuses an external id that is not URL-safe', async () => {
            const ctx = await createTestContext(app!)

            const response = await ctx.post('/v1/tables-v2', { name: 'Orders', externalId: 'a/b' }, { query: { projectId: ctx.project.id } })

            expect(response.statusCode).toBe(StatusCodes.BAD_REQUEST)
        })

        it('clears a Table and returns how many records it removed', async () => {
            const ctx = await createTestContext(app!)
            const query = { projectId: ctx.project.id }
            const { name } = await setupTable(ctx)
            await ctx.post('/v1/tables-v2/orders/records', { records: [{ fields: { [name]: 'Ann' } }, { fields: { [name]: 'Bob' } }] }, { query })

            const cleared = await ctx.post('/v1/tables-v2/orders/clear', {}, { query })

            expect(cleared.json()).toEqual({ deletedCount: 2 })
            expect((await ctx.get('/v1/tables-v2/orders', query)).json().recordCount).toBe(0)
        })
    })

    describe('Fields', () => {
        it('adds, lists, renames, moves and deletes Fields', async () => {
            const ctx = await createTestContext(app!)
            const query = { projectId: ctx.project.id }
            await ctx.post('/v1/tables-v2', { name: 'Orders', externalId: 'orders' }, { query })
            for (const name of ['A', 'B', 'C']) {
                const added = await ctx.post('/v1/tables-v2/orders/fields', { name, type: FieldType.TEXT, externalId: name.toLowerCase() }, { query })
                expect(added.statusCode).toBe(StatusCodes.CREATED)
            }

            const renamed = await ctx.post('/v1/tables-v2/orders/fields/c', { type: FieldType.TEXT, name: 'Charlie', position: 0 }, { query })
            const deleted = await ctx.delete('/v1/tables-v2/orders/fields/a', query)
            const listed = await ctx.get('/v1/tables-v2/orders/fields', query)

            expect(renamed.json()).toMatchObject({ externalId: 'c', name: 'Charlie', position: 0 })
            expect(deleted.statusCode).toBe(StatusCodes.NO_CONTENT)
            expect(listed.json().map((field: { externalId: string, position: number }) => [field.externalId, field.position])).toEqual([['c', 0], ['b', 2]])
        })

        it('sets, keeps and clears a Field description', async () => {
            const ctx = await createTestContext(app!)
            const query = { projectId: ctx.project.id }
            await ctx.post('/v1/tables-v2', { name: 'Orders', externalId: 'orders' }, { query })
            await ctx.post('/v1/tables-v2/orders/fields', { name: 'Email', type: FieldType.TEXT, externalId: 'email' }, { query })

            const described = await ctx.post('/v1/tables-v2/orders/fields/email', { type: FieldType.TEXT, description: 'Work email of the buyer' }, { query })
            const renamed = await ctx.post('/v1/tables-v2/orders/fields/email', { type: FieldType.TEXT, name: 'Buyer email' }, { query })
            const cleared = await ctx.post('/v1/tables-v2/orders/fields/email', { type: FieldType.TEXT, description: null }, { query })

            expect(described.json()).toMatchObject({ name: 'Email', description: 'Work email of the buyer' })
            expect(renamed.json()).toMatchObject({ name: 'Buyer email', description: 'Work email of the buyer' })
            expect(cleared.json()).toMatchObject({ name: 'Buyer email', description: null })
        })

        it('refuses a blank Table or Field name and trims the name it keeps', async () => {
            const ctx = await createTestContext(app!)
            const query = { projectId: ctx.project.id }
            const blankTable = await ctx.post('/v1/tables-v2', { name: '   ', externalId: 'blank' }, { query })
            const table = await ctx.post('/v1/tables-v2', { name: '  Orders  ', externalId: 'orders' }, { query })
            const renamedTable = await ctx.post('/v1/tables-v2/orders', { name: '' }, { query })
            const blankField = await ctx.post('/v1/tables-v2/orders/fields', { name: '', type: FieldType.TEXT, externalId: 'email' }, { query })
            await ctx.post('/v1/tables-v2/orders/fields', { name: 'Email', type: FieldType.TEXT, externalId: 'email' }, { query })
            const renamedField = await ctx.post('/v1/tables-v2/orders/fields/email', { type: FieldType.TEXT, name: '   ' }, { query })

            expect(blankTable.statusCode).toBe(StatusCodes.BAD_REQUEST)
            expect(table.json()).toMatchObject({ name: 'Orders' })
            expect(renamedTable.statusCode).toBe(StatusCodes.BAD_REQUEST)
            expect(blankField.statusCode).toBe(StatusCodes.BAD_REQUEST)
            expect(renamedField.statusCode).toBe(StatusCodes.BAD_REQUEST)
        })
    })

    describe('Dropdown options', () => {
        it('refuses more than 1,000 options or an option over 255 characters when a Field is added', async () => {
            const ctx = await createTestContext(app!)
            const query = { projectId: ctx.project.id }
            await ctx.post('/v1/tables-v2', { name: 'Orders', externalId: 'orders' }, { query })
            const field = (options: string[]) => ({ name: 'Status', type: FieldType.STATIC_DROPDOWN, settings: { options } })

            const tooMany = await ctx.post('/v1/tables-v2/orders/fields', field(Array.from({ length: 1001 }, (_, index) => `Option ${index}`)), { query })
            const tooLong = await ctx.post('/v1/tables-v2/orders/fields', field(['a'.repeat(256)]), { query })
            const atLimits = await ctx.post('/v1/tables-v2/orders/fields', field([...Array.from({ length: 999 }, (_, index) => `Option ${index}`), '😀'.repeat(255)]), { query })

            expect(tooMany.statusCode).toBe(StatusCodes.BAD_REQUEST)
            expect(tooLong.statusCode).toBe(StatusCodes.BAD_REQUEST)
            expect(atLimits.statusCode).toBe(StatusCodes.CREATED)
        })

        it('lists the options of a Dropdown Field in order, and no options key on other Fields', async () => {
            const ctx = await createTestContext(app!)
            const query = { projectId: ctx.project.id }
            await ctx.post('/v1/tables-v2', { name: 'Orders', externalId: 'orders' }, { query })
            await ctx.post('/v1/tables-v2/orders/fields', { name: 'Name', type: FieldType.TEXT, externalId: 'name' }, { query })
            await ctx.post('/v1/tables-v2/orders/fields', { name: 'Status', type: FieldType.STATIC_DROPDOWN, externalId: 'status', settings: { options: ['Open', 'Done'] } }, { query })

            const [name, status] = (await ctx.get('/v1/tables-v2/orders/fields', query)).json()

            expect(name).not.toHaveProperty('options')
            expect(status.options).toEqual([
                { id: expect.any(String), value: 'Open', color: null },
                { id: expect.any(String), value: 'Done', color: null },
            ])
        })

        it('renames, swaps, recolours, reorders, adds and deletes options, and clears the cells of a deleted option', async () => {
            const ctx = await createTestContext(app!)
            const query = { projectId: ctx.project.id }
            await ctx.post('/v1/tables-v2', { name: 'Orders', externalId: 'orders' }, { query })
            const created = await ctx.post('/v1/tables-v2/orders/fields', { name: 'Status', type: FieldType.STATIC_DROPDOWN, externalId: 'status', settings: { options: ['Open', 'Done', 'Blocked'] } }, { query })
            const [open, done, blocked] = created.json().options
            await ctx.post('/v1/tables-v2/orders/records', { records: [{ fields: { status: 'Open' } }, { fields: { status: 'Done' } }, { fields: { status: 'Blocked' } }] }, { query })

            const updated = await ctx.post('/v1/tables-v2/orders/fields/status', {
                type: FieldType.STATIC_DROPDOWN,
                settings: {
                    options: [
                        { id: done.id, value: 'Open', color: ColorName.GREEN },
                        { id: open.id, value: 'Done' },
                        { value: 'Waiting' },
                    ],
                },
            }, { query })
            const records = (await ctx.post('/v1/tables-v2/orders/records/list', {}, { query })).json().data
            const withStatus = await ctx.post('/v1/tables-v2/orders/records/count', { filters: { operator: 'and', items: [{ fieldExternalId: 'status', operator: TableV2FilterOperator.EXISTS }] } }, { query })

            expect(updated.statusCode).toBe(StatusCodes.OK)
            expect(updated.json().options).toEqual([
                { id: done.id, value: 'Open', color: ColorName.GREEN },
                { id: open.id, value: 'Done', color: null },
                { id: expect.any(String), value: 'Waiting', color: null },
            ])
            expect(updated.json().options.map((option: { id: string }) => option.id)).not.toContain(blocked.id)
            expect(records.map((record: { fields: Record<string, unknown> }) => record.fields.status)).toEqual(['Done', 'Open', null])
            expect(withStatus.json()).toEqual({ count: 2 })
        })

        it('refuses two options with the same name in any letter case, and lets an option change its own letter case', async () => {
            const ctx = await createTestContext(app!)
            const query = { projectId: ctx.project.id }
            await ctx.post('/v1/tables-v2', { name: 'Orders', externalId: 'orders' }, { query })
            const created = await ctx.post('/v1/tables-v2/orders/fields', { name: 'Status', type: FieldType.STATIC_DROPDOWN, externalId: 'status', settings: { options: ['Open'] } }, { query })
            const [open] = created.json().options

            const createdWithCaseDuplicate = await ctx.post('/v1/tables-v2/orders/fields', { name: 'Size', type: FieldType.STATIC_DROPDOWN, externalId: 'size', settings: { options: ['Big', 'big'] } }, { query })
            const sameValue = await ctx.post('/v1/tables-v2/orders/fields/status', { type: FieldType.STATIC_DROPDOWN, settings: { options: [{ value: 'Open' }, { value: 'Open' }] } }, { query })
            const caseDuplicate = await ctx.post('/v1/tables-v2/orders/fields/status', { type: FieldType.STATIC_DROPDOWN, settings: { options: [{ id: open.id, value: 'Open' }, { value: ' OPEN ' }] } }, { query })
            const ownCase = await ctx.post('/v1/tables-v2/orders/fields/status', { type: FieldType.STATIC_DROPDOWN, settings: { options: [{ id: open.id, value: 'open' }] } }, { query })

            for (const refused of [createdWithCaseDuplicate, sameValue, caseDuplicate]) {
                expect(refused.statusCode).toBe(StatusCodes.BAD_REQUEST)
                expect(refused.body).toContain('duplicateOptionName')
            }
            expect(ownCase.statusCode).toBe(StatusCodes.OK)
            expect(ownCase.json().options).toEqual([{ id: open.id, value: 'open', color: null }])
        })

        it('refuses an option colour that is not a ColorName', async () => {
            const ctx = await createTestContext(app!)
            const query = { projectId: ctx.project.id }
            await ctx.post('/v1/tables-v2', { name: 'Orders', externalId: 'orders' }, { query })
            await ctx.post('/v1/tables-v2/orders/fields', { name: 'Status', type: FieldType.STATIC_DROPDOWN, externalId: 'status', settings: { options: ['Open'] } }, { query })

            const hexColour = await ctx.post('/v1/tables-v2/orders/fields/status', { type: FieldType.STATIC_DROPDOWN, settings: { options: [{ value: 'Open', color: '#ff0000' }] } }, { query })

            expect(hexColour.statusCode).toBe(StatusCodes.BAD_REQUEST)
        })

        it('keeps an option colour that an update leaves out, and clears it on null', async () => {
            const ctx = await createTestContext(app!)
            const query = { projectId: ctx.project.id }
            await ctx.post('/v1/tables-v2', { name: 'Orders', externalId: 'orders' }, { query })
            await ctx.post('/v1/tables-v2/orders/fields', { name: 'Status', type: FieldType.STATIC_DROPDOWN, externalId: 'status', settings: { options: ['Open'] } }, { query })
            const coloured = await ctx.post('/v1/tables-v2/orders/fields/status', { type: FieldType.STATIC_DROPDOWN, settings: { options: [{ value: 'Open', color: ColorName.RED }] } }, { query })
            const [open] = coloured.json().options

            const renamed = await ctx.post('/v1/tables-v2/orders/fields/status', { type: FieldType.STATIC_DROPDOWN, settings: { options: [{ id: open.id, value: 'Opened' }, { value: 'Closed' }] } }, { query })
            const cleared = await ctx.post('/v1/tables-v2/orders/fields/status', { type: FieldType.STATIC_DROPDOWN, settings: { options: [{ id: open.id, value: 'Opened', color: null }] } }, { query })

            expect(renamed.json().options).toEqual([{ id: open.id, value: 'Opened', color: ColorName.RED }, { id: expect.any(String), value: 'Closed', color: null }])
            expect(cleared.json().options).toEqual([{ id: open.id, value: 'Opened', color: null }])
        })

        it('refuses a type that is not the Field\'s own, and an option id from another Field', async () => {
            const ctx = await createTestContext(app!)
            const query = { projectId: ctx.project.id }
            await ctx.post('/v1/tables-v2', { name: 'Orders', externalId: 'orders' }, { query })
            await ctx.post('/v1/tables-v2/orders/fields', { name: 'Name', type: FieldType.TEXT, externalId: 'name' }, { query })
            const other = await ctx.post('/v1/tables-v2/orders/fields', { name: 'Size', type: FieldType.STATIC_DROPDOWN, externalId: 'size', settings: { options: ['S'] } }, { query })
            await ctx.post('/v1/tables-v2/orders/fields', { name: 'Status', type: FieldType.STATIC_DROPDOWN, externalId: 'status', settings: { options: ['Open'] } }, { query })

            const wrongType = await ctx.post('/v1/tables-v2/orders/fields/name', { type: FieldType.STATIC_DROPDOWN, settings: { options: [{ value: 'A' }] } }, { query })
            const noType = await ctx.post('/v1/tables-v2/orders/fields/name', { name: 'Full name' }, { query })
            const foreignOption = await ctx.post('/v1/tables-v2/orders/fields/status', { type: FieldType.STATIC_DROPDOWN, settings: { options: [{ id: other.json().options[0].id, value: 'S' }] } }, { query })

            expect(wrongType.statusCode).toBe(StatusCodes.CONFLICT)
            expect(noType.statusCode).toBe(StatusCodes.BAD_REQUEST)
            expect(foreignOption.statusCode).toBe(StatusCodes.CONFLICT)
            expect((await ctx.get('/v1/tables-v2/orders/fields', query)).json()[2].options.map((option: { value: string }) => option.value)).toEqual(['Open'])
        })
    })

    describe('Records', () => {
        it('inserts, lists, gets, updates and deletes records', async () => {
            const ctx = await createTestContext(app!)
            const query = { projectId: ctx.project.id }
            const { name, amount } = await setupTable(ctx)

            const inserted = await ctx.post('/v1/tables-v2/orders/records', { records: [{ fields: { [name]: 'Ann', [amount]: 12.5 } }] }, { query })
            const [record] = inserted.json().records
            const listed = await ctx.post('/v1/tables-v2/orders/records/list', {}, { query })
            const got = await ctx.get(`/v1/tables-v2/orders/records/${record.id}`, query)
            const updated = await ctx.post('/v1/tables-v2/orders/records/update', { records: [{ id: record.id, fields: { [amount]: 20 } }] }, { query })
            const deleted = await app!.inject({
                method: 'DELETE',
                url: '/api/v1/tables-v2/orders/records',
                query,
                headers: { authorization: `Bearer ${ctx.token}` },
                body: { ids: [record.id, 'missing'] },
            })

            expect(inserted.statusCode).toBe(StatusCodes.CREATED)
            expect(record.fields).toEqual({ [name]: 'Ann', [amount]: 12.5 })
            expect(listed.json().data).toEqual([record])
            expect(got.json()).toEqual(record)
            expect(updated.json().records[0].fields).toEqual({ [name]: 'Ann', [amount]: 20 })
            expect(deleted.json()).toEqual({ records: [{ id: record.id, deleted: true }] })
        })

        it('refuses a record request outside 1 to 200 items with a validation error', async () => {
            const ctx = await createTestContext(app!)
            const query = { projectId: ctx.project.id }
            const { name } = await setupTable(ctx)
            const tooMany = Array.from({ length: 201 }, () => ({ fields: { [name]: 'Ann' } }))

            const responses = [
                await ctx.post('/v1/tables-v2/orders/records', { records: [] }, { query }),
                await ctx.post('/v1/tables-v2/orders/records', { records: tooMany }, { query }),
                await ctx.post('/v1/tables-v2/orders/records/update', { records: [] }, { query }),
                await ctx.post('/v1/tables-v2/orders/records/list', { limit: 0 }, { query }),
                await ctx.post('/v1/tables-v2/orders/records/list', { limit: 2.5 }, { query }),
                await ctx.post('/v1/tables-v2/orders/records/list', { limit: 201 }, { query }),
                await app!.inject({ method: 'DELETE', url: '/api/v1/tables-v2/orders/records', query, headers: { authorization: `Bearer ${ctx.token}` }, body: { ids: [] } }),
            ]

            expect(responses.map((response) => response.statusCode)).toEqual(Array(responses.length).fill(StatusCodes.BAD_REQUEST))
            expect(responses.map((response) => response.json().code)).toEqual(Array(responses.length).fill('FST_ERR_VALIDATION'))
        })

        it('updates many records and counts the records that match a filter', async () => {
            const ctx = await createTestContext(app!)
            const query = { projectId: ctx.project.id }
            const { name, amount } = await setupTable(ctx)
            const inserted = await ctx.post('/v1/tables-v2/orders/records', { records: [{ fields: { [name]: 'Ann' } }, { fields: { [name]: 'Bob' } }] }, { query })
            const [ann, bob] = inserted.json().records

            const updated = await ctx.post('/v1/tables-v2/orders/records/update', { records: [{ id: bob.id, fields: { [amount]: 20 } }, { id: ann.id, fields: { [amount]: 5 } }] }, { query })
            const counted = await ctx.post('/v1/tables-v2/orders/records/count', { filters: { operator: 'and', items: [{ fieldExternalId: amount, operator: 'gt', value: 10 }] } }, { query })
            const countedAll = await ctx.post('/v1/tables-v2/orders/records/count', {}, { query })
            const unknownField = await ctx.post('/v1/tables-v2/orders/records/count', { filters: { operator: 'and', items: [{ fieldExternalId: 'missing', operator: 'exists' }] } }, { query })
            const unknownRecord = await ctx.post('/v1/tables-v2/orders/records/update', { records: [{ id: 'missing', fields: { [amount]: 1 } }] }, { query })

            expect(updated.statusCode).toBe(StatusCodes.OK)
            expect(updated.json().records.map((record: { id: string, fields: Record<string, unknown> }) => [record.id, record.fields[amount]])).toEqual(expect.arrayContaining([[bob.id, 20], [ann.id, 5]]))
            expect(counted.json()).toEqual({ count: 1 })
            expect(countedAll.json()).toEqual({ count: 2 })
            expect(unknownField.statusCode).toBe(StatusCodes.BAD_REQUEST)
            expect(unknownRecord.statusCode).toBe(StatusCodes.NOT_FOUND)
        })

        it('gives 409 with the Field and the record index for a value that does not fit', async () => {
            const ctx = await createTestContext(app!)
            const { amount } = await setupTable(ctx)

            const response = await ctx.post('/v1/tables-v2/orders/records', { records: [{ fields: { [amount]: 1 } }, { fields: { [amount]: 'N/A' } }] }, { query: { projectId: ctx.project.id } })

            expect(response.statusCode).toBe(StatusCodes.CONFLICT)
            expect(response.json().params).toMatchObject({ fieldExternalId: amount, value: 'N/A', recordIndex: 1 })
        })

        it('returns a Date as YYYY-MM-DD and a Date and time as ISO in UTC, whatever the server time zone', async () => {
            const serverTimeZone = process.env.TZ
            process.env.TZ = 'Asia/Amman'
            try {
                const ctx = await createTestContext(app!)
                const query = { projectId: ctx.project.id }
                await ctx.post('/v1/tables-v2', { name: 'Orders', externalId: 'orders' }, { query })
                await ctx.post('/v1/tables-v2/orders/fields', { name: 'Due', type: FieldType.DATE, externalId: 'due' }, { query })
                await ctx.post('/v1/tables-v2/orders/fields', { name: 'At', type: FieldType.DATETIME, externalId: 'at' }, { query })

                const inserted = await ctx.post('/v1/tables-v2/orders/records', { records: [{ fields: { due: '2026-02-01', at: '2026-02-01T00:30:00+02:00' } }] }, { query })
                const [record] = inserted.json().records
                const listed = await ctx.post('/v1/tables-v2/orders/records/list', {}, { query })
                const got = await ctx.get(`/v1/tables-v2/orders/records/${record.id}`, query)

                expect(record.fields).toEqual({ due: '2026-02-01', at: '2026-01-31T22:30:00.000Z' })
                expect(record.created).toMatch(ISO_DATE_TIME)
                expect(record.updated).toMatch(ISO_DATE_TIME)
                expect(listed.json().data).toEqual([record])
                expect(got.json()).toEqual(record)
            }
            finally {
                process.env.TZ = serverTimeZone
            }
        })
    })

    describe('NUL characters', () => {
        it('removes NUL characters from a Table name, a Field name and record values', async () => {
            const ctx = await createTestContext(app!)
            const query = { projectId: ctx.project.id }

            const table = await ctx.post('/v1/tables-v2', { name: 'Ord\u0000ers', externalId: 'orders' }, { query })
            const field = await ctx.post('/v1/tables-v2/orders/fields', { name: 'Na\u0000me', type: FieldType.TEXT, externalId: 'name' }, { query })
            const inserted = await ctx.post('/v1/tables-v2/orders/records', { records: [{ fields: { name: 'a\u0000b' } }] }, { query })
            const [record] = inserted.json().records
            const updated = await ctx.post('/v1/tables-v2/orders/records/update', { records: [{ id: record.id, fields: { name: 'c\u0000d' } }] }, { query })
            const got = await ctx.get(`/v1/tables-v2/orders/records/${record.id}`, query)

            expect(table.json().name).toBe('Orders')
            expect(field.json().name).toBe('Name')
            expect(record.fields).toEqual({ name: 'ab' })
            expect(updated.statusCode).toBe(StatusCodes.OK)
            expect(got.json().fields).toEqual({ name: 'cd' })
        })

        it('removes NUL characters from filter values, so the filter finds the stored value', async () => {
            const ctx = await createTestContext(app!)
            const query = { projectId: ctx.project.id }
            const { name } = await setupTable(ctx)
            await ctx.post('/v1/tables-v2/orders/records', { records: [{ fields: { [name]: 'ab' } }, { fields: { [name]: 'cd' } }] }, { query })

            const listed = await ctx.post('/v1/tables-v2/orders/records/list', { filters: { operator: 'and', items: [{ fieldExternalId: name, operator: 'eq', value: 'a\u0000b' }] } }, { query })

            expect(listed.statusCode).toBe(StatusCodes.OK)
            expect(listed.json().data.map((record: { fields: Record<string, unknown> }) => record.fields[name])).toEqual(['ab'])
        })
    })

    describe('Access', () => {
        it('gives 404 for a Table of another project, and 403 for a project the user is not in', async () => {
            const owner = await createTestContext(app!)
            const other = await createTestContext(app!)
            await setupTable(owner)

            const ownProject = await other.get('/v1/tables-v2/orders', { projectId: other.project.id })
            const foreignProject = await other.get('/v1/tables-v2/orders', { projectId: owner.project.id })

            expect(ownProject.statusCode).toBe(StatusCodes.NOT_FOUND)
            expect(foreignProject.statusCode).toBe(StatusCodes.FORBIDDEN)
        })

        it('lets a viewer read but not write', async () => {
            const owner = await createTestContext(app!)
            const viewer = await createMemberContext(app!, owner, { projectRole: DefaultProjectRole.VIEWER })
            const query = { projectId: owner.project.id }
            await setupTable(owner)

            const read = await viewer.post('/v1/tables-v2/orders/records/list', {}, { query })
            const write = await viewer.post('/v1/tables-v2/orders/records', { records: [{ fields: {} }] }, { query })

            expect(read.statusCode).toBe(StatusCodes.OK)
            expect(write.statusCode).toBe(StatusCodes.FORBIDDEN)
        })

        it('works with an API key when the request gives the project', async () => {
            const owner = await createTestContext(app!)
            const service = await createServiceContext(app!, owner)
            await setupTable(owner)

            const response = await service.get('/v1/tables-v2/orders/fields', { projectId: owner.project.id })

            expect(response.statusCode).toBe(StatusCodes.OK)
            expect(response.json()).toHaveLength(2)
        })
    })

    describe('Webhooks', () => {
        it('starts the flow of a matching webhook after a write, and only for its events', async () => {
            const ctx = await createTestContext(app!)
            const query = { projectId: ctx.project.id }
            const { name } = await setupTable(ctx)
            const flow = createMockFlow({ projectId: ctx.project.id })
            await db.save('flow', flow)
            const handleWebhook = vi.spyOn(webhookService, 'handleWebhook').mockResolvedValue({ status: StatusCodes.OK, body: {}, headers: {} })

            const webhook = await ctx.post('/v1/tables-v2/orders/webhooks', { events: [TableWebhookEventType.RECORD_CREATED], flowId: flow.id }, { query })
            const inserted = await ctx.post('/v1/tables-v2/orders/records', { records: [{ fields: { [name]: 'Ann' } }] }, { query })
            const [record] = inserted.json().records
            await ctx.post('/v1/tables-v2/orders/records/update', { records: [{ id: record.id, fields: { [name]: 'Bob' } }] }, { query })

            expect(webhook.statusCode).toBe(StatusCodes.CREATED)
            expect(handleWebhook).toHaveBeenCalledTimes(1)
            const [{ flowId, data }] = handleWebhook.mock.calls[0]
            expect(flowId).toBe(flow.id)
            expect(JSON.parse(JSON.stringify((await data(ctx.project.id)).body))).toEqual({ record, metadata: { source: { type: TableV2RecordEventSourceType.USER, userId: ctx.user.id } } })
        })

        it('keeps starting flows in later batches when one webhook call fails', async () => {
            const ctx = await createTestContext(app!)
            const query = { projectId: ctx.project.id }
            const { name } = await setupTable(ctx)
            const flow = createMockFlow({ projectId: ctx.project.id })
            await db.save('flow', flow)
            const handleWebhook = vi.spyOn(webhookService, 'handleWebhook')
                .mockRejectedValueOnce(new Error('queue unavailable'))
                .mockResolvedValue({ status: StatusCodes.OK, body: {}, headers: {} })
            await ctx.post('/v1/tables-v2/orders/webhooks', { events: [TableWebhookEventType.RECORD_CREATED], flowId: flow.id }, { query })

            const records = Array.from({ length: 51 }, (_, index) => ({ fields: { [name]: `Customer ${index}` } }))
            const inserted = await ctx.post('/v1/tables-v2/orders/records', { records }, { query })

            expect(inserted.statusCode).toBe(StatusCodes.CREATED)
            expect(handleWebhook).toHaveBeenCalledTimes(51)
        })

        it('sends the full deleted record to a delete webhook, and starts no flow when no delete webhook exists', async () => {
            const ctx = await createTestContext(app!)
            const query = { projectId: ctx.project.id }
            const { name } = await setupTable(ctx)
            const flow = createMockFlow({ projectId: ctx.project.id })
            await db.save('flow', flow)
            const handleWebhook = vi.spyOn(webhookService, 'handleWebhook').mockResolvedValue({ status: StatusCodes.OK, body: {}, headers: {} })
            const inserted = await ctx.post('/v1/tables-v2/orders/records', { records: [{ fields: { [name]: 'Ann' } }, { fields: { [name]: 'Bob' } }] }, { query })
            const [first, second] = inserted.json().records
            const deleteRecords = (ids: string[]) => app!.inject({ method: 'DELETE', url: '/api/v1/tables-v2/orders/records', query, headers: { authorization: `Bearer ${ctx.token}` }, body: { ids } })

            const deletedWithoutWebhook = await deleteRecords([first.id])
            const callCountWithoutWebhook = handleWebhook.mock.calls.length
            await ctx.post('/v1/tables-v2/orders/webhooks', { events: [TableWebhookEventType.RECORD_DELETED], flowId: flow.id }, { query })
            await deleteRecords([second.id])

            expect(deletedWithoutWebhook.json()).toEqual({ records: [{ id: first.id, deleted: true }] })
            expect(callCountWithoutWebhook).toBe(0)
            expect(handleWebhook).toHaveBeenCalledTimes(1)
            const [{ flowId, data }] = handleWebhook.mock.calls[0]
            expect(flowId).toBe(flow.id)
            expect(JSON.parse(JSON.stringify((await data(ctx.project.id)).body))).toEqual({ record: second, metadata: { source: { type: TableV2RecordEventSourceType.USER, userId: ctx.user.id } } })
        })

        it('says in the event who changed the record: an API key, the flow and run of an engine token, or an action run', async () => {
            const ctx = await createTestContext(app!)
            const query = { projectId: ctx.project.id }
            const { name } = await setupTable(ctx)
            const flow = createMockFlow({ projectId: ctx.project.id })
            await db.save('flow', flow)
            const handleWebhook = vi.spyOn(webhookService, 'handleWebhook').mockResolvedValue({ status: StatusCodes.OK, body: {}, headers: {} })
            await ctx.post('/v1/tables-v2/orders/webhooks', { events: [TableWebhookEventType.RECORD_CREATED], flowId: flow.id }, { query })
            const service = await createServiceContext(app!, ctx)
            const apiKey = await db.findOneByOrFail<{ id: string }>('api_key', { platformId: ctx.platform.id })
            const flowRunId = apId()
            const flowRunToken = await accessTokenManager(app!.log).generateEngineToken({ jobId: apId(), projectId: ctx.project.id, platformId: ctx.platform.id, flowId: flow.id, flowRunId })
            const actionRunToken = await accessTokenManager(app!.log).generateEngineToken({ jobId: apId(), projectId: ctx.project.id, platformId: ctx.platform.id })
            const insertWithToken = (token: string) => app!.inject({ method: 'POST', url: '/api/v1/tables-v2/orders/records', query, headers: { authorization: `Bearer ${token}` }, body: { records: [{ fields: { [name]: 'Bob' } }] } })

            await service.post('/v1/tables-v2/orders/records', { records: [{ fields: { [name]: 'Ann' } }] }, { query })
            const insertedAsFlow = await insertWithToken(flowRunToken)
            const insertedAsActionRun = await insertWithToken(actionRunToken)

            expect(insertedAsFlow.statusCode).toBe(StatusCodes.CREATED)
            expect(insertedAsActionRun.statusCode).toBe(StatusCodes.CREATED)
            const sources = await Promise.all(handleWebhook.mock.calls.map(async ([{ data }]) => JSON.parse(JSON.stringify((await data(ctx.project.id)).body)).metadata.source))
            expect(sources).toEqual([
                { type: TableV2RecordEventSourceType.API_KEY, apiKeyId: apiKey.id },
                { type: TableV2RecordEventSourceType.FLOW, flowId: flow.id, flowRunId },
                { type: TableV2RecordEventSourceType.ACTION_RUN },
            ])
        })

        it('refuses a flow of another project, and deletes a webhook', async () => {
            const ctx = await createTestContext(app!)
            const other = await createTestContext(app!)
            const query = { projectId: ctx.project.id }
            await setupTable(ctx)
            const ownFlow = createMockFlow({ projectId: ctx.project.id })
            const foreignFlow = createMockFlow({ projectId: other.project.id })
            await db.save('flow', [ownFlow, foreignFlow])

            const refused = await ctx.post('/v1/tables-v2/orders/webhooks', { events: [TableWebhookEventType.RECORD_CREATED], flowId: foreignFlow.id }, { query })
            const created = await ctx.post('/v1/tables-v2/orders/webhooks', { events: [TableWebhookEventType.RECORD_DELETED], flowId: ownFlow.id }, { query })
            const deleted = await ctx.delete(`/v1/tables-v2/orders/webhooks/${created.json().id}`, query)
            const deletedAgain = await ctx.delete(`/v1/tables-v2/orders/webhooks/${created.json().id}`, query)

            expect(refused.statusCode).toBe(StatusCodes.NOT_FOUND)
            expect(deleted.statusCode).toBe(StatusCodes.NO_CONTENT)
            expect(deletedAgain.statusCode).toBe(StatusCodes.NOT_FOUND)
        })
    })
})

async function setupTable(ctx: TestContext): Promise<{ name: string, amount: string }> {
    const query = { projectId: ctx.project.id }
    await ctx.post('/v1/tables-v2', { name: 'Orders', externalId: 'orders' }, { query })
    await ctx.post('/v1/tables-v2/orders/fields', { name: 'Name', type: FieldType.TEXT, externalId: 'name' }, { query })
    await ctx.post('/v1/tables-v2/orders/fields', { name: 'Amount', type: FieldType.NUMBER, externalId: 'amount' }, { query })
    return { name: 'name', amount: 'amount' }
}

const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

function externalIdsOf(response: { json: () => { data: { externalId: string }[] } }): string[] {
    return response.json().data.map((table) => table.externalId)
}
