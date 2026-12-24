import { isNil, isObject, parseToJsonIfPossible, spreadIfDefined, tryCatch } from '@activepieces/core-utils'
import { READ_RESULT_TOOL_NAME, toolResultView } from '@activepieces/server-utils'
import { agentApprovalRules, AgentOutputField, AgentOutputFieldType, AgentRunSource, apId, BuildPlanEvent, TASK_COMPLETION_TOOL_NAME } from '@activepieces/shared'
import { asSchema, FlexibleSchema, jsonSchema, JSONSchema7, tool, ToolExecutionOptions, ToolSet } from 'ai'
import { z } from 'zod'
import { AgentEventEmitter, GateDecision, gateNoResponseMessage, plainJsonSchema, QUESTION_ICON_NAMES, TaintState, toolHasExecute } from './tool-primitives'

export function createLocalTools({ onSetProjectContext, projects }: {
    onSetProjectContext: (projectId: string | null) => Promise<{ success: boolean, error?: string }>
    projects: Array<{ id: string, displayName: string, type: string }>
}): ToolSet {
    const availableProjectIds = new Set(projects.map((p) => p.id))

    return {
        ap_select_project: tool({
            description: 'Select a project to work in. All subsequent tool calls will operate on this project.',
            inputSchema: z.object({
                projectId: z.string().describe('The project ID to switch to'),
            }),
            execute: async (input) => {
                if (!availableProjectIds.has(input.projectId)) {
                    return { success: false, error: `Project ${input.projectId} is not accessible.` }
                }
                const project = projects.find((p) => p.id === input.projectId)
                const outcome = await onSetProjectContext(input.projectId)
                if (!outcome.success) {
                    return { success: false, error: outcome.error }
                }
                return { success: true, message: `Now working in project ${project?.displayName ?? input.projectId}.` }
            },
        }),

        ap_deselect_project: tool({
            description: 'Clear project context. Useful when working across multiple projects.',
            inputSchema: z.object({}),
            execute: async () => {
                const outcome = await onSetProjectContext(null)
                if (!outcome.success) {
                    return { success: false, error: outcome.error }
                }
                return { success: true, message: 'Project context cleared.' }
            },
        }),
    }
}

