import { FieldControlMode, PredefinedInputsStructure } from '@activepieces/core-piece-types'
import { ActivepiecesError, ErrorCode, isNil, isObject, isString, omit } from '@activepieces/core-utils'
import { PieceProperty, PiecePropertyMap, PropertyType } from '@activepieces/pieces-framework'
import { z } from 'zod'

const UNFILLABLE_TYPES = [
    PropertyType.BASIC_AUTH,
    PropertyType.OAUTH2,
    PropertyType.CUSTOM_AUTH,
    PropertyType.OIDC,
    PropertyType.CUSTOM,
    PropertyType.MARKDOWN,
]

const FREE_KEYS_MARK = 'x-free-keys'

function normalizeAuth(auth: unknown): unknown {
    if (!isObject(auth)) {
        return auth
    }
    const values = Object.values(auth)
    if (values.length === 1 && isString(values[0])) {
        return values[0]
    }
    return auth
}

function resolvePinnedInput({ predefinedInput }: { predefinedInput?: PredefinedInputsStructure }): Record<string, unknown> {
    const pinned: Record<string, unknown> = {}
    const auth = normalizeAuth(predefinedInput?.auth)
    if (auth) {
        pinned.auth = auth
    }
    for (const [propertyName, field] of Object.entries(predefinedInput?.fields ?? {})) {
        if (field.mode === FieldControlMode.CHOOSE_YOURSELF) {
            pinned[propertyName] = field.value
        }
        else if (field.mode === FieldControlMode.LEAVE_EMPTY) {
            pinned[propertyName] = undefined
        }
    }
    return pinned
}

function orderByDependencies({ properties }: { properties: PiecePropertyMap }): string[][] {
    const remainingDependencies: Record<string, number> = {}
    const dependents: Record<string, string[]> = {}

    for (const name of Object.keys(properties)) {
        remainingDependencies[name] = 0
        dependents[name] = []
    }
    for (const [name, property] of Object.entries(properties)) {
        const refreshers = 'refreshers' in property && Array.isArray(property.refreshers) ? property.refreshers : []
        for (const refresher of refreshers) {
            if (!(refresher in properties)) {
                continue
            }
            remainingDependencies[name] += 1
            dependents[refresher].push(name)
        }
    }

    const waves: string[][] = []
    let wave = Object.keys(remainingDependencies).filter((name) => remainingDependencies[name] === 0)
    while (wave.length > 0) {
        waves.push(wave)
        const next: string[] = []
        for (const name of wave) {
            for (const dependent of dependents[name]) {
                remainingDependencies[dependent] -= 1
                if (remainingDependencies[dependent] === 0) {
                    next.push(dependent)
                }
            }
        }
        wave = next
    }
    return waves
}

function plan({ properties, predefinedInput }: {
    properties: PiecePropertyMap
    predefinedInput?: PredefinedInputsStructure
}): PieceInputPlan {
    const pinned = resolvePinnedInput({ predefinedInput })
    const waves = orderByDependencies({ properties })
        .map((names) => names.filter((name) => !UNFILLABLE_TYPES.includes(properties[name].type) && !(name in pinned)))
        .filter((names) => names.length > 0)
    return { pinned, waves }
}

async function schemaForWave({ properties, propertyNames, resolvedInput, resolveDynamic, choices = {} }: {
    properties: PiecePropertyMap
    propertyNames: string[]
    resolvedInput: Record<string, unknown>
    resolveDynamic: DynamicSchemaResolver
    choices?: Record<string, DropdownChoices>
}): Promise<z.ZodObject> {
    const shape = await buildShape({
        properties: Object.fromEntries(propertyNames.map((name) => [name, properties[name]])),
        resolvedInput,
        resolveDynamic,
        choices,
    })
    return z.object(shape).strict()
}

async function schemaForProperties({ properties, resolvedInput, resolveDynamic }: {
    properties: Record<string, PieceProperty>
    resolvedInput: Record<string, unknown>
    resolveDynamic: DynamicSchemaResolver
}): Promise<z.ZodObject> {
    return z.object(await buildShape({ properties, resolvedInput, resolveDynamic })).loose()
}

