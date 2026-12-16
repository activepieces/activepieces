import { ActivepiecesError, ErrorCode, isNil, PlatformId, STEP_NAME_REGEX, unique, UserId } from '@activepieces/core-utils'
import {
    PieceAuthProperty,
    piecePropertiesUtils,
    PiecePropertyMap,
} from '@activepieces/pieces-framework'
import { AiRouterActionSettingsWithValidation, CodeActionSettings, FlowActionType, FlowOperationRequest, FlowOperationType, flowPieceUtil, flowStructureUtil, FlowTrigger, FlowTriggerType, LoopOnItemsActionSettings, PieceAction, PieceActionSettings, PieceTrigger, PieceTriggerSettings, ProcessInBatchesActionSettingsWithValidation, RouterActionSettingsWithValidation, SourceCode, Step } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { pieceMetadataService } from '../../pieces/metadata/piece-metadata-service'

const loopSettingsValidator = LoopOnItemsActionSettings.and(z.object({
    items: z.string().min(1),
}))
const processInBatchesSettingsValidator = ProcessInBatchesActionSettingsWithValidation
const routerSettingsValidator = RouterActionSettingsWithValidation
const aiRouterSettingsValidator = AiRouterActionSettingsWithValidation
const codeSettingsValidator = CodeActionSettings.and(z.object({
    sourceCode: SourceCode.and(z.object({
        code: z.string().min(1),
        packageJson: z.string().min(1),
    })),
}))

type ValidationResult = {
    valid: boolean
    stepMissing?: boolean
    cleanInput?: Record<string, unknown>
    invalidInputs?: string[]
    invalidProps?: InvalidProp[]
}

