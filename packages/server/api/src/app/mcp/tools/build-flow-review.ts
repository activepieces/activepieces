import { formulaEvaluator } from '@activepieces/core-formula'
import { isNil, isObject, spreadIfDefined, tryCatch, tryCatchSync } from '@activepieces/core-utils'
import { PiecePropertyMap, PropertyType } from '@activepieces/pieces-framework'
import { agentReceiptTitle, FlowActionType, flowStructureUtil, FlowTrigger, FlowTriggerType, PopulatedFlow, PropertyExecutionType, PropertySettings, RouterActionSettingsWithValidation, Step } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { pieceMetadataService } from '../../pieces/metadata/piece-metadata-service'
import { flowValidation } from './flow-validation'
import { mcpUtils } from './mcp-utils'
import { propertyOptionMatch } from './property-chain-resolver'

async function resolveDropdownLabels({ pieceName, pieceVersion, componentName, componentType, stepName, input, fields, projectId, platformId, log }: {
    pieceName: string
    pieceVersion: string
    componentName: string
    componentType: 'action' | 'trigger'
    stepName: string
    input: Record<string, unknown>
    fields?: string[]
    projectId: string
    platformId: string
    log: FastifyBaseLogger
}): Promise<LabelResolution> {
    const component = await findComponent({ pieceName, pieceVersion, componentName, componentType, platformId, log })
    if (isNil(component)) {
        return { input, resolved: [], problems: [], propertySettings: {} }
    }
    let currentInput = input
    let propertySettings: Record<string, PropertySettings> = {}
    const resolved: string[] = []
    const problems: FlowProblem[] = []
    for (const [field, prop] of Object.entries(component.props)) {
        if (!isNil(fields) && !fields.includes(field)) {
            continue
        }
        const value = currentInput[field]
        if (prop.type === PropertyType.DYNAMIC && isObject(value) && !Array.isArray(value)) {
            const schema = await dynamicSchemaFor({ field, pieceName, pieceVersion, componentName, input: currentInput, projectId, platformId, log })
            if (isNil(schema)) {
                continue
            }
            const remap = remapDynamicKeys({ stepName, field, value, schema })
            resolved.push(...remap.resolved)
            problems.push(...remap.problems)
            currentInput = { ...currentInput, [field]: remap.input }
            propertySettings = { ...propertySettings, [field]: { type: PropertyExecutionType.MANUAL, schema } }
            continue
        }
        const labels = labelsToResolve(value)
        if (!DROPDOWN_TYPES.has(prop.type) || labels.length === 0) {
            continue
        }
        const options = await optionsFor({ prop, field, pieceName, pieceVersion, componentName, input: currentInput, projectId, platformId, log })
        if (isNil(options)) {
            continue
        }
        const outcomes = labels.map((label) => ({ label, ...pickOption({ options, label }) }))
        const picked = outcomes.filter((outcome) => outcome.changed)
        const unresolved = outcomes.filter((outcome) => !isNil(outcome.problem))
        resolved.push(...picked.map((outcome) => `${stepName}.${field}: "${outcome.label}" → ${JSON.stringify(outcome.value)}`))
        problems.push(...unresolved.map((outcome) => ({ step: stepName, field, message: outcome.problem ?? '' })))
        if (picked.length > 0) {
            const values = outcomes.map((outcome) => outcome.value)
            currentInput = { ...currentInput, [field]: Array.isArray(currentInput[field]) ? values : values[0] }
        }
    }
    return { input: currentInput, resolved, problems, propertySettings }
}

