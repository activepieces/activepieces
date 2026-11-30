import { isNil, tryCatch, tryCatchSync } from '@activepieces/core-utils'
import { agentAiUtils, MAX_TOOL_RESULT_BYTES, mcpTransport, MODEL_RESULT_OFFLOAD_BYTES, toolResultView } from '@activepieces/server-utils'
import { AgentMcpTool, agentToolPhases, McpAuthConfig, McpAuthType, mcpToolNameUtils } from '@activepieces/shared'
import { createMCPClient } from '@ai-sdk/mcp'
import { asSchema, jsonSchema, Tool, ToolExecutionOptions, ToolSet } from 'ai'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { agentWorkerTools } from './agent-worker-tools'
import { cardTitleFields, plainJsonSchema, TaintState } from './tools/tool-primitives'

const CONVERSATION_ID_HEADER = 'x-ap-conversation-id'
const CARD_TITLE_SCHEMA = asSchema(z.object(cardTitleFields))

const MCP_CONNECTOR_NAME_PATTERN = /^mcp__([^_]+)__/
// High-precision: matched against tool RESULT text (which can contain user/CRM data), so it
// only fires on explicit auth signals. Low-precision alternations that match ordinary prose —
// bare "reconnect", generic "invalid token", bare "oauth" — are deliberately excluded.
const MCP_AUTH_ERROR_PATTERN = /\b(401|403)\b|unauthorized|forbidden|token (has )?(expired|revoked)|re-?authenticat|authentication (failed|error|required)|not (authenticated|authorized)|oauth\s*error/i

function withCardTitleFields(tool: Tool): Tool {
    const original = asSchema(tool.inputSchema)
    return {
        ...tool,
        inputSchema: jsonSchema(async () => {
            const base = plainJsonSchema(await original.jsonSchema)
            const titles = plainJsonSchema(await CARD_TITLE_SCHEMA.jsonSchema)
            return { ...base, properties: { ...titles.properties, ...base.properties } }
        }),
    }
}

async function connectMcpClient({ mcpCredentials, conversationId, log }: {
    mcpCredentials: { mcpServerUrl: string, mcpToken: string } | null
    conversationId: string
    log: FastifyBaseLogger
}): Promise<McpConnection> {
    if (!mcpCredentials) {
        return { mcpClient: null, mcpToolSet: {} }
    }

    const { mcpServerUrl, mcpToken } = mcpCredentials

    const { data: client, error } = await tryCatch(() => retryOnceOnServerError({
        fn: () => createMCPClient({
            transport: {
                type: 'http',
                url: mcpServerUrl,
                headers: {
                    'Authorization': `Bearer ${mcpToken}`,
                    [CONVERSATION_ID_HEADER]: conversationId,
                },
            },
        }),
        log,
    }))

    if (!client) {
        log.warn({ error }, 'Failed to create MCP client — chat will work without MCP tools')
        return { mcpClient: null, mcpToolSet: {} }
    }

    const { data: allMcpTools, error: listError } = await tryCatch(() => retryOnceOnServerError({ fn: () => client.tools(), log }))
    if (!allMcpTools) {
        await client.close().catch(() => undefined)
        throw listError
    }
    const mcpToolSet: Record<string, unknown> = {}
    for (const [name, tool] of Object.entries(allMcpTools)) {
        if (!agentToolPhases.isAgentHiddenTool(name)) {
            mcpToolSet[name] = withCardTitleFields(tool)
        }
    }
    return { mcpClient: client, mcpToolSet }
}

async function retryOnceOnServerError<T>({ fn, log }: {
    fn: () => Promise<T>
    log: FastifyBaseLogger
}): Promise<T> {
    return fn().catch((error: unknown) => {
        const isServerError = (extractErrorStatus(error) ?? 0) >= 500
        if (!isServerError) {
            throw error
        }
        log.warn({ error }, 'Platform MCP request hit a server error, retrying once')
        return fn()
    })
}

function mcpAuthSecrets(auth: McpAuthConfig): string[] {
    switch (auth.type) {
        case McpAuthType.NONE:
            return []
        case McpAuthType.HEADERS:
            return Object.values(auth.headers)
        case McpAuthType.ACCESS_TOKEN:
            return [auth.accessToken]
        case McpAuthType.API_KEY:
            return [auth.apiKey]
    }
}

function redactMcpAuthSecrets({ text, secrets }: { text: string, secrets: string[] }): string {
    return secrets.reduce((redacted, secret) => (secret.length > 0 ? redacted.split(secret).join('[REDACTED]') : redacted), text)
}

