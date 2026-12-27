import { isNil, isObject, tryCatch, tryCatchSync, unique } from '@activepieces/core-utils'
import { AGENT_SKILLS, AgentSkill, agentToolSkills, CARD_TITLE_KEYS, chatBilling, GET_TOOL_SCHEMA_NAME, LAZY_TOOL_NAME, LOAD_SKILL_NAME, MAX_CORE_TOOLS, SkillSurface } from '@activepieces/shared'
import { asSchema, jsonSchema, JSONValue, Schema, tool, ToolExecutionOptions, ToolResultPart, ToolSet } from 'ai'
import { z } from 'zod'
import { lazyCallRepair, LazyCallRule } from './lazy-call-repair'
import { cardTitleFields, plainJsonSchema, stableStringify } from './tool-primitives'

export function buildSkillSurface({ tools: registry, surface, guides, onSkillLoaded, canAffordPaidTool, wasRerouted = (): boolean => false, preloadedSkills = [], onLazyCallOutcome = (): void => undefined }: {
    tools: ToolSet
    surface: SkillSurface
    guides: Record<string, string>
    onSkillLoaded: (skill: AgentSkill) => void
    canAffordPaidTool: () => boolean
    wasRerouted?: (toolCallId: string) => boolean
    preloadedSkills?: string[]
    onLazyCallOutcome?: (outcome: LazyCallOutcome) => void
}): SkillSurfaceResult {
    const preloaded = preloadedSkills.flatMap((name) => {
        const skill = agentToolSkills.findSkill({ name })
        return skill === undefined ? [] : [skill]
    })
    preloaded.forEach(onSkillLoaded)
    const loadedSkills = new Set<string>(preloaded.map((skill) => skill.name))
    const skillTools = createSkillTools({ registry, surface, guides, loadedSkills, onSkillLoaded, canAffordPaidTool, wasRerouted, onLazyCallOutcome })
    const surfaceTools = { ...registry, ...skillTools }
    const allToolNames = Object.keys(surfaceTools)
    const directToolNames = allToolNames.length <= MAX_CORE_TOOLS
        ? allToolNames
        : agentToolSkills.coreToolNames({ surface }).filter((name) => allToolNames.includes(name))
    const coreToolNames = directToolNames.filter((name) => !chatBilling.isPaidTool(name))
    const uncatalogued = agentToolSkills.uncataloguedToolNames({ surface, allToolNames }).filter((name) => !coreToolNames.includes(name))
    return {
        tools: surfaceTools,
        coreToolNames,
        attachedToolNames: () => unique([...coreToolNames, ...[...loadedSkills].flatMap((name) => attachableToolNames({ skill: agentToolSkills.findSkill({ name }), registry }))]),
        catalogNote: uncatalogued.length === 0
            ? ''
            : `\n\n${OTHER_TOOLS_HEADING}\nThese are not attached to you, so calling one by its own name fails. Fetch its schema with \`${GET_TOOL_SCHEMA_NAME}\`, then call \`${LAZY_TOOL_NAME}\` with the name as \`tool\` and the arguments as \`input\`.\n${agentToolSkills.renderToolCatalog({ tools: uncatalogued.map((name) => ({ name, description: descriptionOf(registry[name]) })) })}`,
    }
}

export function unwrapLazyToolChunk({ chunk, heldStarts }: {
    chunk: unknown
    heldStarts: ReadonlyMap<string, Record<string, unknown>>
}): LazyToolChunkResult {
    if (!isObject(chunk) || typeof chunk['toolCallId'] !== 'string') {
        return { emit: [chunk] }
    }
    const callId = chunk['toolCallId']
    const type = chunk['type']
    if (type === 'tool-input-start' && chunk['toolName'] === LAZY_TOOL_NAME) {
        return { emit: [], hold: { callId, chunk } }
    }
    const heldStart = heldStarts.get(callId)
    if (type === 'tool-input-delta' && heldStart !== undefined) {
        return { emit: [] }
    }
    if ((type === 'tool-input-available' || type === 'tool-input-error') && (heldStart !== undefined || chunk['toolName'] === LAZY_TOOL_NAME)) {
        const inner = agentToolSkills.effectiveToolCall({ toolName: LAZY_TOOL_NAME, input: chunk['input'] })
        const unwrapped = { ...chunk, toolName: inner.toolName, input: inner.input }
        return heldStart === undefined
            ? { emit: [unwrapped] }
            : { emit: [{ ...heldStart, toolName: inner.toolName }, unwrapped], release: callId }
    }
    return { emit: [chunk] }
}