async function findProblems({ trigger, invalidReasons, labelProblems, platformId, log }: {
    trigger: FlowTrigger
    invalidReasons: Map<string, string[]>
    labelProblems: FlowProblem[]
    platformId: string
    log: FastifyBaseLogger
}): Promise<FlowProblem[]> {
    const steps = flowStructureUtil.getAllSteps(trigger)
    const stepProblems = await Promise.all(steps.map((step) => problemsOfStep({ step, invalidReasons: invalidReasons.get(step.name) ?? [], platformId, log })))
    const flowIssues = flowValidation.validateFlow({ trigger }).issues
        .filter((issue) => issue.severity !== 'info' && issue.category !== 'step_validity')
        .map((issue) => ({ step: issue.stepName, message: issue.message }))
    const all: FlowProblem[] = [...labelProblems, ...stepProblems.flat(), ...flowIssues]
    const keys = all.map((problem) => isNil(problem.field) ? `${problem.step}:${problem.message}` : `${problem.step}.${problem.field}`)
    return all.filter((_, index) => keys.indexOf(keys[index]) === index)
}

async function stepSetupTexts({ trigger, problems, platformId, log }: {
    trigger: FlowTrigger
    problems: FlowProblem[]
    platformId: string
    log: FastifyBaseLogger
}): Promise<Map<string, string>> {
    const texts = await Promise.all(flowStructureUtil.getAllSteps(trigger).map(async (step): Promise<[string, string] | undefined> => {
        const problem = problems.find((candidate) => candidate.step === step.name && !isNil(candidate.kind))
        if (isNil(problem) || (step.type !== FlowActionType.PIECE && step.type !== FlowTriggerType.PIECE)) {
            return undefined
        }
        const piece = await findPiece({ pieceName: step.settings.pieceName, pieceVersion: step.settings.pieceVersion, platformId, log })
        const componentName = step.type === FlowActionType.PIECE ? step.settings.actionName : step.settings.triggerName
        const component = isNil(piece) || isNil(componentName) ? undefined : componentOf({ piece, componentName, componentType: step.type === FlowActionType.PIECE ? 'action' : 'trigger' })
        const text = setupTextOf({ problem, pieceDisplayName: piece?.displayName, props: component?.props })
        return isNil(text) ? undefined : [step.name, text]
    }))
    return new Map(texts.filter((entry): entry is [string, string] => !isNil(entry)))
}

function setupTextOf({ problem, pieceDisplayName, props }: { problem: FlowProblem, pieceDisplayName: string | undefined, props: PiecePropertyMap | undefined }): string | undefined {
    if (problem.kind === 'missing_connection') {
        return isNil(pieceDisplayName) || pieceDisplayName.trim().length === 0 ? undefined : agentReceiptTitle.of(`Choose a ${pieceDisplayName.trim()} connection for this step`)
    }
    const fieldName = problem.kind === 'missing_field' && !isNil(problem.field) ? props?.[problem.field]?.displayName?.trim() : undefined
    return isNil(fieldName) || fieldName.length === 0 ? undefined : agentReceiptTitle.of(`Fill in ${fieldName}`)
}

function flowStepStates({ trigger, problems, setupTexts = new Map(), skippedDisplayNames = [] }: {
    trigger: FlowTrigger
    problems: FlowProblem[]
    setupTexts?: Map<string, string>
    skippedDisplayNames?: string[]
}): FlowStepState[] {
    const problemStepNames = new Set(problems.map((problem) => problem.step))
    return [
        ...flowStructureUtil.getAllSteps(trigger).map((step): FlowStepState => {
            if (!problemStepNames.has(step.name)) {
                return { name: step.name, displayName: step.displayName, state: 'ok' }
            }
            return { name: step.name, displayName: step.displayName, state: 'problem', ...spreadIfDefined('problem', setupTexts.get(step.name)) }
        }),
        ...skippedDisplayNames.map((displayName) => ({ displayName, state: 'skipped' as const })),
    ]
}

function flowState(flow: PopulatedFlow): { flowId: string, flowName: string, flowSteps: FlowStepState[] } {
    const { trigger } = flow.version
    const invalidProblems = flowStructureUtil.getAllSteps(trigger).filter((step) => !step.valid).map((step) => ({ step: step.name, message: 'invalid configuration' }))
    const issueProblems = flowValidation.validateFlow({ trigger }).issues.filter((issue) => issue.severity !== 'info').map((issue) => ({ step: issue.stepName, message: issue.message }))
    return { flowId: flow.id, flowName: flow.version.displayName, flowSteps: flowStepStates({ trigger, problems: [...invalidProblems, ...issueProblems] }) }
}

