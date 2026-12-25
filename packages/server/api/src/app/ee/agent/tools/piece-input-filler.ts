import { PredefinedInputsStructure } from '@activepieces/core-piece-types'
import { applyFunctionToValuesSync, isNil, isObject, omit, spreadIfDefined } from '@activepieces/core-utils'
import { PieceProperty, PiecePropertyMap, PropertyType } from '@activepieces/pieces-framework'
import { generateText, JSONParseError, jsonSchema, LanguageModel, NoObjectGeneratedError, Output, tool, zodSchema } from 'ai'
import { z } from 'zod'
import { PropertyResolutionResult } from '../../../mcp/tools/mcp-utils'
import { DropdownChoices, DynamicSchemaResolver, pieceInputPlan } from './piece-input-plan'

const MAX_DYNAMIC_DEPTH = 3

const FILL_INPUTS_TOOL = 'fill_inputs'

const CHOOSABLE_TYPES = [
    PropertyType.DROPDOWN,
    PropertyType.STATIC_DROPDOWN,
    PropertyType.MULTI_SELECT_DROPDOWN,
    PropertyType.STATIC_MULTI_SELECT_DROPDOWN,
]

async function fillInput({ action, instruction, predefinedInput, ports }: FillInputParams): Promise<Record<string, unknown>> {
    const { pinned, waves } = pieceInputPlan.plan({ properties: action.properties, predefinedInput })
    const resolveDynamic = dynamicResolverAtDepth({ action, ports, depth: 1 })

    let resolvedInput: Record<string, unknown> = { ...pinned }
    let shownInput: Record<string, unknown> = { ...pinned }
    for (const propertyNames of waves) {
        const choices = await choicesFor({ action, propertyNames, resolvedInput, ports })
        const schema = await pieceInputPlan.schemaForWave({ properties: action.properties, propertyNames, resolvedInput, resolveDynamic, choices })
        const filled = await ports.completeObject({
            schema,
            prompt: extractionPrompt({ instruction, propertyNames, decided: shownInput, choices }),
        })
        const answers = omit(withoutNulls(withoutTemplates(filled)), ['auth'])
        const values = withoutTemplates(pieceInputPlan.chosenValues({ filled: answers, choices }))
        resolvedInput = { ...resolvedInput, ...values, ...pinned }
        shownInput = { ...shownInput, ...answers, ...pinned }
    }
    return resolvedInput
}

function dynamicResolverAtDepth({ action, ports, depth }: { action: PieceActionInputs, ports: FillInputPorts, depth: number }): DynamicSchemaResolver {
    return async ({ propertyName, resolvedInput }) => {
        if (depth > MAX_DYNAMIC_DEPTH) {
            throw pieceInputPlan.unresolvable(`"${propertyName}" nests dynamic fields more than ${MAX_DYNAMIC_DEPTH} levels deep`)
        }
        const result = await resolveFor({ action, ports, propertyName, resolvedInput })
        if (result.status !== 'dynamic') {
            throw pieceInputPlan.unresolvable(`Could not resolve the sub-fields of "${propertyName}": ${result.status === 'failed' ? result.message : 'the piece returned options rather than fields'}`)
        }
        return pieceInputPlan.schemaForProperties({
            properties: result.props,
            resolvedInput,
            resolveDynamic: dynamicResolverAtDepth({ action, ports, depth: depth + 1 }),
        })
    }
}

async function choicesFor({ action, propertyNames, resolvedInput, ports }: {
    action: PieceActionInputs
    propertyNames: string[]
    resolvedInput: Record<string, unknown>
    ports: FillInputPorts
}): Promise<Record<string, DropdownChoices>> {
    const choosable = propertyNames.filter((name) => CHOOSABLE_TYPES.includes(action.properties[name].type))
    const resolved = await Promise.all(choosable.map(async (propertyName) => {
        const options = await optionsFor({ action, ports, propertyName, resolvedInput })
        if (isNil(options) || options.length === 0) {
            return null
        }
        const choices: DropdownChoices = { options: pieceInputPlan.labelChoices({ options }), open: mayListOnlySomeOptions(action.properties[propertyName]) }
        return [propertyName, choices] as const
    }))
    return Object.fromEntries(resolved.filter((entry) => !isNil(entry)))
}

async function optionsFor({ action, ports, propertyName, resolvedInput }: {
    action: PieceActionInputs
    ports: FillInputPorts
    propertyName: string
    resolvedInput: Record<string, unknown>
}): Promise<Array<{ label: string, value: unknown }> | null> {
    const property = action.properties[propertyName]
    if (property.type === PropertyType.STATIC_DROPDOWN || property.type === PropertyType.STATIC_MULTI_SELECT_DROPDOWN) {
        return property.options?.options ?? null
    }
    const result = await resolveFor({ action, ports, propertyName, resolvedInput }).catch(() => null)
    return result?.status === 'options' ? result.options : null
}

function mayListOnlySomeOptions(property: PieceProperty): boolean {
    return 'refreshOnSearch' in property && property.refreshOnSearch === true
}

