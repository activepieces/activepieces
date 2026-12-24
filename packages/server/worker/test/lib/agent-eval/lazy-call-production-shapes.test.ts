import { LAZY_TOOL_NAME } from '@activepieces/shared'
import { asSchema, jsonSchema, tool, ToolSet } from 'ai'
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { buildSkillSurface } from '../../../src/lib/execute/jobs/ee/agent/tools/skill-tools'
import { cardTitleFields } from '../../../src/lib/execute/jobs/ee/agent/tools/tool-primitives'

describe('malformed ap_lazy_tool calls seen in production', () => {
    it.each(REPAIRED)('repairs $name', async ({ value, tool: toolName, input, rules }) => {
        const onLazyCallOutcome = vi.fn()
        const result = await validateLazyCall({ value, onLazyCallOutcome })
        expect(result).toMatchObject({ success: true, value: { tool: toolName, input } })
        expect(onLazyCallOutcome).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'repaired', rules }))
    })

    it.each(REJECTED)('hands back $name', async ({ value, reason, message }) => {
        const onLazyCallOutcome = vi.fn()
        const result = await validateLazyCall({ value, onLazyCallOutcome })
        expect(result.success).toBe(false)
        expect(result.success ? '' : result.error.message).toContain(message)
        expect(onLazyCallOutcome).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'rejected', reason }))
    })

    it.each(UNTOUCHED)('leaves $name alone', async ({ value }) => {
        const onLazyCallOutcome = vi.fn()
        const result = await validateLazyCall({ value, onLazyCallOutcome })
        expect(result.success).toBe(true)
        expect(onLazyCallOutcome).not.toHaveBeenCalled()
    })
})

async function validateLazyCall({ value, onLazyCallOutcome }: { value: unknown, onLazyCallOutcome: () => void }): Promise<ValidationResult> {
    const surface = buildSkillSurface({ tools: productionTools(), surface: 'CHAT', guides: {}, onSkillLoaded: vi.fn(), canAffordPaidTool: () => true, onLazyCallOutcome })
    const validate = asSchema(surface.tools[LAZY_TOOL_NAME]?.inputSchema).validate
    if (validate === undefined) {
        throw new Error('ap_lazy_tool schema has no validate')
    }
    return validate(value)
}

function productionTools(): ToolSet {
    const execute = vi.fn(async () => ({ ok: true }))
    const mcp = (key: string) => jsonSchema<Record<string, unknown>>({ type: 'object', properties: { ...TITLE_PROPERTIES, [key]: { type: 'string' } }, required: [key], additionalProperties: false })
    return {
        ap_get_run: tool({ description: 'Get a run.', inputSchema: mcp('flowRunId'), execute }),
        ap_flow_structure: tool({ description: 'Read a flow.', inputSchema: mcp('flowId'), execute }),
        ap_web_search: tool({ description: 'Search the web.', inputSchema: z.object({ ...cardTitleFields, query: z.string() }), execute }),
        ap_fetch_url: tool({ description: 'Fetch a page.', inputSchema: z.object({ ...cardTitleFields, url: z.string() }), execute }),
        ap_list_flows: tool({ description: 'List flows.', inputSchema: z.object({ ...cardTitleFields, status: z.enum(['ENABLED', 'DISABLED']).optional(), limit: z.number().optional() }), execute }),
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
            execute,
        }),
        ap_explore_data: tool({
            description: 'Read data.',
            inputSchema: z.object({ ...cardTitleFields, pieceName: z.string(), actionName: z.string(), input: z.record(z.string(), z.unknown()).optional() }),
            execute,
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
            execute,
        }),
    }
}

const TITLE_PROPERTIES = { title: { type: 'string' }, activeTitle: { type: 'string' }, doneTitle: { type: 'string' } }

const TITLES = { title: 'Your thing', activeTitle: 'Reading your thing', doneTitle: 'Read your thing' }