function labelNote(resolution: LabelResolution): string {
    const notes = [...resolution.resolved.map((line) => `Replaced ${line}`), ...resolution.problems.map(formatProblem)]
    return notes.length > 0 ? `\n${notes.join('\n')}` : ''
}

function formatProblem(problem: FlowProblem): string {
    return isNil(problem.field) ? `${problem.step}: ${problem.message}` : `${problem.step}.${problem.field}: ${problem.message}`
}

function summarizeStep({ name, step, placement }: { name: string, step: Step, placement: string }): string {
    return `${name} "${step.displayName}": ${stepKind(step)}${placement.length > 0 ? `, ${placement}` : ''}`
}

async function problemsOfStep({ step, invalidReasons, platformId, log }: {
    step: Step
    invalidReasons: string[]
    platformId: string
    log: FastifyBaseLogger
}): Promise<FlowProblem[]> {
    if (step.type === FlowActionType.PIECE || step.type === FlowTriggerType.PIECE) {
        const componentName = step.type === FlowActionType.PIECE ? step.settings.actionName : step.settings.triggerName
        const componentType = step.type === FlowActionType.PIECE ? 'action' : 'trigger'
        const piece = isNil(componentName) ? undefined : await findPiece({ pieceName: step.settings.pieceName, pieceVersion: step.settings.pieceVersion, platformId, log })
        const component = isNil(piece) || isNil(componentName) ? undefined : componentOf({ piece, componentName, componentType })
        const fieldProblems = isNil(component) ? [] : pieceFieldProblems({ stepName: step.name, props: component.props, input: step.settings.input ?? {} })
        const problems = [...fieldProblems, ...invalidReasons.map((reason) => reasonToProblem({ stepName: step.name, reason }))]
        if (step.valid || problems.length > 0) {
            return problems
        }
        return [{ step: step.name, message: invalidPieceStepMessage({ componentName, componentType, pieceFound: !isNil(piece), componentFound: !isNil(component) }) }]
    }
    if (step.valid) {
        return []
    }
    if (step.type === FlowActionType.LOOP_ON_ITEMS && step.settings.items.trim().length === 0) {
        return [{ step: step.name, field: 'loopItems', message: 'required' }]
    }
    if (step.type === FlowActionType.ROUTER) {
        const parsed = RouterActionSettingsWithValidation.safeParse(step.settings)
        if (!parsed.success) {
            return parsed.error.issues.map((issue) => ({ step: step.name, field: issue.path.join('.'), message: issue.message }))
        }
    }
    return [{ step: step.name, message: 'invalid configuration' }]
}

function pieceFieldProblems({ stepName, props, input }: { stepName: string, props: PiecePropertyMap, input: Record<string, unknown> }): FlowProblem[] {
    return Object.entries(props).flatMap(([field, prop]) => {
        const value = input[field]
        const provided = !isNil(value) && value !== ''
        const options = staticOptionsOf(prop)
        if (prop.required && !provided && DROPDOWN_TYPES.has(prop.type)) {
            const hint = isNil(options) ? 'pass the option label or value' : `one of ${formatOptions(options)}`
            return [{ step: stepName, field, kind: 'missing_field', message: `required (dropdown: ${hint})` }]
        }
        if (!provided || isNil(options)) {
            return []
        }
        const bad = (Array.isArray(value) ? value : [value]).filter((item) => !isReference(item) && !options.some((option) => option.value === item))
        return bad.length === 0 ? [] : [{ step: stepName, field, message: `${bad.map((item) => JSON.stringify(item)).join(', ')} is not an option; use one of ${formatOptions(options)}` }]
    })
}

