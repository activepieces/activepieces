import { apId, ErrorCode, FieldType, TABLE_V2_OPTION_LIMITS, TableV2FieldResponse, TableV2FilterOperator, TableV2Record } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { system } from '../../../../src/app/helper/system/system'
import { AppSystemProp } from '../../../../src/app/helper/system/system-props'
import { tableV2RecordEvents } from '../../../../src/app/tables-v2/record/table-v2-record-events'
import { sqlNames } from '../../../../src/app/tables-v2/store/sql-names'
import { tableV2Cleanup } from '../../../../src/app/tables-v2/table/table-v2-cleanup'
import { createServiceContext, createTestContext, TestContext } from '../../../helpers/test-context'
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

describe('Tables v2 undo support', () => {
    describe('Field soft delete', () => {
        it('hides a deleted Field from the Field list and the records, and restore brings it back with its values and position', async () => {
            const ctx = await setupFieldTable()

            const deleted = await ctx.delete('/v1/tables-v2/orders/fields/b', query(ctx))

            expect(deleted.statusCode).toBe(StatusCodes.NO_CONTENT)
            expect((await listFields(ctx)).map((field) => field.externalId)).toEqual(['a', 'c'])
            expect(Object.keys((await listRecords(ctx))[0].fields)).toEqual(['a', 'c'])

            const restored = await ctx.post('/v1/tables-v2/orders/fields/b/restore', undefined, { query: query(ctx) })

            expect(restored.statusCode).toBe(StatusCodes.OK)
            expect(restored.json()).toMatchObject({ externalId: 'b', position: 1 })
            expect((await listFields(ctx)).map((field) => [field.externalId, field.position])).toEqual([['a', 0], ['b', 1], ['c', 2]])
            expect((await listRecords(ctx))[0].fields).toEqual({ a: 'x', b: 'y', c: 'z' })
        })

        it('clamps the old position to the Fields that are left', async () => {
            const ctx = await setupFieldTable()
            await ctx.delete('/v1/tables-v2/orders/fields/c', query(ctx))
            await ctx.delete('/v1/tables-v2/orders/fields/b', query(ctx))
            await ctx.delete('/v1/tables-v2/orders/fields/a', query(ctx))
            await ctx.post('/v1/tables-v2/orders/fields', { name: 'D', type: FieldType.TEXT, externalId: 'd' }, { query: query(ctx) })

            const restored = await ctx.post('/v1/tables-v2/orders/fields/c/restore', undefined, { query: query(ctx) })

            expect(restored.json()).toMatchObject({ externalId: 'c', position: 1 })
            expect((await listFields(ctx)).map((field) => [field.externalId, field.position])).toEqual([['d', 0], ['c', 1]])
        })

        it('puts the Fields back in their old order when several deletes are undone, last first', async () => {
            const ctx = await setupFieldTable()
            await ctx.delete('/v1/tables-v2/orders/fields/a', query(ctx))
            await ctx.delete('/v1/tables-v2/orders/fields/b', query(ctx))

            await ctx.post('/v1/tables-v2/orders/fields/b/restore', undefined, { query: query(ctx) })
            await ctx.post('/v1/tables-v2/orders/fields/a/restore', undefined, { query: query(ctx) })

            expect((await listFields(ctx)).map((field) => [field.externalId, field.position])).toEqual([['a', 0], ['b', 1], ['c', 2]])
        })

        it('fails to restore an unknown Field or a Field that is not deleted', async () => {
            const ctx = await setupFieldTable()

            const restoreOfUnknownField = await ctx.post('/v1/tables-v2/orders/fields/nope/restore', undefined, { query: query(ctx) })
            const restoreOfNonSoftDeletedField = await ctx.post('/v1/tables-v2/orders/fields/a/restore', undefined, { query: query(ctx) })

            expect(restoreOfUnknownField.statusCode).toBe(StatusCodes.NOT_FOUND)
            expect(restoreOfNonSoftDeletedField.statusCode).toBe(StatusCodes.NOT_FOUND)
        })

        it('refuses to restore with an API key', async () => {
            const ctx = await setupFieldTable()
            const service = await createServiceContext(app!, ctx)
            await ctx.delete('/v1/tables-v2/orders/fields/b', query(ctx))

            const response = await service.post('/v1/tables-v2/orders/fields/b/restore', undefined, { query: query(ctx) })

            expect(response.statusCode).toBe(StatusCodes.FORBIDDEN)
            expect((await listFields(ctx)).map((field) => field.externalId)).toEqual(['a', 'c'])
        })

        it('lets a new Field reuse the external id of a deleted one, and then refuses to restore the old one', async () => {
            const ctx = await setupFieldTable()
            await ctx.delete('/v1/tables-v2/orders/fields/b', query(ctx))

            const created = await ctx.post('/v1/tables-v2/orders/fields', { name: 'New B', type: FieldType.TEXT, externalId: 'b' }, { query: query(ctx) })
            const restored = await ctx.post('/v1/tables-v2/orders/fields/b/restore', undefined, { query: query(ctx) })

            expect(created.statusCode).toBe(StatusCodes.CREATED)
            expect(restored.statusCode).not.toBe(StatusCodes.OK)
            expect(restored.json().code).toBe(ErrorCode.VALIDATION)
            expect((await listFields(ctx)).map((field) => field.name)).toEqual(['A', 'C', 'New B'])
        })

        it('restores the most recently deleted Field of an external id', async () => {
            const ctx = await setupFieldTable()
            await ctx.delete('/v1/tables-v2/orders/fields/b', query(ctx))
            await ctx.post('/v1/tables-v2/orders/fields', { name: 'Second B', type: FieldType.TEXT, externalId: 'b' }, { query: query(ctx) })
            await ctx.delete('/v1/tables-v2/orders/fields/b', query(ctx))

            const restored = await ctx.post('/v1/tables-v2/orders/fields/b/restore', undefined, { query: query(ctx) })

            expect(restored.json()).toMatchObject({ externalId: 'b', name: 'Second B' })
        })

        it('does not count deleted Fields toward the Field limit, but counts a restore', async () => {
            const ctx = await setupFieldTable()
            const original = system.getNumberOrThrow.bind(system)
            vi.spyOn(system, 'getNumberOrThrow').mockImplementation((prop) => prop === AppSystemProp.MAX_FIELDS_PER_TABLE ? 3 : original(prop))
            await ctx.delete('/v1/tables-v2/orders/fields/b', query(ctx))

            const created = await ctx.post('/v1/tables-v2/orders/fields', { name: 'D', type: FieldType.TEXT, externalId: 'd' }, { query: query(ctx) })
            const restored = await ctx.post('/v1/tables-v2/orders/fields/b/restore', undefined, { query: query(ctx) })

            expect(created.statusCode).toBe(StatusCodes.CREATED)
            expect(created.json().position).toBe(2)
            expect(restored.statusCode).not.toBe(StatusCodes.OK)
            expect(restored.json().code).toBe(ErrorCode.VALIDATION)
        })

        it('drops the column and the row of a Field deleted more than 3 days ago, and keeps a newer one', async () => {
            const ctx = await setupFieldTable()
            const [a, b, c] = await listFields(ctx)
            const tableId = await tableIdOf(ctx)
            await ctx.delete('/v1/tables-v2/orders/fields/b', query(ctx))
            await ctx.delete('/v1/tables-v2/orders/fields/c', query(ctx))
            await databaseConnection().query('UPDATE "table_v2_field" SET "deleted" = now() - interval \'4 days\' WHERE "id" = $1', [b.id])

            await tableV2Cleanup(app!.log).run()

            expect(await columnNames(tableId)).toEqual(expect.arrayContaining([`c_${a.id}`, `c_${c.id}`]))
            expect(await columnNames(tableId)).not.toContain(`c_${b.id}`)
            const rows: { id: string }[] = await databaseConnection().query('SELECT "id" FROM "table_v2_field" WHERE "tableId" = $1', [tableId])
            expect(rows.map((row) => row.id).sort()).toEqual([a.id, c.id].sort())
            const restored = await ctx.post('/v1/tables-v2/orders/fields/c/restore', undefined, { query: query(ctx) })
            expect(restored.statusCode).toBe(StatusCodes.OK)
        })

        it('hides the restore route from the OpenAPI document', async () => {
            const response = await app!.inject({ method: 'GET', url: '/api/v1/docs' })

            const paths = Object.keys(response.json().paths)
            expect(paths).toContain('/v1/tables-v2/{tableExternalId}/fields/{fieldExternalId}')
            expect(paths).not.toContain('/v1/tables-v2/{tableExternalId}/fields/{fieldExternalId}/restore')
        })
    })

    describe('Dropdown option soft delete', () => {
        it('reads a cell of a deleted option as empty, and matches it with is empty but not with is not empty', async () => {
            const ctx = await setupDropdownTable()
            const done = optionIdOf({ status: await getStatus(ctx), value: 'Done' })

            await removeOption({ ctx, optionId: done })

            expect((await listRecords(ctx)).map((record) => record.fields.status)).toEqual(['Open', null, 'Later', null])
            expect(await namesWhere({ ctx, operator: TableV2FilterOperator.NOT_EXISTS })).toEqual(['bob', 'dan'])
            expect(await namesWhere({ ctx, operator: TableV2FilterOperator.EXISTS })).toEqual(['ann', 'carl'])
            expect(await namesWhere({ ctx, operator: TableV2FilterOperator.NEQ, value: 'Open' })).toEqual(['bob', 'carl', 'dan'])
            expect(await namesWhere({ ctx, operator: TableV2FilterOperator.EQ, value: 'Done' })).toEqual([])
            const sorted = await ctx.post('/v1/tables-v2/orders/records/list', { sort: [{ fieldExternalId: 'status', order: 'ASC' }] }, { query: query(ctx) })
            expect(sorted.json().data.map((record: TableV2Record) => record.fields.name)).toEqual(['ann', 'carl', 'bob', 'dan'])
        })

        it('does not list a deleted option in the Field', async () => {
            const ctx = await setupDropdownTable()

            await removeOption({ ctx, optionId: optionIdOf({ status: await getStatus(ctx), value: 'Done' }) })

            expect(optionValues(await getStatus(ctx))).toEqual(['Open', 'Later'])
        })

        it('restores a deleted option by id for a signed-in user, with its cells', async () => {
            const ctx = await setupDropdownTable()
            const status = await getStatus(ctx)
            const done = optionIdOf({ status, value: 'Done' })
            await removeOption({ ctx, optionId: done })

            const restored = await updateOptions({
                ctx,
                options: [{ id: optionIdOf({ status, value: 'Open' }), value: 'Open' }, { id: done, value: 'Finished', color: null }, { id: optionIdOf({ status, value: 'Later' }), value: 'Later' }],
            })

            expect(restored.statusCode).toBe(StatusCodes.OK)
            expect(optionValues(restored.json())).toEqual(['Open', 'Finished', 'Later'])
            expect((await listRecords(ctx)).map((record) => record.fields.status)).toEqual(['Open', 'Finished', 'Later', 'Finished'])
        })

        it('refuses to restore an option by id with an API key', async () => {
            const ctx = await setupDropdownTable()
            const service = await createServiceContext(app!, ctx)
            const done = optionIdOf({ status: await getStatus(ctx), value: 'Done' })
            await removeOption({ ctx, optionId: done })

            const response = await updateOptions({ ctx: service, options: [{ id: done, value: 'Done' }] })

            expect(response.statusCode).toBe(StatusCodes.FORBIDDEN)
            expect(response.json().params.message).toBe('Only signed-in users can choose the id of an option.')
            expect(optionValues(await getStatus(ctx))).toEqual(['Open', 'Later'])
        })

        it('creates an option with the id a signed-in user sends', async () => {
            const ctx = await setupDropdownTable()
            const status = await getStatus(ctx)
            const id = apId()

            const response = await updateOptions({ ctx, options: [...keptOptionsOf(status), { id, value: 'Blocked', color: null }] })

            expect(response.statusCode).toBe(StatusCodes.OK)
            expect(optionIdOf({ status: response.json(), value: 'Blocked' })).toBe(id)
            expect(optionIdOf({ status: await getStatus(ctx), value: 'Blocked' })).toBe(id)
        })

        it('refuses a new option id from an API key, and still lets it keep the options by id', async () => {
            const ctx = await setupDropdownTable()
            const service = await createServiceContext(app!, ctx)
            const status = await getStatus(ctx)

            const refused = await updateOptions({ ctx: service, options: [...keptOptionsOf(status), { id: apId(), value: 'Blocked' }] })
            const accepted = await updateOptions({ ctx: service, options: [...keptOptionsOf(status), { value: 'Blocked' }] })

            expect(refused.statusCode).toBe(StatusCodes.FORBIDDEN)
            expect(refused.json().params.message).toBe('Only signed-in users can choose the id of an option.')
            expect(accepted.statusCode).toBe(StatusCodes.OK)
            expect(optionValues(accepted.json())).toEqual(['Open', 'Done', 'Later', 'Blocked'])
        })

        it('refuses a new option id that is not a server id format', async () => {
            const ctx = await setupDropdownTable()

            const response = await updateOptions({ ctx, options: [...keptOptionsOf(await getStatus(ctx)), { id: 'short', value: 'Blocked' }] })

            expect(response.statusCode).toBe(StatusCodes.CONFLICT)
            expect(response.json().params.message).toBe('Option short is not an option of this Field.')
            expect(optionValues(await getStatus(ctx))).toEqual(['Open', 'Done', 'Later'])
        })

        it('answers an API key with 409, not 403, for an option id that is not a server id format', async () => {
            const ctx = await setupDropdownTable()
            const service = await createServiceContext(app!, ctx)

            const response = await updateOptions({ ctx: service, options: [...keptOptionsOf(await getStatus(ctx)), { id: 'short', value: 'Blocked' }] })

            expect(response.statusCode).toBe(StatusCodes.CONFLICT)
            expect(response.json().params.message).toBe('Option short is not an option of this Field.')
            expect(optionValues(await getStatus(ctx))).toEqual(['Open', 'Done', 'Later'])
        })

        it('refuses a new option id that a live option of another Field has, and changes nothing', async () => {
            const ctx = await setupDropdownTable()
            await ctx.post('/v1/tables-v2/orders/fields', { name: 'Other', type: FieldType.STATIC_DROPDOWN, externalId: 'other', settings: { options: ['Z'] } }, { query: query(ctx) })
            const otherOption = optionIdOf({ status: await fieldOf({ ctx, externalId: 'other' }), value: 'Z' })
            const status = await getStatus(ctx)

            const response = await updateOptions({ ctx, options: [...keptOptionsOf(status).slice(1), { id: otherOption, value: 'Z' }] })

            expect(response.statusCode).toBe(StatusCodes.CONFLICT)
            expect(response.json().params.message).toBe('This option id is already used by another Field.')
            expect(optionValues(await getStatus(ctx))).toEqual(['Open', 'Done', 'Later'])
            expect(optionIdOf({ status: await fieldOf({ ctx, externalId: 'other' }), value: 'Z' })).toBe(otherOption)
        })

        it('refuses an option id of another Field even for a signed-in user', async () => {
            const ctx = await setupDropdownTable()
            await ctx.post('/v1/tables-v2/orders/fields', { name: 'Other', type: FieldType.STATIC_DROPDOWN, externalId: 'other', settings: { options: ['Z'] } }, { query: query(ctx) })
            const other = (await listFields(ctx)).find((field) => field.externalId === 'other')
            if (other === undefined) {
                throw new Error('The other Field is missing')
            }
            await ctx.post('/v1/tables-v2/orders/fields/other', { type: FieldType.STATIC_DROPDOWN, settings: { options: [] } }, { query: query(ctx) })
            const trashedOtherOption = optionIdOf({ status: other, value: 'Z' })

            const response = await updateOptions({ ctx, options: [{ id: trashedOtherOption, value: 'Z' }] })

            expect(response.statusCode).toBe(StatusCodes.CONFLICT)
            expect(response.json().params.message).toBe('This option id is already used by another Field.')
            expect(optionValues(await getStatus(ctx))).toEqual(['Open', 'Done', 'Later'])
        })

        it('fails to restore an option whose text a non-soft-deleted option already has', async () => {
            const ctx = await setupDropdownTable()
            const status = await getStatus(ctx)
            const done = optionIdOf({ status, value: 'Done' })
            const open = optionIdOf({ status, value: 'Open' })
            await removeOption({ ctx, optionId: done })

            const response = await updateOptions({ ctx, options: [{ id: open, value: 'Open' }, { id: done, value: 'open' }] })

            expect(response.statusCode).not.toBe(StatusCodes.OK)
            expect(optionValues(await getStatus(ctx))).toEqual(['Open', 'Later'])
        })

        it('makes a new option when a write with typecast has the text of a deleted option', async () => {
            const ctx = await setupDropdownTable()
            const done = optionIdOf({ status: await getStatus(ctx), value: 'Done' })
            await removeOption({ ctx, optionId: done })

            const refused = await ctx.post('/v1/tables-v2/orders/records', { records: [{ fields: { name: 'eve', status: 'Done' } }] }, { query: query(ctx) })
            const written = await ctx.post('/v1/tables-v2/orders/records', { records: [{ fields: { name: 'eve', status: 'Done' } }], typecast: true }, { query: query(ctx) })

            expect(refused.statusCode).not.toBe(StatusCodes.CREATED)
            expect(written.statusCode).toBe(StatusCodes.CREATED)
            const current = await getStatus(ctx)
            expect(optionValues(current)).toEqual(['Open', 'Later', 'Done'])
            expect(optionIdOf({ status: current, value: 'Done' })).not.toBe(done)
            expect((await listRecords(ctx)).map((record) => record.fields.status)).toEqual(['Open', null, 'Later', null, 'Done'])
        })

        it('counts deleted options toward the option limit', async () => {
            const ctx = await setupDropdownTable()
            const status = await getStatus(ctx)
            await databaseConnection().query(
                `INSERT INTO "table_v2_field_option" ("id", "fieldId", "value", "position", "deleted")
                SELECT 'trashed' || lpad(i::text, 14, '0'), $1, 'old ' || i, 100 + i, now() FROM generate_series(1, $2::int) AS i`,
                [status.id, TABLE_V2_OPTION_LIMITS.maxPerField - 3],
            )

            const refused = await ctx.post('/v1/tables-v2/orders/records', { records: [{ fields: { status: 'Brand new' } }], typecast: true }, { query: query(ctx) })

            expect(refused.statusCode).not.toBe(StatusCodes.CREATED)
            expect(refused.json().code).toBe(ErrorCode.TABLES_VALIDATION)
            const replaced = await updateOptions({ ctx, options: [{ value: 'Open' }, { value: 'Later' }, { value: 'Done' }, { value: 'Extra' }] })
            expect(replaced.statusCode).not.toBe(StatusCodes.OK)
        })

        it('removes the options deleted more than a day ago and reads their cells as empty', async () => {
            const ctx = await setupDropdownTable()
            const status = await getStatus(ctx)
            const done = optionIdOf({ status, value: 'Done' })
            const later = optionIdOf({ status, value: 'Later' })
            const tableId = await tableIdOf(ctx)
            await removeOption({ ctx, optionId: done })
            await databaseConnection().query('UPDATE "table_v2_field_option" SET "deleted" = now() - interval \'2 days\' WHERE "id" = $1', [done])

            await tableV2Cleanup(app!.log).run()

            const options: { id: string }[] = await databaseConnection().query('SELECT "id" FROM "table_v2_field_option" WHERE "fieldId" = $1', [status.id])
            expect(options.map((option) => option.id)).not.toContain(done)
            expect(options.map((option) => option.id)).toContain(later)
            const cells: { cell: string | null }[] = await databaseConnection().query(`SELECT ${sqlNames.field(status.id)} AS cell FROM ${sqlNames.dataTable(tableId)}`)
            expect(cells.map((row) => row.cell)).toContain(done)
            expect((await listRecords(ctx)).map((record) => record.fields.status)).toEqual(['Open', null, 'Later', null])
        })
    })

    describe('insert with an old record id', () => {
        it('keeps the id a signed-in user sends', async () => {
            const ctx = await setupFieldTable()
            const id = apId()

            const response = await ctx.post('/v1/tables-v2/orders/records', { records: [{ id, fields: { a: 'again' } }] }, { query: query(ctx) })

            expect(response.statusCode).toBe(StatusCodes.CREATED)
            expect(response.json().records.map((record: TableV2Record) => record.id)).toEqual([id])
            expect((await ctx.get(`/v1/tables-v2/orders/records/${id}`, query(ctx))).json().fields.a).toBe('again')
        })

        it('refuses the whole request when an id already exists, and inserts nothing', async () => {
            const ctx = await setupFieldTable()
            const existing = (await listRecords(ctx))[0]
            const send = vi.spyOn(tableV2RecordEvents, 'send').mockResolvedValue(undefined)

            const response = await ctx.post('/v1/tables-v2/orders/records', {
                records: [{ id: existing.id, fields: { a: 'overwrite' } }, { id: apId(), fields: { a: 'new' } }],
            }, { query: query(ctx) })

            expect(response.statusCode).toBe(StatusCodes.CONFLICT)
            expect(response.json().params.message).toBe('A record with this id already exists in this Table.')
            expect((await listRecords(ctx)).map((record) => record.fields.a)).toEqual(['x'])
            expect((await ctx.get('/v1/tables-v2/orders', query(ctx))).json().recordCount).toBe(1)
            expect(send).not.toHaveBeenCalled()
        })

        it('refuses the same id twice in one request as a repeat, not as an id that already exists', async () => {
            const ctx = await setupFieldTable()
            const id = apId()

            const response = await ctx.post('/v1/tables-v2/orders/records', {
                records: [{ id, fields: { a: 'first' } }, { id, fields: { a: 'second' } }],
            }, { query: query(ctx) })

            expect(response.statusCode).toBe(StatusCodes.CONFLICT)
            expect(response.json().params.message).toBe(`The record "${id}" is in the request more than once.`)
            expect((await listRecords(ctx)).map((record) => record.fields.a)).toEqual(['x'])
        })

        it('refuses an id from an API key, and still accepts a request without ids', async () => {
            const ctx = await setupFieldTable()
            const service = await createServiceContext(app!, ctx)

            const refused = await service.post('/v1/tables-v2/orders/records', { records: [{ id: apId(), fields: {} }] }, { query: query(ctx) })
            const accepted = await service.post('/v1/tables-v2/orders/records', { records: [{ fields: { a: 'n' } }] }, { query: query(ctx) })

            expect(refused.statusCode).toBe(StatusCodes.FORBIDDEN)
            expect(accepted.statusCode).toBe(StatusCodes.CREATED)
        })

        it('refuses an id that is not a server id format', async () => {
            const ctx = await setupFieldTable()

            const response = await ctx.post('/v1/tables-v2/orders/records', { records: [{ id: 'short', fields: {} }] }, { query: query(ctx) })

            expect(response.statusCode).toBe(StatusCodes.BAD_REQUEST)
        })

        it('does not show the id property in the OpenAPI document', async () => {
            const response = await app!.inject({ method: 'GET', url: '/api/v1/docs' })

            const body = response.json().paths['/v1/tables-v2/{tableExternalId}/records'].post.requestBody.content['application/json'].schema
            expect(Object.keys(body.properties.records.items.properties)).toEqual(['fields'])
            expect(body.properties.records.items.required ?? []).not.toContain('id')
        })
    })
})