export async function decodeReroutedInput({ target, input }: { target: ToolSet[string], input: unknown }): Promise<unknown> {
    if (!isObject(input) || Array.isArray(input)) {
        return input
    }
    const { properties } = await lazyCallRepair.inputSchemaOf(target)
    return Object.fromEntries(Object.entries(input).map(([key, value]) => [key, decodedArg({ value, propertySchema: properties[key] })]))
}

function createSkillTools({ registry, surface, guides, loadedSkills, onSkillLoaded, canAffordPaidTool, wasRerouted, onLazyCallOutcome }: {
    registry: ToolSet
    surface: SkillSurface
    guides: Record<string, string>
    loadedSkills: Set<string>
    onSkillLoaded: (skill: AgentSkill) => void
    canAffordPaidTool: () => boolean
    wasRerouted: (toolCallId: string) => boolean
    onLazyCallOutcome: (outcome: LazyCallOutcome) => void
}): ToolSet {
    const core = new Set(agentToolSkills.coreToolNames({ surface }))
    const loadableSkills = AGENT_SKILLS.filter((skill) => skill.toolNames.some((name) => name in registry) || (skill.requiresTools !== true && skill.guideTopic !== undefined && skill.guideTopic in guides))
    const [firstSkill, ...otherSkills] = loadableSkills.map((skill) => skill.name)

    const loadSkillTool: ToolSet = firstSkill === undefined ? {} : {
        [LOAD_SKILL_NAME]: tool({
            description: 'Load skills before that kind of work (silent, internal). A loaded playbook stays in the conversation and is re-read on every later step, so load only the skills the work in front of you needs right now, together in one call, and load another when the work reaches it. Returns each playbook and attaches its tools to you, so you call them by their own name from the next step on.',
            inputSchema: z.object({
                skills: z.array(z.enum([firstSkill, ...otherSkills])).min(1).describe('The skills the work in front of you needs now, loaded together'),
            }),
            execute: async ({ skills: skillNames }) => {
                const playbooks = await Promise.all(withCompanionSkills({ skillNames, loadedSkills, guides }).map(async (skillName) => {
                    const skill = agentToolSkills.findSkill({ name: skillName })
                    if (skill === undefined) {
                        return `No skill named "${skillName}".`
                    }
                    if (loadedSkills.has(skill.name)) {
                        return `You already loaded "${skill.name}" earlier in this turn — re-read it from the conversation above instead of loading it again.`
                    }
                    loadedSkills.add(skill.name)
                    onSkillLoaded(skill)
                    return renderSkill({ skill, guide: skill.guideTopic === undefined ? undefined : guides[skill.guideTopic], registry, core, canAffordPaidTool })
                }))
                return playbooks.join('\n\n')
            },
        }),
    }

    return {
        ...loadSkillTool,
        [GET_TOOL_SCHEMA_NAME]: tool({
            description: 'Get one tool\'s description and input schema (silent, internal). Use it for a tool outside the skills you loaded.',
            inputSchema: z.object({
                tool: z.string().describe('The tool name, e.g. "ap_add_step"'),
            }),
            execute: async ({ tool: toolName }) => {
                const target = registry[toolName]
                if (target === undefined || agentToolSkills.isMetaTool(toolName)) {
                    return { error: `There is no tool named "${toolName}".` }
                }
                if (chatBilling.isPaidTool(toolName) && !canAffordPaidTool()) {
                    return { error: paidToolRefusal(toolName) }
                }
                return { tool: toolName, description: descriptionOf(target), inputSchema: await jsonSchemaOf(target) }
            },
        }),
        [LAZY_TOOL_NAME]: tool({
            description: 'Run any tool by name. `tool` is the tool name and `input` is that tool\'s arguments, shaped exactly by its input schema, both at the top level: {"tool": "ap_validate_flow", "input": {"flowId": "..."}}. Never wrap them in another object, and put every argument inside `input`, even one the tool itself calls input: {"tool": "ap_explore_data", "input": {"pieceName": "...", "actionName": "get_rows", "input": {...}}}. Numbers, booleans and lists keep their JSON types. Always set title, activeTitle and doneTitle next to `tool` and `input`, never inside `input`: they are the step label the user sees, so name their thing in plain words, never the tool.',
            inputSchema: lazyToolInputSchema({ registry, canAffordPaidTool, onLazyCallOutcome }),
            execute: async ({ tool: toolName, input }, options: ToolExecutionOptions<undefined>) => {
                const target = registry[toolName]
                if (target?.execute === undefined) {
                    return { error: `There is no tool named "${toolName}".` }
                }
                return target.execute(input, options)
            },
            toModelOutput: async ({ toolCallId, input, output }) => lazyToolModelOutput({
                output: await registry[input.tool]?.toModelOutput?.({ toolCallId, input: input.input, output }) ?? asModelOutput(output),
                reroutedTool: wasRerouted(toolCallId) ? input.tool : undefined,
            }),
        }),
    }
}