function labelChoices({ options }: { options: Array<{ label: string, value: unknown }> }): DropdownChoice[] {
    const taken = new Set<string>()
    return options.map((option, index) => {
        const label = uniqueLabel({ base: baseLabel({ option, index }), taken })
        taken.add(label)
        return { label, value: option.value }
    })
}

function chosenValues({ filled, choices }: {
    filled: Record<string, unknown>
    choices: Record<string, DropdownChoices>
}): Record<string, unknown> {
    const entries = Object.entries(filled)
        .filter(([, answer]) => !isNil(answer))
        .map(([propertyName, answer]) => {
            const options = choices[propertyName]?.options
            if (isNil(options)) {
                return [propertyName, answer] as const
            }
            const value = Array.isArray(answer)
                ? answer.map((item) => valueOfLabel({ answer: item, options }))
                : valueOfLabel({ answer, options })
            return [propertyName, value] as const
        })
    return Object.fromEntries(entries)
}

function valueOfLabel({ answer, options }: { answer: unknown, options: DropdownChoice[] }): unknown {
    const match = isString(answer) ? options.find((option) => option.label === answer) : undefined
    return isNil(match) ? answer : match.value
}

function baseLabel({ option, index }: { option: { label: string, value: unknown }, index: number }): string {
    const label = isString(option.label) ? option.label.trim() : ''
    if (label.length > 0) {
        return label
    }
    const value = option.value
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        return String(value)
    }
    return `Option ${index + 1}`
}

function uniqueLabel({ base, taken }: { base: string, taken: Set<string> }): string {
    if (!taken.has(base)) {
        return base
    }
    let suffix = 2
    while (taken.has(`${base} (${suffix})`)) {
        suffix += 1
    }
    return `${base} (${suffix})`
}

async function buildShape({ properties, resolvedInput, resolveDynamic, choices = {} }: {
    properties: Record<string, PieceProperty>
    resolvedInput: Record<string, unknown>
    resolveDynamic: DynamicSchemaResolver
    choices?: Record<string, DropdownChoices>
}): Promise<Record<string, z.ZodTypeAny>> {
    const entries = await Promise.all(Object.entries(properties).map(async ([name, property]) => {
        const schema = await schemaForProperty({ propertyName: name, property, resolvedInput, resolveDynamic, choices: choices[name] })
        return [name, schema] as const
    }))
    return Object.fromEntries(entries)
}

async function schemaForProperty({ propertyName, property, resolvedInput, resolveDynamic, choices }: {
    propertyName: string
    property: PieceProperty
    resolvedInput: Record<string, unknown>
    resolveDynamic: DynamicSchemaResolver
    choices: DropdownChoices | undefined
}): Promise<z.ZodTypeAny> {
    const schema = await baseSchemaFor({ propertyName, property, resolvedInput, resolveDynamic, choices })
    const described = property.description ? schema.describe(property.description) : schema
    return property.required ? described : described.nullable()
}

async function baseSchemaFor({ propertyName, property, resolvedInput, resolveDynamic, choices }: {
    propertyName: string
    property: PieceProperty
    resolvedInput: Record<string, unknown>
    resolveDynamic: DynamicSchemaResolver
    choices: DropdownChoices | undefined
}): Promise<z.ZodTypeAny> {
    switch (property.type) {
        case PropertyType.SHORT_TEXT:
        case PropertyType.LONG_TEXT:
        case PropertyType.RICH_TEXT:
        case PropertyType.MARKDOWN:
        case PropertyType.DATE_TIME:
        case PropertyType.FILE:
        case PropertyType.COLOR:
        case PropertyType.CUSTOM:
            return z.string()
        case PropertyType.DATE_RANGE:
            return z.object({
                preset: z.string().optional(),
                after: z.string().optional(),
                before: z.string().optional(),
            })
        case PropertyType.DROPDOWN:
        case PropertyType.STATIC_DROPDOWN:
            return dropdownSchema({ choices, multiple: false })
        case PropertyType.MULTI_SELECT_DROPDOWN:
        case PropertyType.STATIC_MULTI_SELECT_DROPDOWN:
            return dropdownSchema({ choices, multiple: true })
        case PropertyType.NUMBER:
            return z.number()
        case PropertyType.CHECKBOX:
            return z.boolean()
        case PropertyType.OBJECT:
            return freeKeyObject()
        case PropertyType.JSON:
            return z.union([freeKeyObject(), z.array(z.unknown())])
        case PropertyType.ARRAY:
            return z.array(isNil(property.properties)
                ? z.union([z.string(), z.number(), z.boolean(), z.object({}).loose()])
                : await schemaForProperties({ properties: property.properties, resolvedInput, resolveDynamic }))
        case PropertyType.DYNAMIC:
            return resolveDynamic({ propertyName, resolvedInput })
        case PropertyType.BASIC_AUTH:
        case PropertyType.CUSTOM_AUTH:
        case PropertyType.OAUTH2:
        case PropertyType.OIDC:
        case PropertyType.SECRET_TEXT:
            throw unresolvable(`The model must never be asked to fill a ${property.type} property`)
    }
}