function query(ctx: TestContext): { projectId: string } {
    return { projectId: ctx.project.id }
}

async function setupFieldTable(): Promise<TestContext> {
    const ctx = await createTestContext(app!)
    await ctx.post('/v1/tables-v2', { name: 'Orders', externalId: 'orders' }, { query: query(ctx) })
    for (const key of ['a', 'b', 'c']) {
        await ctx.post('/v1/tables-v2/orders/fields', { name: key.toUpperCase(), type: FieldType.TEXT, externalId: key }, { query: query(ctx) })
    }
    await ctx.post('/v1/tables-v2/orders/records', { records: [{ fields: { a: 'x', b: 'y', c: 'z' } }] }, { query: query(ctx) })
    return ctx
}

async function setupDropdownTable(): Promise<TestContext> {
    const ctx = await createTestContext(app!)
    await ctx.post('/v1/tables-v2', { name: 'Orders', externalId: 'orders' }, { query: query(ctx) })
    await ctx.post('/v1/tables-v2/orders/fields', { name: 'Name', type: FieldType.TEXT, externalId: 'name' }, { query: query(ctx) })
    await ctx.post('/v1/tables-v2/orders/fields', { name: 'Status', type: FieldType.STATIC_DROPDOWN, externalId: 'status', settings: { options: ['Open', 'Done', 'Later'] } }, { query: query(ctx) })
    const records = [{ name: 'ann', status: 'Open' }, { name: 'bob', status: 'Done' }, { name: 'carl', status: 'Later' }, { name: 'dan', status: 'Done' }]
    await ctx.post('/v1/tables-v2/orders/records', { records: records.map((fields) => ({ fields })) }, { query: query(ctx) })
    return ctx
}