function withCompanionSkills({ skillNames, loadedSkills, guides }: {
    skillNames: string[]
    loadedSkills: Set<string>
    guides: Record<string, string>
}): string[] {
    const companions = skillNames.includes(FLOW_BUILDING_SKILL) && !loadedSkills.has(DISCOVERY_SKILL) && DISCOVERY_SKILL in guides
        ? [DISCOVERY_SKILL]
        : []
    return unique([...companions, ...skillNames])
}

function asModelOutput(output: JSONValue | undefined): ToolResultPart['output'] {
    return typeof output === 'string' ? { type: 'text', value: output } : { type: 'json', value: output ?? null }
}

function lazyToolModelOutput({ output, reroutedTool }: { output: ToolResultPart['output'], reroutedTool: string | undefined }): ToolResultPart['output'] {
    if (isNil(reroutedTool)) {
        return output
    }
    const note = `Note: "${reroutedTool}" is not attached to you, so calling it by its own name does not work. It ran this time; next time call ${LAZY_TOOL_NAME} with tool: "${reroutedTool}" and its arguments as input.`
    if (output.type === 'text') {
        return { type: 'text', value: `${output.value}\n\n${note}` }
    }
    if (output.type === 'json') {
        const value = output.value
        return { type: 'json', value: isObject(value) && !Array.isArray(value) ? { ...value, note } : { result: value, note } }
    }
    return output
}