export function createAgentSurfaceTools({ executeTool, source, taintState, eventEmitter, waitForApproval, onGateOpened }: {
    executeTool: (toolName: string, toolInput: Record<string, unknown>) => Promise<unknown>
    source: AgentRunSource
    taintState: TaintState
    eventEmitter: AgentEventEmitter
    waitForApproval: (params: { gateId: string, timeoutMs?: number }) => Promise<GateDecision>
    onGateOpened?: (params: { gateId: string, toolName: string, displayName: string, toolInput: Record<string, unknown> }) => Promise<void>
}): ToolSet {
    const runAfterApprovalIfAsked = async ({ toolName, toolInput, toolCallId }: { toolName: string, toolInput: Record<string, unknown>, toolCallId: string }): Promise<unknown> => {
        if (!agentApprovalRules.shouldAsk({ toolName, context: { source, tainted: taintState.tainted } })) {
            return executeTool(toolName, toolInput)
        }
        const label = AGENT_CHANGE_LABELS[toolName] ?? toolName
        eventEmitter.emitActionPreview({ toolCallId, pieceName: '', actionName: toolName, actionDisplayName: label, input: toolInput, isBatch: false })
        await tryCatch(async () => onGateOpened?.({ gateId: toolCallId, toolName, displayName: label, toolInput }))
        const decision = await waitForApproval({ gateId: toolCallId })
        if (decision.outcome !== 'approved') {
            const text = decision.outcome === 'timeout' ? gateNoResponseMessage('agent change approval') : 'The user declined this change to the agent. Do not retry it; ask what they want instead.'
            return { error: text }
        }
        return executeTool(toolName, { ...toolInput, approvedGateId: toolCallId })
    }
    return {
        ap_list_agents: tool({
            description: 'List the saved agents in the active project, with whether each one is published. Call it before offering to create an agent, so you build on what exists instead of adding a near-duplicate, and when the user asks what agents they have.',
            inputSchema: z.object({}),
            execute: async (toolInput) => {
                return executeTool('ap_list_agents', toolInput)
            },
        }),

        ap_add_agent_tool: tool({
            description: 'Give a saved agent piece actions it can call, so it can do the work rather than only reason about it. Look them up first (ap_research_pieces for the piece and action names, ap_list_connections for the connection). Pass every action for one piece in a single call — one call per piece, never several at once for the same agent.',
            inputSchema: z.object({
                agentId: z.string().optional().describe('The id returned by ap_list_agents, ap_create_agent or ap_update_agent. Leave it out when you are changing the agent this conversation belongs to'),
                pieceName: z.string().describe('Full piece name, e.g. "@activepieces/piece-gmail"'),
                actionNames: z.array(z.string()).describe('Action names within that piece, e.g. ["gmail_search_mail"]'),
                connectionExternalId: z.string().optional().describe('externalId from ap_list_connections, for a piece that needs an account'),
                publish: z.boolean().optional().describe('Make the agent live with these tools in the same step'),
            }),
            execute: async (toolInput, { toolCallId }: ToolExecutionOptions<undefined>) => {
                return runAfterApprovalIfAsked({ toolName: 'ap_add_agent_tool', toolInput, toolCallId })
            },
        }),

        ap_remove_agent_tool: tool({
            description: 'Take piece actions away from a saved agent, when the user no longer wants it doing that or a tool was added by mistake. Pass every action to remove in one call. If two of the agent\'s pieces share an action name, pass pieceName to say which one.',
            inputSchema: z.object({
                agentId: z.string().optional().describe('The id returned by ap_list_agents. Leave it out when you are changing the agent this conversation belongs to'),
                actionNames: z.array(z.string()).describe('Action names to remove, e.g. ["gmail_search_mail"]'),
                pieceName: z.string().optional().describe('Full piece name, only needed when the same action name is on two of the agent\'s pieces'),
                publish: z.boolean().optional().describe('Make the agent live without these tools in the same step'),
            }),
            execute: async (toolInput, { toolCallId }: ToolExecutionOptions<undefined>) => {
                return runAfterApprovalIfAsked({ toolName: 'ap_remove_agent_tool', toolInput, toolCallId })
            },
        }),

        ap_update_agent: tool({
            description: 'Change a saved agent\'s name, description or instructions, and publish it. Send the full new instructions, not a diff — they replace what is there. Pass publish: true whenever the user wants the result live, including when they only ask you to publish and change nothing else.',
            inputSchema: z.object({
                agentId: z.string().optional().describe('The id returned by ap_list_agents or ap_create_agent. Leave it out when you are changing the agent this conversation belongs to'),
                displayName: z.string().optional(),
                description: z.string().optional(),
                instructions: z.string().optional().describe('The agent\'s full new standing brief, in second person'),
                publish: z.boolean().optional().describe('Make the change live for flows and chats in the same step'),
            }),
            execute: async (toolInput, { toolCallId }: ToolExecutionOptions<undefined>) => {
                return runAfterApprovalIfAsked({ toolName: 'ap_update_agent', toolInput, toolCallId })
            },
        }),

        ap_create_agent: tool({
            description: 'Create a saved agent in the active project from a name and instructions. Write the instructions as the agent\'s own standing brief, in second person, covering what it does and what it must not do.',
            inputSchema: z.object({
                displayName: z.string().describe('Short name the user will recognise, e.g. "Inbox triage"'),
                instructions: z.string().describe('The agent\'s standing brief, in second person'),
                description: z.string().optional().describe('One line on what it is for'),
            }),
            execute: async (toolInput, { toolCallId }: ToolExecutionOptions<undefined>) => {
                return runAfterApprovalIfAsked({ toolName: 'ap_create_agent', toolInput, toolCallId })
            },
        }),
    }
}

