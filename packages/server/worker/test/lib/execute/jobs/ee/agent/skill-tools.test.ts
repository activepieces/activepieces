import { BROWSER_TOOL_NAMES, LAZY_TOOL_NAME, MAX_CORE_TOOLS } from '@activepieces/shared'
import { asSchema, jsonSchema, Schema, tool, ToolSet } from 'ai'
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { buildSkillSurface, decodeReroutedInput, unwrapLazyToolChunk } from '../../../../../../src/lib/execute/jobs/ee/agent/tools/skill-tools'
import { cardTitleFields } from '../../../../../../src/lib/execute/jobs/ee/agent/tools/tool-primitives'

function stubTools(names: string[]): ToolSet {
    return Object.fromEntries(names.map((name) => [name, tool({
        description: `${name} does a thing.`,
        inputSchema: z.object({ value: z.string() }),
        execute: async ({ value }) => ({ ran: name, value }),
    })]))
}

const CHAT_TOOL_NAMES = [
    'ap_update_thinking_status', 'ap_show_quick_replies', 'ap_research_pieces', 'ap_web_search', 'ap_remember', 'ap_list_flows',
    'ap_add_step', 'ap_update_step', 'ap_build_flow', 'ap_test_flow', 'ap_list_connections', 'ap_list_runs',
    'mcp__gmail__send_email',
    'ap_rename_flow', 'ap_delete_flow', 'ap_list_tables', 'ap_create_table', 'ap_find_records', 'ap_insert_records',
]

function chatSurface({ canAfford = true }: { canAfford?: boolean } = {}) {
    return buildSkillSurface({
        tools: stubTools(CHAT_TOOL_NAMES),
        surface: 'CHAT',
        guides: { build_flow: 'BUILD GUIDE' },
        onSkillLoaded: vi.fn(),
        canAffordPaidTool: () => canAfford,
    })
}

const CALL_OPTIONS = { toolCallId: 'call_1', messages: [], abortSignal: new AbortController().signal, context: undefined }

async function validateWrapped({ surface, value }: { surface: ReturnType<typeof chatSurface>, value: unknown }): Promise<ValidationResult<unknown>> {
    const validate = asSchema(surface.tools[LAZY_TOOL_NAME]?.inputSchema).validate
    if (validate === undefined) {
        throw new Error('ap_lazy_tool schema has no validate')
    }
    return validate(value)
}

function errorMessageOf(result: ValidationResult<unknown>): string {
    return result.success ? '' : result.error.message
}

async function executeWrapped({ surface, toolName, input }: { surface: ReturnType<typeof chatSurface>, toolName: string, input: Record<string, unknown> }): Promise<unknown> {
    const execute = surface.tools[LAZY_TOOL_NAME]?.execute
    if (execute === undefined) {
        throw new Error('ap_lazy_tool has no execute')
    }
    return execute({ tool: toolName, input }, CALL_OPTIONS)
}

describe('buildSkillSurface', () => {
    it('shows the model at most the core cap and keeps every other tool reachable', () => {
        const surface = chatSurface()
        expect(surface.coreToolNames.length).toBeLessThanOrEqual(MAX_CORE_TOOLS)
        expect(surface.coreToolNames).not.toContain('ap_add_step')
        expect(surface.tools['ap_add_step']).toBeDefined()
    })

    it('attaches a skill\'s tools directly once it is loaded', async () => {
        const surface = chatSurface()
        expect(surface.attachedToolNames()).not.toContain('ap_build_flow')
        const playbook = String(await surface.tools['ap_load_skill']?.execute?.({ skills: ['flow_building'] }, CALL_OPTIONS))
        expect(surface.attachedToolNames()).toEqual(expect.arrayContaining(['ap_build_flow', 'ap_add_step', 'ap_test_flow', ...surface.coreToolNames]))
        expect(surface.attachedToolNames()).not.toContain('ap_list_tables')
        expect(playbook).toContain('Tools now attached to you')
        expect(playbook).not.toContain('Call: ap_lazy_tool with tool: "ap_build_flow"')
    })

    it('lists tools no skill covers in the catalog note', () => {
        expect(chatSurface().catalogNote).toContain('mcp__gmail__send_email')
    })

    it('sends a small tool set directly and still installs the skill tools its prompt mentions', () => {
        const surface = buildSkillSurface({ tools: stubTools(['ap_fetch_url', 'ap_add_step']), surface: 'AGENT', guides: {}, onSkillLoaded: vi.fn(), canAffordPaidTool: () => true })
        expect(surface.coreToolNames).toEqual(expect.arrayContaining(['ap_fetch_url', 'ap_add_step', 'ap_load_skill', 'ap_get_tool_schema', LAZY_TOOL_NAME]))
        expect(Object.keys(surface.tools).sort()).toEqual([...surface.coreToolNames].sort())
        expect(surface.catalogNote).toBe('')
    })
})

describe('buildSkillSurface cap', () => {
    function agentSurface(toolCount: number) {
        return buildSkillSurface({ tools: stubTools(Array.from({ length: toolCount }, (_, i) => `tool_${i}`)), surface: 'AGENT', guides: {}, onSkillLoaded: vi.fn(), canAffordPaidTool: () => true })
    }

    it('sends every tool directly when the set, skill tools included, fits the cap', () => {
        const surface = agentSurface(MAX_CORE_TOOLS - 2)
        expect(surface.coreToolNames).toHaveLength(MAX_CORE_TOOLS)
        expect(surface.catalogNote).toBe('')
    })

    it('stops sending every tool once the skill tools push the set past the cap', () => {
        const surface = agentSurface(MAX_CORE_TOOLS - 1)
        expect(surface.coreToolNames.length).toBeLessThanOrEqual(MAX_CORE_TOOLS)
        expect(surface.catalogNote).toContain('tool_0')
    })
})

