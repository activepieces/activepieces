import { apId, ErrorCode, FieldType, UncategorizedFolderId } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { QueryFailedError } from 'typeorm'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { tableV2FieldService } from '../../../../src/app/tables-v2/field/table-v2-field.service'
import { sqlNames } from '../../../../src/app/tables-v2/store/sql-names'
import { tableV2Errors } from '../../../../src/app/tables-v2/table-v2-errors'
import { tableV2Service } from '../../../../src/app/tables-v2/table/table-v2.service'
import { createMockFolder } from '../../../helpers/mocks'
import { createTestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance | null = null

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

describe('Tables v2 schema', () => {
    it('makes the data table when a Table is made', async () => {
        const { project } = await createTestContext(app!)
        const table = await tableV2Service.create({ projectId: project.id, name: 'Orders', log: app!.log })

        expect(await dataTableColumns(table.id)).toEqual(['id', 'created', 'updated', 'seq'])
        expect(table.recordCount).toBe(0)
        expect(table.externalId).toHaveLength(21)
    })

    it('adds a typed column for each Field and keeps it when the Field is deleted, until the cleanup drops it', async () => {
        const { project } = await createTestContext(app!)
        const table = await tableV2Service.create({ projectId: project.id, log: app!.log, name: 'Orders' })
        const name = await tableV2FieldService.create({ projectId: project.id, tableExternalId: table.externalId, field: { name: 'Name', type: FieldType.TEXT } })
        const amount = await tableV2FieldService.create({ projectId: project.id, tableExternalId: table.externalId, field: { name: 'Amount', type: FieldType.NUMBER } })
        const due = await tableV2FieldService.create({ projectId: project.id, tableExternalId: table.externalId, field: { name: 'Due', type: FieldType.DATE } })

        expect(await dataTableColumnTypes(table.id)).toMatchObject({
            [`c_${name.id}`]: 'text',
            [`c_${amount.id}`]: 'double precision',
            [`c_${due.id}`]: 'date',
        })
        expect([name.position, amount.position, due.position]).toEqual([0, 1, 2])

        await tableV2FieldService.delete({ projectId: project.id, tableExternalId: table.externalId, fieldExternalId: amount.externalId })

        expect(Object.keys(await dataTableColumnTypes(table.id))).toContain(`c_${amount.id}`)
        const fields = await tableV2FieldService.getAll({ tableId: table.id })
        expect(fields.map((field) => field.id)).toEqual([name.id, due.id])
    })

    it('saves the options of a Dropdown Field in the order given', async () => {
        const { project } = await createTestContext(app!)
        const table = await tableV2Service.create({ projectId: project.id, name: 'Tickets', log: app!.log })
        const status = await tableV2FieldService.create({
            projectId: project.id,
            tableExternalId: table.externalId,
            field: { name: 'Status', type: FieldType.STATIC_DROPDOWN, settings: { options: ['Open', 'In progress', 'Done'] } },
        })

        const rows: { value: string, position: number }[] = await databaseConnection().query(
            'SELECT "value", "position" FROM "table_v2_field_option" WHERE "fieldId" = $1 ORDER BY "position", "id"',
            [status.id],
        )
        expect(rows).toEqual([
            { value: 'Open', position: 0 },
            { value: 'In progress', position: 1 },
            { value: 'Done', position: 2 },
        ])
    })

    it('makes a Table with its Fields, in the order given, with the options of a Dropdown Field', async () => {
        const { project } = await createTestContext(app!)
        const table = await tableV2Service.create({
            projectId: project.id,
            name: 'Orders',
            fields: [
                { name: 'Name', type: FieldType.TEXT, externalId: 'name' },
                { name: 'Amount', type: FieldType.NUMBER },
                { name: 'Status', type: FieldType.STATIC_DROPDOWN, settings: { options: ['Open', 'Done'] } },
            ],
            log: app!.log,
        })

        const fields = await tableV2FieldService.getAll({ tableId: table.id })
        expect(fields.map((field) => [field.name, field.position])).toEqual([['Name', 0], ['Amount', 1], ['Status', 2]])
        expect(fields[0].externalId).toBe('name')
        expect(await dataTableColumnTypes(table.id)).toMatchObject({
            [`c_${fields[0].id}`]: 'text',
            [`c_${fields[1].id}`]: 'double precision',
        })
        const options: { value: string }[] = await databaseConnection().query(
            'SELECT "value" FROM "table_v2_field_option" WHERE "fieldId" = $1 ORDER BY "position"',
            [fields[2].id],
        )
        expect(options.map((option) => option.value)).toEqual(['Open', 'Done'])
    })

    it('puts each Dropdown Field\'s options on that Field when the options need more than one insert', async () => {
        const { project } = await createTestContext(app!)
        const fieldCount = 14
        const optionsPerField = 1000
        const table = await tableV2Service.create({
            projectId: project.id,
            name: 'Catalog',
            fields: Array.from({ length: fieldCount }, (_, fieldIndex) => ({
                name: `Dropdown ${fieldIndex}`,
                type: FieldType.STATIC_DROPDOWN,
                settings: { options: Array.from({ length: optionsPerField }, (_, optionIndex) => `${fieldIndex}-${optionIndex}`) },
            })),
            log: app!.log,
        })

        const fields = await tableV2FieldService.getAll({ tableId: table.id })
        const optionSummaries: { fieldId: string, optionCount: string, firstValue: string, lastValue: string }[] = await databaseConnection().query(
            `SELECT "fieldId",
                    COUNT(*) AS "optionCount",
                    (array_agg("value" ORDER BY "position"))[1] AS "firstValue",
                    (array_agg("value" ORDER BY "position" DESC))[1] AS "lastValue"
             FROM "table_v2_field_option"
             WHERE "fieldId" = ANY($1)
             GROUP BY "fieldId"`,
            [fields.map((field) => field.id)],
        )
        const summaryByFieldId = new Map(optionSummaries.map((summary) => [summary.fieldId, summary]))
        expect(fields.map((field) => {
            const summary = summaryByFieldId.get(field.id)
            return [field.name, Number(summary?.optionCount), summary?.firstValue, summary?.lastValue]
        })).toEqual(Array.from({ length: fieldCount }, (_, fieldIndex) => [
            `Dropdown ${fieldIndex}`,
            optionsPerField,
            `${fieldIndex}-0`,
            `${fieldIndex}-${optionsPerField - 1}`,
        ]))
    })

    it('makes no Table when one of its Fields fails', async () => {
        const { project } = await createTestContext(app!)
        const externalId = apId()

        await expect(tableV2Service.create({
            projectId: project.id,
            name: 'Orders',
            externalId,
            fields: [
                { name: 'Name', type: FieldType.TEXT, externalId: 'same' },
                { name: 'Other Name', type: FieldType.TEXT, externalId: 'same' },
            ],
            log: app!.log,
        })).rejects.toMatchObject({ error: { code: ErrorCode.VALIDATION } })

        await expect(tableV2Service.getOneByExternalIdOrThrow({ projectId: project.id, externalId }))
            .rejects.toMatchObject({ error: { code: ErrorCode.ENTITY_NOT_FOUND } })
    })

    it('refuses a second Table with the same external id in one project', async () => {
        const { project } = await createTestContext(app!)
        await tableV2Service.create({ projectId: project.id, name: 'One', externalId: 'orders', log: app!.log })

        await expect(tableV2Service.create({ projectId: project.id, name: 'Two', externalId: 'orders', log: app!.log }))
            .rejects.toMatchObject({ error: { code: ErrorCode.VALIDATION } })
    })

    it('stores a hostile external id and name as plain text', async () => {
        const { project } = await createTestContext(app!)
        const hostile = '"; DROP TABLE "project"; --'
        const table = await tableV2Service.create({ projectId: project.id, log: app!.log, name: hostile, externalId: hostile })
        await tableV2FieldService.create({ projectId: project.id, tableExternalId: hostile, field: { name: hostile, type: FieldType.TEXT, externalId: hostile } })

        const found = await tableV2Service.getOneByExternalIdOrThrow({ projectId: project.id, externalId: hostile })
        expect(found.id).toBe(table.id)
        expect(found.name).toBe(hostile)
        const projects: unknown[] = await databaseConnection().query('SELECT "id" FROM "project" WHERE "id" = $1', [project.id])
        expect(projects).toHaveLength(1)
    })

    it('removes the Table entry on delete and keeps the data table for the cleanup job', async () => {
        const { project } = await createTestContext(app!)
        const table = await tableV2Service.create({ projectId: project.id, log: app!.log, name: 'Orders' })
        await tableV2FieldService.create({ projectId: project.id, tableExternalId: table.externalId, field: { name: 'Name', type: FieldType.TEXT } })

        await tableV2Service.delete({ projectId: project.id, externalId: table.externalId })

        await expect(tableV2Service.getOneByExternalIdOrThrow({ projectId: project.id, externalId: table.externalId }))
            .rejects.toMatchObject({ error: { code: ErrorCode.ENTITY_NOT_FOUND } })
        expect(await tableV2FieldService.getAll({ tableId: table.id })).toEqual([])
        expect(await dataTableColumns(table.id)).toContain('id')
    })

    it('moves a Table into a folder and back out with null or the uncategorized id, and a rename keeps the folder', async () => {
        const { project } = await createTestContext(app!)
        const folder = createMockFolder({ projectId: project.id })
        await databaseConnection().getRepository('folder').save(folder)
        const table = await tableV2Service.create({ projectId: project.id, log: app!.log, name: 'Orders' })
        const externalId = table.externalId

        const inFolder = await tableV2Service.update({ projectId: project.id, externalId, folderId: folder.id, log: app!.log })
        const renamed = await tableV2Service.update({ projectId: project.id, externalId, name: 'Orders 2', log: app!.log })
        const outWithNull = await tableV2Service.update({ projectId: project.id, externalId, folderId: null, log: app!.log })
        await tableV2Service.update({ projectId: project.id, externalId, folderId: folder.id, log: app!.log })
        const outWithUncategorizedId = await tableV2Service.update({ projectId: project.id, externalId, folderId: UncategorizedFolderId, log: app!.log })

        expect(inFolder.folderId).toBe(folder.id)
        expect(renamed.folderId).toBe(folder.id)
        expect(outWithNull.folderId).toBeNull()
        expect(outWithUncategorizedId.folderId).toBeNull()
    })

    it('answers "Table is busy" to a rename that waits past the lock limit, and keeps the old name', async () => {
        const { project } = await createTestContext(app!)
        const table = await tableV2Service.create({ projectId: project.id, log: app!.log, name: 'Orders' })
        const lockTimeout = new QueryFailedError('SELECT', [], Object.assign(new Error('canceling statement due to lock timeout'), { code: '55P03' }))
        const lockOne = vi.spyOn(tableV2Service, 'lockOne').mockRejectedValueOnce(lockTimeout)

        await expect(tableV2Service.update({ projectId: project.id, externalId: table.externalId, name: 'Orders 2', log: app!.log }))
            .rejects.toMatchObject({ error: { code: ErrorCode.TABLES_BUSY } })
        lockOne.mockRestore()
        const kept = await tableV2Service.getOneByExternalIdOrThrow({ projectId: project.id, externalId: table.externalId })
        expect(kept.name).toBe('Orders')
    })

    describe('tenant check', () => {
        it('gives 404 for a Table of another project on every path', async () => {
            const owner = await createTestContext(app!)
            const other = await createTestContext(app!)
            const table = await tableV2Service.create({ projectId: owner.project.id, log: app!.log, name: 'Private' })
            const field = await tableV2FieldService.create({ projectId: owner.project.id, tableExternalId: table.externalId, field: { name: 'Name', type: FieldType.TEXT } })
            const notFound = { error: { code: ErrorCode.ENTITY_NOT_FOUND } }

            await expect(tableV2Service.getOneByExternalIdOrThrow({ projectId: other.project.id, externalId: table.externalId })).rejects.toMatchObject(notFound)
            await expect(tableV2Service.delete({ projectId: other.project.id, externalId: table.externalId })).rejects.toMatchObject(notFound)
            await expect(tableV2FieldService.create({ projectId: other.project.id, tableExternalId: table.externalId, field: { name: 'X', type: FieldType.TEXT } })).rejects.toMatchObject(notFound)
            await expect(tableV2FieldService.delete({ projectId: other.project.id, tableExternalId: table.externalId, fieldExternalId: field.externalId })).rejects.toMatchObject(notFound)

            expect(await tableV2FieldService.getAll({ tableId: table.id })).toHaveLength(1)
        })

        it.each([
            { projectId: '', externalId: 'orders' },
            { projectId: apId(), externalId: '' },
        ])('throws on an empty value instead of matching any project: %j', async ({ projectId, externalId }) => {
            await expect(tableV2Service.getOneByExternalIdOrThrow({ projectId, externalId })).rejects.toThrow('tenant check refused empty values')
        })

        it('throws on an empty Table id when listing Fields', async () => {
            await expect(tableV2FieldService.getAll({ tableId: '' })).rejects.toThrow('tenant check refused empty values')
        })
    })

    it('reports a lock wait past its limit as "Table is busy", not as a validation error', () => {
        expect(tableV2Errors.toTableV2Error({ error: lockTimeoutError(), duplicateMessage: 'unused' }))
            .toMatchObject({ error: { code: ErrorCode.TABLES_BUSY } })
    })

    it('answers "Table is busy" to a delete that waits past the lock limit, and keeps the Table', async () => {
        const { project } = await createTestContext(app!)
        const table = await tableV2Service.create({ projectId: project.id, name: 'Orders', log: app!.log })
        const lockOne = vi.spyOn(tableV2Service, 'lockOne').mockRejectedValueOnce(lockTimeoutError())

        await expect(tableV2Service.delete({ projectId: project.id, externalId: table.externalId }))
            .rejects.toMatchObject({ error: { code: ErrorCode.TABLES_BUSY } })
        lockOne.mockRestore()
        const kept = await tableV2Service.getOneByExternalIdOrThrow({ projectId: project.id, externalId: table.externalId })
        expect(kept.id).toBe(table.id)
    })
})

function lockTimeoutError(): QueryFailedError {
    const driverError = Object.assign(new Error('canceling statement due to lock timeout'), { code: '55P03' })
    return new QueryFailedError('SELECT', [], driverError)
}

async function dataTableColumns(tableId: string): Promise<string[]> {
    const rows = await dataTableAttributes(tableId)
    return rows.map((row) => row.attname)
}

async function dataTableColumnTypes(tableId: string): Promise<Record<string, string>> {
    const rows = await dataTableAttributes(tableId)
    return Object.fromEntries(rows.map((row) => [row.attname, row.type]))
}

async function dataTableAttributes(tableId: string): Promise<{ attname: string, type: string }[]> {
    return databaseConnection().query(
        'SELECT attname, format_type(atttypid, atttypmod) AS type FROM pg_attribute WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped ORDER BY attnum',
        [sqlNames.dataTable(tableId)],
    )
}
