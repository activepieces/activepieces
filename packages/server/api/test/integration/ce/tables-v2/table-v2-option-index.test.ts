import { apId } from '@activepieces/core-utils'
import { FieldType } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { createTestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance | null = null

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

describe('Tables v2 Dropdown option values', () => {
    it('refuses a second live option with the same value in any letter case', async () => {
        const fieldId = await createDropdownField()
        await insertOption({ fieldId, value: 'Open' })

        await expect(insertOption({ fieldId, value: 'OPEN' })).rejects.toThrow('idx_table_v2_field_option_field_id_lower_value_non_soft_deleted')
    })

    it('lets a new option reuse the value of a deleted one', async () => {
        const fieldId = await createDropdownField()
        await insertOption({ fieldId, value: 'Open', deleted: true })

        await expect(insertOption({ fieldId, value: 'open' })).resolves.toBeDefined()
    })
})

async function createDropdownField(): Promise<string> {
    const { project } = await createTestContext(app!)
    const tableId = apId()
    const fieldId = apId()
    await databaseConnection().query(
        'INSERT INTO "table_v2" ("id", "projectId", "externalId", "name") VALUES ($1, $2, $3, $4)',
        [tableId, project.id, tableId, 'Orders'],
    )
    await databaseConnection().query(
        'INSERT INTO "table_v2_field" ("id", "tableId", "externalId", "name", "type", "position") VALUES ($1, $2, $3, $4, $5, $6)',
        [fieldId, tableId, 'status', 'Status', FieldType.STATIC_DROPDOWN, 0],
    )
    return fieldId
}

async function insertOption({ fieldId, value, deleted = false }: InsertOptionParams): Promise<unknown> {
    return databaseConnection().query(
        'INSERT INTO "table_v2_field_option" ("id", "fieldId", "value", "position", "deleted") VALUES ($1, $2, $3, $4, $5)',
        [apId(), fieldId, value, 0, deleted ? new Date() : null],
    )
}

type InsertOptionParams = {
    fieldId: string
    value: string
    deleted?: boolean
}
