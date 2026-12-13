import { Permission } from '@activepieces/core-utils'
import { McpToolDefinition, ProjectScopedMcpServer } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { fieldService } from '../../tables/field/field.service'
import { tableService } from '../../tables/table/table.service'
import { mcpUtils } from './mcp-utils'
import { formatFieldInfo } from './table-utils'

const FETCH_LIMIT = 100

const listTablesInput = z.object({
    name: z.string().optional().describe('Only tables whose name contains this text (case-insensitive)'),
})

export const apListTablesTool = (mcp: ProjectScopedMcpServer, log: FastifyBaseLogger): McpToolDefinition => {
    return {
        title: 'ap_list_tables',
        permission: Permission.READ_TABLE,
        description: 'List all tables in the current project with their fields (name, type, id, externalId) and row counts. Use this to discover available tables before querying or modifying data. Filter with name (case-insensitive contains). Each table has two ids: use "id" with the record/field MCP tools (ap_insert_records, ap_find_records, ap_manage_fields, etc.), and use "externalId" as the table_id value when configuring a Tables piece step inside a flow.',
        inputSchema: listTablesInput.shape,
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        execute: async (args) => {
            try {
                const { name } = listTablesInput.parse(args)
                const trimmedName = name?.trim()
                const result = await tableService.list({
                    projectId: mcp.projectId,
                    cursor: undefined,
                    limit: FETCH_LIMIT,
                    name: trimmedName ? trimmedName : undefined,
                    externalIds: undefined,
                    folderId: undefined,
                    includeRowCount: true,
                })

                if (result.data.length === 0) {
                    const emptyText = trimmedName ? `No tables matching "${trimmedName}".` : 'No tables found in this project.'
                    return {
                        content: [{ type: 'text', text: emptyText }],
                        structuredContent: { tables: [], count: 0 },
                    }
                }

                const fieldsByTable = await fieldService.getAllByTableIds({
                    projectId: mcp.projectId,
                    tableIds: result.data.map(t => t.id),
                })

                const tables = result.data.map((table) => ({ table, fields: fieldsByTable.get(table.id) ?? [], rowCount: table.rowCount ?? 0 }))
                const tableDetails = tables.map(({ table, fields, rowCount }) => {
                    const fieldLines = fields.map(f => `    - ${formatFieldInfo(f)}`).join('\n')
                    return `- ${table.name} (id: ${table.id}, externalId: ${table.externalId}) — ${rowCount} records\n  Fields:\n${fieldLines}`
                })

                const idHint = '\n\nℹ️ Use "id" with the record/field tools; use "externalId" as table_id when configuring a Tables piece step in a flow.'
                const truncationNote = result.data.length >= FETCH_LIMIT
                    ? `\n\n⚠️ Showing first ${FETCH_LIMIT} tables. There may be more in this project.`
                    : ''
                return {
                    content: [{ type: 'text', text: tableDetails.join('\n\n') + idHint + truncationNote }],
                    structuredContent: {
                        tables: tables.map(({ table, fields, rowCount }) => ({
                            id: table.id,
                            externalId: table.externalId,
                            name: table.name,
                            rowCount,
                            fields: fields.map(f => ({ id: f.id, externalId: f.externalId, name: f.name, type: f.type })),
                        })),
                        count: tables.length,
                    },
                }
            }
            catch (err) {
                log.error({ error: err, project: { id: mcp.projectId } }, 'ap_list_tables failed')
                return mcpUtils.mcpToolError('Failed to list tables', err)
            }
        },
    }
}