function freeKeyObject(): z.ZodTypeAny {
    return z.object({}).loose().meta({ [FREE_KEYS_MARK]: true })
}

function hasFreeKeys(jsonSchema: unknown): boolean {
    if (Array.isArray(jsonSchema)) {
        return jsonSchema.some(hasFreeKeys)
    }
    return isObject(jsonSchema) && (jsonSchema[FREE_KEYS_MARK] === true || Object.values(jsonSchema).some(hasFreeKeys))
}

function openFreeKeys(jsonSchema: unknown): unknown {
    if (Array.isArray(jsonSchema)) {
        return jsonSchema.map(openFreeKeys)
    }
    if (!isObject(jsonSchema)) {
        return jsonSchema
    }
    if (jsonSchema[FREE_KEYS_MARK] === true) {
        return { ...omit(jsonSchema, [FREE_KEYS_MARK, 'properties']), additionalProperties: true }
    }
    return Object.fromEntries(Object.entries(jsonSchema).map(([key, value]) => [key, openFreeKeys(value)]))
}

function missingAsNull({ jsonSchema, value }: { jsonSchema: unknown, value: unknown }): unknown {
    const options = isObject(jsonSchema) && Array.isArray(jsonSchema.anyOf) ? jsonSchema.anyOf : [jsonSchema]
    if (Array.isArray(value)) {
        const items = options.filter(isObject).find((option) => isObject(option.items))?.items
        return value.map((item) => missingAsNull({ jsonSchema: items, value: item }))
    }
    if (!isObject(value)) {
        return value
    }
    const properties = options.filter(isObject).find((option) => isObject(option.properties))?.properties ?? {}
    const declared = Object.entries(properties).map(([name, property]) => [name, missingAsNull({ jsonSchema: property, value: value[name] ?? null })])
    return { ...value, ...Object.fromEntries(declared) }
}

function dropdownSchema({ choices, multiple }: { choices: DropdownChoices | undefined, multiple: boolean }): z.ZodTypeAny {
    const labels = (choices?.options ?? []).map((choice) => choice.label)
    const freeItem = multiple ? z.union([z.string(), z.object({}).loose()]) : z.union([z.string(), z.number(), z.object({}).loose()])
    if (labels.length === 0) {
        return multiple ? z.union([z.array(z.string()), z.array(z.object({}).loose())]) : freeItem
    }
    const item = choices?.open === true ? z.union([z.enum(labels), freeItem]) : z.enum(labels)
    return multiple ? z.array(item) : item
}

function unresolvable(message: string): ActivepiecesError {
    return new ActivepiecesError({ code: ErrorCode.ENGINE_OPERATION_FAILURE, params: { message } })
}

export const pieceInputPlan = {
    plan,
    schemaForWave,
    schemaForProperties,
    labelChoices,
    chosenValues,
    hasFreeKeys,
    openFreeKeys,
    missingAsNull,
    unresolvable,
}

export type DynamicSchemaResolver = (params: {
    propertyName: string
    resolvedInput: Record<string, unknown>
}) => Promise<z.ZodTypeAny>

export type DropdownChoice = {
    label: string
    value: unknown
}

export type DropdownChoices = {
    options: DropdownChoice[]
    open: boolean
}

export type PieceInputPlan = {
    pinned: Record<string, unknown>
    waves: string[][]
}