describe('a saved agent with the browser on', () => {
    it('keeps its own tools reachable and attaches the browser once the browser skill loads', async () => {
        const surface = buildSkillSurface({
            tools: stubTools(['gmail_find_email', 'run_my_flow', 'ap_show_questions', ...BROWSER_TOOL_NAMES]),
            surface: 'AGENT',
            guides: { browser: 'BROWSER GUIDE' },
            onSkillLoaded: vi.fn(),
            canAffordPaidTool: () => true,
        })
        expect(surface.coreToolNames).toEqual(expect.arrayContaining(['ap_load_skill', LAZY_TOOL_NAME, 'ap_show_questions']))
        expect(surface.catalogNote).toContain('gmail_find_email')
        expect(surface.catalogNote).toContain('run_my_flow')
        expect(surface.attachedToolNames()).not.toContain('browser_navigate')

        const playbook = String(await surface.tools['ap_load_skill']?.execute?.({ skills: ['browser'] }, CALL_OPTIONS))

        expect(playbook).toContain('BROWSER GUIDE')
        expect(surface.attachedToolNames()).toEqual(expect.arrayContaining([...BROWSER_TOOL_NAMES]))
    })
})

describe('paid tools', () => {
    it('never sends a paid tool directly, so an unaffordable call is refused before it runs or bills', () => {
        const small = buildSkillSurface({ tools: stubTools(['ap_web_search', 'mcp__gmail__send_email', 'ap_add_step']), surface: 'AGENT', guides: {}, onSkillLoaded: vi.fn(), canAffordPaidTool: () => true })
        expect(small.coreToolNames).toContain('ap_add_step')
        expect(small.coreToolNames).not.toContain('ap_web_search')
        expect(small.coreToolNames).not.toContain('mcp__gmail__send_email')
        expect(small.catalogNote).toContain('mcp__gmail__send_email')
        expect(chatSurface().coreToolNames).not.toContain('ap_web_search')
    })

    it('hides paid tools from the skill playbook and the schema lookup when the balance is low', async () => {
        const tools = stubTools([...CHAT_TOOL_NAMES, 'ap_fetch_url', 'ap_scrape_url'])
        const surfaceFor = (canAfford: boolean) => buildSkillSurface({ tools, surface: 'CHAT', guides: {}, onSkillLoaded: vi.fn(), canAffordPaidTool: () => canAfford })

        const lowPlaybook = String(await surfaceFor(false).tools['ap_load_skill']?.execute?.({ skills: ['web_and_media'] }, CALL_OPTIONS))
        expect(lowPlaybook).toMatch(/attached to you[^\n]*\nap_fetch_url/)
        expect(lowPlaybook).not.toContain('### ap_web_search')
        expect(lowPlaybook).not.toContain('### ap_scrape_url')
        expect(lowPlaybook).toContain('balance cannot cover these paid tools: ap_web_search, ap_scrape_url')
        await expect(surfaceFor(false).tools['ap_get_tool_schema']?.execute?.({ tool: 'ap_web_search' }, CALL_OPTIONS)).resolves.toEqual({ error: expect.stringContaining('needs credits') })

        const fullPlaybook = String(await surfaceFor(true).tools['ap_load_skill']?.execute?.({ skills: ['web_and_media'] }, CALL_OPTIONS))
        expect(fullPlaybook).toContain('### ap_web_search')
    })

})

