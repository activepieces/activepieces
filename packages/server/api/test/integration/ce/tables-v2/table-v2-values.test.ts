import { apId, ErrorCode, FieldType, TableV2Field, TableV2FieldOption, TableV2ValueErrorReason } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { QueryFailedError } from 'typeorm'
import { transaction } from '../../../../src/app/core/db/transaction'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { tableV2FieldService } from '../../../../src/app/tables-v2/field/table-v2-field.service'
import { recordValues } from '../../../../src/app/tables-v2/record/record-values'
import { dataTableDdl } from '../../../../src/app/tables-v2/store/data-table-ddl'
import { sqlNames } from '../../../../src/app/tables-v2/store/sql-names'
import { tableV2Cleanup } from '../../../../src/app/tables-v2/table/table-v2-cleanup'
import { tableV2Service } from '../../../../src/app/tables-v2/table/table-v2.service'
import { createTestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance | null = null

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

describe('Tables v2 values', () => {
    describe('checks per Field type', () => {
        it.each([
            { value: ' 12 ', stored: '12' },
            { value: '1e3', stored: '1000' },
            { value: '12.50', stored: '12.5' },
            { value: 12.5, stored: '12.5' },
            { value: 0.1 + 0.2, stored: '0.30000000000000004' },
            { value: '', stored: null },
            { value: null, stored: null },
        ])('stores the Number $value as $stored with typecast', ({ value, stored }) => {
            expect(check({ type: FieldType.NUMBER, value, typecast: true })).toEqual(stored)
        })

        it.each(['12', ' 12 ', '12.50', '1e3'])('rejects the Number text %j without typecast', (value) => {
            expect(() => check({ type: FieldType.NUMBER, value })).toThrow(reasonError(TableV2ValueErrorReason.NOT_A_NUMBER))
        })

        it.each([
            { value: 12.5, stored: '12.5' },
            { value: '', stored: null },
            { value: null, stored: null },
        ])('stores the Number $value as $stored without typecast', ({ value, stored }) => {
            expect(check({ type: FieldType.NUMBER, value })).toEqual(stored)
        })

        it.each([
            { value: 'N/A', reason: TableV2ValueErrorReason.NOT_A_NUMBER },
            { value: 'NaN', reason: TableV2ValueErrorReason.NOT_A_NUMBER },
            { value: 'Infinity', reason: TableV2ValueErrorReason.NOT_A_NUMBER },
            { value: true, reason: TableV2ValueErrorReason.NOT_A_NUMBER },
            { value: Infinity, reason: TableV2ValueErrorReason.NUMBER_TOO_LARGE },
            { value: '1e400', reason: TableV2ValueErrorReason.NUMBER_TOO_LARGE },
        ])('rejects the Number $value', ({ value, reason }) => {
            expect(() => check({ type: FieldType.NUMBER, value, typecast: true })).toThrow(expect.objectContaining({ error: expect.objectContaining({ params: expect.objectContaining({ reason }) }) }))
        })

        it('accepts ISO 8601 dates and other formats only with typecast', () => {
            expect(check({ type: FieldType.DATE, value: '2026-11-14' })).toBe('2026-11-14')
            expect(check({ type: FieldType.DATETIME, value: '2026-11-14T10:00:00Z' })).toBe('2026-11-14T10:00:00.000Z')
            expect(check({ type: FieldType.DATE, value: '11/14/2026', typecast: true })).toBe('2026-11-14')
            expect(() => check({ type: FieldType.DATE, value: '11/14/2026' })).toThrow(reasonError(TableV2ValueErrorReason.NOT_A_DATE))
            expect(() => check({ type: FieldType.DATE, value: 1 })).toThrow(reasonError(TableV2ValueErrorReason.NOT_A_DATE))
            expect(() => check({ type: FieldType.DATE, value: '2026-02-30' })).toThrow(reasonError(TableV2ValueErrorReason.NOT_A_DATE))
            expect(check({ type: FieldType.DATE, value: '' })).toBeNull()
        })

        it('keeps empty text and rejects a value that is not text', () => {
            expect(check({ type: FieldType.TEXT, value: '' })).toBe('')
            expect(check({ type: FieldType.TEXT, value: 'Hello' })).toBe('Hello')
            expect(() => check({ type: FieldType.TEXT, value: 5 })).toThrow(reasonError(TableV2ValueErrorReason.NOT_TEXT))
            expect(() => check({ type: FieldType.TEXT, value: true })).toThrow(reasonError(TableV2ValueErrorReason.NOT_TEXT))
        })

        it('accepts text up to 10,000 characters, counting an emoji as one character', () => {
            expect(check({ type: FieldType.TEXT, value: 'a'.repeat(10_000) })).toHaveLength(10_000)
            expect(check({ type: FieldType.TEXT, value: '😀'.repeat(10_000) })).toHaveLength(20_000)
            expect(() => check({ type: FieldType.TEXT, value: 'a'.repeat(10_001) })).toThrow(reasonError(TableV2ValueErrorReason.TEXT_TOO_LONG))
            expect(() => check({ type: FieldType.TEXT, value: 'a'.repeat(10_001), typecast: true })).toThrow(reasonError(TableV2ValueErrorReason.TEXT_TOO_LONG))
        })

        it('turns a number or a boolean into text with typecast, and still rejects objects and arrays', () => {
            expect(check({ type: FieldType.TEXT, value: 12.5, typecast: true })).toBe('12.5')
            expect(check({ type: FieldType.TEXT, value: 0, typecast: true })).toBe('0')
            expect(check({ type: FieldType.TEXT, value: true, typecast: true })).toBe('true')
            expect(check({ type: FieldType.TEXT, value: false, typecast: true })).toBe('false')
            expect(() => check({ type: FieldType.TEXT, value: { a: 1 }, typecast: true })).toThrow(reasonError(TableV2ValueErrorReason.NOT_TEXT))
            expect(() => check({ type: FieldType.TEXT, value: ['a'], typecast: true })).toThrow(reasonError(TableV2ValueErrorReason.NOT_TEXT))
        })

        it('stores the option id for a Dropdown option name in any letter case, and refuses an { id }', () => {
            const options = [option({ id: 'opt_open', value: 'Open' })]
            expect(check({ type: FieldType.STATIC_DROPDOWN, value: ' Open ', options })).toBe('opt_open')
            expect(check({ type: FieldType.STATIC_DROPDOWN, value: ' oPEN ', options })).toBe('opt_open')
            expect(check({ type: FieldType.STATIC_DROPDOWN, value: '', options })).toBeNull()
            expect(() => check({ type: FieldType.STATIC_DROPDOWN, value: 'opened', options })).toThrow(reasonError(TableV2ValueErrorReason.NOT_AN_OPTION))
            expect(() => check({ type: FieldType.STATIC_DROPDOWN, value: { id: 'opt_open' }, options })).toThrow(reasonError(TableV2ValueErrorReason.NOT_AN_OPTION))
        })

        it('stores blank Dropdown text as empty, and matches a number or a boolean to an option only with typecast', () => {
            const options = [option({ id: 'opt_five', value: '5' }), option({ id: 'opt_true', value: 'true' })]
            expect(check({ type: FieldType.STATIC_DROPDOWN, value: '   ', options })).toBeNull()
            expect(check({ type: FieldType.STATIC_DROPDOWN, value: '   ', options, typecast: true })).toBeNull()
            expect(check({ type: FieldType.STATIC_DROPDOWN, value: 5, options, typecast: true })).toBe('opt_five')
            expect(check({ type: FieldType.STATIC_DROPDOWN, value: true, options, typecast: true })).toBe('opt_true')
            expect(() => check({ type: FieldType.STATIC_DROPDOWN, value: 5, options })).toThrow(reasonError(TableV2ValueErrorReason.NOT_AN_OPTION))
        })

        it('gives the Field, the value, the reason and the record index in the 409', () => {
            const amount = field({ type: FieldType.NUMBER })
            const run = (): unknown => recordValues.validateAndCastWithOptions({
                fields: [amount],
                options: [],
                records: [{ [amount.externalId]: 1 }, { [amount.externalId]: 'N/A' }],
                typecast: false,
            })
            expect(run).toThrow(expect.objectContaining({
                error: {
                    code: ErrorCode.TABLES_VALIDATION,
                    params: expect.objectContaining({ fieldExternalId: amount.externalId, value: 'N/A', reason: TableV2ValueErrorReason.NOT_A_NUMBER, recordIndex: 1 }),
                },
            }))
        })

        it('refuses a key that is not a Field external id, with the key and the record index in the 409', () => {
            const amount = field({ type: FieldType.NUMBER })
            const run = (): unknown => recordValues.validateAndCastWithOptions({
                fields: [amount],
                options: [],
                records: [{ [amount.externalId]: 1 }, { [amount.externalId]: 2, Amount: 3 }],
                typecast: true,
            })
            expect(run).toThrow(expect.objectContaining({
                error: {
                    code: ErrorCode.TABLES_VALIDATION,
                    params: expect.objectContaining({ fieldExternalId: 'Amount', value: 3, reason: TableV2ValueErrorReason.UNKNOWN_FIELD, recordIndex: 1 }),
                },
            }))
        })

        it('returns only the Fields the record sends', () => {
            const name = field({ type: FieldType.TEXT })
            const amount = field({ type: FieldType.NUMBER })
            const [row] = recordValues.validateAndCastWithOptions({ fields: [name, amount], options: [], records: [{ [amount.externalId]: 3 }], typecast: false })
            expect(row).toEqual({ [amount.id]: '3' })
        })
    })

    describe('accepted input contract', () => {
        it.each([
            ['12', '12'], ['-12', '-12'], ['+12', '12'], ['007', '7'], ['.5', '0.5'], ['12.', '12'], ['12.50', '12.5'],
            ['1e3', '1000'], ['2.5E-4', '0.00025'], [' 12 ', '12'], ['123456789012.345', '123456789012.345'], ['', null],
            ['1234567890123456', '1234567890123456'], ['12345678901234567890', '12345678901234567000'], ['0.1000000000000000000001', '0.1'],
        ])('accepts the Number text %j with typecast and stores the double %j', (value, stored) => {
            expect(check({ type: FieldType.NUMBER, value, typecast: true })).toEqual(stored)
        })

        it.each([
            '  ', '0x1A', '0b101', '0o17', '1_000', '1,000', '$12', '12abc', 'Infinity', 'NaN', '--1', '1e', '.', '1e400',
        ])('rejects the Number text %j with typecast', (value) => {
            expect(() => check({ type: FieldType.NUMBER, value, typecast: true })).toThrow()
        })

        it.each([
            ['2026-11-14', '2026-11-14T00:00:00.000Z'],
            ['2024-02-29', '2024-02-29T00:00:00.000Z'],
            ['2026-11-14T10:00', '2026-11-14T10:00:00.000Z'],
            ['2026-11-14T10:00Z', '2026-11-14T10:00:00.000Z'],
            ['2026-11-14T10:00+02:00', '2026-11-14T08:00:00.000Z'],
            ['2026-11-14T10:00:00', '2026-11-14T10:00:00.000Z'],
            ['2026-11-14T10:00:00Z', '2026-11-14T10:00:00.000Z'],
            ['2026-11-14T10:00:00.123Z', '2026-11-14T10:00:00.123Z'],
            ['2026-11-14T10:00:00+02:00', '2026-11-14T08:00:00.000Z'],
            ['0050-01-01', '0050-01-01T00:00:00.000Z'],
        ])('accepts the ISO date-time %j without typecast and stores %j', (value, stored) => {
            expect(check({ type: FieldType.DATETIME, value })).toBe(stored)
        })

        it.each([
            ['2026-11-14', '2026-11-14'],
            ['0050-01-01', '0050-01-01'],
            ['2026-11-14T23:30:00-05:00', '2026-11-14'],
            ['2026-11-14T01:00:00+09:00', '2026-11-14'],
        ])('keeps the calendar date of %j as written in a date-only Field: %j', (value, stored) => {
            expect(check({ type: FieldType.DATE, value })).toBe(stored)
        })

        it.each([
            '2026-02-30', '2026-13-01', '2026-11', '2026-11-14 10:00', '2026-11-14T10:00:00+0200', '11/14/2026', 'Nov 14 2026', '20261114', '0000-01-01',
        ])('rejects the date %j without typecast', (value) => {
            expect(() => check({ type: FieldType.DATE, value })).toThrow(reasonError(TableV2ValueErrorReason.NOT_A_DATE))
        })
    })

    describe('typecast date contract', () => {
        it.each([
            'today', 'Today', 'today 10:00', 'tomorrow', 'yesterday', 'now', 'epoch', 'infinity', '-infinity', '2026-11-14 allballs', '0000-01-01',
            'next tuesday', '14/11/2026', '13/01/2026', 'hello', '5', 'hello 5', '2026/02/30', '02/30/2026', '01/01/0000', '1/5/26', 'Nov 2026',
            '2026111', '11/14/2026 10:00', 'Wed, 04 Mar 2026 10:00:00 GMT',
        ])('rejects the date %j even with typecast', (value) => {
            expect(() => check({ type: FieldType.DATETIME, value, typecast: true })).toThrow(reasonError(TableV2ValueErrorReason.NOT_A_DATE))
        })

        it.each([
            { text: '11/14/2026', stored: '2026-11-14T00:00:00.000Z' },
            { text: '1/5/2026', stored: '2026-01-05T00:00:00.000Z' },
            { text: '11-14-2026', stored: '2026-11-14T00:00:00.000Z' },
            { text: '2026/3/4', stored: '2026-03-04T00:00:00.000Z' },
            { text: '2026.03.04', stored: '2026-03-04T00:00:00.000Z' },
            { text: 'Nov 14 2026', stored: '2026-11-14T00:00:00.000Z' },
            { text: 'nov 14 2026', stored: '2026-11-14T00:00:00.000Z' },
            { text: 'March 4, 2026', stored: '2026-03-04T00:00:00.000Z' },
            { text: 'March 4th, 2026', stored: '2026-03-04T00:00:00.000Z' },
            { text: 'Wed, Mar 4, 2026', stored: '2026-03-04T00:00:00.000Z' },
            { text: 'Wednesday, March 4, 2026', stored: '2026-03-04T00:00:00.000Z' },
            { text: '4 March 2026', stored: '2026-03-04T00:00:00.000Z' },
            { text: '04-Mar-2026', stored: '2026-03-04T00:00:00.000Z' },
            { text: '2026-Mar-04', stored: '2026-03-04T00:00:00.000Z' },
            { text: '2026-11-14 10:00:30', stored: '2026-11-14T10:00:30.000Z' },
            { text: '2026-11-14T10:00:00+02:00', stored: '2026-11-14T08:00:00.000Z' },
        ])('reads the typecast date $text as $stored, month first and UTC', ({ text, stored }) => {
            expect(check({ type: FieldType.DATETIME, value: text, typecast: true })).toBe(stored)
        })

        it('stores only the calendar date of a typecast date in a date-only Field', () => {
            expect(check({ type: FieldType.DATE, value: 'Nov 14 2026', typecast: true })).toBe('2026-11-14')
            expect(check({ type: FieldType.DATE, value: '2026-11-14 23:00', typecast: true })).toBe('2026-11-14')
        })

        it('reads a typecast date the same way when the server is not in UTC', () => {
            vi.stubEnv('TZ', 'Pacific/Auckland')
            const dateOnly = check({ type: FieldType.DATE, value: '11/14/2026', typecast: true })
            const dateTime = check({ type: FieldType.DATETIME, value: 'Nov 14 2026', typecast: true })
            vi.unstubAllEnvs()
            expect(dateOnly).toBe('2026-11-14')
            expect(dateTime).toBe('2026-11-14T00:00:00.000Z')
        })
    })

    describe('typecast', () => {
        it('adds missing Dropdown options once, after the existing ones', async () => {
            const { project } = await createTestContext(app!)
            const table = await tableV2Service.create({ projectId: project.id, log: app!.log, name: 'Tickets' })
            const status = await tableV2FieldService.create({ projectId: project.id, tableExternalId: table.externalId, field: { name: 'Status', type: FieldType.STATIC_DROPDOWN, settings: { options: ['Open'] } } })
            const records = [{ [status.externalId]: 'Done' }, { [status.externalId]: 'Blocked' }, { [status.externalId]: ' Done ' }]

            const rows = await transaction((manager) => recordValues.validateAndCast({ manager, fields: [status], records, typecast: true }))
            await transaction((manager) => recordValues.validateAndCast({ manager, fields: [status], records, typecast: true }))

            const saved: { id: string, value: string, position: number }[] = await databaseConnection().query(
                'SELECT "id", "value", "position" FROM "table_v2_field_option" WHERE "fieldId" = $1 ORDER BY "position", "id"',
                [status.id],
            )
            expect(saved.map(({ value, position }) => ({ value, position }))).toEqual([
                { value: 'Open', position: 0 },
                { value: 'Done', position: 1 },
                { value: 'Blocked', position: 2 },
            ])
            const idOf = (value: string): string | undefined => saved.find((row) => row.value === value)?.id
            expect(rows.map((row) => row[status.id])).toEqual([idOf('Done'), idOf('Blocked'), idOf('Done')])
        })

        it('reuses an option in other letter case, and adds a new name once whatever its letter case', async () => {
            const { project } = await createTestContext(app!)
            const table = await tableV2Service.create({ projectId: project.id, log: app!.log, name: 'Tickets' })
            const status = await tableV2FieldService.create({ projectId: project.id, tableExternalId: table.externalId, field: { name: 'Status', type: FieldType.STATIC_DROPDOWN, settings: { options: ['Done'] } } })
            const records = [{ [status.externalId]: 'done' }, { [status.externalId]: ' DONE ' }, { [status.externalId]: 'blocked' }, { [status.externalId]: 'Blocked' }]

            const rows = await transaction((manager) => recordValues.validateAndCast({ manager, fields: [status], records, typecast: true }))

            const saved: { id: string, value: string }[] = await databaseConnection().query(
                'SELECT "id", "value" FROM "table_v2_field_option" WHERE "fieldId" = $1 ORDER BY "position", "id"',
                [status.id],
            )
            expect(saved.map(({ value }) => value)).toEqual(['Done', 'blocked'])
            const [done, blocked] = saved.map(({ id }) => id)
            expect(rows.map((row) => row[status.id])).toEqual([done, done, blocked, blocked])
        })

        it('adds a number or a boolean as a new Dropdown option, and adds nothing for blank text', async () => {
            const { project } = await createTestContext(app!)
            const table = await tableV2Service.create({ projectId: project.id, log: app!.log, name: 'Tickets' })
            const priority = await tableV2FieldService.create({ projectId: project.id, tableExternalId: table.externalId, field: { name: 'Priority', type: FieldType.STATIC_DROPDOWN, settings: { options: ['High'] } } })
            const records = [{ [priority.externalId]: 5 }, { [priority.externalId]: true }, { [priority.externalId]: '   ' }]

            const rows = await transaction((manager) => recordValues.validateAndCast({ manager, fields: [priority], records, typecast: true }))

            const saved: { id: string, value: string }[] = await databaseConnection().query(
                'SELECT "id", "value" FROM "table_v2_field_option" WHERE "fieldId" = $1 ORDER BY "position", "id"',
                [priority.id],
            )
            expect(saved.map(({ value }) => value)).toEqual(['High', '5', 'true'])
            const [, five, yes] = saved.map(({ id }) => id)
            expect(rows.map((row) => row[priority.id])).toEqual([five, yes, null])
        })

        it('refuses a new option over 255 characters, naming its record', async () => {
            const { project } = await createTestContext(app!)
            const table = await tableV2Service.create({ projectId: project.id, log: app!.log, name: 'Tickets' })
            const status = await tableV2FieldService.create({ projectId: project.id, tableExternalId: table.externalId, field: { name: 'Status', type: FieldType.STATIC_DROPDOWN, settings: { options: ['Open'] } } })
            const records = [{ [status.externalId]: 'b'.repeat(255) }, { [status.externalId]: 'a'.repeat(256) }]

            await expect(transaction((manager) => recordValues.validateAndCast({ manager, fields: [status], records, typecast: true })))
                .rejects.toMatchObject(errorParams({ reason: TableV2ValueErrorReason.OPTION_TOO_LONG, recordIndex: 1 }))
        })

        it('refuses a new option once the Field has 1,000 options, naming the first record over the limit', async () => {
            const { project } = await createTestContext(app!)
            const table = await tableV2Service.create({ projectId: project.id, name: 'Tickets', log: app!.log })
            const options = Array.from({ length: 999 }, (_, index) => `Option ${index}`)
            const status = await tableV2FieldService.create({ projectId: project.id, tableExternalId: table.externalId, field: { name: 'Status', type: FieldType.STATIC_DROPDOWN, settings: { options } } })
            const records = [{ [status.externalId]: 'Option 0' }, { [status.externalId]: 'New A' }, { [status.externalId]: 'New B' }]

            await expect(transaction((manager) => recordValues.validateAndCast({ manager, fields: [status], records, typecast: true })))
                .rejects.toMatchObject(errorParams({ reason: TableV2ValueErrorReason.TOO_MANY_OPTIONS, recordIndex: 2, value: 'New B' }))
            const saved: unknown[] = await databaseConnection().query('SELECT 1 FROM "table_v2_field_option" WHERE "fieldId" = $1', [status.id])
            expect(saved).toHaveLength(999)
        })

        it('refuses a new option when the Field already has more than 1,000 options', async () => {
            const { project } = await createTestContext(app!)
            const table = await tableV2Service.create({ projectId: project.id, name: 'Tickets', log: app!.log })
            const options = Array.from({ length: 1000 }, (_, index) => `Option ${index}`)
            const status = await tableV2FieldService.create({ projectId: project.id, tableExternalId: table.externalId, field: { name: 'Status', type: FieldType.STATIC_DROPDOWN, settings: { options } } })
            await databaseConnection().query(
                'INSERT INTO "table_v2_field_option" ("id", "fieldId", "value", "position", "deleted") VALUES ($1, $2, $3, $4, now())',
                [apId(), status.id, 'Deleted', 1000],
            )
            const records = [{ [status.externalId]: 'New A' }]

            await expect(transaction((manager) => recordValues.validateAndCast({ manager, fields: [status], records, typecast: true })))
                .rejects.toMatchObject(errorParams({ reason: TableV2ValueErrorReason.TOO_MANY_OPTIONS, recordIndex: 0, value: 'New A' }))
        })

        it('refuses to run outside a transaction', async () => {
            await expect(recordValues.validateAndCast({ manager: databaseConnection().manager, fields: [], records: [], typecast: true }))
                .rejects.toThrow('must run inside the write transaction')
        })

        it('rolls back the added options when a later value in the same write fails', async () => {
            const { project } = await createTestContext(app!)
            const table = await tableV2Service.create({ projectId: project.id, log: app!.log, name: 'Tickets' })
            const status = await tableV2FieldService.create({ projectId: project.id, tableExternalId: table.externalId, field: { name: 'Status', type: FieldType.STATIC_DROPDOWN, settings: { options: ['Open'] } } })
            const amount = await tableV2FieldService.create({ projectId: project.id, tableExternalId: table.externalId, field: { name: 'Amount', type: FieldType.NUMBER } })
            const records = [{ [status.externalId]: 'Done' }, { [status.externalId]: 'Open', [amount.externalId]: 'N/A' }]

            await expect(transaction((manager) => recordValues.validateAndCast({ manager, fields: [status, amount], records, typecast: true })))
                .rejects.toMatchObject(reasonError(TableV2ValueErrorReason.NOT_A_NUMBER))
            const saved: { value: string }[] = await databaseConnection().query('SELECT "value" FROM "table_v2_field_option" WHERE "fieldId" = $1', [status.id])
            expect(saved.map((row) => row.value)).toEqual(['Open'])
        })

        it('rejects a missing option without typecast and adds nothing', async () => {
            const { project } = await createTestContext(app!)
            const table = await tableV2Service.create({ projectId: project.id, log: app!.log, name: 'Tickets' })
            const status = await tableV2FieldService.create({ projectId: project.id, tableExternalId: table.externalId, field: { name: 'Status', type: FieldType.STATIC_DROPDOWN, settings: { options: ['Open'] } } })

            await expect(transaction((manager) => recordValues.validateAndCast({ manager, fields: [status], records: [{ [status.externalId]: 'Done' }], typecast: false })))
                .rejects.toMatchObject(reasonError(TableV2ValueErrorReason.NOT_AN_OPTION))
            const saved: unknown[] = await databaseConnection().query('SELECT 1 FROM "table_v2_field_option" WHERE "fieldId" = $1', [status.id])
            expect(saved).toHaveLength(1)
        })
    })

    describe('cleanup job', () => {
        it('drops data tables with no entry, keeps the others and repairs the record counter', async () => {
            const { project } = await createTestContext(app!)
            const kept = await tableV2Service.create({ projectId: project.id, name: 'Kept', log: app!.log })
            const deleted = await tableV2Service.create({ projectId: project.id, name: 'Deleted', log: app!.log })
            await tableV2Service.delete({ projectId: project.id, externalId: deleted.externalId })
            await databaseConnection().query('UPDATE "table_v2" SET "recordCount" = 5 WHERE "id" = $1', [kept.id])

            const infoLogs = vi.spyOn(app!.log, 'info')
            await tableV2Cleanup(app!.log).run()

            expect(infoLogs).toHaveBeenCalledWith({ table: { id: deleted.id } }, expect.stringContaining('dropped a data table'))
            expect(infoLogs).toHaveBeenCalledWith(
                expect.objectContaining({ droppedCount: expect.any(Number), repairedCount: expect.any(Number), dropFailedCount: 0, recountFailedCount: 0 }),
                '[tableV2Cleanup#run] finished',
            )
            infoLogs.mockRestore()
            expect(await dataTableExists(deleted.id)).toBe(false)
            expect(await dataTableExists(kept.id)).toBe(true)
            const rows: { recordCount: number }[] = await databaseConnection().query('SELECT "recordCount" FROM "table_v2" WHERE "id" = $1', [kept.id])
            expect(rows[0].recordCount).toBe(0)
        })

        it('drops the column and the row of a Field deleted more than a day ago, and keeps a newer one', async () => {
            const { project } = await createTestContext(app!)
            const table = await tableV2Service.create({ projectId: project.id, name: 'Orders', log: app!.log })
            const [live, old, recent] = await createTextFields({ projectId: project.id, tableExternalId: table.externalId, names: ['Live', 'Old', 'Recent'] })
            await deleteFieldHoursAgo({ projectId: project.id, tableExternalId: table.externalId, field: old, hoursAgo: 25 })
            await deleteFieldHoursAgo({ projectId: project.id, tableExternalId: table.externalId, field: recent, hoursAgo: 23 })

            await tableV2Cleanup(app!.log).run()

            const columns = await dataTableColumns(table.id)
            expect(columns).toEqual(expect.arrayContaining([`c_${live.id}`, `c_${recent.id}`]))
            expect(columns).not.toContain(`c_${old.id}`)
            expect(await fieldRowIds(table.id)).toEqual([live.id, recent.id].sort())
        })

        it('keeps the row and the column of a deleted Field when its column is busy, and still drops the other one', async () => {
            const { project } = await createTestContext(app!)
            const table = await tableV2Service.create({ projectId: project.id, name: 'Orders', log: app!.log })
            const [busy, old] = await createTextFields({ projectId: project.id, tableExternalId: table.externalId, names: ['Busy', 'Old'] })
            await deleteFieldHoursAgo({ projectId: project.id, tableExternalId: table.externalId, field: busy, hoursAgo: 25 })
            await deleteFieldHoursAgo({ projectId: project.id, tableExternalId: table.externalId, field: old, hoursAgo: 25 })
            const dropField = dataTableDdl.dropField
            const dropFieldSpy = vi.spyOn(dataTableDdl, 'dropField').mockImplementation(async (params) => {
                if (params.fieldId === busy.id) {
                    throw new QueryFailedError('ALTER TABLE', [], Object.assign(new Error('canceling statement due to lock timeout'), { code: '55P03' }))
                }
                return dropField(params)
            })
            const warnLogs = vi.spyOn(app!.log, 'warn')

            await tableV2Cleanup(app!.log).run().finally(() => dropFieldSpy.mockRestore())

            expect(warnLogs).toHaveBeenCalledWith({ table: { id: table.id }, field: { id: busy.id } }, expect.stringContaining('the next run drops the column'))
            warnLogs.mockRestore()
            const columns = await dataTableColumns(table.id)
            expect(columns).toContain(`c_${busy.id}`)
            expect(columns).not.toContain(`c_${old.id}`)
            const rows: { id: string, isDeleted: boolean }[] = await databaseConnection().query('SELECT "id", "deleted" IS NOT NULL AS "isDeleted" FROM "table_v2_field" WHERE "tableId" = $1', [table.id])
            expect(rows).toEqual([{ id: busy.id, isDeleted: true }])
        })

        it('removes the options deleted more than a day ago, and keeps newer deleted options and live ones', async () => {
            const { project } = await createTestContext(app!)
            const table = await tableV2Service.create({ projectId: project.id, name: 'Tickets', log: app!.log })
            const status = await tableV2FieldService.create({
                projectId: project.id,
                tableExternalId: table.externalId,
                field: { name: 'Status', type: FieldType.STATIC_DROPDOWN, settings: { options: ['Open', 'Old', 'Recent'] } },
            })
            await deleteOptionHoursAgo({ fieldId: status.id, value: 'Old', hoursAgo: 25 })
            await deleteOptionHoursAgo({ fieldId: status.id, value: 'Recent', hoursAgo: 23 })

            await tableV2Cleanup(app!.log).run()

            const rows: { value: string }[] = await databaseConnection().query('SELECT "value" FROM "table_v2_field_option" WHERE "fieldId" = $1 ORDER BY "position"', [status.id])
            expect(rows.map((row) => row.value)).toEqual(['Open', 'Recent'])
        })
    })

    describe('column limit', () => {
        it('refuses a new Field when deleted Fields used up the column slots', async () => {
            const { project } = await createTestContext(app!)
            const table = await tableV2Service.create({ projectId: project.id, name: 'Churn', log: app!.log })
            const name = sqlNames.dataTable(table.id).replaceAll('\'', '\'\'')
            await databaseConnection().query(`DO $$ BEGIN
                FOR i IN 1..1396 LOOP
                    EXECUTE format('ALTER TABLE %s ADD COLUMN x%s int', '${name}', i);
                    EXECUTE format('ALTER TABLE %s DROP COLUMN x%s', '${name}', i);
                END LOOP;
            END $$`)

            await expect(tableV2FieldService.create({ projectId: project.id, tableExternalId: table.externalId, field: { name: 'One more', type: FieldType.TEXT } }))
                .rejects.toMatchObject({ error: { code: ErrorCode.TABLES_LIMIT_EXCEEDED } })
        })
    })
})

function check({ type, value, typecast = false, options = [] }: { type: FieldType, value: unknown, typecast?: boolean, options?: TableV2FieldOption[] }): string | null {
    const target = field({ type, id: options[0]?.fieldId })
    const [row] = recordValues.validateAndCastWithOptions({ fields: [target], options, records: [{ [target.externalId]: value }], typecast })
    return row[target.id]
}

function field({ type, id = 'fld_values_test_000001' }: { type: FieldType, id?: string }): TableV2Field {
    return { id, created: '', updated: '', tableId: apId(), externalId: `${type}-key`, name: type, type, description: null, position: 0 }
}

function option({ id, value }: { id: string, value: string }): TableV2FieldOption {
    return { id, created: '', updated: '', fieldId: 'fld_values_test_000001', value, color: null, position: 0 }
}

function reasonError(reason: TableV2ValueErrorReason): { error: { params: { reason: TableV2ValueErrorReason } } } {
    return expect.objectContaining({ error: expect.objectContaining({ params: expect.objectContaining({ reason }) }) })
}

function errorParams(params: { reason: TableV2ValueErrorReason, recordIndex: number, value?: string }): { error: { params: typeof params } } {
    return expect.objectContaining({ error: expect.objectContaining({ params: expect.objectContaining(params) }) })
}

async function dataTableExists(tableId: string): Promise<boolean> {
    const rows: { found: string | null }[] = await databaseConnection().query('SELECT to_regclass($1) AS found', [sqlNames.dataTable(tableId)])
    return rows[0].found !== null
}

async function createTextFields({ projectId, tableExternalId, names }: { projectId: string, tableExternalId: string, names: string[] }): Promise<TableV2Field[]> {
    const fields: TableV2Field[] = []
    for (const name of names) {
        fields.push(await tableV2FieldService.create({ projectId, tableExternalId, field: { name, type: FieldType.TEXT } }))
    }
    return fields
}

async function deleteFieldHoursAgo({ projectId, tableExternalId, field, hoursAgo }: { projectId: string, tableExternalId: string, field: TableV2Field, hoursAgo: number }): Promise<void> {
    await tableV2FieldService.delete({ projectId, tableExternalId, fieldExternalId: field.externalId })
    await databaseConnection().query('UPDATE "table_v2_field" SET "deleted" = now() - make_interval(hours => $2::int) WHERE "id" = $1', [field.id, hoursAgo])
}

async function deleteOptionHoursAgo({ fieldId, value, hoursAgo }: { fieldId: string, value: string, hoursAgo: number }): Promise<void> {
    await databaseConnection().query('UPDATE "table_v2_field_option" SET "deleted" = now() - make_interval(hours => $3::int) WHERE "fieldId" = $1 AND "value" = $2', [fieldId, value, hoursAgo])
}

async function dataTableColumns(tableId: string): Promise<string[]> {
    const rows: { attname: string }[] = await databaseConnection().query(
        'SELECT attname FROM pg_attribute WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped ORDER BY attnum',
        [sqlNames.dataTable(tableId)],
    )
    return rows.map((row) => row.attname)
}

async function fieldRowIds(tableId: string): Promise<string[]> {
    const rows: { id: string }[] = await databaseConnection().query('SELECT "id" FROM "table_v2_field" WHERE "tableId" = $1 ORDER BY "id"', [tableId])
    return rows.map((row) => row.id)
}
