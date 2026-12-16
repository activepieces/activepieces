import { ActivepiecesError, AiCallContext, AIProviderName, ApId, apId, ErrorCode, isNil, spreadIfDefined } from '@activepieces/core-utils'
import { AiStepAction, AiStepFile, AiStepSchema, AiStepWebSearch, AiToolProvider, ExecuteAiJobData, LATEST_JOB_DATA_SCHEMA_VERSION, maxSocketHttpBufferSizeBytes, PrincipalType, WorkerJobType } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { securityAccess } from '../core/security/authorization/fastify-security'
import { system } from '../helper/system/system'
import { AppSystemProp } from '../helper/system/system-props'
import { assertCreditsAndAppSumoNotExceeded } from '../platform/billing-provider'
import { aiExecution } from './ai-execution'
import { aiModelCandidates } from './ai-model-candidates'
import { aiModelResolution } from './ai-model-resolution'
import { aiProviderService } from './ai-provider-service'
import { aiToolSources, IMAGE_SOURCE } from './ai-tool-sources'
import { aiCallContext } from './usage/ai-call-context'

export const aiExecuteController: FastifyPluginAsyncZod = async (app) => {
    const bodyLimit = maxSocketHttpBufferSizeBytes(system.getNumberOrThrow(AppSystemProp.MAX_FILE_SIZE_MB))

    app.post('/execute', { ...ExecuteAiRoute, bodyLimit }, async (request, reply) => {
        if (request.principal.type !== PrincipalType.ENGINE) {
            throw new ActivepiecesError({
                code: ErrorCode.AUTHORIZATION,
                params: { message: 'Only a running flow can start an AI step' },
            })
        }
        const { projectId, platform } = request.principal
        const body = request.body
        await assertCreditsAndAppSumoNotExceeded({ platformId: platform.id, log: request.log })

        const requestId = apId()
        const log = request.log.child({ flowRun: { id: body.flowRunId }, requestId })
        const execution = aiExecution(log)
        const model = await pickModel({ body, platformId: platform.id, projectId, log })
        const webSearch = await stepWebSearch({ webSearch: body.webSearch, platformId: platform.id, projectId, log })
        const callContext = await aiCallContext.forFlowRun({ flowRunId: body.flowRunId, projectId })
        const answerInThisRequest = isNil(body.waitpointId)
        const timeoutMs = system.getNumberOrThrow(AppSystemProp.FLOW_TIMEOUT_SECONDS) * 1000
        const answer = answerInThisRequest ? execution.waitForAnswer({ requestId, timeoutMs }) : undefined

        await execution.enqueue(aiJobFor({
            body,
            model,
            webSearch,
            requestId,
            projectId,
            platformId: platform.id,
            webserverId: answerInThisRequest ? execution.serverId() : undefined,
            callContext,
        }))
        log.info({
            project: { id: projectId },
            model: { id: model.modelId },
            tier: isNil(body.modelTierId) && model.modelId !== body.modelId ? { id: body.modelId } : undefined,
            platformTier: isNil(body.modelTierId) ? undefined : { id: body.modelTierId },
        }, '[aiExecuteController] Enqueued AI step')

        if (!isNil(answer)) {
            return reply.status(StatusCodes.OK).send({ requestId, ...await answer })
        }
        return reply.status(StatusCodes.OK).send({ requestId })
    })
}

async function pickModel({ body, platformId, projectId, log }: {
    body: z.infer<typeof ExecuteAiRequest>
    platformId: string
    projectId: string
    log: FastifyBaseLogger
}): Promise<PickedModel> {
    if (body.action === AiStepAction.GENERATE_IMAGE && !isNil(body.imageSource)) {
        const image = await aiToolSources(log).forStepImage({ platformId, projectId, imageSource: body.imageSource, modelId: body.modelId })
        return image.kind === 'fal'
            ? { kind: 'fal', modelId: image.modelId }
            : { kind: 'key', provider: image.provider, providerConfigId: image.providerConfigId, modelId: image.modelId, ...spreadIfDefined('adminChosenImageModelId', image.adminChosen === true ? image.modelId : undefined) }
    }
    if (!isNil(body.modelTierId)) {
        if (body.action === AiStepAction.GENERATE_IMAGE) {
            throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: 'Image steps pick a specific model, not a tier' } })
        }
        return { kind: 'key', ...await aiModelCandidates(log).firstCandidate({ platformId, tierId: body.modelTierId, scope: { type: 'project', projectId } }) }
    }
    if (isNil(body.provider) || isNil(body.modelId)) {
        throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: 'Pick a tier or a provider and model' } })
    }
    const modelId = body.action === AiStepAction.GENERATE_IMAGE
        ? body.modelId
        : aiModelResolution.resolveTierModelId({ provider: body.provider, modelId: body.modelId, log })
    if (body.provider !== AIProviderName.ACTIVEPIECES) {
        await aiProviderService(log).assertModelAllowed({
            platformId,
            provider: body.provider,
            scope: { type: 'project', projectId },
            modelId,
            ...spreadIfDefined('configId', body.providerConfigId),
        })
    }
    return { kind: 'key', provider: body.provider, providerConfigId: body.providerConfigId, modelId }
}