export const flowVersionValidationUtil = (log: FastifyBaseLogger) => ({
    async prepareRequest({ platformId, request, userId }: PrepareRequestParams): Promise<FlowOperationRequest> {
        const clonedRequest: FlowOperationRequest = JSON.parse(JSON.stringify(request))

        switch (clonedRequest.type) {
            case FlowOperationType.ADD_ACTION:
                switch (clonedRequest.request.action.type) {
                    case FlowActionType.LOOP_ON_ITEMS:
                        clonedRequest.request.action.valid = loopSettingsValidator.safeParse(
                            clonedRequest.request.action.settings,
                        ).success
                        break
                    case FlowActionType.PROCESS_IN_BATCHES:
                        clonedRequest.request.action.valid = processInBatchesSettingsValidator.safeParse(
                            clonedRequest.request.action.settings,
                        ).success
                        break
                    case FlowActionType.PIECE: {
                        clonedRequest.request.action.settings.pieceVersion = flowPieceUtil.getExactVersion(clonedRequest.request.action.settings.pieceVersion)
                        const result = await validateAction(
                            { settings: clonedRequest.request.action.settings, platformId, log },
                        )
                        clonedRequest.request.action.valid = result.valid
                        if (!isNil(result.cleanInput)) {
                            clonedRequest.request.action.settings.input = result.cleanInput
                        }
                        break
                    }
                    case FlowActionType.ROUTER:
                        clonedRequest.request.action.valid = routerSettingsValidator.safeParse(
                            clonedRequest.request.action.settings,
                        ).success
                        break
                    case FlowActionType.AI_ROUTER:
                        clonedRequest.request.action.valid = aiRouterSettingsValidator.safeParse(
                            clonedRequest.request.action.settings,
                        ).success
                        break
                    case FlowActionType.CODE:
                        clonedRequest.request.action.valid = codeSettingsValidator.safeParse(
                            clonedRequest.request.action.settings,
                        ).success
                        break
                }
                break
            case FlowOperationType.UPDATE_ACTION:
                switch (clonedRequest.request.type) {
                    case FlowActionType.LOOP_ON_ITEMS:
                        clonedRequest.request.valid = loopSettingsValidator.safeParse(
                            clonedRequest.request.settings,
                        ).success
                        break
                    case FlowActionType.PROCESS_IN_BATCHES:
                        clonedRequest.request.valid = processInBatchesSettingsValidator.safeParse(
                            clonedRequest.request.settings,
                        ).success
                        break
                    case FlowActionType.PIECE: {
                        clonedRequest.request.settings.pieceVersion = flowPieceUtil.getExactVersion(clonedRequest.request.settings.pieceVersion)
                        const result = await validateAction(
                            { settings: clonedRequest.request.settings, platformId, log },
                        )
                        clonedRequest.request.valid = result.valid
                        if (!isNil(result.cleanInput)) {
                            clonedRequest.request.settings.input = result.cleanInput
                        }
                        break
                    }
                    case FlowActionType.ROUTER:
                        clonedRequest.request.valid = routerSettingsValidator.safeParse(
                            clonedRequest.request.settings,
                        ).success
                        break
                    case FlowActionType.AI_ROUTER:
                        clonedRequest.request.valid = aiRouterSettingsValidator.safeParse(
                            clonedRequest.request.settings,
                        ).success
                        break
                    case FlowActionType.CODE:
                        clonedRequest.request.valid = codeSettingsValidator.safeParse(
                            clonedRequest.request.settings,
                        ).success
                        break
                }
                break
            case FlowOperationType.UPDATE_TRIGGER:
                switch (clonedRequest.request.type) {
                    case FlowTriggerType.EMPTY:
                        clonedRequest.request.valid = false
                        break
                    case FlowTriggerType.PIECE: {
                        clonedRequest.request.settings.pieceVersion = flowPieceUtil.getExactVersion(clonedRequest.request.settings.pieceVersion)
                        const result = await validateTrigger(
                            { settings: clonedRequest.request.settings, platformId, log },
                        )
                        clonedRequest.request.valid = result.valid
                        if (result.valid && result.cleanInput) {
                            clonedRequest.request.settings.input = result.cleanInput
                        }
                        break
                    }
                }
                break
            case FlowOperationType.IMPORT_FLOW:{
                assertImportedStepNamesAreSafe(clonedRequest.request.trigger)
                const notes = clonedRequest.request.notes
                if (!isNil(notes)) {
                    clonedRequest.request.notes = notes.map(note => ({
                        ...note,
                        ownerId: userId,
                    }))
                }
                break
            }
            default:
                break
        }
        return clonedRequest
    },
    async invalidPieceInputs({ platformId, step }: { platformId: PlatformId, step: Step }): Promise<string[]> {
        if (step.type === FlowActionType.PIECE) {
            return (await validateAction({ settings: step.settings, platformId, log })).invalidInputs ?? []
        }
        if (step.type === FlowTriggerType.PIECE) {
            return (await validateTrigger({ settings: step.settings, platformId, log })).invalidInputs ?? []
        }
        return []
    },
    async validatePieceStep({ platformId, step }: ValidatePieceStepParams): Promise<PieceStepValidation> {
        if (step.type === FlowActionType.PIECE) {
            const settings = { ...step.settings, pieceVersion: flowPieceUtil.getExactVersion(step.settings.pieceVersion) }
            const result = await validateAction({ settings, platformId, log, fillMissingDefaults: true })
            return {
                valid: result.valid,
                stepMissing: result.stepMissing ?? false,
                invalidProps: result.invalidProps ?? [],
                input: result.cleanInput ?? settings.input,
            }
        }
        const settings = { ...step.settings, pieceVersion: flowPieceUtil.getExactVersion(step.settings.pieceVersion) }
        const result = await validateTrigger({ settings, platformId, log, fillMissingDefaults: true })
        return {
            valid: result.valid,
            stepMissing: result.stepMissing ?? false,
            invalidProps: result.invalidProps ?? [],
            input: result.valid && !isNil(result.cleanInput) ? result.cleanInput : settings.input,
        }
    },
})

function assertImportedStepNamesAreSafe(trigger: FlowTrigger): void {
    const invalidStep = flowStructureUtil.getAllSteps(trigger).find((step) => !STEP_NAME_REGEX.test(step.name))
    if (!isNil(invalidStep)) {
        throw new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: { message: `Invalid step name: "${invalidStep.name}"` },
        })
    }
}

async function validateAction({ settings, platformId, log, fillMissingDefaults = false }: ValidateActionParams): Promise<ValidationResult> {
    if (
        isNil(settings.pieceName) ||
        isNil(settings.pieceVersion) ||
        isNil(settings.actionName) ||
        isNil(settings.input)
    ) {
        return { valid: false }
    }

    const piece = await pieceMetadataService(log).getOrThrow({
        platformId,
        name: settings.pieceName,
        version: settings.pieceVersion,
    })

    if (isNil(piece)) {
        return { valid: false }
    }

    const action = piece.actions[settings.actionName]
    if (isNil(action)) {
        return { valid: false, stepMissing: true }
    }

    const props = { ...action.props }
    const input = fillMissingDefaults ? withMissingDefaults({ props, input: settings.input }) : settings.input

    return validateProps(props, input, piece.auth, action.requireAuth)
}