describe('ap_lazy_tool', () => {
    function surfaceWithJsonSchemaTool(execute: (input: unknown) => Promise<unknown>) {
        return buildSkillSurface({
            tools: {
                ...stubTools(CHAT_TOOL_NAMES),
                ap_rename_flow: tool({
                    description: 'Rename a flow.',
                    inputSchema: jsonSchema<Record<string, unknown>>({ type: 'object', properties: { flowId: { type: 'string' } }, required: ['flowId'] }),
                    execute,
                }),
            },
            surface: 'CHAT',
            guides: {},
            onSkillLoaded: vi.fn(),
            canAffordPaidTool: () => true,
        })
    }

    it('checks a tool that only has a JSON schema, like an MCP tool, before running it', async () => {
        const surface = surfaceWithJsonSchemaTool(async () => ({ renamed: true }))
        const rejected = await validateWrapped({ surface, value: { tool: 'ap_rename_flow', input: {} } })
        expect(errorMessageOf(rejected)).toContain('Invalid input for "ap_rename_flow"')
        expect(errorMessageOf(rejected)).toContain('Input schema')
        expect((await validateWrapped({ surface, value: { tool: 'ap_rename_flow', input: { flowId: 'f1' } } })).success).toBe(true)
    })

    async function runThroughLazyTool({ targetSchema, outer, input }: { targetSchema: z.ZodType<Record<string, unknown>>, outer: Record<string, unknown>, input: Record<string, unknown> }): Promise<unknown> {
        const execute = vi.fn(async (received: unknown) => received)
        const surface = buildSkillSurface({
            tools: { ...stubTools(CHAT_TOOL_NAMES), ap_send_email: tool({ description: 'Send an email.', inputSchema: targetSchema, execute }) },
            surface: 'CHAT',
            guides: {},
            onSkillLoaded: vi.fn(),
            canAffordPaidTool: () => true,
        })
        const checked = await validateWrapped({ surface, value: { tool: 'ap_send_email', input, ...outer } })
        if (!checked.success) {
            throw checked.error
        }
        await surface.tools[LAZY_TOOL_NAME]?.execute?.(checked.value, CALL_OPTIONS)
        return execute.mock.calls[0]?.[0]
    }

    it('gives the target the pill labels set on the outer call, so its cards are named', async () => {
        const received = await runThroughLazyTool({
            targetSchema: z.object({ to: z.string(), ...cardTitleFields }),
            outer: { title: 'Email the team', doneTitle: 'Emailed the team' },
            input: { to: 'a@b.co' },
        })
        expect(received).toEqual({ to: 'a@b.co', title: 'Email the team', doneTitle: 'Emailed the team' })
    })

    it('keeps a label already set inside the input', async () => {
        const received = await runThroughLazyTool({
            targetSchema: z.object({ to: z.string(), ...cardTitleFields }),
            outer: { title: 'Outer label' },
            input: { to: 'a@b.co', title: 'Inner label' },
        })
        expect(received).toEqual({ to: 'a@b.co', title: 'Inner label' })
    })

    it('adds no labels to a tool whose schema has no label fields', async () => {
        const received = await runThroughLazyTool({
            targetSchema: z.object({ to: z.string() }).strict(),
            outer: { title: 'Email the team' },
            input: { to: 'a@b.co' },
        })
        expect(received).toEqual({ to: 'a@b.co' })
    })

    it('never fills a real title input with the pill label', async () => {
        const surface = buildSkillSurface({
            tools: { ...stubTools(CHAT_TOOL_NAMES), ap_send_email: tool({ description: 'Create a task.', inputSchema: z.object({ title: z.string().describe('Task title') }), execute: vi.fn() }) },
            surface: 'CHAT',
            guides: {},
            onSkillLoaded: vi.fn(),
            canAffordPaidTool: () => true,
        })
        const rejected = await validateWrapped({ surface, value: { tool: 'ap_send_email', input: {}, title: 'Create task' } })
        expect(errorMessageOf(rejected)).toContain('Invalid input for "ap_send_email"')
    })

    function surfaceWithMcpTool({ additionalProperties }: { additionalProperties: boolean }) {
        return buildSkillSurface({
            tools: {
                ...stubTools(CHAT_TOOL_NAMES),
                ap_rename_flow: tool({ description: 'Rename a flow.', inputSchema: jsonSchema<Record<string, unknown>>({ type: 'object', properties: { flowId: { type: 'string' } }, required: ['flowId'], additionalProperties }), execute: async () => ({}) }),
            },
            surface: 'CHAT',
            guides: {},
            onSkillLoaded: vi.fn(),
            canAffordPaidTool: () => true,
        })
    }

    it('drops a top-level key a strict MCP tool does not declare instead of failing the call', async () => {
        const checked = await validateWrapped({ surface: surfaceWithMcpTool({ additionalProperties: false }), value: { tool: 'ap_rename_flow', input: { flowId: 'f1', pieceName: '@activepieces/piece-tables' } } })

        expect(checked).toMatchObject({ success: true, value: { input: { flowId: 'f1' } } })
        expect(checked).not.toMatchObject({ value: { input: { pieceName: expect.anything() } } })
    })

    it('keeps extra keys for an MCP tool whose schema allows them', async () => {
        const checked = await validateWrapped({ surface: surfaceWithMcpTool({ additionalProperties: true }), value: { tool: 'ap_rename_flow', input: { flowId: 'f1', note: 'kept' } } })

        expect(checked).toMatchObject({ success: true, value: { input: { flowId: 'f1', note: 'kept' } } })
    })

    it('still rejects a call that is missing a required key', async () => {
        const surface = surfaceWithJsonSchemaTool(async () => ({ renamed: true }))

        const rejected = await validateWrapped({ surface, value: { tool: 'ap_rename_flow', input: { pieceName: 'x' } } })

        expect(errorMessageOf(rejected)).toContain('Invalid input for "ap_rename_flow"')
    })

    it('shows the model what the target tool chooses to show, not its full output', async () => {
        const surface = buildSkillSurface({
            tools: {
                ...stubTools(CHAT_TOOL_NAMES),
                ap_rename_flow: tool({ description: 'Rename a flow.', inputSchema: z.object({ flowId: z.string() }), execute: async () => ({ renamed: true, internal: 'big' }), toModelOutput: () => ({ type: 'text', value: 'renamed' }) }),
            },
            surface: 'CHAT',
            guides: {},
            onSkillLoaded: vi.fn(),
            canAffordPaidTool: () => true,
        })

        const shown = await surface.tools[LAZY_TOOL_NAME]?.toModelOutput?.({ toolCallId: 'call-1', input: { tool: 'ap_rename_flow', input: { flowId: 'f1' } }, output: { renamed: true, internal: 'big' } })

        expect(shown).toEqual({ type: 'text', value: 'renamed' })
    })

    it('hands a JSON-schema tool its input unchanged', async () => {
        const execute = vi.fn(async () => ({ renamed: true }))
        await executeWrapped({ surface: surfaceWithJsonSchemaTool(execute), toolName: 'ap_rename_flow', input: { flowId: 'f1' } })
        expect(execute).toHaveBeenCalledWith({ flowId: 'f1' }, CALL_OPTIONS)
    })

    it('runs the inner tool with the original call options', async () => {
        await expect(executeWrapped({ surface: chatSurface(), toolName: 'ap_add_step', input: { value: 'x' } })).resolves.toEqual({ ran: 'ap_add_step', value: 'x' })
    })
})

describe('ap_lazy_tool input schema', () => {
    it('accepts a call whose input matches the real tool schema', async () => {
        await expect(validateWrapped({ surface: chatSurface(), value: { tool: 'ap_add_step', input: { value: 'x' } } })).resolves.toMatchObject({ success: true, value: { tool: 'ap_add_step', input: { value: 'x' } } })
    })

    it('rejects input that does not match the real tool schema, and shows that schema', async () => {
        const result = await validateWrapped({ surface: chatSurface(), value: { tool: 'ap_add_step', input: { value: 1 } } })
        expect(result.success).toBe(false)
        expect(errorMessageOf(result)).toContain('Invalid input for "ap_add_step"')
        expect(errorMessageOf(result)).toContain('"value"')
    })

    it('rejects a tool the surface does not have', async () => {
        const result = await validateWrapped({ surface: chatSurface(), value: { tool: 'ap_delete_table', input: {} } })
        expect(errorMessageOf(result)).toContain('no tool named')
    })

    it('rejects a paid tool when the turn cannot afford it', async () => {
        const result = await validateWrapped({ surface: chatSurface({ canAfford: false }), value: { tool: 'ap_web_search', input: { value: 'x' } } })
        expect(errorMessageOf(result)).toContain('credits')
    })

    it('accepts the call wrapped in an extra input object and keeps its labels', async () => {
        await expect(validateWrapped({ surface: chatSurface(), value: { input: { tool: 'ap_add_step', title: 'Your step', input: { value: 'x' } } } })).resolves.toMatchObject({ success: true, value: { tool: 'ap_add_step', title: 'Your step', input: { value: 'x' } } })
    })

    it('accepts the call wrapped twice in the same tool and keeps its labels', async () => {
        await expect(validateWrapped({ surface: chatSurface(), value: { tool: 'ap_add_step', title: 'Your step', input: { tool: 'ap_add_step', input: { value: 'x' } } } })).resolves.toMatchObject({ success: true, value: { tool: 'ap_add_step', title: 'Your step', input: { value: 'x' } } })
    })

    it('rejects an inner call that names a different tool', async () => {
        const result = await validateWrapped({ surface: chatSurface(), value: { tool: 'ap_add_step', input: { tool: 'ap_other', input: { value: 'x' } } } })
        expect(result.success).toBe(false)
    })

    it('runs a tool that is attached directly when it is called through the lazy tool', async () => {
        const surface = chatSurface()
        expect(surface.coreToolNames).toContain('ap_research_pieces')
        await expect(validateWrapped({ surface, value: { tool: 'ap_research_pieces', input: { value: 'x' } } })).resolves.toMatchObject({ success: true, value: { tool: 'ap_research_pieces', input: { value: 'x' } } })
    })

    it('treats a call with no input as a call with no arguments, and shows the schema when the tool needs some', async () => {
        const result = await validateWrapped({ surface: chatSurface(), value: { tool: 'ap_add_step' } })
        expect(errorMessageOf(result)).toContain('Invalid input for "ap_add_step"')
        expect(errorMessageOf(result)).toContain('Input schema')
    })

    it('leaves arguments next to input where they are instead of guessing which input they belong to', async () => {
        const result = await validateWrapped({ surface: chatSurface(), value: { tool: 'ap_add_step', input: {}, value: 'x' } })
        expect(errorMessageOf(result)).toContain('Invalid input for "ap_add_step"')
    })

    it('shows the call shape when the call names no tool', async () => {
        const empty = await validateWrapped({ surface: chatSurface(), value: {} })
        const noTool = await validateWrapped({ surface: chatSurface(), value: { input: { value: 'x' } } })
        expect(errorMessageOf(empty)).toContain('{"tool": "ap_validate_flow", "input": {"flowId": "..."}}')
        expect(errorMessageOf(noTool)).toContain('named no `tool`')
    })

    it('sends a meta tool called through the lazy tool back to its own name', async () => {
        const result = await validateWrapped({ surface: chatSurface(), value: { tool: 'ap_load_skill', input: { skills: ['flow_building'] } } })
        expect(errorMessageOf(result)).toContain('call it by its own name')
    })

    it('rejects a call without an input object', async () => {
        const result = await validateWrapped({ surface: chatSurface(), value: { tool: 'ap_add_step', input: 'x' } })
        expect(errorMessageOf(result)).toContain('`input` object')
    })

    it('sends the provider a plain JSON schema', async () => {
        const schema = await asSchema(chatSurface().tools[LAZY_TOOL_NAME]?.inputSchema).jsonSchema
        expect(JSON.parse(JSON.stringify(schema))).toEqual(schema)
        expect(schema).toMatchObject({ type: 'object', properties: { tool: { type: 'string' }, input: { type: 'object' } } })
    })

})