async function listFields(ctx: TestContext): Promise<TableV2FieldResponse[]> {
    return (await ctx.get('/v1/tables-v2/orders/fields', query(ctx))).json()
}

async function getStatus(ctx: TestContext): Promise<TableV2FieldResponse> {
    return fieldOf({ ctx, externalId: 'status' })
}

async function fieldOf({ ctx, externalId }: { ctx: TestContext, externalId: string }): Promise<TableV2FieldResponse> {
    const field = (await listFields(ctx)).find((candidate) => candidate.externalId === externalId)
    if (field === undefined) {
        throw new Error(`The ${externalId} Field is missing`)
    }
    return field
}

function keptOptionsOf(status: TableV2FieldResponse): OptionUpdate[] {
    return status.type === FieldType.STATIC_DROPDOWN ? status.options.map((option) => ({ id: option.id, value: option.value })) : []
}

async function listRecords(ctx: TestContext): Promise<TableV2Record[]> {
    return (await ctx.post('/v1/tables-v2/orders/records/list', {}, { query: query(ctx) })).json().data
}

function optionValues(field: TableV2FieldResponse): string[] {
    return field.type === FieldType.STATIC_DROPDOWN ? field.options.map((option) => option.value) : []
}

function optionIdOf({ status, value }: { status: TableV2FieldResponse, value: string }): string {
    const option = status.type === FieldType.STATIC_DROPDOWN ? status.options.find((candidate) => candidate.value === value) : undefined
    if (option === undefined) {
        throw new Error(`The option ${value} is missing`)
    }
    return option.id
}