function reasonToProblem({ stepName, reason }: { stepName: string, reason: string }): FlowProblem {
    const match = REASON_PATTERN.exec(reason)
    if (isNil(match)) {
        return { step: stepName, message: reason }
    }
    const field = match[1] === 'connection' ? 'auth' : match[1]
    if (match[2] !== 'is missing') {
        return { step: stepName, field, message: 'invalid value' }
    }
    return field === 'auth'
        ? { step: stepName, field, kind: 'missing_connection', message: 'connection required' }
        : { step: stepName, field, kind: 'missing_field', message: 'required' }
}

async function findComponent({ pieceName, pieceVersion, componentName, componentType, platformId, log }: {
    pieceName: string
    pieceVersion: string
    componentName: string
    componentType: 'action' | 'trigger'
    platformId: string
    log: FastifyBaseLogger
}): Promise<{ props: PiecePropertyMap } | undefined> {
    const piece = await findPiece({ pieceName, pieceVersion, platformId, log })
    if (isNil(piece)) {
        return undefined
    }
    return componentOf({ piece, componentName, componentType })
}

async function findPiece({ pieceName, pieceVersion, platformId, log }: {
    pieceName: string
    pieceVersion: string
    platformId: string
    log: FastifyBaseLogger
}): Promise<PieceComponents | undefined> {
    const { data: piece } = await tryCatch(() => pieceMetadataService(log).getOrThrow({ platformId, name: pieceName, version: pieceVersion }))
    return piece ?? undefined
}

function componentOf({ piece, componentName, componentType }: {
    piece: PieceComponents
    componentName: string
    componentType: 'action' | 'trigger'
}): { props: PiecePropertyMap } | undefined {
    return componentType === 'action' ? piece.actions[componentName] : piece.triggers[componentName]
}

function invalidPieceStepMessage({ componentName, componentType, pieceFound, componentFound }: {
    componentName: string | undefined
    componentType: 'action' | 'trigger'
    pieceFound: boolean
    componentFound: boolean
}): string {
    if (isNil(componentName)) {
        return `invalid configuration: no ${componentType} selected`
    }
    if (pieceFound && !componentFound) {
        return `invalid configuration: ${componentType} not found on this piece`
    }
    return 'invalid configuration'
}

async function optionsFor({ prop, field, pieceName, pieceVersion, componentName, input, projectId, platformId, log }: {
    prop: PieceProperty
    field: string
    pieceName: string
    pieceVersion: string
    componentName: string
    input: Record<string, unknown>
    projectId: string
    platformId: string
    log: FastifyBaseLogger
}): Promise<DropdownOption[] | undefined> {
    const staticOptions = staticOptionsOf(prop)
    if (!isNil(staticOptions)) {
        return staticOptions
    }
    const { data: result } = await tryCatch(() => mcpUtils.executePropertyResolution({ pieceName, pieceVersion, actionOrTriggerName: componentName, propertyName: field, input, projectId, platformId, log }))
    return result?.status === 'options' && result.options.length > 0 ? result.options : undefined
}

async function dynamicSchemaFor({ field, pieceName, pieceVersion, componentName, input, projectId, platformId, log }: {
    field: string
    pieceName: string
    pieceVersion: string
    componentName: string
    input: Record<string, unknown>
    projectId: string
    platformId: string
    log: FastifyBaseLogger
}): Promise<PiecePropertyMap | undefined> {
    const { data: result } = await tryCatch(() => mcpUtils.executePropertyResolution({ pieceName, pieceVersion, actionOrTriggerName: componentName, propertyName: field, input, projectId, platformId, log }))
    return result?.status === 'dynamic' && Object.keys(result.props).length > 0 ? result.props : undefined
}