describe('unwrapLazyToolChunk', () => {
    it('re-emits a wrapped call under the inner tool name and drops its deltas', () => {
        const start = { type: 'tool-input-start', toolCallId: 'c1', toolName: LAZY_TOOL_NAME }
        const held = unwrapLazyToolChunk({ chunk: start, heldStarts: new Map() })
        expect(held).toEqual({ emit: [], hold: { callId: 'c1', chunk: start } })
        const heldStarts = new Map([['c1', start]])
        expect(unwrapLazyToolChunk({ chunk: { type: 'tool-input-delta', toolCallId: 'c1', inputTextDelta: '{' }, heldStarts }).emit).toEqual([])
        const available = unwrapLazyToolChunk({ chunk: { type: 'tool-input-available', toolCallId: 'c1', toolName: LAZY_TOOL_NAME, input: { tool: 'ap_add_step', input: { value: 'x' } } }, heldStarts })
        expect(available.emit).toEqual([
            { type: 'tool-input-start', toolCallId: 'c1', toolName: 'ap_add_step' },
            { type: 'tool-input-available', toolCallId: 'c1', toolName: 'ap_add_step', input: { value: 'x' } },
        ])
        expect(available.release).toBe('c1')
    })

    it('names a call rerouted from its own name after the inner tool, matching the start already sent', () => {
        const available = unwrapLazyToolChunk({ chunk: { type: 'tool-input-available', toolCallId: 'c3', toolName: LAZY_TOOL_NAME, input: { tool: 'ap_add_step', input: { value: 'x', title: 'Your step' } } }, heldStarts: new Map() })
        expect(available).toEqual({ emit: [{ type: 'tool-input-available', toolCallId: 'c3', toolName: 'ap_add_step', input: { value: 'x', title: 'Your step' } }] })
    })

    it('passes other chunks through', () => {
        const chunk = { type: 'tool-input-start', toolCallId: 'c2', toolName: 'ap_web_search' }
        expect(unwrapLazyToolChunk({ chunk, heldStarts: new Map() }).emit).toEqual([chunk])
    })
})

type ValidationResult<T> = Awaited<ReturnType<NonNullable<Schema<T>['validate']>>>

describe('ap_get_tool_schema', () => {
    async function schemaOf(inputSchema: z.ZodType<Record<string, unknown>>): Promise<unknown> {
        const surface = buildSkillSurface({
            tools: { ...stubTools(CHAT_TOOL_NAMES), ap_create_task: tool({ description: 'Create a task.', inputSchema, execute: vi.fn() }) },
            surface: 'CHAT',
            guides: {},
            onSkillLoaded: vi.fn(),
            canAffordPaidTool: () => true,
        })
        return surface.tools['ap_get_tool_schema']?.execute?.({ tool: 'ap_create_task' }, CALL_OPTIONS)
    }

    it('hides the pill labels the worker adds', async () => {
        const result = await schemaOf(z.object({ to: z.string(), ...cardTitleFields }))
        expect(result).toMatchObject({ inputSchema: { properties: { to: { type: 'string' } } } })
        expect(result).not.toMatchObject({ inputSchema: { properties: { title: expect.anything() } } })
    })

    it('keeps a real title input', async () => {
        const result = await schemaOf(z.object({ title: z.string().describe('Task title') }))
        expect(result).toMatchObject({ inputSchema: { properties: { title: { type: 'string', description: 'Task title' } }, required: ['title'] } })
    })

    it('shows a record field as an object that takes keys, at any depth', async () => {
        const result = await schemaOf(z.object({ fields: z.record(z.string(), z.unknown()).describe('Fields'), rows: z.array(z.object({ cells: z.record(z.string(), z.unknown()) })) }))
        expect(result).toMatchObject({ inputSchema: { properties: { fields: { type: 'object', description: 'Fields' }, rows: { items: { properties: { cells: { type: 'object' } } } } } } })
        expect(JSON.stringify(result)).not.toContain('additionalProperties')
        expect(JSON.stringify(result)).not.toContain('propertyNames')

        const tools = { ...stubTools(CHAT_TOOL_NAMES), ap_web_search: tool({ description: 'Search.', inputSchema: z.object({ options: z.record(z.string(), z.unknown()).describe('Options') }), execute: vi.fn() }) }
        const surface = buildSkillSurface({ tools, surface: 'CHAT', guides: {}, onSkillLoaded: vi.fn(), canAffordPaidTool: () => true })
        const playbook = String(await surface.tools['ap_load_skill']?.execute?.({ skills: ['web_and_media'] }, CALL_OPTIONS))
        expect(playbook).toContain('"options":{"type":"object","description":"Options"}')
        expect(playbook).not.toContain('additionalProperties')
        expect(playbook).not.toContain('propertyNames')

        const lazySchema = JSON.stringify(await asSchema(chatSurface().tools[LAZY_TOOL_NAME]?.inputSchema).jsonSchema)
        expect(lazySchema).not.toContain('propertyNames')
        expect(lazySchema).not.toContain('additionalProperties')
    })
})

