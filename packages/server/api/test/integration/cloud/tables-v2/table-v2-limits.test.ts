import { ErrorCode, PlatformUsageMetric } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { In } from 'typeorm'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { distributedStore } from '../../../../src/app/database/redis-connections'
import { getBillingEnforcedKey } from '../../../../src/app/database/redis/keys'
import { tableV2Service } from '../../../../src/app/tables-v2/table/table-v2.service'
import { db } from '../../../helpers/db'
import { createMockProject } from '../../../helpers/mocks'
import { createTestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance | null = null

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

describe('Tables v2 plan limits (Cloud)', () => {
    it('counts the Tables of every project on the platform and refuses one past the plan', async () => {
        const { platform, project, user } = await createTestContext(app!, { plan: { tablesLimit: 2 } })
        await distributedStore.put(getBillingEnforcedKey(platform.id), true, 300)
        const sibling = createMockProject({ ownerId: user.id, platformId: platform.id })
        await db.save('project', sibling)
        const create = (projectId: string, name: string) => tableV2Service.create({ projectId, platformId: platform.id, name, log: app!.log })
        await create(project.id, 'One')
        await create(sibling.id, 'Two')

        await expect(create(project.id, 'Three')).rejects.toMatchObject({
            error: { code: ErrorCode.QUOTA_EXCEEDED, params: { metric: PlatformUsageMetric.TABLES, usage: 2, limit: 2 } },
        })
        expect(await databaseConnection().getRepository('table_v2').countBy({ projectId: In([project.id, sibling.id]) })).toBe(2)
    })

    it.each([
        { name: 'caps an unlimited plan at the ceiling of 50', billingEnforced: true, tablesLimit: null },
        { name: 'caps a higher plan at the ceiling of 50', billingEnforced: true, tablesLimit: 100 },
        { name: 'keeps only the ceiling of 50 when billing is not enforced', billingEnforced: false, tablesLimit: 1 },
    ])('$name', async ({ billingEnforced, tablesLimit }) => {
        const { platform, project } = await createTestContext(app!, { plan: { tablesLimit } })
        await distributedStore.put(getBillingEnforcedKey(platform.id), billingEnforced, 300)
        const create = (name: string) => tableV2Service.create({ projectId: project.id, platformId: platform.id, name, log: app!.log })
        for (const index of Array.from({ length: 50 }, (_, i) => i)) {
            await create(`Table ${index}`)
        }

        await expect(create('One too many')).rejects.toMatchObject({
            error: { code: ErrorCode.QUOTA_EXCEEDED, params: { metric: PlatformUsageMetric.TABLES, usage: 50, limit: 50 } },
        })
    })
})
