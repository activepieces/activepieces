import { apId } from '@activepieces/core-utils'
import { McpServerType, ProjectScopedMcpServer } from '@activepieces/shared'
import { FastifyBaseLogger, FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { apCreateTableTool } from '../../../../src/app/mcp/tools/ap-create-table'
import { apFindRecordsTool } from '../../../../src/app/mcp/tools/ap-find-records'
import { apInsertRecordsTool } from '../../../../src/app/mcp/tools/ap-insert-records'
import { apListTablesTool } from '../../../../src/app/mcp/tools/ap-list-tables'
import { createTestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance
let mockLog: FastifyBaseLogger

beforeAll(async () => {
    app = await setupTestEnvironment()
    mockLog = app.log
})

afterAll(async () => {
    await teardownTestEnvironment()
})

describe('MCP table tools', () => {
    it('ap_find_records returns 50 records by default, says more match, and picks fields', async () => {
        const mcp = await newMcp()
        const created = createdSchema.parse((await apCreateTableTool(mcp, mockLog).execute({
            name: 'Notes',
            fields: [{ name: 'Title', type: 'TEXT' }, { name: 'Body', type: 'TEXT' }],
        })).structuredContent)
        for (const batch of [0, 1]) {
            await apInsertRecordsTool(mcp, mockLog).execute({
                tableId: created.id,
                records: Array.from({ length: 30 }, (_, i) => ({ Title: `t${batch}-${i}`, Body: 'x' })),
            })
        }

        const all = await apFindRecordsTool(mcp, mockLog).execute({ tableId: created.id })
        const allContent = findSchema.parse(all.structuredContent)
        expect(allContent.count).toBe(50)
        expect(allContent.hasMore).toBe(true)
        expect(text(all)).toContain('Found 50 record(s):')
        expect(text(all)).toContain(`Record ID: ${allContent.records[0].id}`)
        expect(text(all)).toContain('More records match.')

        const picked = await apFindRecordsTool(mcp, mockLog).execute({ tableId: created.id, fields: ['Title'], limit: 3 })
        const pickedContent = findSchema.parse(picked.structuredContent)
        expect(pickedContent.count).toBe(3)
        expect(Object.keys(pickedContent.records[0].cells)).toEqual(['Title'])
        expect(text(picked)).toContain('Title: ')
        expect(text(picked)).not.toContain('Body: ')

        const everything = findSchema.parse((await apFindRecordsTool(mcp, mockLog).execute({ tableId: created.id, limit: 100 })).structuredContent)
        expect(everything.count).toBe(60)
        expect(everything.hasMore).toBe(false)
    })

    it('ap_list_tables returns every table with field ids and externalIds, and filters by name', async () => {
        const mcp = await newMcp()
        for (let i = 0; i < 27; i++) {
            await apCreateTableTool(mcp, mockLog).execute({ name: `Table ${i}`, fields: [{ name: 'Name', type: 'TEXT' }] })
        }
        await apCreateTableTool(mcp, mockLog).execute({ name: 'Invoices', fields: [{ name: 'Amount', type: 'NUMBER' }] })

        const all = await apListTablesTool(mcp, mockLog).execute({})
        expect(listSchema.parse(all.structuredContent).count).toBe(28)
        expect(text(all)).not.toContain('Showing first')

        const filtered = await apListTablesTool(mcp, mockLog).execute({ name: 'invoi' })
        const filteredContent = listSchema.parse(filtered.structuredContent)
        expect(filteredContent.tables.map(t => t.name)).toEqual(['Invoices'])
        const [table] = filteredContent.tables
        const [field] = table.fields
        expect(field).toMatchObject({ name: 'Amount', type: 'NUMBER' })
        expect(text(filtered)).toContain(`externalId: ${table.externalId}`)
        expect(text(filtered)).toContain(`Amount (id: ${field.id}, externalId: ${field.externalId}, type: NUMBER)`)

        const none = await apListTablesTool(mcp, mockLog).execute({ name: 'no-such-table' })
        expect(text(none)).toContain('No tables matching "no-such-table".')
    })
})

async function newMcp(): Promise<ProjectScopedMcpServer> {
    const ctx = await createTestContext(app)
    return {
        id: apId(),
        created: new Date().toISOString(),
        updated: new Date().toISOString(),
        projectId: ctx.project.id,
        platformId: null,
        type: McpServerType.PROJECT,
        token: apId(),
        disabledTools: null,
    }
}

function text(result: { content: Array<{ type: 'text', text: string }> }): string {
    return result.content.map(c => c.text).join('\n')
}

const createdSchema = z.object({
    id: z.string(),
    fields: z.array(z.object({ name: z.string(), type: z.string() })),
})

const findSchema = z.object({
    records: z.array(z.object({ id: z.string(), cells: z.record(z.string(), z.unknown()) })),
    count: z.number(),
    hasMore: z.boolean(),
})

const listSchema = z.object({
    tables: z.array(z.object({
        id: z.string(),
        externalId: z.string(),
        name: z.string(),
        fields: z.array(z.object({ id: z.string(), externalId: z.string(), name: z.string(), type: z.string() })),
    })),
    count: z.number(),
})