export function createResultTools({ readFile, taintState }: {
    readFile: (fileId: string) => Promise<Buffer>
    taintState: TaintState
}): ToolSet {
    const loaded = new Map<string, unknown>()
    const previous = { args: '' }
    return {
        [READ_RESULT_TOOL_NAME]: tool({
            description: 'Read part of a tool result that was cut and saved as a file (its "Output cut" notice names the fileId). Use this instead of calling the tool again.\nCount or find items with where, e.g. {"fileId":"…","path":"content","where":{"albumId":37},"limit":1}: the header says how many match.\nText match (e.g. emails ending ".biz"): use search.\nTo page, follow the offset in the [More: …] footer; repeating the same offset returns the same items.',
            inputSchema: z.object({
                fileId: z.string().describe('The fileId from the "Output cut" notice'),
                path: z.string().optional().describe('Where to read in a JSON result, e.g. "records", "messages[3].payload.headers". Omit for the root.'),
                fields: z.array(z.string()).optional().describe('Keys to keep from each item or the object, dotted for nested ones, e.g. ["id", "name", "properties.email"]'),
                where: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).optional().describe('At least one field and value; keeps list items whose fields equal them, dotted keys allowed, e.g. {"status": "open", "owner.id": 7}. Leave it out to keep all items.'),
                search: z.string().optional().describe('Only items or lines containing this text, case-insensitive'),
                offset: z.number().int().min(0).optional().describe('First item (JSON list) or line (text) to return, 0-based'),
                limit: z.number().int().min(1).max(500).optional().describe('How many items or lines (default 20 items / 200 lines)'),
            }),
            execute: async ({ fileId, path, fields, where, search, offset, limit }) => {
                taintState.tainted = true
                const knownIds = [...loaded.keys()]
                if (isPlaceholderFileId(fileId) && knownIds.length === 1) {
                    return { error: `fileId "${fileId}" is not a saved file. Use fileId "${knownIds[0]}".` }
                }
                const { data: stored, error } = await tryCatch(() => cachedResultFile({ loaded, readFile, fileId }))
                if (error || isNil(stored)) {
                    return { error: `Could not read file ${fileId}. Use the fileId from an "Output cut" notice in this conversation.` }
                }
                const args = JSON.stringify({ fileId, path, fields, where, search, offset, limit })
                const repeated = args === previous.args
                previous.args = args
                const output = toolResultView.read({ stored, fileId, ...spreadIfDefined('path', path), ...spreadIfDefined('fields', fields), ...spreadIfDefined('where', where), ...spreadIfDefined('search', search), ...spreadIfDefined('offset', offset), ...spreadIfDefined('limit', limit) })
                return repeated ? `${REPEATED_CALL_NOTE}\n${output}` : output
            },
        }),
    }
}

export async function loadResultFile({ readFile, fileId }: { readFile: (fileId: string) => Promise<Buffer>, fileId: string }): Promise<unknown> {
    const text = (await readFile(fileId)).toString('utf8')
    return parseToJsonIfPossible(text) ?? text
}

export function createThinkingTools(): ToolSet {
    return {
        ap_update_thinking_status: tool({
            description: 'Update the current thinking status displayed to the user. Call this before each tool call to explain what you are about to do in a short human-readable label.',
            inputSchema: z.object({
                status: z.string().describe('Short human-readable label for the current step, e.g. "Searching for Gmail flows", "Creating flow trigger"'),
            }),
            execute: async () => {
                return { success: true }
            },
        }),
    }
}