async function stepWebSearch({ webSearch, platformId, projectId, log }: {
    webSearch: AiStepWebSearch | undefined
    platformId: string
    projectId: string
    log: FastifyBaseLogger
}): Promise<AiStepWebSearch | undefined> {
    if (isNil(webSearch)) {
        return undefined
    }
    const asked = {
        enabled: webSearch.enabled,
        ...spreadIfDefined('options', webSearch.options),
        ...spreadIfDefined('searchWith', webSearch.searchWith),
    }
    if (!webSearch.enabled) {
        return asked
    }
    const { source, note } = await aiToolSources(log).forStepSearch({ platformId, projectId, searchWith: webSearch.searchWith })
    return { ...asked, ...spreadIfDefined('source', source), ...spreadIfDefined('note', note) }
}

function aiJobFor({ body, model, webSearch, requestId, projectId, platformId, webserverId, callContext }: {
    body: z.infer<typeof ExecuteAiRequest>
    model: PickedModel
    webSearch: AiStepWebSearch | undefined
    requestId: string
    projectId: string
    platformId: string
    webserverId?: string
    callContext: AiCallContext
}): ExecuteAiJobData {
    const keyModel = model.kind === 'key' ? model : undefined
    const shared = {
        schemaVersion: LATEST_JOB_DATA_SCHEMA_VERSION,
        jobType: WorkerJobType.EXECUTE_AI,
        requestId,
        projectId,
        platformId,
        flowId: body.flowId,
        flowRunId: body.flowRunId,
        waitpointId: body.waitpointId,
        webserverId,
        modelId: model.modelId,
        modelTierId: body.modelTierId,
        prompt: body.prompt,
        providerConfigId: keyModel?.providerConfigId,
        maxOutputTokens: body.maxOutputTokens,
        temperature: body.temperature,
        webSearch,
        callContext,
    } as const

    switch (body.action) {
        case AiStepAction.ASK_AI:
            return { ...shared, provider: textProviderOf(model), action: AiStepAction.ASK_AI, conversation: body.conversation }
        case AiStepAction.SUMMARIZE_TEXT:
            return { ...shared, provider: textProviderOf(model), action: AiStepAction.SUMMARIZE_TEXT, text: body.text }
        case AiStepAction.CLASSIFY_TEXT:
            return {
                ...shared,
                provider: textProviderOf(model),
                action: AiStepAction.CLASSIFY_TEXT,
                text: body.text,
                categories: body.categories,
            }
        case AiStepAction.EXTRACT_STRUCTURED_DATA:
            return {
                ...shared,
                provider: textProviderOf(model),
                action: AiStepAction.EXTRACT_STRUCTURED_DATA,
                text: body.text,
                files: body.files,
                schema: body.schema,
            }
        case AiStepAction.GENERATE_IMAGE:
            return {
                ...shared,
                ...(model.kind === 'fal' ? { imageService: { provider: AiToolProvider.FAL } } : { provider: model.provider, ...spreadIfDefined('adminChosenImageModelId', model.adminChosenImageModelId) }),
                action: AiStepAction.GENERATE_IMAGE,
                files: body.files,
                advancedOptions: body.advancedOptions,
            }
    }
}

function textProviderOf(model: PickedModel): AIProviderName {
    if (model.kind !== 'key') {
        throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: 'Only image steps can run on fal.ai' } })
    }
    return model.provider
}

const RUN_PRINCIPALS = [PrincipalType.ENGINE] as const

const ExecuteAiRequest = z.object({
    action: z.enum(AiStepAction).exclude(['ROUTE']),
    flowId: z.string(),
    flowRunId: z.string(),
    waitpointId: z.string().optional(),
    provider: z.enum(AIProviderName).optional(),
    providerConfigId: z.string().optional(),
    modelId: z.string().optional(),
    modelTierId: z.optional(ApId),
    prompt: z.string().optional(),
    text: z.string().optional(),
    categories: z.array(z.string()).optional(),
    files: z.array(AiStepFile).optional(),
    schema: AiStepSchema.optional(),
    advancedOptions: z.record(z.string(), z.unknown()).optional(),
    conversation: z.array(z.record(z.string(), z.unknown())).optional(),
    maxOutputTokens: z.number().optional(),
    temperature: z.number().optional(),
    webSearch: AiStepWebSearch.optional(),
    imageSource: z.enum([IMAGE_SOURCE.DEFAULT, IMAGE_SOURCE.FAL]).optional(),
})

type PickedModel =
    | { kind: 'key', provider: AIProviderName, providerConfigId?: string, modelId: string, adminChosenImageModelId?: string }
    | { kind: 'fal', modelId: string }

const ExecuteAiResponse = z.object({
    requestId: z.string(),
    output: z.unknown().optional(),
    failure: z.string().optional(),
})

const ExecuteAiRoute = {
    config: {
        security: securityAccess.publicPlatform(RUN_PRINCIPALS),
    },
    schema: {
        tags: ['ai'],
        body: ExecuteAiRequest,
        response: { [StatusCodes.OK]: ExecuteAiResponse },
    },
}