function lazyToolInputSchema({ registry, canAffordPaidTool, onLazyCallOutcome }: {
    registry: ToolSet
    canAffordPaidTool: () => boolean
    onLazyCallOutcome: (outcome: LazyCallOutcome) => void
}): Schema<LazyToolInput> {
    const advertised = asSchema(LAZY_TOOL_ADVERTISED_SCHEMA)
    return jsonSchema<LazyToolInput>(async () => plainJsonSchema(stripSchemaNoise(plainJsonSchema<unknown>(await advertised.jsonSchema))), {
        validate: async (value) => {
            const strict = await checkLazyCall({ value, registry, canAffordPaidTool })
            if (strict.success) {
                return strict
            }
            const tool = lazyCallRepair.knownToolName({ toolName: agentToolSkills.lazyCall(value)?.tool, registry })
            const repaired = await lazyCallRepair.repair({ value, registry, check: async (candidate) => checkLazyCall({ value: candidate, registry, canAffordPaidTool }) })
            if (repaired.success) {
                onLazyCallOutcome({ tool, outcome: 'repaired', rules: repaired.rules, reason: strict.reason, fitCount: undefined })
                return { success: true, value: repaired.value }
            }
            const fits = strict.reason === 'no_tool' ? await fittingToolNames({ value, registry }) : undefined
            onLazyCallOutcome({ tool, outcome: 'rejected', rules: repaired.rules, reason: strict.reason, fitCount: fits?.length })
            const message = isNil(repaired.aliased)
                ? `${strict.error.message}${fitHint(fits)}`
                : `There is no tool named "${repaired.aliased.from}"; use "${repaired.aliased.to}". ${repaired.aliased.error.message}`
            return { success: false, error: new Error(message) }
        },
    })
}

async function checkLazyCall({ value, registry, canAffordPaidTool }: { value: unknown, registry: ToolSet, canAffordPaidTool: () => boolean }): Promise<LazyCallCheckResult> {
    const call = agentToolSkills.lazyCall(value)
    if (call === undefined) {
        return isObject(value) && Object.keys(value).length === 0
            ? rejection({ reason: 'empty_call', message: `${EMPTY_CALL_NOTE} ${LAZY_CALL_SHAPE}` })
            : rejection({ reason: 'no_tool', message: `${LAZY_CALL_SHAPE} This call named no \`tool\`.` })
    }
    const parsed = LAZY_TOOL_OUTER_SCHEMA.safeParse({ input: {}, ...call })
    if (!parsed.success) {
        return rejection({ reason: 'bad_shape', message: `${LAZY_CALL_SHAPE} ${parsed.error.message}` })
    }
    const { tool: toolName, input } = parsed.data
    if (agentToolSkills.isMetaTool(toolName)) {
        return rejection({ reason: 'meta_tool', message: `"${toolName}" is attached to you: call it by its own name, not through ${LAZY_TOOL_NAME}.` })
    }
    const target = registry[toolName]
    if (target?.execute === undefined) {
        const suggestion = lazyCallRepair.unknownToolHint({ toolName, registry })
        return rejection({
            reason: 'unknown_tool',
            message: isNil(suggestion)
                ? `There is no tool named "${toolName}". Use a name from a loaded skill or from your instructions.`
                : `There is no tool named "${toolName}". Did you mean "${suggestion}"?`,
        })
    }
    if (chatBilling.isPaidTool(toolName) && !canAffordPaidTool()) {
        return rejection({ reason: 'unaffordable', message: paidToolRefusal(toolName) })
    }
    const inner = await validateToolInput({ target, input: await withOuterLabels({ target, outer: parsed.data, input }) })
    if (!inner.success) {
        const undeclared = lazyCallRepair.undeclaredKeys({ schema: (await lazyCallRepair.inputSchemaOf(target)).schema, input })
        const undeclaredNote = undeclared.length === 0 ? '' : `\nKeys this tool does not take: ${undeclared.join(', ')}.`
        return rejection({ reason: 'invalid_input', message: `Invalid input for "${toolName}": ${inner.error.message}${undeclaredNote}\nInput schema: ${JSON.stringify(await jsonSchemaOf(target))}` })
    }
    if (lazyCallRepair.hasFlatArgs(call)) {
        return rejection({ reason: 'bad_shape', message: `${LAZY_CALL_SHAPE} Put tool arguments inside \`input\`, not at the top level.` })
    }
    return { success: true, value: { ...parsed.data, input: inner.value } }
}

function rejection({ reason, message }: { reason: LazyCallRejection, message: string }): LazyCallCheckResult {
    return { success: false, reason, error: new Error(message) }
}

