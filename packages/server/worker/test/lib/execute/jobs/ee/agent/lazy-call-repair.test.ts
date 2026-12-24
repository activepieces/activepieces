import { jsonSchema, tool, ToolSet } from 'ai'
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { lazyCallRepair } from '../../../../../../src/lib/execute/jobs/ee/agent/tools/lazy-call-repair'

describe('lazyCallRepair.repair', () => {
    it('stops at the first rule whose result passes the check', async () => {
        const check = vi.fn(async (candidate: unknown) => passesWhen({ candidate, toolName: 'ap_flow_structure' }))
        const result = await lazyCallRepair.repair({ value: { tool: 'ap_get_flow', input: { input: { flowId: 'f1' } } }, registry: REGISTRY, check })
        expect(result).toMatchObject({ success: true, rules: ['alias_tool'] })
        expect(check).toHaveBeenCalledTimes(1)
    })

    it('applies rules cumulatively in order until the check passes', async () => {
        const check = vi.fn(async (candidate: unknown) => passesWhen({ candidate, toolName: 'ap_flow_structure', key: 'flowId' }))
        const result = await lazyCallRepair.repair({ value: { tool: 'ap_get_flow', title: 'Your flow', input: { activeTitle: 'Reading your flow', input: { flowId: 'f1' } } }, registry: REGISTRY, check })
        expect(result).toMatchObject({ success: true, rules: ['alias_tool', 'unwrap_input'] })
        expect(check).toHaveBeenLastCalledWith({ tool: 'ap_flow_structure', title: 'Your flow', activeTitle: 'Reading your flow', input: { flowId: 'f1' } })
    })

    it('keeps the aliased attempt\'s failure so the error can name the real tool', async () => {
        const result = await lazyCallRepair.repair({ value: { tool: 'ap_get_flow', input: {} }, registry: REGISTRY, check: async () => FAILED })
        expect(result).toEqual({ success: false, rules: ['alias_tool'], aliased: { from: 'ap_get_flow', to: 'ap_flow_structure', error: FAILED.error } })
    })

    it('fires no rule and never checks a call that names no tool', async () => {
        const check = vi.fn(async () => FAILED)
        await expect(lazyCallRepair.repair({ value: { input: { flowId: 'f1' } }, registry: REGISTRY, check })).resolves.toEqual({ success: false, rules: [] })
        expect(check).not.toHaveBeenCalled()
    })

    it('moves flat arguments into input only when the call has no input key', async () => {
        const check = vi.fn(async () => FAILED)
        await lazyCallRepair.repair({ value: { tool: 'ap_flow_structure', flowId: 'f1', title: 'Your flow' }, registry: REGISTRY, check })
        expect(check).toHaveBeenCalledWith({ tool: 'ap_flow_structure', title: 'Your flow', input: { flowId: 'f1' } })
        const stray = await lazyCallRepair.repair({ value: { tool: 'ap_flow_structure', input: {}, flowId: 'f1' }, registry: REGISTRY, check: async () => FAILED })
        expect(stray.rules).toEqual([])
    })

    it('does not unwrap a nested input that sits next to a real argument', async () => {
        const result = await lazyCallRepair.repair({ value: { tool: 'ap_explore_data', input: { actionName: 'get_rows', input: { a: 1 } } }, registry: REGISTRY, check: async () => FAILED })
        expect(result.rules).toEqual([])
    })

    it('renames an alias only when the schema declares the real key and not the alias', async () => {
        const check = vi.fn(async () => FAILED)
        const result = await lazyCallRepair.repair({ value: { tool: 'ap_web_search', input: { searchQuery: 'a', query: 'b' } }, registry: REGISTRY, check })
        expect(result.rules).toEqual([])
        const takesAlias = { ap_web_search: tool({ inputSchema: z.object({ query: z.string(), searchQuery: z.string() }), execute: vi.fn() }) }
        expect((await lazyCallRepair.repair({ value: { tool: 'ap_web_search', input: { searchQuery: 'a' } }, registry: takesAlias, check })).rules).toEqual([])
    })

    it('renames nothing when two aliases would both become the same key', async () => {
        const check = vi.fn(async () => FAILED)
        const result = await lazyCallRepair.repair({ value: { tool: 'ap_web_search', input: { searchQuery: 'a', queries: ['b'] } }, registry: REGISTRY, check })
        expect(result.rules).toEqual([])
        expect(check).not.toHaveBeenCalled()
    })

    it('lifts shared keys out of items and unwraps items that only carry an input', async () => {
        const check = vi.fn(async () => FAILED)
        await lazyCallRepair.repair({ value: { tool: 'ap_execute_action', input: { description: 'Sending', items: [
            { pieceName: 'slack', actionName: 'send', input: { channel: 'C1' } },
            { pieceName: 'slack', actionName: 'send', channel: 'C2', input: { text: 'x' } },
        ] } }, registry: REGISTRY, check })
        expect(check).toHaveBeenCalledWith({ tool: 'ap_execute_action', input: { description: 'Sending', pieceName: 'slack', actionName: 'send', items: [{ channel: 'C1' }, { channel: 'C2', input: { text: 'x' } }] } })
    })

    it('does not lift when the top level already names the piece, or an item does not', async () => {
        const check = vi.fn(async () => FAILED)
        await lazyCallRepair.repair({ value: { tool: 'ap_execute_action', input: { pieceName: 'slack', items: [{ pieceName: 'slack', actionName: 'send' }] } }, registry: REGISTRY, check })
        await lazyCallRepair.repair({ value: { tool: 'ap_execute_action', input: { items: [{ pieceName: 'slack', actionName: 'send' }, { channel: 'C2' }] } }, registry: REGISTRY, check })
        await lazyCallRepair.repair({ value: { tool: 'ap_execute_action', input: { items: [] } }, registry: REGISTRY, check })
        expect(check).not.toHaveBeenCalled()
    })
})