function remapDynamicKeys({ stepName, field, value, schema }: {
    stepName: string
    field: string
    value: Record<string, unknown>
    schema: PiecePropertyMap
}): Omit<LabelResolution, 'propertySettings'> {
    const entries = Object.entries(value).map(([key, item]) => ({ key, item, target: dynamicKeyFor({ key, schema }) }))
    const renamed = entries.filter((entry) => !isNil(entry.target) && entry.target !== entry.key)
    const unknownKeys = entries.filter((entry) => isNil(entry.target)).map((entry) => JSON.stringify(entry.key))
    const unknownProblems = unknownKeys.length === 0 ? [] : [{ step: stepName, field, message: `unknown key ${unknownKeys.join(', ')}, valid keys: ${formatDynamicKeys(schema)}` }]
    const duplicateTargets = [...new Set(entries.filter((entry) => !isNil(entry.target) && entries.some((other) => other !== entry && other.target === entry.target)).map((entry) => JSON.stringify(entry.target)))]
    const duplicateProblems = duplicateTargets.map((target) => ({ step: stepName, field, message: `several keys map to the same field ${target}; pick one value` }))
    const problems = [...unknownProblems, ...duplicateProblems]
    return {
        input: Object.fromEntries(entries.map((entry) => [entry.target ?? entry.key, entry.item])),
        resolved: renamed.map((entry) => `${stepName}.${field}: key "${entry.key}" → ${JSON.stringify(entry.target)}`),
        problems,
    }
}

function dynamicKeyFor({ key, schema }: { key: string, schema: PiecePropertyMap }): string | undefined {
    if (Object.hasOwn(schema, key)) {
        return key
    }
    const wanted = key.trim().toLowerCase()
    const matches = Object.entries(schema).filter(([, prop]) => prop.displayName.trim().toLowerCase() === wanted)
    return matches.length === 1 ? matches[0][0] : undefined
}

function formatDynamicKeys(schema: PiecePropertyMap): string {
    const keys = Object.entries(schema).map(([key, prop]) => prop.displayName === key ? key : `${key} (${prop.displayName})`)
    const shown = keys.slice(0, MAX_SHOWN_OPTIONS).join(', ')
    return keys.length > MAX_SHOWN_OPTIONS ? `${shown}, … (${keys.length - MAX_SHOWN_OPTIONS} more)` : shown
}

function pickOption({ options, label }: { options: DropdownOption[], label: string }): { value: unknown, changed: boolean, problem?: string } {
    if (options.some((option) => option.value === label)) {
        return { value: label, changed: false }
    }
    const scalar = options.find((option) => (typeof option.value === 'number' || typeof option.value === 'boolean') && String(option.value) === label.trim())
    if (!isNil(scalar)) {
        return { value: scalar.value, changed: true }
    }
    const byKey = optionByObjectKey({ options, label })
    if (!isNil(byKey)) {
        return { value: byKey.value, changed: true }
    }
    const choice = propertyOptionMatch.bestMatch({ options, match: label })
    if (!isNil(choice.picked)) {
        return { value: choice.picked.value, changed: true }
    }
    const isAmbiguous = choice.candidates.length > 1
    const shown = isAmbiguous ? choice.candidates : options
    const problem = isAmbiguous
        ? `"${label}" matches several options; pick one value: ${formatOptions(shown)}`
        : `"${label}" matches no option; options: ${formatOptions(shown)}`
    return { value: label, changed: false, problem }
}

function optionByObjectKey({ options, label }: { options: DropdownOption[], label: string }): DropdownOption | undefined {
    const objectOptions = options.filter((option) => isObject(option.value))
    if (objectOptions.length === 0) {
        return undefined
    }
    const { data: parsed } = tryCatchSync((): unknown => JSON.parse(label))
    const wanted = isObject(parsed) ? [parsed['id'], parsed['key'], parsed['value'], parsed['name']] : [label]
    const keys = wanted.filter((key): key is string | number => typeof key === 'string' || typeof key === 'number').map(String)
    const matches = objectOptions.filter((option) => isObject(option.value) && OBJECT_KEY_FIELDS.some((field) => {
        const candidate = isObject(option.value) ? option.value[field] : undefined
        return (typeof candidate === 'string' || typeof candidate === 'number') && keys.includes(String(candidate))
    }))
    return matches.length === 1 ? matches[0] : undefined
}