async function fittingToolNames({ value, registry }: { value: unknown, registry: ToolSet }): Promise<string[]> {
    const wrapped = isObject(value) ? value['input'] : undefined
    if (!isObject(wrapped)) {
        return []
    }
    const args = Object.fromEntries(Object.entries(wrapped).filter(([key]) => !CARD_TITLE_KEYS.includes(key)))
    const fits = await Promise.all(Object.entries(registry).map(async ([name, target]) => {
        if (agentToolSkills.isMetaTool(name) || target.execute === undefined) {
            return false
        }
        const { schema, properties } = await lazyCallRepair.inputSchemaOf(target)
        const required = isObject(schema) && Array.isArray(schema['required']) ? schema['required'] : []
        if (required.length === 0 || !Object.keys(args).every((key) => key in properties)) {
            return false
        }
        return (await validateToolInput({ target, input: args })).success
    }))
    return Object.keys(registry).filter((_, index) => fits[index])
}

function fitHint(fits: string[] | undefined): string {
    if (isNil(fits) || fits.length === 0) {
        return ''
    }
    return ` Its arguments fit: ${fits.slice(0, MAX_FIT_NAMES).join(', ')}. Send it again with \`tool\` set.`
}

async function validateToolInput({ target, input }: { target: ToolSet[string], input: Record<string, unknown> }): Promise<ToolInputCheck> {
    const schema = asSchema(target.inputSchema)
    if (schema.validate !== undefined) {
        const result = await schema.validate(input)
        return result.success ? { success: true, value: isObject(result.value) ? result.value : input } : result
    }
    const jsonSchema = plainJsonSchema<z.core.JSONSchema.JSONSchema>(await schema.jsonSchema)
    const declaredInput = withoutUndeclaredKeys({ schema: jsonSchema, input })
    const { data: zodSchema } = await tryCatch(async () => z.fromJSONSchema(jsonSchema))
    if (isNil(zodSchema)) {
        return { success: true, value: declaredInput }
    }
    const result = zodSchema.safeParse(declaredInput)
    return result.success ? { success: true, value: declaredInput } : { success: false, error: new Error(result.error.message) }
}

function withoutUndeclaredKeys({ schema, input }: { schema: unknown, input: Record<string, unknown> }): Record<string, unknown> {
    const declared = lazyCallRepair.strictProperties(schema)
    if (declared === undefined) {
        return input
    }
    return Object.fromEntries(Object.entries(input).filter(([key]) => key in declared))
}

async function withOuterLabels({ target, outer, input }: { target: ToolSet[string], outer: Record<string, unknown>, input: Record<string, unknown> }): Promise<Record<string, unknown>> {
    const labelKeys = await workerLabelKeys(plainJsonSchema(await asSchema(target.inputSchema).jsonSchema))
    const labels = Object.fromEntries([...labelKeys]
        .filter((key) => input[key] === undefined && typeof outer[key] === 'string')
        .map((key) => [key, outer[key]]))
    return { ...input, ...labels }
}

async function renderSkill({ skill, guide, registry, core, canAffordPaidTool }: {
    skill: AgentSkill
    guide: string | undefined
    registry: ToolSet
    core: Set<string>
    canAffordPaidTool: () => boolean
}): Promise<string> {
    const attached = attachableToolNames({ skill, registry }).filter((name) => !core.has(name))
    const available = skill.toolNames.filter((name) => name in registry && !core.has(name) && chatBilling.isPaidTool(name))
    const unaffordable = canAffordPaidTool() ? [] : available.filter((name) => chatBilling.isPaidTool(name))
    const toolNames = available.filter((name) => !unaffordable.includes(name))
    const sections = await Promise.all(toolNames.map(async (name) => {
        const target = registry[name]
        return `### ${name}\n${descriptionOf(target)}\nCall: ${LAZY_TOOL_NAME} with tool: "${name}" and input matching this schema: ${JSON.stringify(target === undefined ? {} : await jsonSchemaOf(target))}`
    }))
    return [
        `# Skill: ${skill.name}`,
        ...(guide === undefined ? [] : [guide]),
        ...(attached.length === 0 ? [] : [`## Tools now attached to you: call them by their own name, not through ${LAZY_TOOL_NAME}\n${attached.join(', ')}`]),
        ...(sections.length === 0 ? [] : [`## Tools: call each one through ${LAZY_TOOL_NAME}, never by its own name`, ...sections]),
        ...(unaffordable.length === 0 ? [] : [`Not available, the balance cannot cover these paid tools: ${unaffordable.join(', ')}. Tell the user if the task needs them.`]),
    ].join('\n\n')
}

