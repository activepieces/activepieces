import { apId, ErrorCode, PlatformUsageMetric, TableV2RecordEventSourceType } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { distributedStore } from '../../../../src/app/database/redis-connections'
import { getBillingEnforcedKey } from '../../../../src/app/database/redis/keys'
import { tableV2RecordService } from '../../../../src/app/tables-v2/record/table-v2-record.service'
import { tableV2LimitsHooks } from '../../../../src/app/tables-v2/table/table-v2-limits-hooks'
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

    it('counts the records of every Table on the platform, refuses an insert past the total, and keeps the counters', async () => {
        const { platform, project } = await createTestContext(app!, { plan: { tableRecordsLimit: 30 } })
        await distributedStore.put(getBillingEnforcedKey(platform.id), true, 300)
        const leads = await tableV2Service.create({ projectId: project.id, name: 'Leads', log: app!.log })
        const deals = await tableV2Service.create({ projectId: project.id, name: 'Deals', log: app!.log })
        const insert = ({ tableExternalId, count }: { tableExternalId: string, count: number }) => tableV2RecordService.insert({
            projectId: project.id,
            platformId: platform.id,
            tableExternalId,
            records: Array.from({ length: count }, () => ({ fields: {} })),
            typecast: false,
            source: { type: TableV2RecordEventSourceType.USER, userId: apId() },
            log: app!.log,
        })
        await insert({ tableExternalId: leads.externalId, count: 20 })
        await insert({ tableExternalId: deals.externalId, count: 10 })

        await expect(insert({ tableExternalId: leads.externalId, count: 1 })).rejects.toMatchObject({
            error: { code: ErrorCode.QUOTA_EXCEEDED, params: { metric: PlatformUsageMetric.TABLE_RECORDS, usage: 30, limit: 30 } },
        })
        const rows: { name: string, recordCount: number }[] = await databaseConnection().query('SELECT "name", "recordCount" FROM "table_v2" WHERE "id" = ANY($1) ORDER BY "name"', [[leads.id, deals.id]])
        expect(rows).toEqual([{ name: 'Deals', recordCount: 10 }, { name: 'Leads', recordCount: 20 }])
    })
})
