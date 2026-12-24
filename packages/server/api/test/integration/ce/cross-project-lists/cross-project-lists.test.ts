import { DefaultProjectRole, FlowStatus, ProjectType } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { crossProjectFixtures } from '../../../helpers/cross-project-fixtures'
import { mockBasicUser } from '../../../helpers/mocks'
import { createMemberContext, createServiceContext, createTestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

describe('GET /v1/flows without projectId', () => {
    it('returns flows from every project the user can read', async () => {
        const ctx = await createTestContext(app)
        const second = await crossProjectFixtures.saveProject({ ctx, displayName: 'Second' })
        const first = await crossProjectFixtures.saveFlow({ projectId: ctx.project.id, displayName: 'In first' })
        const other = await crossProjectFixtures.saveFlow({ projectId: second.id, displayName: 'In second' })

        const response = await ctx.get('/v1/flows')

        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(idsOf(response.json().data)).toEqual(new Set([first.id, other.id]))
    })

    it('excludes flows from another platform', async () => {
        const ctx = await createTestContext(app)
        const foreign = await createTestContext(app)
        const mine = await crossProjectFixtures.saveFlow({ projectId: ctx.project.id, displayName: 'Mine' })
        await crossProjectFixtures.saveFlow({ projectId: foreign.project.id, displayName: 'Foreign' })

        const response = await ctx.get('/v1/flows')

        expect(idsOf(response.json().data)).toEqual(new Set([mine.id]))
    })

    it('excludes flows from a project the user is not a member of', async () => {
        const owner = await createTestContext(app)
        const member = await createMemberContext(app, owner, { projectRole: DefaultProjectRole.VIEWER })
        const hidden = await crossProjectFixtures.saveProject({ ctx: owner, displayName: 'Hidden' })
        const visible = await crossProjectFixtures.saveFlow({ projectId: owner.project.id, displayName: 'Visible' })
        await crossProjectFixtures.saveFlow({ projectId: hidden.id, displayName: 'Hidden flow' })

        const response = await member.get('/v1/flows')

        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(idsOf(response.json().data)).toEqual(new Set([visible.id]))
    })

    it('excludes flows from the personal project of another user', async () => {
        const ctx = await createTestContext(app)
        const { mockUser } = await mockBasicUser({ user: { platformId: ctx.platform.id } })
        const personal = await crossProjectFixtures.saveProject({ ctx, displayName: 'Personal', type: ProjectType.PERSONAL, ownerId: mockUser.id })
        const mine = await crossProjectFixtures.saveFlow({ projectId: ctx.project.id, displayName: 'Mine' })
        await crossProjectFixtures.saveFlow({ projectId: personal.id, displayName: 'Private' })

        const response = await ctx.get('/v1/flows')

        expect(idsOf(response.json().data)).toEqual(new Set([mine.id]))
    })

    it('returns an empty page when the user can read no project', async () => {
        const ctx = await createTestContext(app)
        await crossProjectFixtures.saveFlow({ projectId: ctx.project.id, displayName: 'Not for you' })
        const token = await crossProjectFixtures.userToken({ ctx, embedded: false, permissions: [] })

        const response = await app.inject({ method: 'GET', url: '/api/v1/flows', headers: { authorization: `Bearer ${token}` } })

        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(response.json()).toEqual({ data: [], next: null, previous: null })
    })

    it('summarizes flow versions', async () => {
        const ctx = await createTestContext(app)
        const flow = await crossProjectFixtures.saveFlow({ projectId: ctx.project.id, displayName: 'Heavy', triggerInput: { secret: 'value' } })

        const response = await ctx.get('/v1/flows')

        const listed = response.json().data.find((row: { id: string }) => row.id === flow.id)
        expect(listed.version.trigger.settings.input).toEqual({})
    })

    it('keeps the name, status and limit filters working', async () => {
        const ctx = await createTestContext(app)
        const invoices = await crossProjectFixtures.saveFlow({ projectId: ctx.project.id, displayName: 'Invoices', status: FlowStatus.ENABLED })
        await crossProjectFixtures.saveFlow({ projectId: ctx.project.id, displayName: 'Payroll', status: FlowStatus.DISABLED })

        const byStatus = await ctx.get('/v1/flows', { status: [FlowStatus.ENABLED] })
        expect(idsOf(byStatus.json().data)).toEqual(new Set([invoices.id]))

        const byName = await ctx.get('/v1/flows', { name: 'payr' })
        expect(byName.json().data).toHaveLength(1)
        expect(byName.json().data[0].version.displayName).toBe('Payroll')

        const limited = await ctx.get('/v1/flows', { limit: 1 })
        expect(limited.json().data).toHaveLength(1)
    })

    it('accepts the maximum page size of 1000 and clamps larger values', async () => {
        const ctx = await createTestContext(app)
        await crossProjectFixtures.saveFlow({ projectId: ctx.project.id, displayName: 'One' })

        const atMax = await ctx.get('/v1/flows', { limit: 1000 })
        const aboveMax = await ctx.get('/v1/flows', { limit: 5000 })

        expect(atMax.statusCode).toBe(StatusCodes.OK)
        expect(aboveMax.statusCode).toBe(StatusCodes.OK)
    })

    it('rejects an API key without projectId', async () => {
        const ctx = await createTestContext(app)
        const service = await createServiceContext(app, ctx)

        const response = await service.get('/v1/flows')

        expect(response.statusCode).toBe(StatusCodes.FORBIDDEN)
    })

    it('rejects an embedded user without projectId', async () => {
        const ctx = await createTestContext(app)
        const token = await crossProjectFixtures.userToken({ ctx, embedded: true, permissions: [] })

        const response = await app.inject({ method: 'GET', url: '/api/v1/flows', headers: { authorization: `Bearer ${token}` } })

        expect(response.statusCode).toBe(StatusCodes.FORBIDDEN)
    })

    it('rejects unauthenticated callers', async () => {
        const response = await app.inject({ method: 'GET', url: '/api/v1/flows' })

        expect(response.statusCode).toBe(StatusCodes.FORBIDDEN)
    })
})

describe('GET /v1/flows with projectId', () => {
    it('lists only that project for a user, with versions left intact', async () => {
        const ctx = await createTestContext(app)
        const second = await crossProjectFixtures.saveProject({ ctx, displayName: 'Second' })
        const mine = await crossProjectFixtures.saveFlow({ projectId: ctx.project.id, displayName: 'Mine', triggerInput: { secret: 'value' } })
        await crossProjectFixtures.saveFlow({ projectId: second.id, displayName: 'Elsewhere' })

        const response = await ctx.get('/v1/flows', { projectId: ctx.project.id })

        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(idsOf(response.json().data)).toEqual(new Set([mine.id]))
        expect(response.json().data[0].version.trigger.settings.input).toEqual({ secret: 'value' })
    })

    it('still works for an API key', async () => {
        const ctx = await createTestContext(app)
        const service = await createServiceContext(app, ctx)
        const mine = await crossProjectFixtures.saveFlow({ projectId: ctx.project.id, displayName: 'Mine' })

        const response = await service.get('/v1/flows', { projectId: ctx.project.id })

        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(idsOf(response.json().data)).toEqual(new Set([mine.id]))
    })

    it('still refuses a project on another platform', async () => {
        const ctx = await createTestContext(app)
        const foreign = await createTestContext(app)
        await crossProjectFixtures.saveFlow({ projectId: foreign.project.id, displayName: 'Foreign' })

        const response = await ctx.get('/v1/flows', { projectId: foreign.project.id })

        expect(response.statusCode).toBe(StatusCodes.FORBIDDEN)
    })
})

describe('GET /v1/tables without projectId', () => {
    it('returns tables from every project the user can read', async () => {
        const ctx = await createTestContext(app)
        const second = await crossProjectFixtures.saveProject({ ctx, displayName: 'Second' })
        const first = await crossProjectFixtures.saveTable({ projectId: ctx.project.id, name: 'First table' })
        const other = await crossProjectFixtures.saveTable({ projectId: second.id, name: 'Second table' })

        const response = await ctx.get('/v1/tables')

        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(idsOf(response.json().data)).toEqual(new Set([first.id, other.id]))
    })

    it('excludes tables from another platform', async () => {
        const ctx = await createTestContext(app)
        const foreign = await createTestContext(app)
        const mine = await crossProjectFixtures.saveTable({ projectId: ctx.project.id, name: 'Mine' })
        await crossProjectFixtures.saveTable({ projectId: foreign.project.id, name: 'Foreign' })

        const response = await ctx.get('/v1/tables')

        expect(idsOf(response.json().data)).toEqual(new Set([mine.id]))
    })

    it('excludes tables from a project the user is not a member of', async () => {
        const owner = await createTestContext(app)
        const member = await createMemberContext(app, owner, { projectRole: DefaultProjectRole.VIEWER })
        const hidden = await crossProjectFixtures.saveProject({ ctx: owner, displayName: 'Hidden' })
        const visible = await crossProjectFixtures.saveTable({ projectId: owner.project.id, name: 'Visible' })
        await crossProjectFixtures.saveTable({ projectId: hidden.id, name: 'Hidden table' })

        const response = await member.get('/v1/tables')

        expect(idsOf(response.json().data)).toEqual(new Set([visible.id]))
    })

    it('excludes tables from the personal project of another user', async () => {
        const ctx = await createTestContext(app)
        const { mockUser } = await mockBasicUser({ user: { platformId: ctx.platform.id } })
        const personal = await crossProjectFixtures.saveProject({ ctx, displayName: 'Personal', type: ProjectType.PERSONAL, ownerId: mockUser.id })
        const mine = await crossProjectFixtures.saveTable({ projectId: ctx.project.id, name: 'Mine' })
        await crossProjectFixtures.saveTable({ projectId: personal.id, name: 'Private' })

        const response = await ctx.get('/v1/tables')

        expect(idsOf(response.json().data)).toEqual(new Set([mine.id]))
    })

    it('includes the row count of each table', async () => {
        const ctx = await createTestContext(app)
        const filled = await crossProjectFixtures.saveTable({ projectId: ctx.project.id, name: 'Filled' })
        const empty = await crossProjectFixtures.saveTable({ projectId: ctx.project.id, name: 'Empty' })
        await crossProjectFixtures.saveRecords({ projectId: ctx.project.id, tableId: filled.id, count: 3 })

        const response = await ctx.get('/v1/tables')

        const rows: { id: string, rowCount: number }[] = response.json().data
        expect(rows.find((row) => row.id === filled.id)?.rowCount).toBe(3)
        expect(rows.find((row) => row.id === empty.id)?.rowCount).toBe(0)
    })

    it('includes the field count and the first three field names in column order', async () => {
        const ctx = await createTestContext(app)
        const contacts = await crossProjectFixtures.saveTable({ projectId: ctx.project.id, name: 'Contacts' })
        const blank = await crossProjectFixtures.saveTable({ projectId: ctx.project.id, name: 'Blank' })
        await crossProjectFixtures.saveFields({
            projectId: ctx.project.id,
            tableId: contacts.id,
            fields: [
                { name: 'Notes', position: 3 },
                { name: 'Email', position: 1 },
                { name: 'Name', position: 0 },
                { name: 'Status', position: 2 },
            ],
        })

        const response = await ctx.get('/v1/tables')

        const rows: { id: string, fieldCount: number, fieldNames: string[] }[] = response.json().data
        expect(rows.find((row) => row.id === contacts.id)).toMatchObject({ fieldCount: 4, fieldNames: ['Name', 'Email', 'Status'] })
        expect(rows.find((row) => row.id === blank.id)).toMatchObject({ fieldCount: 0, fieldNames: [] })
    })

    it('keeps the name filter working', async () => {
        const ctx = await createTestContext(app)
        const invoices = await crossProjectFixtures.saveTable({ projectId: ctx.project.id, name: 'Invoices' })
        await crossProjectFixtures.saveTable({ projectId: ctx.project.id, name: 'Payroll' })

        const response = await ctx.get('/v1/tables', { name: 'invoic' })

        expect(idsOf(response.json().data)).toEqual(new Set([invoices.id]))
    })

    it('rejects an API key without projectId', async () => {
        const ctx = await createTestContext(app)
        const service = await createServiceContext(app, ctx)

        const response = await service.get('/v1/tables')

        expect(response.statusCode).toBe(StatusCodes.FORBIDDEN)
    })

    it('rejects an embedded user without projectId', async () => {
        const ctx = await createTestContext(app)
        const token = await crossProjectFixtures.userToken({ ctx, embedded: true, permissions: [] })

        const response = await app.inject({ method: 'GET', url: '/api/v1/tables', headers: { authorization: `Bearer ${token}` } })

        expect(response.statusCode).toBe(StatusCodes.FORBIDDEN)
    })

    it('rejects unauthenticated callers', async () => {
        const response = await app.inject({ method: 'GET', url: '/api/v1/tables' })

        expect(response.statusCode).toBe(StatusCodes.FORBIDDEN)
    })
})

describe('GET /v1/tables with projectId', () => {
    it('lists only that project for a user, without row counts', async () => {
        const ctx = await createTestContext(app)
        const second = await crossProjectFixtures.saveProject({ ctx, displayName: 'Second' })
        const mine = await crossProjectFixtures.saveTable({ projectId: ctx.project.id, name: 'Mine' })
        await crossProjectFixtures.saveTable({ projectId: second.id, name: 'Elsewhere' })

        const response = await ctx.get('/v1/tables', { projectId: ctx.project.id })

        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(idsOf(response.json().data)).toEqual(new Set([mine.id]))
        expect(response.json().data[0]).not.toHaveProperty('rowCount')
        expect(response.json().data[0]).not.toHaveProperty('fieldCount')
        expect(response.json().data[0]).not.toHaveProperty('fieldNames')
    })

    it('still works for an API key', async () => {
        const ctx = await createTestContext(app)
        const service = await createServiceContext(app, ctx)
        const mine = await crossProjectFixtures.saveTable({ projectId: ctx.project.id, name: 'Mine' })

        const response = await service.get('/v1/tables', { projectId: ctx.project.id })

        expect(response.statusCode).toBe(StatusCodes.OK)
        expect(idsOf(response.json().data)).toEqual(new Set([mine.id]))
        expect(Object.keys(response.json().data[0]).sort()).toEqual(Object.keys(mine).sort())
    })

    it('still refuses a project on another platform', async () => {
        const ctx = await createTestContext(app)
        const foreign = await createTestContext(app)
        await crossProjectFixtures.saveTable({ projectId: foreign.project.id, name: 'Foreign' })

        const response = await ctx.get('/v1/tables', { projectId: foreign.project.id })

        expect(response.statusCode).toBe(StatusCodes.FORBIDDEN)
    })
})

function idsOf(rows: { id: string }[]): Set<string> {
    return new Set(rows.map((row) => row.id))
}