function attachableToolNames({ skill, registry }: { skill: AgentSkill | undefined, registry: ToolSet }): string[] {
    return (skill?.toolNames ?? []).filter((name) => name in registry && !chatBilling.isPaidTool(name))
}

function descriptionOf(target: ToolSet[string] | undefined): string {
    return typeof target?.description === 'string' ? target.description : ''
}

async function jsonSchemaOf(target: ToolSet[string]): Promise<unknown> {
    return withoutNoise(plainJsonSchema(await asSchema(target.inputSchema).jsonSchema))
}

async function withoutNoise(schema: unknown): Promise<unknown> {
    if (!isObject(schema)) {
        return schema
    }
    const labelKeys = await workerLabelKeys(schema)
    const properties = isObject(schema['properties'])
        ? Object.fromEntries(Object.entries(schema['properties']).filter(([key]) => !labelKeys.has(key)))
        : undefined
    return stripSchemaNoise({ ...schema, properties })
}

function stripSchemaNoise(schema: unknown): unknown {
    if (!isObject(schema)) {
        return schema
    }
    return Object.fromEntries(Object.entries(schema)
        .filter(([key, value]) => value !== undefined && !SCHEMA_NOISE_KEYS.has(key) && !(key === 'additionalProperties' && isEmptySubschema(value)))
        .map(([key, value]) => [key, stripSubschemas({ key, value })]))
}

function stripSubschemas({ key, value }: { key: string, value: unknown }): unknown {
    if (SUBSCHEMA_MAP_KEYS.has(key) && isObject(value)) {
        return Object.fromEntries(Object.entries(value).map(([name, subschema]) => [name, stripSchemaNoise(subschema)]))
    }
    if (SUBSCHEMA_LIST_KEYS.has(key) && Array.isArray(value)) {
        return value.map(stripSchemaNoise)
    }
    if (SUBSCHEMA_KEYS.has(key)) {
        return Array.isArray(value) ? value.map(stripSchemaNoise) : stripSchemaNoise(value)
    }
    return value
}

function isEmptySubschema(value: unknown): boolean {
    return typeof value === 'boolean' || (isObject(value) && Object.keys(value).length === 0)
}

function decodedArg({ value, propertySchema }: { value: unknown, propertySchema: unknown }): unknown {
    if (typeof value !== 'string') {
        return value
    }
    const types = declaredTypes(propertySchema)
    if (types.length === 0 || types.includes('string')) {
        return value
    }
    const { data, error } = tryCatchSync((): unknown => JSON.parse(value))
    if (error !== null) {
        return value
    }
    return jsonTypesOf(data).some((type) => types.includes(type)) ? data : value
}

function declaredTypes(schema: unknown): string[] {
    if (!isObject(schema)) {
        return []
    }
    const own = typeof schema['type'] === 'string' ? [schema['type']] : Array.isArray(schema['type']) ? schema['type'].filter((type): type is string => typeof type === 'string') : []
    const members = [schema['anyOf'], schema['oneOf']].flatMap((list) => Array.isArray(list) ? list.flatMap(declaredTypes) : [])
    return unique([...own, ...members])
}

function jsonTypesOf(value: unknown): string[] {
    if (value === null) {
        return ['null']
    }
    if (Array.isArray(value)) {
        return ['array']
    }
    if (typeof value === 'number') {
        return Number.isInteger(value) ? ['integer', 'number'] : ['number']
    }
    return [typeof value]
}