function updateOptions({ ctx, options }: { ctx: TestContext, options: OptionUpdate[] }): ReturnType<TestContext['post']> {
    return ctx.post('/v1/tables-v2/orders/fields/status', { type: FieldType.STATIC_DROPDOWN, settings: { options } }, { query: query(ctx) })
}

async function removeOption({ ctx, optionId }: { ctx: TestContext, optionId: string }): Promise<void> {
    const status = await getStatus(ctx)
    const kept = status.type === FieldType.STATIC_DROPDOWN ? status.options.filter((option) => option.id !== optionId) : []
    await updateOptions({ ctx, options: kept.map((option) => ({ id: option.id, value: option.value })) })
}

async function namesWhere({ ctx, operator, value }: { ctx: TestContext, operator: TableV2FilterOperator, value?: string }): Promise<unknown[]> {
    const condition = value === undefined ? { fieldExternalId: 'status', operator } : { fieldExternalId: 'status', operator, value }
    const response = await ctx.post('/v1/tables-v2/orders/records/list', { filters: { operator: 'and', items: [condition] } }, { query: query(ctx) })
    return response.json().data.map((record: TableV2Record) => record.fields.name)
}

async function tableIdOf(ctx: TestContext): Promise<string> {
    const rows: { id: string }[] = await databaseConnection().query('SELECT "id" FROM "table_v2" WHERE "projectId" = $1 AND "externalId" = \'orders\'', [ctx.project.id])
    return rows[0].id
}

async function columnNames(tableId: string): Promise<string[]> {
    const rows: { attname: string }[] = await databaseConnection().query(
        'SELECT attname FROM pg_attribute WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped',
        [sqlNames.dataTable(tableId)],
    )
    return rows.map((row) => row.attname)
}

type OptionUpdate = { id?: string, value: string, color?: null }