function labelsToResolve(value: unknown): string[] {
    const items = Array.isArray(value) ? value : [value]
    const labels = items.filter((item): item is string => typeof item === 'string' && item.trim().length > 0 && !isReference(item))
    return labels.length === items.length ? labels : []
}

function isReference(value: unknown): boolean {
    return typeof value === 'string' && (value.includes('{{') || formulaEvaluator.containsWrapper(value))
}

function staticOptionsOf(prop: PieceProperty): DropdownOption[] | undefined {
    if (prop.type === PropertyType.STATIC_DROPDOWN || prop.type === PropertyType.STATIC_MULTI_SELECT_DROPDOWN) {
        return prop.options.options.map((option) => ({ label: String(option.label), value: option.value }))
    }
    return undefined
}

function formatOptions(options: DropdownOption[]): string {
    const shown = options.slice(0, MAX_SHOWN_OPTIONS).map((option) => `"${option.label}"=${JSON.stringify(shortValue(option.value))}`).join(', ')
    return options.length > MAX_SHOWN_OPTIONS ? `${shown}, … (${options.length - MAX_SHOWN_OPTIONS} more)` : shown
}

function shortValue(value: unknown): unknown {
    if (!isObject(value)) {
        return value
    }
    const key = OBJECT_KEY_FIELDS.map((field) => value[field]).find((candidate) => typeof candidate === 'string' || typeof candidate === 'number')
    return isNil(key) ? value : { id: key }
}

function stepKind(step: Step): string {
    switch (step.type) {
        case FlowActionType.PIECE:
            return `${shortPieceName(step.settings.pieceName)}/${step.settings.actionName ?? ''}`
        case FlowTriggerType.PIECE:
            return `${shortPieceName(step.settings.pieceName)}/${step.settings.triggerName ?? ''}`
        case FlowActionType.ROUTER:
            return `router [${step.settings.branches.map((branch) => branch.branchName).join(' | ')}]`
        case FlowActionType.LOOP_ON_ITEMS:
            return 'loop'
        case FlowActionType.CODE:
            return 'code'
        default:
            return step.type
    }
}

function shortPieceName(pieceName: string): string {
    return pieceName.replace(/^@activepieces\/piece-/, '')
}

export const buildFlowReview = {
    resolveDropdownLabels,
    flowStepStates,
    stepSetupTexts,
    reasonToProblem,
    flowState,
    labelNote,
    findProblems,
    formatProblem,
    summarizeStep,
}

const DROPDOWN_TYPES = new Set<PropertyType>([
    PropertyType.DROPDOWN,
    PropertyType.MULTI_SELECT_DROPDOWN,
    PropertyType.STATIC_DROPDOWN,
    PropertyType.STATIC_MULTI_SELECT_DROPDOWN,
])
const MAX_SHOWN_OPTIONS = 15
const OBJECT_KEY_FIELDS = ['id', 'key', 'value']
const REASON_PATTERN = /^(\S+) (is missing|has an invalid value)$/

type PieceProperty = PiecePropertyMap[string]

type DropdownOption = { label: string, value: unknown }

type PieceComponents = {
    displayName: string
    actions: Record<string, { props: PiecePropertyMap }>
    triggers: Record<string, { props: PiecePropertyMap }>
}

type LabelResolution = {
    input: Record<string, unknown>
    resolved: string[]
    problems: FlowProblem[]
    propertySettings: Record<string, PropertySettings>
}

export type FlowStepState = {
    name?: string
    displayName: string
    state: 'ok' | 'problem' | 'skipped'
    problem?: string
}

export type FlowProblem = {
    step: string
    field?: string
    kind?: 'missing_connection' | 'missing_field'
    message: string
}
