import { isObject } from '@activepieces/core-utils'
import { agentToolSkills, CARD_TITLE_KEYS } from '@activepieces/shared'
import { asSchema, ToolSet } from 'ai'
import { plainJsonSchema } from './tool-primitives'

async function repair<T>({ value, registry, check }: {
    value: unknown
    registry: ToolSet
    check: (candidate: unknown) => Promise<LazyCallCheck<T>>
}): Promise<LazyCallRepairResult<T>> {
    const call = agentToolSkills.lazyCall(value)
    if (call === undefined) {
        return { success: false, rules: [] }
    }
    return applyRules({ call, registry, check, pending: RULES, fired: [], aliased: undefined })
}

function unknownToolHint({ toolName, registry }: { toolName: string, registry: ToolSet }): string | undefined {
    const near = Object.keys(registry).filter((name) => name !== toolName
        && !agentToolSkills.isMetaTool(name)
        && Math.abs(name.length - toolName.length) <= MAX_SUGGESTION_DISTANCE
        && editDistance({ from: name, to: toolName }) <= MAX_SUGGESTION_DISTANCE)
    return near.length === 1 ? near[0] : undefined
}

function undeclaredKeys({ schema, input }: { schema: unknown, input: Record<string, unknown> }): string[] {
    const declared = strictProperties(schema)
    return declared === undefined ? [] : Object.keys(input).filter((key) => !(key in declared) && !isTitleKey(key))
}

function strictProperties(schema: unknown): Record<string, unknown> | undefined {
    return isObject(schema) && isObject(schema['properties']) && schema['additionalProperties'] === false ? schema['properties'] : undefined
}

async function inputSchemaOf(target: ToolSet[string]): Promise<{ schema: unknown, properties: Record<string, unknown> }> {
    const schema = plainJsonSchema<unknown>(await asSchema(target.inputSchema).jsonSchema)
    return { schema, properties: isObject(schema) && isObject(schema['properties']) ? schema['properties'] : {} }
}

function knownToolName({ toolName, registry }: { toolName: string | undefined, registry: ToolSet }): string | undefined {
    return toolName !== undefined && (toolName in registry || TOOL_ALIASES[toolName] !== undefined) ? toolName : undefined
}

function hasFlatArgs(call: Record<string, unknown>): boolean {
    return flatArgKeys(call).length > 0
}

async function applyRules<T>({ call, registry, check, pending, fired, aliased }: {
    call: LazyCall
    registry: ToolSet
    check: (candidate: unknown) => Promise<LazyCallCheck<T>>
    pending: readonly RepairRule[]
    fired: LazyCallRule[]
    aliased: AliasedAttempt | undefined
}): Promise<LazyCallRepairResult<T>> {
    const [rule, ...rest] = pending
    if (rule === undefined) {
        return aliased === undefined ? { success: false, rules: fired } : { success: false, rules: fired, aliased }
    }
    const rewritten = await rule.rewrite({ call, registry })
    if (rewritten === undefined) {
        return applyRules({ call, registry, check, pending: rest, fired, aliased })
    }
    const rules = [...fired, rule.name]
    const result = await check(rewritten)
    if (result.success) {
        return { success: true, value: result.value, rules }
    }
    const nextAliased = rule.name === 'alias_tool' ? { from: call.tool, to: rewritten.tool, error: result.error } : aliased
    return applyRules({ call: rewritten, registry, check, pending: rest, fired: rules, aliased: nextAliased })
}

function aliasTool({ call, registry }: RuleInput): LazyCall | undefined {
    const target = TOOL_ALIASES[call.tool]
    if (registry[call.tool] !== undefined || target === undefined || registry[target] === undefined) {
        return undefined
    }
    return { ...call, tool: target }
}

function flatArgs({ call }: RuleInput): LazyCall | undefined {
    const argKeys = flatArgKeys(call)
    if (argKeys.length === 0) {
        return undefined
    }
    const outer = Object.fromEntries(Object.entries(call).filter(([key]) => !argKeys.includes(key)))
    const input = Object.fromEntries(Object.entries(call).filter(([key]) => argKeys.includes(key)))
    return { ...outer, tool: call.tool, input }
}

function flatArgKeys(call: Record<string, unknown>): string[] {
    if ('input' in call) {
        return []
    }
    return Object.keys(call).filter((key) => key !== 'tool' && !isTitleKey(key))
}

function unwrapInput({ call }: RuleInput): LazyCall | undefined {
    const wrapper = call['input']
    if (!isObject(wrapper) || !isObject(wrapper['input'])) {
        return undefined
    }
    const siblings = Object.keys(wrapper).filter((key) => key !== 'input')
    if (!siblings.every(isTitleKey)) {
        return undefined
    }
    const lifted = Object.fromEntries(siblings.filter((key) => call[key] === undefined).map((key) => [key, wrapper[key]]))
    return { ...call, ...lifted, input: wrapper['input'] }
}