const REPAIRED: RepairedShape[] = [
    { name: 'ap_get_run called with runId', value: { tool: 'ap_get_run', input: { runId: 'run_1' }, ...TITLES }, tool: 'ap_get_run', input: { flowRunId: 'run_1' }, rules: ['alias_key'] },
    { name: 'ap_web_search called with searchQuery', value: { tool: 'ap_web_search', input: { searchQuery: 'crm pricing' }, ...TITLES }, tool: 'ap_web_search', input: { query: 'crm pricing' }, rules: ['alias_key'] },
    { name: 'ap_web_search called with a one-item queries list', value: { tool: 'ap_web_search', input: { queries: ['crm pricing'] } }, tool: 'ap_web_search', input: { query: 'crm pricing' }, rules: ['alias_key'] },
    { name: 'ap_web_search called flat with searchQuery', value: { tool: 'ap_web_search', searchQuery: 'crm pricing', ...TITLES }, tool: 'ap_web_search', input: { query: 'crm pricing' }, rules: ['flat_args', 'alias_key'] },
    { name: 'ap_fetch_url called flat', value: { tool: 'ap_fetch_url', url: 'https://example.com/pricing', ...TITLES }, tool: 'ap_fetch_url', input: { url: 'https://example.com/pricing' }, rules: ['flat_args'] },
    { name: 'ap_list_flows called flat with optional filters', value: { tool: 'ap_list_flows', status: 'ENABLED', limit: 5, ...TITLES }, tool: 'ap_list_flows', input: { status: 'ENABLED', limit: 5 }, rules: ['flat_args'] },
    { name: 'ap_get_flow, a tool that does not exist', value: { tool: 'ap_get_flow', input: { flowId: 'flow_1' }, ...TITLES }, tool: 'ap_flow_structure', input: { flowId: 'flow_1' }, rules: ['alias_tool'] },
    {
        name: 'card titles and the arguments nested inside input',
        value: { tool: 'ap_explore_data', input: { activeTitle: 'Reading your sheet', input: { pieceName: '@activepieces/piece-google-sheets', actionName: 'get_rows', input: { limit: 20 } } } },
        tool: 'ap_explore_data',
        input: { pieceName: '@activepieces/piece-google-sheets', actionName: 'get_rows', input: { limit: 20 } },
        rules: ['unwrap_input'],
    },
    {
        name: 'ap_execute_action with pieceName and actionName on every item',
        value: { tool: 'ap_execute_action', input: { description: 'Sending Slack messages', items: [
            { pieceName: '@activepieces/piece-slack', actionName: 'send_channel_message', input: { channel: 'C01', text: 'Hi' } },
            { pieceName: '@activepieces/piece-slack', actionName: 'send_channel_message', input: { channel: 'C02', text: 'Hi' } },
            { pieceName: '@activepieces/piece-slack', actionName: 'send_channel_message', input: { channel: 'C03', text: 'Hi' } },
        ] }, ...TITLES },
        tool: 'ap_execute_action',
        input: { pieceName: '@activepieces/piece-slack', actionName: 'send_channel_message', items: [{ channel: 'C01', text: 'Hi' }, { channel: 'C02', text: 'Hi' }, { channel: 'C03', text: 'Hi' }] },
        rules: ['hoist_item_keys'],
    },
    {
        name: 'ap_execute_action with its batch wrapped in a second input',
        value: { tool: 'ap_execute_action', input: { input: { items: [
            { pieceName: '@activepieces/piece-slack', actionName: 'send_channel_message', channel: 'C01', text: 'Hi' },
            { pieceName: '@activepieces/piece-slack', actionName: 'send_channel_message', channel: 'C02', text: 'Hi' },
        ] } } },
        tool: 'ap_execute_action',
        input: { pieceName: '@activepieces/piece-slack', actionName: 'send_channel_message', items: [{ channel: 'C01', text: 'Hi' }, { channel: 'C02', text: 'Hi' }] },
        rules: ['unwrap_input', 'hoist_item_keys'],
    },
    {
        name: 'ap_generate_image called flat',
        value: { tool: 'ap_generate_image', prompt: 'A fox logo', style: 'brand_vector', caption: 'Fox logo', aspectRatio: 'square', ...TITLES },
        tool: 'ap_generate_image',
        input: { prompt: 'A fox logo', style: 'brand_vector', caption: 'Fox logo', aspectRatio: 'square' },
        rules: ['flat_args'],
    },
]

const REJECTED: RejectedShape[] = [
    { name: 'an empty call', value: {}, reason: 'empty_call', message: 'probably cut off' },
    { name: 'arguments with no tool named', value: { input: { activeTitle: 'Reading your sheet', pieceName: '@activepieces/piece-google-sheets', actionName: 'get_rows', input: {} } }, reason: 'no_tool', message: 'Its arguments fit: ap_execute_action, ap_explore_data.' },
    { name: 'ap_web_search with several queries', value: { tool: 'ap_web_search', input: { queries: ['a', 'b'] } }, reason: 'invalid_input', message: 'Keys this tool does not take: queries.' },
    { name: 'ap_generate_image with no style', value: { tool: 'ap_generate_image', input: { prompt: 'A fox logo', size: 'large' } }, reason: 'invalid_input', message: 'Keys this tool does not take: size.' },
    { name: 'ap_execute_action items naming different actions', value: { tool: 'ap_execute_action', input: { items: [
        { pieceName: '@activepieces/piece-slack', actionName: 'send_channel_message', channel: 'C01' },
        { pieceName: '@activepieces/piece-slack', actionName: 'send_direct_message', user: 'U01' },
    ] } }, reason: 'invalid_input', message: 'Invalid input for "ap_execute_action"' },
    { name: 'an argument next to input', value: { tool: 'ap_web_search', input: {}, query: 'crm pricing' }, reason: 'invalid_input', message: 'Invalid input for "ap_web_search"' },
]

const UNTOUCHED: UntouchedShape[] = [
    { name: 'a valid ap_explore_data call whose own input holds an input key', value: { tool: 'ap_explore_data', input: { pieceName: '@activepieces/piece-google-sheets', actionName: 'get_rows', input: { input: 1 } }, ...TITLES } },
    { name: 'a valid ap_get_run call', value: { tool: 'ap_get_run', input: { flowRunId: 'run_1' }, ...TITLES } },
    { name: 'an ap_list_flows call with only titles', value: { tool: 'ap_list_flows', ...TITLES } },
]

type ValidationResult = Awaited<ReturnType<NonNullable<ReturnType<typeof asSchema>['validate']>>>

type RepairedShape = { name: string, value: unknown, tool: string, input: Record<string, unknown>, rules: string[] }

type RejectedShape = { name: string, value: unknown, reason: string, message: string }

type UntouchedShape = { name: string, value: unknown }
