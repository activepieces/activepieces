import { apId, ErrorCode, FieldType, UncategorizedFolderId } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { tableV2FieldService } from '../../../../src/app/tables-v2/field/table-v2-field.service'
import { sqlNames } from '../../../../src/app/tables-v2/store/sql-names'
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
    it('makes more than 50 Tables on a platform, because Community Edition has no cap', async () => {
        const { project } = await createTestContext(app!)
        for (const index of Array.from({ length: 51 }, (_, i) => i)) {
            await tableV2Service.create({ projectId: project.id, platformId: project.platformId, name: `Table ${index}`, log: app!.log })
        }

        expect(await databaseConnection().getRepository('table_v2').countBy({ projectId: project.id })).toBe(51)
    })

    it('makes the data table when a Table is made', async () => {
        const { project } = await createTestContext(app!)
        const table = await tableV2Service.create({ projectId: project.id, platformId: project.platformId, log: app!.log, name: 'Orders' })

        expect(await dataTableColumns(table.id)).toEqual(['id', 'created', 'updated', 'seq'])
        expect(table.recordCount).toBe(0)
        expect(table.externalId).toHaveLength(21)
    })

    it('adds a typed column for each Field and keeps it when the Field is deleted, until the cleanup drops it', async () => {
        const { project } = await createTestContext(app!)
        const table = await tableV2Service.create({ projectId: project.id, platformId: project.platformId, log: app!.log, name: 'Orders' })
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
        const table = await tableV2Service.create({ projectId: project.id, platformId: project.platformId, log: app!.log, name: 'Tickets' })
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

    it('refuses a second Table with the same external id in one project', async () => {
        const { project } = await createTestContext(app!)
        await tableV2Service.create({ projectId: project.id, platformId: project.platformId, log: app!.log, name: 'One', externalId: 'orders' })

        await expect(tableV2Service.create({ projectId: project.id, platformId: project.platformId, log: app!.log, name: 'Two', externalId: 'orders' }))
            .rejects.toMatchObject({ error: { code: ErrorCode.VALIDATION } })
    })

    it('stores a hostile external id and name as plain text', async () => {
        const { project } = await createTestContext(app!)
        const hostile = '"; DROP TABLE "project"; --'
        const table = await tableV2Service.create({ projectId: project.id, platformId: project.platformId, log: app!.log, name: hostile, externalId: hostile })
        await tableV2FieldService.create({ projectId: project.id, tableExternalId: hostile, field: { name: hostile, type: FieldType.TEXT, externalId: hostile } })

        const found = await tableV2Service.getOneByExternalIdOrThrow({ projectId: project.id, externalId: hostile })
        expect(found.id).toBe(table.id)
        expect(found.name).toBe(hostile)
        const projects: unknown[] = await databaseConnection().query('SELECT "id" FROM "project" WHERE "id" = $1', [project.id])
        expect(projects).toHaveLength(1)
    })

    it('removes the Table entry on delete and keeps the data table for the cleanup job', async () => {
        const { project } = await createTestContext(app!)
        const table = await tableV2Service.create({ projectId: project.id, platformId: project.platformId, log: app!.log, name: 'Orders' })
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
        const table = await tableV2Service.create({ projectId: project.id, platformId: project.platformId, log: app!.log, name: 'Orders' })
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

    describe('tenant check', () => {
        it('gives 404 for a Table of another project on every path', async () => {
            const owner = await createTestContext(app!)
            const other = await createTestContext(app!)
            const table = await tableV2Service.create({ projectId: owner.project.id, platformId: owner.project.platformId, log: app!.log, name: 'Private' })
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
})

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