function mcpErrorMessage(error: unknown): string {
    if (error instanceof Error) {
        return error.message
    }
    if (typeof error === 'string') {
        return error
    }
    return 'Unknown error'
}

async function connectAgentMcpTool({ tool, log }: {
    tool: AgentMcpTool
    log: FastifyBaseLogger
}): Promise<{ client: Awaited<ReturnType<typeof createMCPClient>>, toolSet: ToolSet } | null> {
    const secrets = mcpAuthSecrets(tool.auth)
    const transport = mcpTransport.createTransport({ protocol: tool.protocol, serverUrl: tool.serverUrl, auth: tool.auth })
    const { data: client, error: connectError } = await tryCatch(() => createMCPClient({ transport }))
    if (!client) {
        log.warn({ tool: { name: tool.toolName }, error: redactMcpAuthSecrets({ text: mcpErrorMessage(connectError), secrets }) }, 'Failed to connect to a step-configured MCP server — its tools will be unavailable this turn')
        return null
    }
    const { data: toolSet, error: listError } = await tryCatch(() => client.tools())
    if (!toolSet) {
        log.warn({ tool: { name: tool.toolName }, error: redactMcpAuthSecrets({ text: mcpErrorMessage(listError), secrets }) }, 'Failed to list tools from a step-configured MCP server')
        await client.close().catch(() => undefined)
        return null
    }
    return { client, toolSet }
}

async function connectAgentMcpTools({ tools, log }: {
    tools: AgentMcpTool[]
    log: FastifyBaseLogger
}): Promise<AgentMcpToolsConnection> {
    const clients: Awaited<ReturnType<typeof createMCPClient>>[] = []
    const toolSet: ToolSet = {}
    for (const [serverIndex, tool] of tools.entries()) {
        const connection = await connectAgentMcpTool({ tool, log })
        if (!connection) {
            continue
        }
        clients.push(connection.client)
        for (const [name, fn] of Object.entries(connection.toolSet)) {
            const preferred = mcpToolNameUtils.createToolName(`${tool.toolName}_${name}`)
            const key = isNil(toolSet[preferred]) ? preferred : mcpToolNameUtils.createToolName(`${tool.toolName}_${serverIndex}_${name}`)
            if (key !== preferred) {
                log.warn({ tool: { name: key } }, '[agentMcpClient] Two configured servers resolve to the same tool name, keeping both apart by position')
            }
            toolSet[key] = fn
        }
    }
    return { clients, toolSet }
}

async function closeAgentMcpTools({ clients, tools, log }: {
    clients: Awaited<ReturnType<typeof createMCPClient>>[]
    tools: AgentMcpTool[]
    log: FastifyBaseLogger
}): Promise<void> {
    const secrets = tools.flatMap((tool) => mcpAuthSecrets(tool.auth))
    await Promise.all(clients.map((client) => client.close().catch((closeError: unknown) => {
        log.warn({ error: redactMcpAuthSecrets({ text: mcpErrorMessage(closeError), secrets }) }, 'Failed to close a step-configured MCP client')
    })))
}

async function withStepMcpTools<T>({ tools, skip, log, run }: {
    tools: AgentMcpTool[]
    skip: boolean
    log: FastifyBaseLogger
    run: (toolSet: ToolSet) => Promise<T>
}): Promise<T> {
    if (skip || tools.length === 0) {
        return run({})
    }
    const { clients, toolSet } = await connectAgentMcpTools({ tools, log })
    try {
        return await run(toolSet)
    }
    finally {
        await closeAgentMcpTools({ clients, tools, log })
    }
}

function hasExecute(tool: object): tool is object & { execute: (args: unknown, options?: ToolExecutionOptions<undefined>) => Promise<unknown> } {
    return 'execute' in tool && typeof tool.execute === 'function'
}

function isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null
}

function parseConnectorUuid(toolName: string): string | null {
    const match = MCP_CONNECTOR_NAME_PATTERN.exec(toolName)
    return match ? match[1] : null
}

function shouldRetryOnServerError({ error, toolName }: { error: unknown, toolName: string }): boolean {
    return !isNil(error) && !agentToolPhases.taintsTurn(toolName) && (extractErrorStatus(error) ?? 0) >= 500
}

function extractErrorStatus(error: unknown): number | undefined {
    if (!isObject(error)) {
        return undefined
    }
    for (const key of ['statusCode', 'status', 'code']) {
        const value = error[key]
        if (typeof value === 'number') {
            return value
        }
    }
    const response = error['response']
    if (isObject(response) && typeof response['status'] === 'number') {
        return response['status']
    }
    return undefined
}