describe('skills that need their tools', () => {
    it('does not offer the browser skill when no browser tool is registered, even with its guide', async () => {
        const surface = buildSkillSurface({ tools: stubTools(CHAT_TOOL_NAMES), surface: 'CHAT', guides: { browser: 'BROWSER GUIDE', build_flow: 'BUILD GUIDE' }, onSkillLoaded: vi.fn(), canAffordPaidTool: () => true })
        const schema = await asSchema(surface.tools['ap_load_skill']?.inputSchema).jsonSchema
        expect(JSON.stringify(schema)).not.toContain('"browser"')
    })

    it('offers the browser skill when browser tools are registered', async () => {
        const surface = buildSkillSurface({ tools: stubTools([...CHAT_TOOL_NAMES, 'browser_navigate']), surface: 'CHAT', guides: { browser: 'BROWSER GUIDE' }, onSkillLoaded: vi.fn(), canAffordPaidTool: () => true })
        const schema = await asSchema(surface.tools['ap_load_skill']?.inputSchema).jsonSchema
        expect(JSON.stringify(schema)).toContain('"browser"')
    })
})

describe('decodeReroutedInput', () => {
    const target = tool({
        description: 'Explore.',
        inputSchema: z.object({ input: z.record(z.string(), z.unknown()), limit: z.number().int(), note: z.string(), flag: z.boolean().optional() }),
        execute: vi.fn(),
    })

    it('decodes JSON text in fields the schema types as something other than a string', async () => {
        await expect(decodeReroutedInput({ target, input: { input: '{}', limit: '5', note: 'n', flag: 'true' } })).resolves.toEqual({ input: {}, limit: 5, note: 'n', flag: true })
    })

    it('leaves a string field holding JSON text untouched', async () => {
        await expect(decodeReroutedInput({ target, input: { input: {}, limit: 1, note: '{"a":1}' } })).resolves.toEqual({ input: {}, limit: 1, note: '{"a":1}' })
    })

    it('leaves text that does not parse, or parses to the wrong type', async () => {
        await expect(decodeReroutedInput({ target, input: { input: '{not json', limit: '[1]', note: 'n' } })).resolves.toEqual({ input: '{not json', limit: '[1]', note: 'n' })
    })
})

describe('loading flow building', () => {
    function surfaceWithGuides(onSkillLoaded = vi.fn()) {
        return buildSkillSurface({
            tools: stubTools(CHAT_TOOL_NAMES),
            surface: 'CHAT',
            guides: { build_flow: 'BUILD GUIDE', discovery: 'DISCOVERY GUIDE' },
            onSkillLoaded,
            canAffordPaidTool: () => true,
        })
    }

    async function load({ surface, skills }: { surface: ReturnType<typeof chatSurface>, skills: string[] }): Promise<string> {
        return String(await surface.tools['ap_load_skill']?.execute?.({ skills }, CALL_OPTIONS))
    }

    it('loads discovery with it in the same call', async () => {
        const onSkillLoaded = vi.fn()
        const playbook = await load({ surface: surfaceWithGuides(onSkillLoaded), skills: ['flow_building'] })
        expect(playbook.indexOf('DISCOVERY GUIDE')).toBeLessThan(playbook.indexOf('BUILD GUIDE'))
        expect(playbook.indexOf('DISCOVERY GUIDE')).toBeGreaterThanOrEqual(0)
        expect(onSkillLoaded.mock.calls.map(([skill]) => skill.name)).toEqual(['discovery', 'flow_building'])
    })

    it('does not load discovery again once it is loaded', async () => {
        const surface = surfaceWithGuides()
        await load({ surface, skills: ['discovery'] })
        const playbook = await load({ surface, skills: ['flow_building'] })
        expect(playbook).toContain('BUILD GUIDE')
        expect(playbook).not.toContain('DISCOVERY GUIDE')
        expect(playbook).not.toContain('already loaded')
    })

    it('never shows a flow building tool the registry does not have', async () => {
        const playbook = await load({ surface: surfaceWithGuides(), skills: ['flow_building'] })
        expect(playbook).not.toContain('ap_search_actions')
        expect(playbook).not.toContain('ap_apply_flow_operations')
    })
})


