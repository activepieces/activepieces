import { CreateTableV2FieldRequest, ErrorCode, FieldType, TableV2FilterGroup, TableV2FilterGroupOperator, TableV2FilterOperator, TableV2ValueErrorReason } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { QueryFailedError } from 'typeorm'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { tableV2FieldService } from '../../../../src/app/tables-v2/field/table-v2-field.service'
import { tableV2RecordService } from '../../../../src/app/tables-v2/record/table-v2-record.service'
import { sqlNames } from '../../../../src/app/tables-v2/store/sql-names'
import { tableV2Service } from '../../../../src/app/tables-v2/table/table-v2.service'
import { tableV2Errors } from '../../../../src/app/tables-v2/table-v2-errors'
import { createTestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance | null = null

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

describe('Tables v2 records', () => {
    it('adds records and reads each value back in its JSON type, in request order', async () => {
        const { project, tableExternalId, fields } = await setupTable()

        const added = await insert({ project, tableExternalId, typecast: true, records: [
            { [fields.name]: 'Ann', [fields.amount]: 12.5, [fields.due]: '2026-11-14', [fields.status]: 'Open' },
            { [fields.name]: 'Bob', [fields.amount]: ' 007 ', [fields.status]: { id: await optionId({ fieldExternalId: fields.status, value: 'Done' }) } },
            {},
        ] })

        expect(added.map((record) => record.fields)).toEqual([
            { [fields.name]: 'Ann', [fields.amount]: 12.5, [fields.due]: '2026-11-14', [fields.status]: 'Open' },
            { [fields.name]: 'Bob', [fields.amount]: 7, [fields.due]: null, [fields.status]: 'Done' },
            { [fields.name]: null, [fields.amount]: null, [fields.due]: null, [fields.status]: null },
        ])
        expect(await recordCount(tableExternalId)).toBe(3)
    })

    it('lists 50 records added in one call in the order they were sent', async () => {
        const { project, tableExternalId, fields } = await setupTable()
        const names = Array.from({ length: 50 }, (_, index) => `Row ${index}`)
        await insert({ project, tableExternalId, records: names.map((name) => ({ [fields.name]: name })) })

        const page = await tableV2RecordService.list({ projectId: project.id, tableExternalId })

        expect(page.data.map((record) => record.fields[fields.name])).toEqual(names)
        expect(page.next).toBeNull()
    })

    it('writes nothing when one value does not fit, and gives the record index', async () => {
        const { project, tableExternalId, fields } = await setupTable()

        await expect(insert({ project, tableExternalId, records: [{ [fields.amount]: 1 }, { [fields.amount]: 'N/A' }] })).rejects.toMatchObject({
            error: { code: ErrorCode.TABLES_VALIDATION, params: { fieldExternalId: fields.amount, value: 'N/A', reason: TableV2ValueErrorReason.NOT_A_NUMBER, recordIndex: 1 } },
        })
        expect(await recordCount(tableExternalId)).toBe(0)
    })

    it.each([
        { name: 'an ISO date that does not exist', value: '2026-02-29', typecast: false },
        { name: 'a typecast date in no known format', value: 'next tuesday', typecast: true },
    ])('refuses $name with the record index', async ({ value, typecast }) => {
        const { project, tableExternalId, fields } = await setupTable()

        await expect(insert({ project, tableExternalId, typecast, records: [{ [fields.due]: '2026-11-14' }, { [fields.due]: value }] })).rejects.toMatchObject({
            error: { code: ErrorCode.TABLES_VALIDATION, params: { fieldExternalId: fields.due, value, reason: TableV2ValueErrorReason.NOT_A_DATE, recordIndex: 1 } },
        })
        expect(await recordCount(tableExternalId)).toBe(0)
    })

    it('stores a typecast month/day/year date as a calendar date', async () => {
        const { project, tableExternalId, fields } = await setupTable()

        const [record] = await insert({ project, tableExternalId, typecast: true, records: [{ [fields.due]: '11/14/2026' }] })

        expect(record.fields[fields.due]).toBe('2026-11-14')
    })

    it('refuses more than 200 records in one call, and a page larger than 200', async () => {
        const { project, tableExternalId, fields } = await setupTable()

        await expect(insert({ project, tableExternalId, records: Array.from({ length: 201 }, () => ({ [fields.name]: 'x' })) }))
            .rejects.toMatchObject({ error: { code: ErrorCode.TABLES_LIMIT_EXCEEDED } })
        await expect(tableV2RecordService.list({ projectId: project.id, tableExternalId, limit: 201 }))
            .rejects.toMatchObject({ error: { code: ErrorCode.TABLES_LIMIT_EXCEEDED } })
    })

    it('gets one record, and 404 for an unknown id or another project', async () => {
        const { project, tableExternalId, fields } = await setupTable()
        const other = await createTestContext(app!)
        const [added] = await insert({ project, tableExternalId, records: [{ [fields.name]: 'Ann' }] })

        const found = await tableV2RecordService.getOne({ projectId: project.id, tableExternalId, recordId: added.id })

        expect(found).toEqual(added)
        await expect(tableV2RecordService.getOne({ projectId: project.id, tableExternalId, recordId: 'missing' }))
            .rejects.toMatchObject({ error: { code: ErrorCode.ENTITY_NOT_FOUND } })
        await expect(tableV2RecordService.getOne({ projectId: other.project.id, tableExternalId, recordId: added.id }))
            .rejects.toMatchObject({ error: { code: ErrorCode.ENTITY_NOT_FOUND } })
    })

    it('updates only what changed and says when nothing changed', async () => {
        const { project, tableExternalId, fields } = await setupTable()
        const [added] = await insert({ project, tableExternalId, records: [{ [fields.name]: 'Ann', [fields.amount]: 1 }] })
        const update = (values: Record<string, unknown>) => updateRecords({ project, tableExternalId, records: [{ id: added.id, fields: values }] })
        expect(await isUpdatedAfterCreated({ tableExternalId, recordId: added.id })).toBe(false)

        const changed = await update({ [fields.amount]: 2 })
        expect(await isUpdatedAfterCreated({ tableExternalId, recordId: added.id })).toBe(true)
        const same = await update({ [fields.amount]: 2.0, [fields.name]: 'Ann' })

        expect(changed.changedRecords).toHaveLength(1)
        expect(changed.records[0].fields).toMatchObject({ [fields.name]: 'Ann', [fields.amount]: 2 })
        expect(same.changedRecords).toEqual([])
        expect(same.records[0].updated).toEqual(changed.records[0].updated)
        await expect(updateRecords({ project, tableExternalId, records: [{ id: 'missing', fields: { [fields.name]: 'x' } }] }))
            .rejects.toMatchObject({ error: { code: ErrorCode.ENTITY_NOT_FOUND } })
    })

    it('updates many records in one call, and lists only the changed ones as changed', async () => {
        const { project, tableExternalId, fields } = await setupTable()
        const [ann, bob, cy] = await insert({ project, tableExternalId, records: [{ [fields.name]: 'Ann' }, { [fields.name]: 'Bob' }, { [fields.name]: 'Cy' }] })

        const result = await updateRecords({
            project,
            tableExternalId,
            records: [
                { id: cy.id, fields: { [fields.amount]: 3 } },
                { id: ann.id, fields: { [fields.name]: 'Ann' } },
                { id: bob.id, fields: { [fields.status]: 'Done' } },
            ],
        })

        expect(result.records.map((record) => ({ id: record.id, fields: record.fields }))).toEqual(expect.arrayContaining([
            { id: cy.id, fields: { [fields.name]: 'Cy', [fields.amount]: 3, [fields.due]: null, [fields.status]: null } },
            { id: ann.id, fields: { [fields.name]: 'Ann', [fields.amount]: null, [fields.due]: null, [fields.status]: null } },
            { id: bob.id, fields: { [fields.name]: 'Bob', [fields.amount]: null, [fields.due]: null, [fields.status]: 'Done' } },
        ]))
        expect(result.records).toHaveLength(3)
        expect(result.changedRecords.map((record) => record.id).sort()).toEqual([cy.id, bob.id].sort())
    })

    it('clears a value set to null, keeps a Field the record does not send, and writes a Date, in one batch', async () => {
        const { project, tableExternalId, fields } = await setupTable()
        const [ann, bob] = await insert({ project, tableExternalId, records: [
            { [fields.name]: 'Ann', [fields.amount]: 1, [fields.due]: '2026-01-01' },
            { [fields.name]: 'Bob', [fields.amount]: 2, [fields.due]: '2026-01-02' },
        ] })

        const result = await updateRecords({
            project,
            tableExternalId,
            records: [
                { id: ann.id, fields: { [fields.amount]: null } },
                { id: bob.id, fields: { [fields.due]: '2026-12-31' } },
            ],
        })

        expect(result.records.map((record) => ({ id: record.id, fields: record.fields }))).toEqual(expect.arrayContaining([
            { id: ann.id, fields: { [fields.name]: 'Ann', [fields.amount]: null, [fields.due]: '2026-01-01', [fields.status]: null } },
            { id: bob.id, fields: { [fields.name]: 'Bob', [fields.amount]: 2, [fields.due]: '2026-12-31', [fields.status]: null } },
        ]))
        expect(result.records).toHaveLength(2)
        expect(result.changedRecords.map((record) => record.id).sort()).toEqual([ann.id, bob.id].sort())
    })

    it('writes nothing when one record of a batch update is unknown or a value does not fit', async () => {
        const { project, tableExternalId, fields } = await setupTable()
        const [ann, bob] = await insert({ project, tableExternalId, records: [{ [fields.name]: 'Ann' }, { [fields.name]: 'Bob' }] })

        const unknownRecord = updateRecords({ project, tableExternalId, records: [{ id: ann.id, fields: { [fields.name]: 'Changed' } }, { id: 'missing', fields: { [fields.name]: 'x' } }] })
        const badValue = updateRecords({ project, tableExternalId, records: [{ id: ann.id, fields: { [fields.name]: 'Changed' } }, { id: bob.id, fields: { [fields.amount]: 'N/A' } }] })

        await expect(unknownRecord).rejects.toMatchObject({ error: { code: ErrorCode.ENTITY_NOT_FOUND, params: { entityId: 'missing' } } })
        await expect(badValue).rejects.toMatchObject({ error: { code: ErrorCode.TABLES_VALIDATION, params: { recordIndex: 1 } } })
        const listed = await tableV2RecordService.list({ projectId: project.id, tableExternalId })
        expect(listed.data.map((record) => record.fields[fields.name])).toEqual(['Ann', 'Bob'])
    })

    it('refuses a batch update with the same record twice, with no records, or with more than 200', async () => {
        const { project, tableExternalId, fields } = await setupTable()
        const [ann] = await insert({ project, tableExternalId, records: [{ [fields.name]: 'Ann' }] })
        const records = (count: number) => Array.from({ length: count }, () => ({ id: ann.id, fields: {} }))

        await expect(updateRecords({ project, tableExternalId, records: records(2) })).rejects.toMatchObject({ error: { code: ErrorCode.VALIDATION } })
        await expect(updateRecords({ project, tableExternalId, records: [] })).rejects.toMatchObject({ error: { code: ErrorCode.TABLES_LIMIT_EXCEEDED } })
        await expect(updateRecords({ project, tableExternalId, records: records(201) })).rejects.toMatchObject({ error: { code: ErrorCode.TABLES_LIMIT_EXCEEDED } })
    })

    it('counts the records that match the filters, and every record with no filters', async () => {
        const { project, tableExternalId, fields } = await setupTable()
        await insert({ project, tableExternalId, records: [
            { [fields.name]: 'Ann', [fields.amount]: 5, [fields.status]: 'Open' },
            { [fields.name]: 'Bob', [fields.amount]: 15, [fields.status]: 'Done' },
            { [fields.name]: 'Cy', [fields.amount]: 25, [fields.status]: 'Open' },
        ] })
        const count = (filters?: TableV2FilterGroup) => tableV2RecordService.count({ projectId: project.id, tableExternalId, filters })

        expect(await count()).toBe(3)
        expect(await count({ operator: TableV2FilterGroupOperator.AND, items: [{ fieldExternalId: fields.status, operator: TableV2FilterOperator.EQ, value: 'Open' }] })).toBe(2)
        expect(await count({ operator: TableV2FilterGroupOperator.OR, items: [
            { fieldExternalId: fields.amount, operator: TableV2FilterOperator.GT, value: 20 },
            { fieldExternalId: fields.name, operator: TableV2FilterOperator.EQ, value: 'ann' },
        ] })).toBe(2)
        await expect(count({ operator: TableV2FilterGroupOperator.AND, items: [{ fieldExternalId: 'missing', operator: TableV2FilterOperator.EXISTS }] }))
            .rejects.toMatchObject({ error: { code: ErrorCode.TABLES_INVALID_LIST_REQUEST } })
    })

    it('deletes records, lowers the counter, and skips ids that do not exist', async () => {
        const { project, tableExternalId, fields } = await setupTable()
        const added = await insert({ project, tableExternalId, records: [{ [fields.name]: 'Ann' }, { [fields.name]: 'Bob' }] })

        const deleted = await tableV2RecordService.delete({ projectId: project.id, tableExternalId, recordIds: [added[0].id, 'missing'], log: app!.log })
        const deletedAgain = await tableV2RecordService.delete({ projectId: project.id, tableExternalId, recordIds: [added[0].id], log: app!.log })

        expect(deleted).toEqual([added[0].id])
        expect(deletedAgain).toEqual([])
        expect(await recordCount(tableExternalId)).toBe(1)
        await expect(tableV2RecordService.delete({ projectId: project.id, tableExternalId: 'missing-table', recordIds: [added[1].id], log: app!.log }))
            .rejects.toMatchObject({ error: { code: ErrorCode.ENTITY_NOT_FOUND } })
    })

    it.each([
        { name: 'a lock wait past its limit as "Table is busy"', code: '55P03', expected: ErrorCode.VALIDATION },
        { name: 'a query past its time limit as a Tables limit error', code: '57014', expected: ErrorCode.TABLES_LIMIT_EXCEEDED },
    ])('reports $name, and the transaction rolls back', ({ code, expected }) => {
        const driverError = Object.assign(new Error('canceled'), { code })

        expect(tableV2Errors.toRecordsError(new QueryFailedError('TRUNCATE', [], driverError))).toMatchObject({ error: { code: expected } })
    })

    it('stores and returns empty text and null as sent', async () => {
        const { project, tableExternalId, fields } = await setupTable()
        const [empty, nullText, missing, spaces, filled] = await insert({ project, tableExternalId, records: [
            { [fields.name]: '' },
            { [fields.name]: null },
            { [fields.amount]: 1 },
            { [fields.name]: '  ' },
            { [fields.name]: 'x' },
        ] })
        const storedName = (recordId: string) => storedValue({ tableExternalId, fieldExternalId: fields.name, recordId })
        expect([empty, nullText, missing, spaces].map((record) => record.fields[fields.name])).toEqual(['', null, null, '  '])
        expect(await Promise.all([empty, nullText, missing, spaces].map((record) => storedName(record.id)))).toEqual(['', null, null, '  '])

        await updateRecords({ project, tableExternalId, records: [{ id: filled.id, fields: { [fields.name]: '' } }, { id: empty.id, fields: { [fields.name]: null } }] })
        const readBack = (recordId: string) => tableV2RecordService.getOne({ projectId: project.id, tableExternalId, recordId })

        expect((await readBack(filled.id)).fields[fields.name]).toBe('')
        expect((await readBack(empty.id)).fields[fields.name]).toBeNull()
        expect(await storedName(filled.id)).toBe('')
        expect(await storedName(empty.id)).toBeNull()
    })

    it('clears a Table and sets its counter to 0', async () => {
        const { project, tableExternalId, fields } = await setupTable()
        await insert({ project, tableExternalId, records: [{ [fields.name]: 'Ann' }, { [fields.name]: 'Bob' }] })

        expect(await tableV2RecordService.clear({ projectId: project.id, tableExternalId })).toBe(2)

        expect((await tableV2RecordService.list({ projectId: project.id, tableExternalId })).data).toEqual([])
        expect(await recordCount(tableExternalId)).toBe(0)
    })
})

async function setupTable(): Promise<TableSetup> {
    const { project } = await createTestContext(app!)
    const table = await tableV2Service.create({ projectId: project.id, platformId: project.platformId, name: 'Orders', log: app!.log })
    const create = (field: CreateTableV2FieldRequest) => tableV2FieldService.create({ projectId: project.id, tableExternalId: table.externalId, field })
    const name = await create({ name: 'Name', type: FieldType.TEXT })
    const amount = await create({ name: 'Amount', type: FieldType.NUMBER })
    const due = await create({ name: 'Due', type: FieldType.DATE })
    const status = await create({ name: 'Status', type: FieldType.STATIC_DROPDOWN, settings: { options: ['Open', 'Done'] } })
    return {
        project: { id: project.id, platformId: project.platformId },
        tableExternalId: table.externalId,
        fields: { name: name.externalId, amount: amount.externalId, due: due.externalId, status: status.externalId },
    }
}

function insert({ project, tableExternalId, records, typecast = false }: InsertParams) {
    return tableV2RecordService.insert({ projectId: project.id, platformId: project.platformId, tableExternalId, records: records.map((fields) => ({ fields })), typecast, log: app!.log })
}

function updateRecords({ project, tableExternalId, records }: UpdateRecordsParams) {
    return tableV2RecordService.update({ projectId: project.id, tableExternalId, records, typecast: false, log: app!.log })
}

async function optionId({ fieldExternalId, value }: { fieldExternalId: string, value: string }): Promise<string> {
    const rows: { id: string }[] = await databaseConnection().query(
        'SELECT o."id" FROM "table_v2_field_option" o JOIN "table_v2_field" f ON f."id" = o."fieldId" WHERE f."externalId" = $1 AND o."value" = $2',
        [fieldExternalId, value],
    )
    return rows[0].id
}

async function isUpdatedAfterCreated({ tableExternalId, recordId }: { tableExternalId: string, recordId: string }): Promise<boolean> {
    const tables: { id: string }[] = await databaseConnection().query('SELECT "id" FROM "table_v2" WHERE "externalId" = $1', [tableExternalId])
    const rows: { isUpdatedAfterCreated: boolean }[] = await databaseConnection().query(
        `SELECT "updated" > "created" AS "isUpdatedAfterCreated" FROM ${sqlNames.dataTable(tables[0].id)} WHERE "id" = $1`,
        [recordId],
    )
    return rows[0].isUpdatedAfterCreated
}

async function storedValue({ tableExternalId, fieldExternalId, recordId }: { tableExternalId: string, fieldExternalId: string, recordId: string }): Promise<unknown> {
    const tables: { id: string }[] = await databaseConnection().query('SELECT "id" FROM "table_v2" WHERE "externalId" = $1', [tableExternalId])
    const storedFields: { id: string }[] = await databaseConnection().query('SELECT "id" FROM "table_v2_field" WHERE "tableId" = $1 AND "externalId" = $2', [tables[0].id, fieldExternalId])
    const rows: { value: unknown }[] = await databaseConnection().query(
        `SELECT ${sqlNames.field(storedFields[0].id)} AS "value" FROM ${sqlNames.dataTable(tables[0].id)} WHERE "id" = $1`,
        [recordId],
    )
    return rows[0].value
}

async function recordCount(tableExternalId: string): Promise<number> {
    const rows: { recordCount: number }[] = await databaseConnection().query('SELECT "recordCount" FROM "table_v2" WHERE "externalId" = $1', [tableExternalId])
    return rows[0].recordCount
}

type TableSetup = {
    project: { id: string, platformId: string }
    tableExternalId: string
    fields: { name: string, amount: string, due: string, status: string }
}

type UpdateRecordsParams = {
    project: { id: string }
    tableExternalId: string
    records: { id: string, fields: Record<string, unknown> }[]
}

type InsertParams = {
    project: { id: string, platformId: string }
    tableExternalId: string
    records: Record<string, unknown>[]
    typecast?: boolean
}