async function workerLabelKeys(schema: unknown): Promise<Set<string>> {
    if (!isObject(schema) || !isObject(schema['properties'])) {
        return new Set()
    }
    const properties = schema['properties']
    const required = Array.isArray(schema['required']) ? schema['required'] : []
    const labelSchema = plainJsonSchema(await LABEL_SCHEMA.jsonSchema)
    const labelProperties = isObject(labelSchema.properties) ? labelSchema.properties : {}
    return new Set([...LABEL_FIELDS].filter((key) => key in properties
        && !required.includes(key)
        && stableStringify(properties[key]) === stableStringify(labelProperties[key])))
}

function paidToolRefusal(toolName: string): string {
    return `"${toolName}" needs credits and the balance cannot cover it. Tell the user instead of retrying.`
}

const OTHER_TOOLS_HEADING = '## Other tools you have'

const LAZY_CALL_SHAPE = 'Pass the tool name as `tool` and its arguments as an `input` object, both at the top level: {"tool": "ap_validate_flow", "input": {"flowId": "..."}}.'

const EMPTY_CALL_NOTE = 'This call arrived with no arguments, so they were probably cut off. Send it again with `tool` and the full `input`.'

const MAX_FIT_NAMES = 3

const FLOW_BUILDING_SKILL = 'flow_building'

const DISCOVERY_SKILL = 'discovery'

const LAZY_TOOL_OUTER_SCHEMA = z.object({
    tool: z.string().describe('The tool name, e.g. "ap_add_step"'),
    input: z.record(z.string(), z.unknown()).describe('The tool\'s arguments, matching its input schema'),
    ...cardTitleFields,
})

const LAZY_TOOL_ADVERTISED_SCHEMA = LAZY_TOOL_OUTER_SCHEMA.extend({
    title: z.string().min(1).describe('The 2-4 word label the user sees for this step, about their thing, e.g. "Your Gmail inbox".'),
    activeTitle: z.string().min(1).describe('The label while it runs, -ing form, e.g. "Reading your Gmail inbox".'),
    doneTitle: z.string().min(1).describe('The same label in past tense, e.g. "Read your Gmail inbox".'),
})

const LABEL_FIELDS = new Set(Object.keys(cardTitleFields))
const LABEL_SCHEMA = asSchema(z.object(cardTitleFields))
const SCHEMA_NOISE_KEYS = new Set(['$schema', 'propertyNames'])
const SUBSCHEMA_MAP_KEYS = new Set(['properties', 'patternProperties', '$defs', 'definitions'])
const SUBSCHEMA_LIST_KEYS = new Set(['anyOf', 'oneOf', 'allOf', 'prefixItems'])
const SUBSCHEMA_KEYS = new Set(['items', 'additionalProperties', 'not'])

export type LazyToolChunkResult = {
    emit: unknown[]
    hold?: { callId: string, chunk: Record<string, unknown> }
    release?: string
}

type ToolInputCheck = { success: true, value: Record<string, unknown> } | { success: false, error: Error }

type LazyToolInput = z.infer<typeof LAZY_TOOL_OUTER_SCHEMA>

type LazyCallCheckResult = { success: true, value: LazyToolInput } | { success: false, reason: LazyCallRejection, error: Error }

export type LazyCallRejection = 'empty_call' | 'no_tool' | 'bad_shape' | 'meta_tool' | 'unknown_tool' | 'unaffordable' | 'invalid_input'

export type LazyCallOutcome = {
    tool: string | undefined
    outcome: 'repaired' | 'rejected'
    rules: LazyCallRule[]
    reason: LazyCallRejection
    fitCount: number | undefined
}

export type SkillSurfaceResult = {
    tools: ToolSet
    coreToolNames: string[]
    attachedToolNames: () => string[]
    catalogNote: string
}
