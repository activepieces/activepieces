import { McpToolDefinition, ProjectScopedMcpServer } from '@activepieces/shared'
import { hooksFactory } from '../helper/hooks-factory'

export const mcpToolHooks = hooksFactory.create<McpToolHooks>(_log => ({
    editionTools: () => [],
}))

export type McpToolHooks = {
    editionTools(params: { mcp: ProjectScopedMcpServer, userId: string | undefined }): McpToolDefinition[]
}
