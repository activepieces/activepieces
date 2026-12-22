import { apId } from '@activepieces/core-utils'
import { FlowOperationStatus, PopularTemplate } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { db } from '../../../helpers/db'
import { createMockFlow, createMockProject } from '../../../helpers/mocks'
import { createTestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

describe('GET /v1/templates/popular', () => {
    it('counts the flows created from each template, busiest first', async () => {
        const ctx = await createTestContext(app)
        await saveFlowsFromTemplate({ projectId: ctx.project.id, templateId: 'template-a', count: 1 })
        await saveFlowsFromTemplate({ projectId: ctx.project.id, templateId: 'template-b', count: 3 })

        const response = await ctx.get('/v1/templates/popular')

        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(response.json().data).toEqual([
            { templateId: 'template-b', count: 3 },
            { templateId: 'template-a', count: 1 },
        ])
    })

    it('ignores flows from another platform', async () => {
        const ctx = await createTestContext(app)
        const otherPlatform = await createTestContext(app)
        await saveFlowsFromTemplate({ projectId: ctx.project.id, templateId: 'template-a', count: 1 })
        await saveFlowsFromTemplate({ projectId: otherPlatform.project.id, templateId: 'template-a', count: 4 })
        await saveFlowsFromTemplate({ projectId: otherPlatform.project.id, templateId: 'template-b', count: 2 })

        const response = await ctx.get('/v1/templates/popular')

        expect(response.json().data).toEqual([
            { templateId: 'template-a', count: 1 },
        ])
    })

    it('skips flows that are being deleted', async () => {
        const ctx = await createTestContext(app)
        await saveFlowsFromTemplate({ projectId: ctx.project.id, templateId: 'template-a', count: 1 })
        await saveFlowsFromTemplate({ projectId: ctx.project.id, templateId: 'template-a', count: 2, operationStatus: FlowOperationStatus.DELETING })
        await saveFlowsFromTemplate({ projectId: ctx.project.id, templateId: 'template-b', count: 1, operationStatus: FlowOperationStatus.DELETING })

        const response = await ctx.get('/v1/templates/popular')

        expect(response.json().data).toEqual([
            { templateId: 'template-a', count: 1 },
        ])
    })

    it('ignores flows in a deleted project that is not cleaned up yet', async () => {
        const ctx = await createTestContext(app)
        const deletedProject = createMockProject({ platformId: ctx.platform.id, ownerId: ctx.user.id, deleted: new Date().toISOString() })
        await db.save('project', deletedProject)
        await saveFlowsFromTemplate({ projectId: ctx.project.id, templateId: 'template-a', count: 1 })
        await saveFlowsFromTemplate({ projectId: deletedProject.id, templateId: 'template-a', count: 2 })
        await saveFlowsFromTemplate({ projectId: deletedProject.id, templateId: 'template-b', count: 1 })

        const response = await ctx.get('/v1/templates/popular')

        expect(response.json().data).toEqual([
            { templateId: 'template-a', count: 1 },
        ])
    })

    it('orders templates with the same count by template id', async () => {
        const ctx = await createTestContext(app)
        await saveFlowsFromTemplate({ projectId: ctx.project.id, templateId: 'template-c', count: 2 })
        await saveFlowsFromTemplate({ projectId: ctx.project.id, templateId: 'template-a', count: 2 })
        await saveFlowsFromTemplate({ projectId: ctx.project.id, templateId: 'template-b', count: 2 })

        const response = await ctx.get('/v1/templates/popular')

        expect(response.json().data.map((row: PopularTemplate) => row.templateId)).toEqual([
            'template-a',
            'template-b',
            'template-c',
        ])
    })

    it('returns at most 500 templates', async () => {
        const ctx = await createTestContext(app)
        await db.save('flow', Array.from({ length: 501 }, (_, index) => ({
            ...createMockFlow({ id: apId(), projectId: ctx.project.id, operationStatus: FlowOperationStatus.NONE }),
            templateId: `template-${String(index).padStart(3, '0')}`,
        })))

        const response = await ctx.get('/v1/templates/popular')

        const ids = response.json().data.map((row: PopularTemplate) => row.templateId)
        expect(ids).toHaveLength(500)
        expect(ids).not.toContain('template-500')
    })

    it('refuses a request without a signed-in user', async () => {
        const response = await app.inject({ method: 'GET', url: '/api/v1/templates/popular' })

        expect(response.statusCode).toBe(StatusCodes.FORBIDDEN)
    })
})

async function saveFlowsFromTemplate({ projectId, templateId, count, operationStatus = FlowOperationStatus.NONE }: SaveFlowsParams): Promise<void> {
    const flows = Array.from({ length: count }, () => ({
        ...createMockFlow({ id: apId(), projectId, operationStatus }),
        templateId,
    }))
    await db.save('flow', flows)
}

type SaveFlowsParams = {
    projectId: string
    templateId: string
    count: number
    operationStatus?: FlowOperationStatus
}
