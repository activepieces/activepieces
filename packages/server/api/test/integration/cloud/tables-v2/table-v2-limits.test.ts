import { FastifyInstance } from 'fastify'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { distributedStore } from '../../../../src/app/database/redis-connections'
import { getBillingEnforcedKey } from '../../../../src/app/database/redis/keys'
import { tableV2LimitsHooks } from '../../../../src/app/tables-v2/table/table-v2-limits-hooks'
import { createTestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance | null = null

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

describe('Tables v2 record limit (Cloud)', () => {
    it.each([
        { name: 'takes the plan limit when billing is enforced', billingEnforced: true, tableRecordsLimit: 50_000, expected: 50_000 },
        { name: 'caps an unlimited plan at the ceiling of 1,000,000', billingEnforced: true, tableRecordsLimit: null, expected: 1_000_000 },
        { name: 'caps a higher plan at the ceiling of 1,000,000', billingEnforced: true, tableRecordsLimit: 5_000_000, expected: 1_000_000 },
        { name: 'keeps only the ceiling when billing is not enforced', billingEnforced: false, tableRecordsLimit: 1_000, expected: 1_000_000 },
    ])('$name', async ({ billingEnforced, tableRecordsLimit, expected }) => {
        const { platform } = await createTestContext(app!, { plan: { tableRecordsLimit } })
        await distributedStore.put(getBillingEnforcedKey(platform.id), billingEnforced, 300)

        const limit = await databaseConnection().transaction((manager) => tableV2LimitsHooks.get(app!.log).getTableRecordsLimit({ platformId: platform.id, manager }))

        expect(limit).toBe(expected)
    })
})