async function validateTrigger({ settings, platformId, log, fillMissingDefaults = false }: ValidateTriggerParams): Promise<ValidationResult> {
    if (
        isNil(settings.pieceName) ||
        isNil(settings.pieceVersion) ||
        isNil(settings.triggerName) ||
        isNil(settings.input)
    ) {
        return { valid: false }
    }

    const piece = await pieceMetadataService(log).getOrThrow({
        platformId,
        name: settings.pieceName,
        version: settings.pieceVersion,
    })
    if (isNil(piece)) {
        return { valid: false }
    }
    const trigger = piece.triggers[settings.triggerName]
    if (isNil(trigger)) {
        return { valid: false, stepMissing: true }
    }
    const props = { ...trigger.props }
    const input = fillMissingDefaults ? withMissingDefaults({ props, input: settings.input }) : settings.input

    return validateProps(props, input, piece.auth, trigger.requireAuth)
}

function validateProps(
    props: PiecePropertyMap,
    input: Record<string, unknown> | undefined,
    auth: PieceAuthProperty | PieceAuthProperty[] | undefined,
    //if require auth is not defined, we default to true, because at first all auth was required
    requireAuth: boolean | undefined = true,
): ValidationResult {
    const propsSchema = piecePropertiesUtils.buildSchema(props, auth, requireAuth)
    const schemaKeys = Object.keys((propsSchema as unknown as z.ZodObject<z.ZodRawShape>).shape)
    const cleanInput = !isNil(input) ? piecePropertiesUtils.coerceInput({
        props,
        input: Object.fromEntries(schemaKeys.map(key => [key, input?.[key]])),
    }) : undefined
    const parsed = propsSchema.safeParse(cleanInput)
    const invalidProps = parsed.success ? [] : findInvalidProps({ issues: parsed.error.issues, input: cleanInput, props })
    return {
        valid: parsed.success,
        cleanInput,
        invalidInputs: describeInvalidInputs(invalidProps),
        invalidProps,
    }
}

function withMissingDefaults({ props, input }: { props: PiecePropertyMap, input: Record<string, unknown> }): Record<string, unknown> {
    const defaults = Object.entries(props).flatMap(([key, property]) =>
        input[key] === undefined && 'defaultValue' in property && property.defaultValue !== undefined ? [[key, property.defaultValue]] : [],
    )
    return { ...Object.fromEntries(defaults), ...input }
}

function findInvalidProps({ issues, input, props }: FindInvalidPropsParams): InvalidProp[] {
    const keys = unique(issues.flatMap((issue) => typeof issue.path[0] === 'string' ? [issue.path[0]] : []))
    return keys.map((key) => {
        const value = input?.[key]
        return {
            key,
            displayName: key === AUTH_KEY ? 'Connection' : props[key]?.displayName ?? key,
            missing: isNil(value) || value === '',
        }
    })
}

function describeInvalidInputs(invalidProps: InvalidProp[]): string[] {
    return invalidProps.map(({ key, missing }) => {
        const label = key === AUTH_KEY ? 'connection' : key
        return missing ? `${label} is missing` : `${label} has an invalid value`
    })
}

const AUTH_KEY = 'auth'


type PrepareRequestParams = {
    platformId?: PlatformId
    request: FlowOperationRequest
    userId: UserId | null
}

type ValidateActionParams = {
    settings: PieceActionSettings
    platformId?: PlatformId
    log: FastifyBaseLogger
    fillMissingDefaults?: boolean
}

type ValidateTriggerParams = {
    settings: PieceTriggerSettings
    platformId?: PlatformId
    log: FastifyBaseLogger
    fillMissingDefaults?: boolean
}

type ValidatePieceStepParams = {
    platformId: PlatformId
    step: PieceAction | PieceTrigger
}

type FindInvalidPropsParams = {
    issues: z.ZodError['issues']
    input: Record<string, unknown> | undefined
    props: PiecePropertyMap
}

type PieceStepValidation = {
    valid: boolean
    stepMissing: boolean
    invalidProps: InvalidProp[]
    input: Record<string, unknown>
}

export type InvalidProp = {
    key: string
    displayName: string
    missing: boolean
}