function withoutTemplates(input: Record<string, unknown>): Record<string, unknown> {
    return applyFunctionToValuesSync<Record<string, unknown>>(input, (text) => text.replace(/\{(?=\{)/g, '{ '))
}

function withoutNulls(input: Record<string, unknown>): Record<string, unknown> {
    return Object.fromEntries(Object.entries(input)
        .filter(([, value]) => value !== null)
        .map(([key, value]) => [key, withoutNestedNulls(value)]))
}

function withoutNestedNulls(value: unknown): unknown {
    if (Array.isArray(value)) {
        return value.map(withoutNestedNulls)
    }
    return isObject(value) ? withoutNulls(value) : value
}

function resolveFor({ action, ports, propertyName, resolvedInput }: {
    action: PieceActionInputs
    ports: FillInputPorts
    propertyName: string
    resolvedInput: Record<string, unknown>
}): Promise<PropertyResolutionResult> {
    return ports.resolveProperty({
        propertyName,
        actionOrTriggerName: action.name,
        input: omit(resolvedInput, ['auth']),
        ...spreadIfDefined('auth', action.connectionExternalId),
    })
}

function extractionPrompt({ instruction, propertyNames, decided, choices }: {
    instruction: string
    propertyNames: string[]
    decided: Record<string, unknown>
    choices: Record<string, DropdownChoices>
}): string {
    const known = omit(decided, ['auth'])
    const openNames = Object.keys(choices).filter((propertyName) => choices[propertyName].open)
    return [
        `Fill in the inputs "${propertyNames.join('", "')}" for an action the user asked to run.`,
        '',
        'WHAT THE USER ASKED FOR:',
        instruction,
        ...Object.keys(known).length === 0 ? [] : ['', 'ALREADY DECIDED, stay consistent with these:', JSON.stringify(known, null, 2)],
        ...Object.keys(choices).length === 0 ? [] : ['', 'ALLOWED OPTIONS, answer with one of these option names exactly as written. A name may be followed by the ID it stands for:', ...optionLines(choices)],
        ...openNames.length === 0 ? [] : [`The options for "${openNames.join('", "')}" may be incomplete: prefer an option name, but an exact ID or value is also accepted when none of the names fits.`],
        '',
        'RULES:',
        '- Every required input must be present. Infer a sensible value from the instruction rather than leaving it out.',
        '- Leave an optional input null when the instruction says nothing about it. Do not invent values.',
        '- Dates and times are ISO 8601, for example 2026-08-04T09:00:00.000Z.',
    ].join('\n')
}

function optionLines(choices: Record<string, DropdownChoices>): string[] {
    return Object.entries(choices).flatMap(([propertyName, { options }]) => [
        `${propertyName}:`,
        ...options.map((option) => {
            const shown = shownValue(option.value)
            return isNil(shown) ? `  ${JSON.stringify(option.label)}` : `  ${JSON.stringify(option.label)} → ${shown}`
        }),
    ])
}

function shownValue(value: unknown): string | undefined {
    if (isPrimitiveId(value)) {
        return String(value)
    }
    return isObject(value) && isPrimitiveId(value.id) ? String(value.id) : undefined
}

function isPrimitiveId(value: unknown): value is string | number {
    return typeof value === 'string' || typeof value === 'number'
}

function modelCompleter(model: LanguageModel): CompleteObject {
    return async ({ schema, prompt }) => {
        const closedSchema = await zodSchema(schema).jsonSchema
        if (pieceInputPlan.hasFreeKeys(closedSchema)) {
            return completeThroughTool({ model, schema, prompt, closedSchema })
        }
        const { output } = await generateText({
            model,
            prompt,
            temperature: 0,
            output: Output.object({ schema: zodSchema(schema) }),
        }).catch(recoverFencedJson)

        if (!isObject(output)) {
            throw pieceInputPlan.unresolvable('The model did not return an object for the action inputs')
        }
        return output
    }
}

async function completeThroughTool({ model, schema, prompt, closedSchema }: {
    model: LanguageModel
    schema: z.ZodObject
    prompt: string
    closedSchema: unknown
}): Promise<Record<string, unknown>> {
    const { toolCalls } = await generateText({
        model,
        prompt,
        tools: {
            [FILL_INPUTS_TOOL]: tool({
                description: 'Submit the inputs for the action. An input typed as an object with no listed fields takes any keys: write every name and value the instruction asks for.',
                inputSchema: jsonSchema(pieceInputPlan.openFreeKeys(closedSchema) ?? {}),
                strict: false,
            }),
        },
        toolChoice: { type: 'tool', toolName: FILL_INPUTS_TOOL },
    })
    const answer = toolCalls.find((call) => call.toolName === FILL_INPUTS_TOOL)
    if (isNil(answer)) {
        throw pieceInputPlan.unresolvable('The model did not fill in the action inputs')
    }
    const parsed = schema.safeParse(pieceInputPlan.missingAsNull({ jsonSchema: closedSchema, value: answer.input }))
    if (!parsed.success) {
        throw pieceInputPlan.unresolvable(`The model filled in the action inputs wrongly: ${z.prettifyError(parsed.error)}`)
    }
    return parsed.data
}

function recoverFencedJson(error: unknown): { output: unknown } {
    const text = NoObjectGeneratedError.isInstance(error) && JSONParseError.isInstance(error.cause) ? error.text : undefined
    if (isNil(text) || !text.startsWith('```json') || !text.endsWith('```')) {
        throw error
    }
    return { output: JSON.parse(text.slice('```json'.length, -'```'.length)) }
}

export const pieceInputFiller = {
    fillInput,
    modelCompleter,
}

export type PieceActionInputs = {
    name: string
    properties: PiecePropertyMap
    connectionExternalId?: string
}

export type ResolveProperty = (params: {
    propertyName: string
    actionOrTriggerName: string
    input: Record<string, unknown>
    auth?: string
}) => Promise<PropertyResolutionResult>

export type CompleteObject = (params: { schema: z.ZodObject, prompt: string }) => Promise<Record<string, unknown>>

export type FillInputPorts = {
    resolveProperty: ResolveProperty
    completeObject: CompleteObject
}

export type FillInputParams = {
    action: PieceActionInputs
    instruction: string
    predefinedInput?: PredefinedInputsStructure
    ports: FillInputPorts
}