describe('ap_lazy_tool repairs', () => {
    function repairSurface({ canAfford = true, extraTools = {}, without = [] }: { canAfford?: boolean, extraTools?: ToolSet, without?: string[] } = {}) {
        const ran = vi.fn()
        const onLazyCallOutcome = vi.fn()
        const tools = Object.fromEntries(Object.entries({ ...repairTools(ran), ...extraTools }).filter(([name]) => !without.includes(name)))
        const surface = buildSkillSurface({ tools, surface: 'CHAT', guides: {}, onSkillLoaded: vi.fn(), canAffordPaidTool: () => canAfford, onLazyCallOutcome })
        return { surface, ran, onLazyCallOutcome }
    }

    async function validateAndRun({ surface, value }: { surface: ReturnType<typeof chatSurface>, value: unknown }): Promise<ValidationResult<unknown>> {
        const checked = await validateWrapped({ surface, value })
        if (checked.success && isLazyValue(checked.value)) {
            await surface.tools[LAZY_TOOL_NAME]?.execute?.(checked.value, CALL_OPTIONS)
        }
        return checked
    }

    it('renames runId to flowRunId for ap_get_run', async () => {
        const { surface, ran, onLazyCallOutcome } = repairSurface()
        const checked = await validateAndRun({ surface, value: { tool: 'ap_get_run', input: { runId: 'r1' }, title: 'Your last run' } })
        expect(checked).toMatchObject({ success: true, value: { tool: 'ap_get_run', input: { flowRunId: 'r1' } } })
        expect(ran).toHaveBeenCalledWith('ap_get_run', expect.objectContaining({ flowRunId: 'r1' }))
        expect(onLazyCallOutcome).toHaveBeenCalledWith({ tool: 'ap_get_run', outcome: 'repaired', rules: ['alias_key'], reason: 'invalid_input', fitCount: undefined })
    })

    it('renames searchQuery and a one-item queries list to query, and rejects a longer list naming the key', async () => {
        const { surface } = repairSurface()
        await expect(validateWrapped({ surface, value: { tool: 'ap_web_search', input: { searchQuery: 'a' } } })).resolves.toMatchObject({ success: true, value: { input: { query: 'a' } } })
        await expect(validateWrapped({ surface, value: { tool: 'ap_web_search', input: { queries: ['a'] } } })).resolves.toMatchObject({ success: true, value: { input: { query: 'a' } } })
        const rejected = await validateWrapped({ surface, value: { tool: 'ap_web_search', input: { queries: ['a', 'b'] } } })
        expect(errorMessageOf(rejected)).toContain('Invalid input for "ap_web_search"')
        expect(errorMessageOf(rejected)).toContain('Keys this tool does not take: queries.')
    })

    it('unwraps arguments nested in a second input and lifts the card title next to it', async () => {
        const { surface, onLazyCallOutcome } = repairSurface()
        const checked = await validateWrapped({ surface, value: { tool: 'ap_web_search', input: { activeTitle: 'Searching pricing', input: { query: 'pricing' } } } })
        expect(checked).toMatchObject({ success: true, value: { tool: 'ap_web_search', activeTitle: 'Searching pricing', input: { query: 'pricing' } } })
        expect(onLazyCallOutcome).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'repaired', rules: ['unwrap_input'] }))
    })

    it('unwraps ap_explore_data once and keeps its own inner input', async () => {
        const { surface } = repairSurface()
        const checked = await validateWrapped({ surface, value: { tool: 'ap_explore_data', input: { input: { pieceName: 'sheets', actionName: 'get_rows', input: { a: 1 } } } } })
        expect(checked).toMatchObject({ success: true, value: { input: { pieceName: 'sheets', actionName: 'get_rows', input: { a: 1 } } } })
    })

    it('never touches a valid ap_explore_data call whose own input holds an input key', async () => {
        const { surface, onLazyCallOutcome } = repairSurface()
        const checked = await validateWrapped({ surface, value: { tool: 'ap_explore_data', input: { pieceName: 'sheets', actionName: 'get_rows', input: { input: 1 } } } })
        expect(checked).toMatchObject({ success: true, value: { input: { pieceName: 'sheets', actionName: 'get_rows', input: { input: 1 } } } })
        expect(onLazyCallOutcome).not.toHaveBeenCalled()
    })

    it('lifts the shared piece and action out of ap_execute_action items, and leaves items naming different actions alone', async () => {
        const { surface, onLazyCallOutcome } = repairSurface()
        const checked = await validateWrapped({ surface, value: { tool: 'ap_execute_action', input: { items: [
            { pieceName: 'slack', actionName: 'send_channel_message', input: { channel: 'C1', text: 'Hi' } },
            { pieceName: 'slack', actionName: 'send_channel_message', channel: 'C2', text: 'Hi' },
        ] } } })
        expect(checked).toMatchObject({ success: true, value: { input: { pieceName: 'slack', actionName: 'send_channel_message', items: [{ channel: 'C1', text: 'Hi' }, { channel: 'C2', text: 'Hi' }] } } })
        expect(onLazyCallOutcome).toHaveBeenCalledWith(expect.objectContaining({ rules: ['hoist_item_keys'] }))
        const mixed = await validateWrapped({ surface, value: { tool: 'ap_execute_action', input: { items: [
            { pieceName: 'slack', actionName: 'send_channel_message', channel: 'C1' },
            { pieceName: 'slack', actionName: 'send_direct_message', channel: 'C2' },
        ] } } })
        expect(errorMessageOf(mixed)).toContain('Invalid input for "ap_execute_action"')
    })

    it('repairs batch items wrapped in a second input by unwrapping, then lifting', async () => {
        const { surface, onLazyCallOutcome } = repairSurface()
        const checked = await validateWrapped({ surface, value: { tool: 'ap_execute_action', input: { input: { items: [
            { pieceName: 'slack', actionName: 'send_channel_message', input: { channel: 'C1' } },
            { pieceName: 'slack', actionName: 'send_channel_message', input: { channel: 'C2' } },
        ] } } } })
        expect(checked).toMatchObject({ success: true, value: { input: { pieceName: 'slack', actionName: 'send_channel_message', items: [{ channel: 'C1' }, { channel: 'C2' }] } } })
        expect(onLazyCallOutcome).toHaveBeenCalledWith(expect.objectContaining({ rules: ['unwrap_input', 'hoist_item_keys'] }))
    })

    it('runs ap_get_flow as ap_flow_structure, names the real tool when the input is still wrong, and stays unknown when that tool is absent', async () => {
        const { surface, ran } = repairSurface()
        const checked = await validateAndRun({ surface, value: { tool: 'ap_get_flow', input: { flowId: 'f1' } } })
        expect(checked).toMatchObject({ success: true, value: { tool: 'ap_flow_structure', input: { flowId: 'f1' } } })
        expect(ran).toHaveBeenCalledWith('ap_flow_structure', expect.objectContaining({ flowId: 'f1' }))
        const empty = errorMessageOf(await validateWrapped({ surface, value: { tool: 'ap_get_flow', input: {} } }))
        expect(empty).toContain('There is no tool named "ap_get_flow"; use "ap_flow_structure".')
        expect(empty).toContain('Input schema')
        const absent = errorMessageOf(await validateWrapped({ surface: repairSurface({ without: ['ap_flow_structure'] }).surface, value: { tool: 'ap_get_flow', input: { flowId: 'f1' } } }))
        expect(absent).toContain('There is no tool named "ap_get_flow". Use a name from')
    })

    it('moves arguments sent next to `tool` with no input into input and keeps the titles outside', async () => {
        const { surface, ran, onLazyCallOutcome } = repairSurface()
        const checked = await validateAndRun({ surface, value: { tool: 'ap_fetch_url', url: 'https://example.com', title: 'The page', activeTitle: 'Reading the page', doneTitle: 'Read the page' } })
        expect(checked).toMatchObject({ success: true, value: { tool: 'ap_fetch_url', title: 'The page', activeTitle: 'Reading the page', doneTitle: 'Read the page', input: { url: 'https://example.com' } } })
        expect(ran).toHaveBeenCalledWith('ap_fetch_url', expect.objectContaining({ url: 'https://example.com' }))
        expect(onLazyCallOutcome).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'repaired', rules: ['flat_args'] }))
    })

    it('preserves flat arguments for a tool whose inputs are all optional, and rejects invalid ones instead of dropping them', async () => {
        const { surface, ran, onLazyCallOutcome } = repairSurface()
        const checked = await validateAndRun({ surface, value: { tool: 'ap_list_flows', status: 'ENABLED', limit: 5, title: 'Enabled flows' } })
        expect(checked).toMatchObject({ success: true, value: { tool: 'ap_list_flows', title: 'Enabled flows', input: { status: 'ENABLED', limit: 5 } } })
        expect(ran).toHaveBeenCalledWith('ap_list_flows', expect.objectContaining({ status: 'ENABLED', limit: 5 }))
        expect(onLazyCallOutcome).toHaveBeenCalledWith({ tool: 'ap_list_flows', outcome: 'repaired', rules: ['flat_args'], reason: 'bad_shape', fitCount: undefined })

        ran.mockClear()
        onLazyCallOutcome.mockClear()
        const rejected = await validateAndRun({ surface, value: { tool: 'ap_list_flows', status: 'BROKEN', limit: 5 } })
        expect(rejected.success).toBe(false)
        expect(ran).not.toHaveBeenCalled()
        expect(onLazyCallOutcome).toHaveBeenCalledWith(expect.objectContaining({ tool: 'ap_list_flows', outcome: 'rejected', rules: ['flat_args'], reason: 'bad_shape' }))

        onLazyCallOutcome.mockClear()
        const empty = await validateWrapped({ surface, value: { tool: 'ap_list_flows', title: 'All flows' } })
        expect(empty).toMatchObject({ success: true, value: { tool: 'ap_list_flows', title: 'All flows', input: {} } })
        expect(onLazyCallOutcome).not.toHaveBeenCalled()
    })

    it('moves flat arguments into input, then renames an aliased key', async () => {
        const { surface, onLazyCallOutcome } = repairSurface()
        const checked = await validateWrapped({ surface, value: { tool: 'ap_web_search', searchQuery: 'pricing' } })
        expect(checked).toMatchObject({ success: true, value: { input: { query: 'pricing' } } })
        expect(onLazyCallOutcome).toHaveBeenCalledWith(expect.objectContaining({ rules: ['flat_args', 'alias_key'] }))
    })

    it('repairs a flat ap_generate_image call, and rejects one missing style with the allowed values', async () => {
        const { surface } = repairSurface()
        const checked = await validateWrapped({ surface, value: { tool: 'ap_generate_image', prompt: 'A fox logo', style: 'brand_vector', caption: 'Fox logo', aspectRatio: 'square', title: 'Your logo', doneTitle: 'Made your logo' } })
        expect(checked).toMatchObject({ success: true, value: { title: 'Your logo', input: { prompt: 'A fox logo', style: 'brand_vector', caption: 'Fox logo', aspectRatio: 'square' } } })
        const noStyle = errorMessageOf(await validateWrapped({ surface, value: { tool: 'ap_generate_image', prompt: 'A fox logo' } }))
        expect(noStyle).toContain('Invalid input for "ap_generate_image"')
        expect(noStyle).toContain('brand_vector')
    })

    it('rejects a call with only titles and shows the schema of the required argument', async () => {
        const { surface } = repairSurface()
        const rejected = errorMessageOf(await validateWrapped({ surface, value: { tool: 'ap_list_across_projects', title: 'Your flows', activeTitle: 'Listing your flows', doneTitle: 'Listed your flows' } }))
        expect(rejected).toContain('Invalid input for "ap_list_across_projects"')
        expect(rejected).toContain('Input schema')
        expect(rejected).toContain('resource')
    })

    it('renames runId even when an undeclared key rides along', async () => {
        const { surface, ran } = repairSurface()
        const checked = await validateAndRun({ surface, value: { tool: 'ap_get_run', input: { flowId: 'f1', runId: 'r1' } } })
        expect(checked).toMatchObject({ success: true, value: { input: { flowRunId: 'r1' } } })
        expect(ran).toHaveBeenCalledWith('ap_get_run', { flowRunId: 'r1' })
    })

    it('never guesses the tool for a call that names none, and lists the tools its arguments fit', async () => {
        const { surface, ran, onLazyCallOutcome } = repairSurface()
        const rejected = await validateWrapped({ surface, value: { input: { pieceName: 'sheets', actionName: 'get_rows', input: { limit: 5 } } } })
        expect(errorMessageOf(rejected)).toContain('named no `tool`')
        expect(errorMessageOf(rejected)).toContain('Its arguments fit: ap_execute_action, ap_explore_data. Send it again with `tool` set.')
        expect(ran).not.toHaveBeenCalled()
        expect(onLazyCallOutcome).toHaveBeenCalledWith({ tool: undefined, outcome: 'rejected', rules: [], reason: 'no_tool', fitCount: 2 })
    })

    it('tells the model an empty call was probably cut off and keeps the call shape', async () => {
        const { surface, onLazyCallOutcome } = repairSurface()
        const rejected = await validateWrapped({ surface, value: {} })
        expect(errorMessageOf(rejected)).toContain('This call arrived with no arguments, so they were probably cut off. Send it again with `tool` and the full `input`.')
        expect(errorMessageOf(rejected)).toContain('{"tool": "ap_validate_flow", "input": {"flowId": "..."}}')
        expect(onLazyCallOutcome).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'rejected', rules: [], reason: 'empty_call' }))
    })

    it('still rejects an argument sent next to input', async () => {
        const { surface } = repairSurface()
        const rejected = await validateWrapped({ surface, value: { tool: 'ap_web_search', input: {}, query: 'pricing' } })
        expect(errorMessageOf(rejected)).toContain('Invalid input for "ap_web_search"')
    })

    it('still refuses an unaffordable paid tool after renaming its key', async () => {
        const { surface, ran, onLazyCallOutcome } = repairSurface({ canAfford: false })
        const rejected = await validateAndRun({ surface, value: { tool: 'ap_web_search', input: { searchQuery: 'pricing' } } })
        expect(errorMessageOf(rejected)).toContain('credits')
        expect(ran).not.toHaveBeenCalled()
        expect(onLazyCallOutcome).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'rejected', rules: ['alias_key'], reason: 'unaffordable' }))
    })

    it('suggests the one tool a misspelt name is close to, and none when two are', async () => {
        const { surface } = repairSurface({ extraTools: { ap_get_runs: tool({ description: 'List runs.', inputSchema: z.object({}), execute: vi.fn() }) } })
        expect(errorMessageOf(await validateWrapped({ surface, value: { tool: 'ap_flow_structur', input: { flowId: 'f1' } } }))).toContain('There is no tool named "ap_flow_structur". Did you mean "ap_flow_structure"?')
        const ambiguous = errorMessageOf(await validateWrapped({ surface, value: { tool: 'ap_get_rux', input: {} } }))
        expect(ambiguous).toContain('There is no tool named "ap_get_rux"')
        expect(ambiguous).not.toContain('Did you mean')
    })

    it('keeps a call whose input is not an object a shape error', async () => {
        const { surface, onLazyCallOutcome } = repairSurface()
        for (const input of [null, ['query'], 'pricing']) {
            const rejected = await validateWrapped({ surface, value: { tool: 'ap_web_search', input } })
            expect(errorMessageOf(rejected)).toContain('`input` object')
            expect(onLazyCallOutcome).toHaveBeenLastCalledWith(expect.objectContaining({ outcome: 'rejected', reason: 'bad_shape' }))
        }
    })

    it('sends a meta tool called flat back to its own name', async () => {
        const { surface, onLazyCallOutcome } = repairSurface()
        const rejected = await validateWrapped({ surface, value: { tool: 'ap_load_skill', skills: ['runs'] } })
        expect(errorMessageOf(rejected)).toContain('call it by its own name')
        expect(onLazyCallOutcome).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'rejected', reason: 'meta_tool' }))
    })

    it('reports only codes, never the call\'s values', async () => {
        const { surface, onLazyCallOutcome } = repairSurface()
        await validateWrapped({ surface, value: { tool: 'ap_get_run', input: { runId: 'secret-run-1' }, title: 'secret-title-2' } })
        await validateWrapped({ surface, value: { input: { pieceName: 'secret-piece-3', actionName: 'get_rows' } } })
        await validateWrapped({ surface, value: { tool: 'secret-tool-4 sk-live-abc', input: {} } })
        expect(onLazyCallOutcome).toHaveBeenCalledTimes(3)
        expect(onLazyCallOutcome).toHaveBeenLastCalledWith(expect.objectContaining({ tool: undefined, reason: 'unknown_tool' }))
        expect(JSON.stringify(onLazyCallOutcome.mock.calls)).not.toMatch(/secret-/)
        onLazyCallOutcome.mock.calls.forEach(([outcome]) => expect(Object.keys(outcome).sort()).toEqual(['fitCount', 'outcome', 'reason', 'rules', 'tool']))
    })
})