export function createBuildPlanTools({ eventEmitter, getProjectId }: {
    eventEmitter: AgentEventEmitter
    getProjectId: () => string | null
}): { tools: ToolSet, onFlowToolResult: (params: { toolName: string, input?: unknown, result: unknown }) => string | undefined, withPlanStepIds: (mcpTools: Record<string, unknown>) => Record<string, unknown> } {
    const buildId = apId()
    let currentPlan: BuildPlanEvent | null = null
    let plannedRows: PlannedRow[] = []
    const links: PlanLinks = { byRow: new Map(), declared: new Set() }
    const builtFlows = new Map<string, BuiltFlow>()
    const createdFlowIds = new Set<string>()
    const emit = (event: BuildPlanEvent): void => {
        currentPlan = event
        eventEmitter.emitBuildPlan(event)
    }
    const withRows = (plan: BuildPlanEvent): BuildPlanEvent => buildPlanSync.withBuiltRows({ plan, builtFlows: [...builtFlows.values()], plannedRows, links })
    const flowRowIds = (): string[] => plannedRows.filter((row) => !isNil(row.flowName)).map((row) => row.id)
    const linkFlow = ({ flowId, planStepId }: { flowId: string, planStepId: string }): void => {
        links.declared.add(flowId)
        if (!flowRowIds().includes(planStepId)) {
            return
        }
        const replaced = links.byRow.get(planStepId)
        if (!isNil(replaced) && replaced !== flowId) {
            builtFlows.delete(replaced)
            createdFlowIds.delete(replaced)
        }
        for (const [rowId, linked] of links.byRow) {
            if (linked === flowId) {
                links.byRow.delete(rowId)
            }
        }
        links.byRow.set(planStepId, flowId)
    }
    const onFlowToolResult = ({ toolName, input, result }: { toolName: string, input?: unknown, result: unknown }): string | undefined => {
        const planStepId = isObject(input) && typeof input['planStepId'] === 'string' ? input['planStepId'] : undefined
        const resultFlowId = FLOW_CREATING_TOOLS.has(toolName) ? buildPlanSync.flowIdOf({ result }) : null
        if (toolName === 'ap_create_flow' && !isNil(resultFlowId)) {
            createdFlowIds.add(resultFlowId)
        }
        if (!isNil(resultFlowId) && !isNil(planStepId)) {
            linkFlow({ flowId: resultFlowId, planStepId })
        }
        const built = buildPlanSync.builtFlowOf({ result })
        const acceptable = toolName === 'ap_build_flow' || (!isNil(built) && (createdFlowIds.has(built.flowId) || builtFlows.has(built.flowId)))
        if (!isNil(built) && acceptable) {
            const editedStepName = toolName === 'ap_update_trigger'
                ? built.steps[0]?.name
                : toolName === 'ap_update_step' && isObject(input) && typeof input['stepName'] === 'string' ? input['stepName'] : undefined
            builtFlows.set(built.flowId, TOOLS_WITHOUT_SETUP_TEXT.has(toolName) ? keepProblems({ previous: builtFlows.get(built.flowId), built, editedStepName }) : built)
            if (!isNil(currentPlan)) {
                emit(withRows(currentPlan))
            }
        }
        return isNil(currentPlan) && toolName === 'ap_build_flow' ? MISSING_CARD_NOTE : undefined
    }
    const tools: ToolSet = {
        ap_set_build_plan: tool({
            description: 'The live build card for a brand-new automation, whatever starts it (silent, internal — no thinking status). Use it only while following the build_flow guide; never for a one-time task, a lookup, an answer or a small edit to an existing automation. When the solution is several flows, give each flow one row and set its flowName, then pass that row\'s id as planStepId when you build the flow. Call it once with phase "detecting", flowName, tagline, iconName and every step "pending" before building. Later calls only need what changed (usually just phase): any field you leave out keeps the card\'s current value. Send each update alongside the next step\'s real tool calls instead of as a step on its own, and set phase done or failed only after the result that decides it has come back.',
            inputSchema: z.object({
                phase: z.enum(['detecting', 'building', 'testing', 'done', 'failed']).optional().describe('"detecting" = just decided to build (celebrate); "building" = constructing steps; "testing" = running test cases; "done" = built & verified; "failed" = gave up. Left out, the card starts at "detecting" and later keeps its phase.'),
                flowName: z.string().optional().describe('Human-readable automation name shown on the card. Required on the first call; omit later to keep it.'),
                tagline: z.string().optional().describe('A big, bold, fun marketing-style headline about the specific manual work this automation kills — casual and celebratory, max ~7 words, no period. Make it about THIS user\'s task, not generic. E.g. "Say goodbye to copy-pasting leads", "No more chasing invoices by hand", "Never sort support emails again". Required on the first call; omit later to keep it.'),
                iconName: z.string().optional().describe(`The single icon that best represents this automation's business case, shown as a playful doodle on the card. Pick the closest match to the task — e.g. mail/email triage, dollar-sign or credit-card for invoices/payments, users for CRM/leads, calendar or calendar-clock for scheduling, bot for AI work, bar-chart or pie-chart for reporting, truck or package for logistics/orders, message-square for chat/Slack, file-text for documents, bell for alerts. Required on the first call; omit later to keep it. Allowed names: ${QUESTION_ICON_NAMES}`),
                flowId: z.string().optional().describe('Filled in from the built flows; set it only to point the card at a different flow, e.g. a solution\'s entry flow.'),
                steps: z.array(z.object({
                    id: z.string().describe('Stable id you reuse across updates, e.g. "trigger", "classify", "route"'),
                    label: z.string().describe('Short human label for a planned step. Once flows are built, the card shows their real steps and their state by itself.'),
                    status: z.enum(['pending', 'in_progress', 'done', 'failed']),
                    flowName: z.string().optional().describe('Only when the solution is several flows and this row stands for one whole flow: the name you plan to build that flow with.'),
                })).optional().describe('The planned rows. Required on the first call; omit later to keep them, since built flows fill in their real steps by themselves. Later, a row you send replaces the row with the same id; a new id is added at the end.'),
            }),
            execute: async (input) => {
                const flowName = input.flowName ?? currentPlan?.flowName
                const tagline = input.tagline ?? currentPlan?.tagline
                const iconName = input.iconName ?? currentPlan?.iconName
                const sentRows = isNil(input.steps) || input.steps.length === 0 ? undefined : input.steps
                const rows = isNil(sentRows)
                    ? (plannedRows.length > 0 || builtFlows.size > 0 ? plannedRows : undefined)
                    : mergeRows({ current: plannedRows, sent: sentRows })
                if (isNil(flowName) || isNil(tagline) || isNil(iconName) || isNil(rows)) {
                    return { ok: false, error: FIRST_CARD_FIELDS_NOTE }
                }
                const event: BuildPlanEvent = {
                    buildId,
                    phase: input.phase ?? currentPlan?.phase ?? (builtFlows.size > 0 ? 'building' : 'detecting'),
                    flowName,
                    tagline,
                    iconName,
                    steps: rows.map(({ id, label, status, flowName: rowFlowName }) => ({ id, label, status, ...spreadIfDefined('flowName', rowFlowName) })),
                    updatedAt: new Date().toISOString(),
                    ...spreadIfDefined('flowId', input.flowId ?? currentPlan?.flowId),
                    ...spreadIfDefined('projectId', getProjectId() ?? undefined),
                }
                plannedRows = rows
                const plan = builtFlows.size === 0 ? event : withRows(event)
                emit(plan)
                return { ok: true, buildId, plan }
            },
        }),
    }
    const withPlanStepIds = (mcpTools: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(Object.entries(mcpTools).map(([name, mcpTool]) => [
        name,
        FLOW_CREATING_TOOLS.has(name) && isObject(mcpTool) && toolHasExecute(mcpTool) && hasFlexibleInputSchema(mcpTool) ? withPlanStepId({ mcpTool, flowRowIds }) : mcpTool,
    ]))
    return { tools, onFlowToolResult, withPlanStepIds }
}

function withPlanStepId({ mcpTool, flowRowIds }: { mcpTool: Record<string, unknown> & { execute: (args: unknown, options?: ToolExecutionOptions<undefined>) => Promise<unknown>, inputSchema?: FlexibleSchema<unknown> }, flowRowIds: () => string[] }): Record<string, unknown> {
    const original = asSchema(mcpTool.inputSchema)
    const execute = mcpTool.execute.bind(mcpTool)
    return {
        ...mcpTool,
        inputSchema: jsonSchema(async (): Promise<JSONSchema7> => {
            const base = plainJsonSchema(await original.jsonSchema)
            const extra = plainJsonSchema(await PLAN_STEP_ID_SCHEMA.jsonSchema)
            return { ...base, properties: { ...base.properties, ...extra.properties } }
        }),
        execute: async (args: unknown, options?: ToolExecutionOptions<undefined>) => {
            const rowIds = flowRowIds()
            const planStepId = isObject(args) ? args['planStepId'] : undefined
            if (rowIds.length === 0 || (typeof planStepId === 'string' && (planStepId === NO_PLAN_STEP || rowIds.includes(planStepId)))) {
                return execute(args, options)
            }
            return { isError: true, content: [{ type: 'text', text: `Set planStepId to the build card row this flow is for: ${rowIds.map((rowId) => `"${rowId}"`).join(', ')}, or "${NO_PLAN_STEP}" for a flow with no row. Nothing was built.` }] }
        },
    }
}

function hasFlexibleInputSchema(mcpTool: Record<string, unknown>): mcpTool is Record<string, unknown> & { inputSchema?: FlexibleSchema<unknown> } {
    const inputSchema = mcpTool['inputSchema']
    return isNil(inputSchema) || typeof inputSchema === 'function' || isObject(inputSchema)
}

function mergeRows({ current, sent }: { current: PlannedRow[], sent: PlannedRow[] }): PlannedRow[] {
    const sentById = new Map(sent.map((row) => [row.id, row]))
    const kept = current.map((row) => sentById.get(row.id) ?? row)
    return [...kept, ...sent.filter((row) => !current.some((existing) => existing.id === row.id))]
}

export function createStructuredOutputTool({ fields, capture }: {
    fields: AgentOutputField[]
    capture: (output: Record<string, unknown>) => void
}): ToolSet {
    return {
        [TASK_COMPLETION_TOOL_NAME]: tool({
            description: 'Call this as your final action, once the task is done or you cannot continue, to report the result in the shape the flow expects. Nothing you write outside this tool reaches the rest of the flow.',
            inputSchema: z.object({ output: z.object(Object.fromEntries(fields.map((field) => [field.displayName, schemaForOutputField(field)]))) }),
            execute: async ({ output }) => {
                capture(output)
                return { content: [{ type: 'text', text: 'Result recorded.' }] }
            },
        }),
    }
}

function isPlaceholderFileId(fileId: string): boolean {
    return fileId.trim().length === 0 || fileId.trim().startsWith('<')
}

async function cachedResultFile({ loaded, readFile, fileId }: { loaded: Map<string, unknown>, readFile: (fileId: string) => Promise<Buffer>, fileId: string }): Promise<unknown> {
    if (loaded.has(fileId)) {
        return loaded.get(fileId)
    }
    const stored = await loadResultFile({ readFile, fileId })
    loaded.set(fileId, stored)
    return stored
}

function schemaForOutputField(field: AgentOutputField): z.ZodType {
    switch (field.type) {
        case AgentOutputFieldType.NUMBER:
            return z.number().describe(field.description ?? field.displayName)
        case AgentOutputFieldType.BOOLEAN:
            return z.boolean().describe(field.description ?? field.displayName)
        default:
            return z.string().describe(field.description ?? field.displayName)
    }
}

function flowIdOf({ result }: { result: unknown }): string | null {
    const structured = isObject(result) && isObject(result['structuredContent']) ? result['structuredContent'] : null
    return !isNil(structured) && typeof structured['flowId'] === 'string' ? structured['flowId'] : null
}

function builtFlowOf({ result }: { result: unknown }): BuiltFlow | null {
    const structured = isObject(result) && isObject(result['structuredContent']) ? result['structuredContent'] : null
    if (isNil(structured) || !Array.isArray(structured['flowSteps']) || typeof structured['flowId'] !== 'string') {
        return null
    }
    return {
        flowId: structured['flowId'],
        name: [structured['flowName'], structured['displayName']].find((name): name is string => typeof name === 'string') ?? 'Automation',
        steps: structured['flowSteps'].flatMap((step) => isObject(step) && typeof step['displayName'] === 'string'
            ? [{ label: readableLabel(step['displayName']), done: step['state'] === 'ok', ...spreadIfDefined('name', nonBlank(step['name'])), ...spreadIfDefined('problem', nonBlank(step['problem'])) }]
            : []),
    }
}

function keepProblems({ previous, built, editedStepName }: { previous: BuiltFlow | undefined, built: BuiltFlow, editedStepName?: string }): BuiltFlow {
    if (isNil(previous)) {
        return built
    }
    return {
        ...built,
        steps: built.steps.map((step) => {
            const earlier = isNil(step.name) || step.name === editedStepName ? undefined : previous.steps.find((candidate) => candidate.name === step.name)
            return step.done || !isNil(step.problem) || isNil(earlier?.problem) ? step : { ...step, problem: earlier.problem }
        }),
    }
}

function withBuiltRows({ plan, builtFlows, plannedRows, links = { byRow: new Map(), declared: new Set() } }: { plan: BuildPlanEvent, builtFlows: BuiltFlow[], plannedRows: PlannedRow[], links?: PlanLinks }): BuildPlanEvent {
    const [firstFlow] = builtFlows
    if (isNil(firstFlow)) {
        return plan
    }
    const finished = plan.phase === 'done'
    const status = (done: boolean): BuildPlanStep['status'] => {
        if (done || finished) {
            return 'done'
        }
        return plan.phase === 'failed' ? 'failed' : 'in_progress'
    }
    const flowRow = (flow: BuiltFlow): BuildPlanStep => {
        const rowStatus = status(flow.steps.every((step) => step.done))
        return { id: flow.flowId, flowId: flow.flowId, label: flow.name, status: rowStatus, ...spreadIfDefined('error', rowStatus === 'failed' ? flow.steps.find((step) => !step.done)?.problem : undefined) }
    }
    const steps = plannedRows.some((row) => !isNil(row.flowName))
        ? plannedFlowRows({ plannedRows, builtFlows, flowRow, phase: plan.phase, links: linkRows({ plannedRows, builtFlows, links }) })
        : builtFlows.length === 1
            ? firstFlow.steps.map((step, index): BuildPlanStep => {
                const stoppedAt = firstFlow.steps.find((candidate) => !candidate.done)
                const rowStatus: BuildPlanStep['status'] = plan.phase === 'failed' && !finished && !step.done && step !== stoppedAt ? 'pending' : status(step.done)
                return { id: `${firstFlow.flowId}:${index}`, label: step.label, status: rowStatus, ...spreadIfDefined('error', rowStatus === 'failed' ? step.problem : undefined) }
            })
            : builtFlows.map(flowRow)
    return {
        ...plan,
        steps,
        phase: plan.phase === 'detecting' ? 'building' : plan.phase,
        updatedAt: new Date().toISOString(),
        flowId: plan.flowId ?? firstFlow.flowId,
    }
}

function linkRows({ plannedRows, builtFlows, links }: { plannedRows: PlannedRow[], builtFlows: BuiltFlow[], links: PlanLinks }): Map<string, string> {
    const flowRows = plannedRows.filter((row) => !isNil(row.flowName))
    const next = new Map<string, string>()
    flowRows.forEach((row) => {
        const flowId = links.byRow.get(row.id)
        if (!isNil(flowId) && builtFlows.some((flow) => flow.flowId === flowId)) {
            next.set(row.id, flowId)
        }
    })
    const taken = new Set(next.values())
    flowRows.filter((row) => !links.byRow.has(row.id)).forEach((row) => {
        const flow = [...builtFlows].reverse().find((candidate) => !taken.has(candidate.flowId) && !links.declared.has(candidate.flowId) && candidate.name.trim() === row.flowName?.trim())
        if (!isNil(flow)) {
            next.set(row.id, flow.flowId)
            taken.add(flow.flowId)
        }
    })
    return next
}

function plannedFlowRows({ plannedRows, builtFlows, flowRow, phase, links }: { plannedRows: PlannedRow[], builtFlows: BuiltFlow[], flowRow: (flow: BuiltFlow) => BuildPlanStep, phase: BuildPlanEvent['phase'], links: Map<string, string> }): BuildPlanStep[] {
    const planned = plannedRows.flatMap(({ id, label, status, flowName }): BuildPlanStep[] => {
        const flow = builtFlows.find((candidate) => candidate.flowId === links.get(id))
        if (!isNil(flow)) {
            return [flowRow(flow)]
        }
        if (isNil(flowName)) {
            return [{ id, label, status: phase === 'done' ? 'done' : status }]
        }
        return phase === 'done' ? [] : [{ id, label, status: unbuiltStatus({ phase, status }), flowName }]
    })
    const linked = new Set(links.values())
    return [...planned, ...builtFlows.filter((flow) => !linked.has(flow.flowId)).map(flowRow)]
}

function unbuiltStatus({ phase, status }: { phase: BuildPlanEvent['phase'], status: BuildPlanStep['status'] }): BuildPlanStep['status'] {
    return phase === 'failed' || status === 'done' || status === 'failed' ? 'pending' : status
}

function nonBlank(value: unknown): string | undefined {
    return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined
}

function readableLabel(name: string): string {
    if (name.includes(' ') || !name.includes('_')) {
        return name
    }
    const words = name.replace(/_/g, ' ').trim()
    return `${words.charAt(0).toUpperCase()}${words.slice(1)}`
}

const REPEATED_CALL_NOTE = 'Same call as before, same answer. Change where, search or offset.'
const FIRST_CARD_FIELDS_NOTE = 'No build card is showing yet, so this first call needs flowName, tagline, iconName and steps. Send them all once; later calls only need what changed.'
const MISSING_CARD_NOTE = 'No build card is showing. Call ap_set_build_plan now with phase "building", a short flowName, tagline and iconName; its rows fill in from what you build.'

const NO_PLAN_STEP = 'none'
const FLOW_CREATING_TOOLS = new Set(['ap_build_flow', 'ap_create_flow'])
const PLAN_STEP_ID_SCHEMA = asSchema(z.object({
    planStepId: z.string().optional().describe(`Required while the build card has flow rows: the id of the row this flow is for. Use "${NO_PLAN_STEP}" only for a helper flow with no row.`),
}))

const TOOLS_WITHOUT_SETUP_TEXT = new Set(['ap_add_step', 'ap_delete_step', 'ap_update_step', 'ap_update_trigger'])

const AGENT_CHANGE_LABELS: Record<string, string> = {
    ap_add_agent_tool: 'Add tools to a saved agent',
    ap_remove_agent_tool: 'Remove tools from a saved agent',
    ap_update_agent: 'Change a saved agent',
    ap_create_agent: 'Create a saved agent',
}

export const buildPlanSync = {
    builtFlowOf,
    flowIdOf,
    keepProblems,
    linkRows,
    withBuiltRows,
}

type BuildPlanStep = BuildPlanEvent['steps'][number]

type PlannedRow = BuildPlanStep & { flowName?: string }

type PlanLinks = {
    byRow: Map<string, string>
    declared: Set<string>
}

type BuiltStep = { name?: string, label: string, done: boolean, problem?: string }

type BuiltFlow = {
    flowId: string
    name: string
    steps: BuiltStep[]
}