async function aliasKey({ call, registry }: RuleInput): Promise<LazyCall | undefined> {
    const aliases = KEY_ALIASES[call.tool]
    const input = call['input']
    const target = registry[call.tool]
    if (aliases === undefined || !isObject(input) || target === undefined) {
        return undefined
    }
    const { properties } = await inputSchemaOf(target)
    const renames = Object.entries(aliases).flatMap(([alias, canonical]) => {
        if (!(alias in input) || canonical in input || !(canonical in properties) || alias in properties) {
            return []
        }
        const renamed = aliasedValue({ alias, value: input[alias] })
        return renamed === undefined ? [] : [{ alias, canonical, value: renamed }]
    })
    const canonicals = renames.map((rename) => rename.canonical)
    if (renames.length === 0 || new Set(canonicals).size !== canonicals.length) {
        return undefined
    }
    const renamedAliases = renames.map((rename) => rename.alias)
    const kept = Object.fromEntries(Object.entries(input).filter(([key]) => !renamedAliases.includes(key)))
    const added = Object.fromEntries(renames.map((rename) => [rename.canonical, rename.value]))
    return { ...call, input: { ...kept, ...added } }
}

function hoistItemKeys({ call }: RuleInput): LazyCall | undefined {
    const hoist = HOISTS[call.tool]
    const input = call['input']
    if (hoist === undefined || !isObject(input) || hoist.keys.some((key) => key in input)) {
        return undefined
    }
    const items = input[hoist.listKey]
    if (!Array.isArray(items) || items.length === 0 || !items.every(isObject)) {
        return undefined
    }
    const [first] = items
    const shared: [string, unknown][] = hoist.keys.map((key) => [key, first[key]])
    const allShare = shared.every(([key, value]) => typeof value === 'string' && items.every((item) => item[key] === value))
    if (!allShare) {
        return undefined
    }
    const hoistedItems = items.map((item) => hoistedItem({ item, keys: hoist.keys, payloadKey: hoist.payloadKey }))
    return { ...call, input: { ...input, ...Object.fromEntries(shared), [hoist.listKey]: hoistedItems } }
}

function hoistedItem({ item, keys, payloadKey }: { item: Record<string, unknown>, keys: readonly string[], payloadKey: string }): Record<string, unknown> {
    const rest = Object.fromEntries(Object.entries(item).filter(([key]) => !keys.includes(key)))
    const restKeys = Object.keys(rest)
    const payload = rest[payloadKey]
    return restKeys.length === 1 && restKeys[0] === payloadKey && isObject(payload) ? payload : rest
}

function aliasedValue({ alias, value }: { alias: string, value: unknown }): unknown {
    if (!SINGLE_ITEM_LIST_ALIASES.has(alias)) {
        return value
    }
    return Array.isArray(value) && value.length === 1 && typeof value[0] === 'string' ? value[0] : undefined
}

function isTitleKey(key: string): boolean {
    return CARD_TITLE_KEYS.includes(key)
}

function editDistance({ from, to }: { from: string, to: string }): number {
    const initial = Array.from({ length: to.length + 1 }, (_, index) => index)
    const last = [...from].reduce((previous, fromChar, row) => [...to].reduce<number[]>((current, toChar, column) => [
        ...current,
        Math.min(previous[column + 1] + 1, current[column] + 1, previous[column] + (fromChar === toChar ? 0 : 1)),
    ], [row + 1]), initial)
    return last[to.length]
}

const MAX_SUGGESTION_DISTANCE = 2

const TOOL_ALIASES: Partial<Record<string, string>> = { ap_get_flow: 'ap_flow_structure' }

const KEY_ALIASES: Partial<Record<string, Record<string, string>>> = {
    ap_get_run: { runId: 'flowRunId' },
    ap_web_search: { searchQuery: 'query', queries: 'query' },
}

const SINGLE_ITEM_LIST_ALIASES = new Set(['queries'])

const HOISTS: Partial<Record<string, { listKey: string, keys: readonly string[], payloadKey: string }>> = {
    ap_execute_action: { listKey: 'items', keys: ['pieceName', 'actionName'], payloadKey: 'input' },
}

const RULES: readonly RepairRule[] = [
    { name: 'alias_tool', rewrite: aliasTool },
    { name: 'flat_args', rewrite: flatArgs },
    { name: 'unwrap_input', rewrite: unwrapInput },
    { name: 'alias_key', rewrite: aliasKey },
    { name: 'hoist_item_keys', rewrite: hoistItemKeys },
]

export const lazyCallRepair = { repair, unknownToolHint, undeclaredKeys, strictProperties, inputSchemaOf, knownToolName, hasFlatArgs }

type LazyCall = Record<string, unknown> & { tool: string }

type RuleInput = { call: LazyCall, registry: ToolSet }

type RepairRule = { name: LazyCallRule, rewrite: (input: RuleInput) => LazyCall | undefined | Promise<LazyCall | undefined> }

type AliasedAttempt = { from: string, to: string, error: Error }

export type LazyCallRule = 'alias_tool' | 'flat_args' | 'unwrap_input' | 'alias_key' | 'hoist_item_keys'

export type LazyCallCheck<T> = { success: true, value: T } | { success: false, error: Error }

export type LazyCallRepairResult<T> =
    | { success: true, value: T, rules: LazyCallRule[] }
    | { success: false, rules: LazyCallRule[], aliased?: AliasedAttempt }