describe('lazyCallRepair.unknownToolHint', () => {
    it('suggests the one tool within two edits', () => {
        expect(lazyCallRepair.unknownToolHint({ toolName: 'ap_flow_structur', registry: REGISTRY })).toBe('ap_flow_structure')
    })

    it('suggests nothing when two tools are close or none is', () => {
        const registry = { ...REGISTRY, ap_get_runs: STUB, ap_get_run: STUB }
        expect(lazyCallRepair.unknownToolHint({ toolName: 'ap_get_rux', registry })).toBeUndefined()
        expect(lazyCallRepair.unknownToolHint({ toolName: 'ap_get_flow', registry: REGISTRY })).toBeUndefined()
    })

    it('answers a huge garbage name at once, with no suggestion', () => {
        const started = performance.now()
        expect(lazyCallRepair.unknownToolHint({ toolName: 'x'.repeat(5000), registry: { ...REGISTRY, ap_get_run: STUB } })).toBeUndefined()
        expect(performance.now() - started).toBeLessThan(50)
    })

    it('never suggests a meta tool', () => {
        expect(lazyCallRepair.unknownToolHint({ toolName: 'ap_load_skil', registry: { ...REGISTRY, ap_load_skill: STUB } })).toBeUndefined()
    })
})

describe('lazyCallRepair.undeclaredKeys', () => {
    it('names the keys a strict schema does not declare, ignoring card titles', () => {
        const schema = { type: 'object', properties: { flowRunId: { type: 'string' } }, additionalProperties: false }
        expect(lazyCallRepair.undeclaredKeys({ schema, input: { runId: 'r', title: 'x', flowRunId: 'y' } })).toEqual(['runId'])
    })

    it('names nothing for a schema that takes extra keys', () => {
        expect(lazyCallRepair.undeclaredKeys({ schema: { type: 'object', properties: { a: {} } }, input: { b: 1 } })).toEqual([])
        expect(lazyCallRepair.undeclaredKeys({ schema: { type: 'object', properties: { a: {} }, additionalProperties: true }, input: { b: 1 } })).toEqual([])
    })
})

function passesWhen({ candidate, toolName, key }: { candidate: unknown, toolName: string, key?: string }): CheckResult {
    if (typeof candidate !== 'object' || candidate === null || !('tool' in candidate) || candidate.tool !== toolName) {
        return FAILED
    }
    if (key === undefined) {
        return { success: true, value: candidate }
    }
    const input = 'input' in candidate ? candidate.input : undefined
    return typeof input === 'object' && input !== null && key in input ? { success: true, value: candidate } : FAILED
}

const STUB = tool({ inputSchema: z.object({}), execute: vi.fn() })

const REGISTRY: ToolSet = {
    ap_flow_structure: tool({
        inputSchema: jsonSchema<Record<string, unknown>>({ type: 'object', properties: { flowId: { type: 'string' } }, required: ['flowId'], additionalProperties: false }),
        execute: vi.fn(),
    }),
    ap_web_search: tool({ inputSchema: z.object({ query: z.string() }), execute: vi.fn() }),
    ap_explore_data: tool({ inputSchema: z.object({ pieceName: z.string(), actionName: z.string(), input: z.record(z.string(), z.unknown()).optional() }), execute: vi.fn() }),
    ap_execute_action: tool({
        inputSchema: z.object({ pieceName: z.string(), actionName: z.string(), input: z.record(z.string(), z.unknown()).optional(), items: z.array(z.record(z.string(), z.unknown())).optional(), description: z.string().optional() }),
        execute: vi.fn(),
    }),
}

const FAILED: CheckResult = { success: false, error: new Error('still invalid') }

type CheckResult = { success: true, value: unknown } | { success: false, error: Error }
