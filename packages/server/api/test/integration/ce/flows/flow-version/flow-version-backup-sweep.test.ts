import { FileCompression, FileLocation, FileType } from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyInstance } from 'fastify'
import { In } from 'typeorm'
import { fileRepo } from '../../../../../src/app/file/file.service'
import { flowVersionBackupService } from '../../../../../src/app/flows/flow-version/flow-version-backup.service'
import { db } from '../../../../helpers/db'
import { createMockFile } from '../../../../helpers/mocks'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../../helpers/test-setup'

let app: FastifyInstance | null = null

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

const daysAgo = (days: number): string => dayjs().subtract(days, 'days').toISOString()

const saveFile = async ({ type, created }: { type: FileType, created: string }): Promise<string> => {
    const file = createMockFile({
        projectId: null,
        platformId: null,
        created,
        type,
        location: FileLocation.DB,
        compression: FileCompression.NONE,
    })
    await db.save('file', file)
    return file.id
}

const remainingIds = async (ids: string[]): Promise<string[]> => {
    const files = await fileRepo().find({ select: ['id'], where: { id: In(ids) } })
    return files.map((file) => file.id).sort()
}

describe('flowVersionBackupService.sweep', () => {
    beforeEach(async () => {
        await fileRepo().delete({ type: FileType.FLOW_VERSION_BACKUP })
    })

    it('deletes flow version backups older than three months, keeps newer ones, and leaves other file types alone', async () => {
        const expired = await Promise.all([400, 100].map((age) => saveFile({ type: FileType.FLOW_VERSION_BACKUP, created: daysAgo(age) })))
        const kept = await Promise.all([80, 0].map((age) => saveFile({ type: FileType.FLOW_VERSION_BACKUP, created: daysAgo(age) })))
        const others = await Promise.all([FileType.SAMPLE_DATA, FileType.FLOW_RUN_LOG, FileType.PACKAGE_ARCHIVE].map((type) => saveFile({ type, created: daysAgo(400) })))

        const summary = await flowVersionBackupService(app!.log).sweep()

        expect(summary.deletedCount).toBe(2)
        expect(summary.stoppedBy).toBe('done')
        expect(await remainingIds([...expired, ...kept, ...others])).toStrictEqual([...kept, ...others].sort())
    })

    it('stops at the per-run limit after deleting the oldest backups, and the next run continues', async () => {
        const oldest = await Promise.all([500, 400, 300].map((age) => saveFile({ type: FileType.FLOW_VERSION_BACKUP, created: daysAgo(age) })))
        const newest = await Promise.all([200, 100].map((age) => saveFile({ type: FileType.FLOW_VERSION_BACKUP, created: daysAgo(age) })))

        const firstRun = await flowVersionBackupService(app!.log).sweep({ batchSize: 2, maxFilesPerRun: 3 })

        expect(firstRun.deletedCount).toBe(3)
        expect(firstRun.stoppedBy).toBe('fileLimit')
        expect(await remainingIds([...oldest, ...newest])).toStrictEqual([...newest].sort())

        const secondRun = await flowVersionBackupService(app!.log).sweep({ batchSize: 2, maxFilesPerRun: 3 })

        expect(secondRun.deletedCount).toBe(2)
        expect(secondRun.stoppedBy).toBe('done')
        expect(await remainingIds([...oldest, ...newest])).toStrictEqual([])
    })

    it('stops when the time budget runs out', async () => {
        const backups = await Promise.all([300, 200, 100].map((age) => saveFile({ type: FileType.FLOW_VERSION_BACKUP, created: daysAgo(age) })))

        const summary = await flowVersionBackupService(app!.log).sweep({ runBudgetMs: 0 })

        expect(summary.deletedCount).toBe(0)
        expect(summary.stoppedBy).toBe('timeBudget')
        expect(await remainingIds(backups)).toStrictEqual([...backups].sort())
    })
})