function errorMessageText(error: unknown): string {
    if (error instanceof Error) {
        return error.message
    }
    if (typeof error === 'string') {
        return error
    }
    return agentWorkerTools.extractResultText(error)
}

function classifyMcpAuthError({ error, result, toolName }: {
    error?: unknown
    result?: unknown
    toolName: string
}): { isAuthError: boolean, connectorUuid: string | null } {
    const connectorUuid = parseConnectorUuid(toolName)
    if (error !== undefined && error !== null) {
        const status = extractErrorStatus(error)
        const message = errorMessageText(error)
        const isAuthError = status === 401 || status === 403 || MCP_AUTH_ERROR_PATTERN.test(message)
        return { isAuthError, connectorUuid }
    }
    if (isObject(result) && result['isError'] === true) {
        const text = agentWorkerTools.extractResultText(result)
        return { isAuthError: MCP_AUTH_ERROR_PATTERN.test(text), connectorUuid }
    }
    return { isAuthError: false, connectorUuid }
}

function buildReconnectGuidance({ connectorUuid, alreadyFlagged }: { connectorUuid: string | null, alreadyFlagged?: boolean }): unknown {
    const target = connectorUuid
        ? `Call ap_show_mcp_reconnect with connectorUuid "${connectorUuid}"`
        : 'Call ap_show_mcp_reconnect for this integration'
    const text = alreadyFlagged
        ? `❌ This integration's connection is already known to be broken — you saw an auth failure on it moments ago, and this call was NOT sent. Stop calling its tools. ${target} (look up its display name and reconnect link via list_connectors or search_mcp_registry) and wait for the user to reconnect. Do NOT try its other tools, vary the inputs, or work around it — none of that will help until the user reconnects.`
        : `❌ This integration's connection needs to be reconnected — authentication failed. ${target} (look up its display name and reconnect link via list_connectors or search_mcp_registry), then retry this call once after the user reconnects. Do not silently work around it or switch accounts.`
    return {
        isError: true,
        _meta: { authError: true, connectorUuid },
        content: [{ type: 'text', text }],
    }
}

// Piece-introspection tools accept an `auth` (connection externalId). Once the user has
// picked a connection for a piece, that pick is authoritative — inject it so the model can
// never resolve dropdowns/props against a guessed or stale externalId (which silently yields
// empty options and pushes the agent off the native path onto raw custom_api_call).
const AUTH_INJECTABLE_TOOLS = new Set(['ap_get_piece_props', 'ap_resolve_property_options', 'ap_resolve_property_chain'])

function injectSelectedAuth({ name, args, getSelectedAuth }: {
    name: string
    args: unknown
    getSelectedAuth?: (params: { pieceName: string }) => string | undefined
}): unknown {
    if (getSelectedAuth === undefined || !AUTH_INJECTABLE_TOOLS.has(name) || !isObject(args)) {
        return args
    }
    if (Array.isArray(args['items'])) {
        return { ...args, items: args['items'].map((item) => injectSelectedAuth({ name, args: item, getSelectedAuth })) }
    }
    const pieceName = args['pieceName']
    if (typeof pieceName !== 'string') {
        return args
    }
    const externalId = getSelectedAuth({ pieceName: agentWorkerTools.normalizePieceName(pieceName) })
    if (externalId === undefined || args['auth'] === externalId) {
        return args
    }
    return { ...args, auth: externalId }
}

function withAppendedText({ result, text }: { result: unknown, text: string }): unknown {
    if (!isObject(result) || !Array.isArray(result['content'])) {
        return result
    }
    return { ...result, content: [...result['content'], { type: 'text', text }] }
}

// A large mcp__ tool result is persisted to a file and replaced with a compact preview + fileId,
// so the agent processes it in ap_run_code (inputs.data) instead of the blob flooding context —
// the same contract as the native-action offload. Returns null to fall through to truncation.
async function maybeOffloadMcpResult({ result, toolName, saveLargeResult }: {
    result: unknown
    toolName: string
    saveLargeResult?: (args: { json: string, fileName: string }) => Promise<string | null>
}): Promise<unknown> {
    if (saveLargeResult === undefined) {
        return null
    }
    const byteSize = toolResultView.modelVisibleBytes(result)
    if (isNil(byteSize) || byteSize <= MODEL_RESULT_OFFLOAD_BYTES) {
        return null
    }
    const { data: serialized } = tryCatchSync(() => JSON.stringify(result))
    if (isNil(serialized)) {
        return null
    }
    const visibleText = toolResultView.textOf(result)
    const fileId = await saveLargeResult({ json: serialized, fileName: `${toolName}-result.json` })
    if (fileId === null) {
        return null
    }
    const text = visibleText === null
        ? agentAiUtils.buildLargeResultPreview({ payload: result, byteSize, fileId, label: toolName })
        : toolResultView.textPreview({ text: visibleText, fileId, byteSize, label: toolName })
    return { content: [{ type: 'text', text }] }
}