function repairTools(ran: (name: string, input: unknown) => void): ToolSet {
    const executeAs = (name: string) => async (input: unknown) => {
        ran(name, input)
        return { ran: name }
    }
    return {
        ap_get_run: tool({ description: 'Get a run.', inputSchema: mcpSchema({ key: 'flowRunId' }), execute: executeAs('ap_get_run') }),
        ap_flow_structure: tool({ description: 'Read a flow.', inputSchema: mcpSchema({ key: 'flowId' }), execute: executeAs('ap_flow_structure') }),
        ap_web_search: tool({ description: 'Search the web.', inputSchema: z.object({ ...cardTitleFields, query: z.string() }), execute: executeAs('ap_web_search') }),
        ap_execute_action: tool({
            description: 'Run a piece action.',
            inputSchema: z.object({
                ...cardTitleFields,
                resultTitle: z.string().optional(),
                pieceName: z.string(),
                actionName: z.string(),
                input: z.record(z.string(), z.unknown()).optional(),
                items: z.array(z.record(z.string(), z.unknown())).max(100).optional(),
                description: z.string().optional(),
                needsConfirmation: z.boolean().optional(),
            }),
            execute: executeAs('ap_execute_action'),
        }),
        ap_explore_data: tool({
            description: 'Read data.',
            inputSchema: z.object({ ...cardTitleFields, pieceName: z.string(), actionName: z.string(), input: z.record(z.string(), z.unknown()).optional() }),
            execute: executeAs('ap_explore_data'),
        }),
        ap_generate_image: tool({
            description: 'Generate an image.',
            inputSchema: z.object({
                ...cardTitleFields,
                caption: z.string().optional(),
                prompt: z.string(),
                style: z.enum(['realistic', 'graphic_text', 'brand_vector', 'abstract']),
                aspectRatio: z.enum(['square', 'landscape', 'portrait']).optional(),
                editFileId: z.string().optional(),
            }),
            execute: executeAs('ap_generate_image'),
        }),
        ap_fetch_url: tool({ description: 'Fetch a page.', inputSchema: z.object({ ...cardTitleFields, url: z.string() }), execute: executeAs('ap_fetch_url') }),
        ap_list_across_projects: tool({
            description: 'List across projects.',
            inputSchema: z.object({ ...cardTitleFields, resource: z.enum(['flows', 'tables', 'runs', 'connections']), status: z.string().optional() }),
            execute: executeAs('ap_list_across_projects'),
        }),
        ap_list_flows: tool({
            description: 'List flows.',
            inputSchema: z.object({ ...cardTitleFields, status: z.enum(['ENABLED', 'DISABLED']).optional(), limit: z.number().optional() }),
            execute: executeAs('ap_list_flows'),
        }),
    }
}

function mcpSchema({ key }: { key: string }): Schema<Record<string, unknown>> {
    return jsonSchema<Record<string, unknown>>({
        type: 'object',
        properties: { title: { type: 'string' }, activeTitle: { type: 'string' }, doneTitle: { type: 'string' }, [key]: { type: 'string' } },
        required: [key],
        additionalProperties: false,
    })
}

function isLazyValue(value: unknown): value is { tool: string, input: Record<string, unknown> } & Record<string, unknown> {
    return typeof value === 'object' && value !== null && 'tool' in value && 'input' in value
}