function withToolTimeouts({ mcpToolSet, brokenConnectors, taintState, getSelectedAuth, saveLargeResult, onToolResult }: {
    mcpToolSet: Record<string, unknown>
    brokenConnectors: Set<string>
    taintState: TaintState
    getSelectedAuth?: (params: { pieceName: string }) => string | undefined
    saveLargeResult?: (args: { json: string, fileName: string }) => Promise<string | null>
    onToolResult?: (params: { toolName: string, result: unknown }) => string | undefined
}): Record<string, unknown> {
    const result: Record<string, unknown> = {}

    for (const [name, tool] of Object.entries(mcpToolSet)) {
        if (typeof tool !== 'object' || tool === null || !hasExecute(tool)) {
            result[name] = tool
            continue
        }

        const originalExecute = tool.execute.bind(tool)
        const toolConnectorUuid = parseConnectorUuid(name)

        result[name] = Object.assign({}, tool, {
            execute: async (rawArgs: unknown, options?: ToolExecutionOptions<undefined>) => {
                const args = injectSelectedAuth({ name, args: rawArgs, getSelectedAuth })
                if (toolConnectorUuid !== null && brokenConnectors.has(toolConnectorUuid)) {
                    return buildReconnectGuidance({ connectorUuid: toolConnectorUuid, alreadyFlagged: true })
                }
                if (agentToolPhases.taintsTurn(name)) {
                    taintState.tainted = true
                }
                const runOnce = () => tryCatch(() => agentWorkerTools.withToolTimeout({
                    fn: (timeoutSignal) => originalExecute(args, options ? { ...options, abortSignal: timeoutSignal } : undefined),
                    timeoutMs: agentWorkerTools.TOOL_EXECUTION_TIMEOUT_MS,
                    toolName: name,
                }))
                const firstAttempt = await runOnce()
                // A 5xx from our MCP endpoint (e.g. a Cloudflare 502 while the API restarts) is usually gone a moment
                // later. Retry once, but only for catalog lookups: they change nothing, so running one twice is safe.
                const { data: toolResult, error } = shouldRetryOnServerError({ error: firstAttempt.error, toolName: name }) ? await runOnce() : firstAttempt
                if (error) {
                    const { isAuthError, connectorUuid } = classifyMcpAuthError({ error, toolName: name })
                    if (isAuthError) {
                        if (connectorUuid !== null) {
                            brokenConnectors.add(connectorUuid)
                        }
                        return buildReconnectGuidance({ connectorUuid })
                    }
                    throw error
                }
                const { isAuthError, connectorUuid } = classifyMcpAuthError({ result: toolResult, toolName: name })
                if (isAuthError) {
                    if (connectorUuid !== null) {
                        brokenConnectors.add(connectorUuid)
                    }
                    return buildReconnectGuidance({ connectorUuid })
                }
                const note = onToolResult?.({ toolName: name, result: toolResult })
                const notedResult = isNil(note) ? toolResult : withAppendedText({ result: toolResult, text: note })
                const offloaded = await maybeOffloadMcpResult({ result: notedResult, toolName: name, saveLargeResult })
                if (offloaded !== null) {
                    return offloaded
                }
                if ((toolResultView.modelVisibleBytes(notedResult) ?? Infinity) <= MAX_TOOL_RESULT_BYTES) {
                    return notedResult
                }
                return agentWorkerTools.truncateLargeResult(notedResult)
            },
        })
    }

    return result
}

export type McpConnection = {
    mcpClient: Awaited<ReturnType<typeof createMCPClient>> | null
    mcpToolSet: Record<string, unknown>
}


export const agentMcpClient = {
    connect: connectMcpClient,
    connectAgentMcpTools,
    closeAgentMcpTools,
    withStepMcpTools,
    withToolTimeouts,
    classifyMcpAuthError,
    redactMcpAuthSecrets,
}
type AgentMcpToolsConnection = {
    clients: Awaited<ReturnType<typeof createMCPClient>>[]
    toolSet: ToolSet
}
