import { AiStepWebSearchSource } from '@activepieces/core-execution'
import { ActivepiecesError, AIProviderName, ErrorCode, isNil, tryCatch } from '@activepieces/core-utils'
import { aiUtils, FAL_IMAGE_MODELS } from '@activepieces/server-utils'
import { AgentToolChoices, AI_PROVIDER_CAPABILITIES, AI_TOOL_SERVICES, AiProviderToolConfig, aiProviderUtils, AIProviderWithoutSensitiveData, AiToolCapability, AiToolProvider, GetProviderConfigResponse, isAiToolService, ResolvedAiTool } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { aiKeyScope } from './ai-key-scope'
import { aiProviderService, ProviderScope } from './ai-provider-service'
import { aiToolConfigService } from './ai-tool-config-service'
import { keyModelIds } from './key-model-ids'

export const aiToolSources = (log: FastifyBaseLogger) => ({
    async forRun({ platformId, scope, toolChoices }: { platformId: string, scope: ProviderScope, toolChoices?: AgentToolChoices | null }): Promise<RunToolSources> {
        const defaults = await platformDefaults({ platformId, scope, log })
        if (isNil(toolChoices)) {
            return defaults
        }
        const [webSearch, imageGeneration, webScraping] = await Promise.all([
            chosenRunSearch({ platformId, scope, choice: toolChoices.search, log }),
            chosenRunImage({ platformId, choice: toolChoices.images, log }),
            chosenRunScraping({ platformId, choice: toolChoices.scrape, log }),
        ])
        return {
            webSearch: webSearch === KEEP_DEFAULT ? defaults.webSearch : webSearch,
            imageGeneration: imageGeneration === KEEP_DEFAULT ? defaults.imageGeneration : imageGeneration,
            webScraping: webScraping === KEEP_DEFAULT ? defaults.webScraping : webScraping,
        }
    },

    async listAgentToolSources({ platformId, projectId }: { platformId: string, projectId: string }): Promise<AgentToolSourceOptions> {
        const scope: ProviderScope = { type: 'project', projectId }
        const [search, defaults, keys, saved] = await Promise.all([
            aiToolSources(log).listSearchSources({ platformId, projectId }),
            platformDefaults({ platformId, scope, log }),
            aiProviderService(log).listConfigs(platformId),
            aiToolConfigService(log).list({ platformId, includeSaved: true }),
        ])
        const savedService = (capability: AiToolCapability) => saved.filter((row) => row.capability === capability && isAiToolService(row.provider) && (row.hasApiKey || AI_TOOL_SERVICES[row.provider].keyOptional === true))
        const defaultImage = await defaultImageSource({ platformId, scope, log })
        return {
            search,
            images: [
                { value: TOOL_CHOICE.DEFAULT, label: `Platform default (${imageLabel({ image: defaultImage, keys })})` },
                { value: TOOL_CHOICE.MODEL, label: MODEL_IMAGES_LABEL },
                ...savedService(AiToolCapability.IMAGE_GENERATION).map((row) => ({ value: `${TOOL_CHOICE.SERVICE_PREFIX}${row.provider}`, label: serviceName(row.provider) })),
            ],
            scrape: [
                { value: TOOL_CHOICE.DEFAULT, label: `Platform default (${isNil(defaults.webScraping) ? FETCH_LABEL : serviceName(defaults.webScraping.tool.provider)})` },
                ...savedService(AiToolCapability.WEB_SCRAPING).map((row) => ({ value: `${TOOL_CHOICE.SERVICE_PREFIX}${row.provider}`, label: serviceName(row.provider) })),
                { value: TOOL_CHOICE.FETCH, label: FETCH_LABEL },
            ],
        }
    },

    async forStepSearch({ platformId, projectId, searchWith }: { platformId: string, projectId: string, searchWith: string | undefined }): Promise<StepSearch> {
        if (isNil(searchWith)) {
            return {}
        }
        const scope: ProviderScope = { type: 'project', projectId }
        const chosen = await chosenStepSource({ platformId, scope, searchWith, log })
        if (!isNil(chosen)) {
            return { source: chosen }
        }
        log.warn({ searchWith }, '[aiToolSources#forStepSearch] The step\'s search source is no longer set up, using the platform default')
        return {
            source: await defaultStepSource({ platformId, scope, log }),
            note: 'The search source picked on this step is no longer set up, so the platform default was used.',
        }
    },

    async listSearchSources({ platformId, projectId }: { platformId: string, projectId: string }): Promise<SearchSourceOption[]> {
        const scope: ProviderScope = { type: 'project', projectId }
        const [defaultSource, saved, keys] = await Promise.all([
            defaultStepSource({ platformId, scope, log }),
            aiToolConfigService(log).list({ platformId, includeSaved: true }),
            aiProviderService(log).listConfigs(platformId),
        ])
        const services = saved.filter((row) => row.capability === AiToolCapability.WEB_SEARCH && isAiToolService(row.provider) && (row.hasApiKey || AI_TOOL_SERVICES[row.provider].keyOptional === true))
        const searchKeys = keys.filter((key) => aiUtils.supportsWebSearch(key.provider) && aiKeyScope.rowAllowsScope({ row: key, scope }))
        return [
            { value: SEARCH_WITH.DEFAULT, label: `Platform default (${sourceLabel({ source: defaultSource, keys })})` },
            ...services.map((row) => ({ value: `${SEARCH_WITH.SERVICE_PREFIX}${row.provider}`, label: isAiToolService(row.provider) ? AI_TOOL_SERVICES[row.provider].name : row.provider })),
            ...searchKeys.map((key) => ({ value: `${SEARCH_WITH.KEY_PREFIX}${key.id}`, label: `${key.name} search` })),
            { value: SEARCH_WITH.MODEL, label: MODEL_SEARCH_LABEL },
        ]
    },

    async forStepImage({ platformId, projectId, imageSource, modelId }: { platformId: string, projectId: string, imageSource: ImageSourceChoice, modelId: string | undefined }): Promise<StepImage> {
        const scope: ProviderScope = { type: 'project', projectId }
        if (imageSource === IMAGE_SOURCE.FAL) {
            const fal = await aiToolConfigService(log).getServiceTool({ platformId, capability: AiToolCapability.IMAGE_GENERATION, provider: AiToolProvider.FAL })
            const falModel = FAL_IMAGE_MODELS.find((model) => model.id === modelId)
            if (isNil(falModel)) {
                throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: 'Pick one of the fal.ai models' } })
            }
            if (!isNil(fal)) {
                return { kind: 'fal', modelId: falModel.id }
            }
            log.warn('[aiToolSources#forStepImage] fal.ai is no longer set up, using the platform default')
        }
        const fallback = await defaultImageSource({ platformId, scope, log })
        if (isNil(fallback)) {
            throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: 'No image model is set up. Ask your admin to set an Images default on the AI page.' } })
        }
        return fallback
    },

    async listImageSources({ platformId, projectId }: { platformId: string, projectId: string }): Promise<ImageSourceOption[]> {
        const scope: ProviderScope = { type: 'project', projectId }
        const [fallback, fal, keys] = await Promise.all([
            defaultImageSource({ platformId, scope, log }),
            aiToolConfigService(log).getServiceTool({ platformId, capability: AiToolCapability.IMAGE_GENERATION, provider: AiToolProvider.FAL }),
            aiProviderService(log).listConfigs(platformId),
        ])
        return [
            { value: IMAGE_SOURCE.DEFAULT, label: `Platform default (${imageLabel({ image: fallback, keys })})` },
            ...(isNil(fal) ? [] : [{ value: IMAGE_SOURCE.FAL, label: FAL_LABEL, models: FAL_IMAGE_MODELS.map((model) => ({ value: model.id, label: model.name })) }]),
        ]
    },

    async forEmbeddings({ platformId, scope }: { platformId: string, scope: ProviderScope }): Promise<EmbeddingSource | null> {
        const choice = (await aiToolConfigService(log).getProviderChoices({ platformId })).embeddings
        const chosen = isNil(choice) ? null : await aiProviderService(log).findKeyConfig({ platformId, configId: choice.aiProviderId, scope })
        if (!isNil(chosen)) {
            const modelId = choice?.modelId ?? defaultEmbeddingModel(chosen)
            return isNil(modelId) ? null : { credentials: chosen, modelId }
        }
        const chatKey = await aiProviderService(log).getChatProvider({ platformId, scope })
        const chatKeyModel = isNil(chatKey) ? undefined : defaultEmbeddingModel(chatKey)
        if (!isNil(chatKey) && !isNil(chatKeyModel)) {
            return { credentials: chatKey, modelId: chatKeyModel }
        }
        const credits = await aiProviderService(log).findCreditsConfig({ platformId, scope })
        const creditsModel = isNil(credits) ? undefined : defaultEmbeddingModel(credits)
        return isNil(credits) || isNil(creditsModel) ? null : { credentials: credits, modelId: creditsModel }
    },
})

async function platformDefaults({ platformId, scope, log }: { platformId: string, scope: ProviderScope, log: FastifyBaseLogger }): Promise<RunToolSources> {
    const [services, choices] = await Promise.all([
        aiToolConfigService(log).getEnabledTools({ platformId }),
        aiToolConfigService(log).getProviderChoices({ platformId }),
    ])
    const configs = isNil(choices.webSearch) && isNil(choices.imageGeneration) ? [] : await aiProviderService(log).listConfigs(platformId)
    const [searchKey, imageKey] = await Promise.all([
        keyCredentials({ platformId, configs, choice: choices.webSearch, scope, log }),
        keyCredentials({ platformId, configs, choice: choices.imageGeneration, scope, log }),
    ])
    const imageModelId = choices.imageGeneration?.modelId
    return {
        webSearch: pick({ service: services.webSearch, key: isNil(searchKey) ? null : { credentials: searchKey } }),
        imageGeneration: pick({ service: services.imageGeneration, key: isNil(imageKey) || isNil(imageModelId) || !keyAllowsModel({ credentials: imageKey, modelId: imageModelId, log }) ? null : { credentials: imageKey, modelId: imageModelId } }),
        webScraping: isNil(services.webScraping) ? null : { kind: 'service', tool: services.webScraping },
    }
}

async function chosenRunSearch({ platformId, scope, choice, log }: { platformId: string, scope: ProviderScope, choice: string | undefined, log: FastifyBaseLogger }): Promise<RunToolSources['webSearch'] | typeof KEEP_DEFAULT> {
    if (isNil(choice) || choice === TOOL_CHOICE.DEFAULT) {
        return KEEP_DEFAULT
    }
    if (choice === TOOL_CHOICE.MODEL) {
        return { kind: 'model' }
    }
    if (choice.startsWith(TOOL_CHOICE.SERVICE_PREFIX)) {
        const tool = await aiToolConfigService(log).getServiceTool({ platformId, capability: AiToolCapability.WEB_SEARCH, provider: choice.slice(TOOL_CHOICE.SERVICE_PREFIX.length) })
        return isNil(tool) ? goneChoice({ job: 'search', choice, log }) : { kind: 'service', tool }
    }
    if (choice.startsWith(TOOL_CHOICE.KEY_PREFIX)) {
        const credentials = await aiProviderService(log).findKeyConfig({ platformId, configId: choice.slice(TOOL_CHOICE.KEY_PREFIX.length), scope })
        return isNil(credentials) || !aiUtils.supportsWebSearch(credentials.provider) ? goneChoice({ job: 'search', choice, log }) : { kind: 'key', credentials }
    }
    return goneChoice({ job: 'search', choice, log })
}

async function chosenRunImage({ platformId, choice, log }: { platformId: string, choice: string | undefined, log: FastifyBaseLogger }): Promise<RunToolSources['imageGeneration'] | typeof KEEP_DEFAULT> {
    if (isNil(choice) || choice === TOOL_CHOICE.DEFAULT) {
        return KEEP_DEFAULT
    }
    if (choice === TOOL_CHOICE.MODEL) {
        return { kind: 'model' }
    }
    const tool = choice.startsWith(TOOL_CHOICE.SERVICE_PREFIX)
        ? await aiToolConfigService(log).getServiceTool({ platformId, capability: AiToolCapability.IMAGE_GENERATION, provider: choice.slice(TOOL_CHOICE.SERVICE_PREFIX.length) })
        : null
    return isNil(tool) ? goneChoice({ job: 'images', choice, log }) : { kind: 'service', tool }
}

async function chosenRunScraping({ platformId, choice, log }: { platformId: string, choice: string | undefined, log: FastifyBaseLogger }): Promise<RunToolSources['webScraping'] | typeof KEEP_DEFAULT> {
    if (isNil(choice) || choice === TOOL_CHOICE.DEFAULT) {
        return KEEP_DEFAULT
    }
    if (choice === TOOL_CHOICE.FETCH) {
        return null
    }
    const tool = choice.startsWith(TOOL_CHOICE.SERVICE_PREFIX)
        ? await aiToolConfigService(log).getServiceTool({ platformId, capability: AiToolCapability.WEB_SCRAPING, provider: choice.slice(TOOL_CHOICE.SERVICE_PREFIX.length) })
        : null
    return isNil(tool) ? goneChoice({ job: 'scrape', choice, log }) : { kind: 'service', tool }
}

function goneChoice({ job, choice, log }: { job: keyof AgentToolChoices, choice: string, log: FastifyBaseLogger }): typeof KEEP_DEFAULT {
    log.warn({ toolChoice: { job, choice } }, '[aiToolSources#forRun] The chosen tool source is no longer set up, using the platform default')
    return KEEP_DEFAULT
}

function serviceName(provider: string): string {
    return isAiToolService(provider) ? AI_TOOL_SERVICES[provider].name : provider
}

async function chosenStepSource({ platformId, scope, searchWith, log }: { platformId: string, scope: ProviderScope, searchWith: string, log: FastifyBaseLogger }): Promise<AiStepWebSearchSource | null> {
    if (searchWith === SEARCH_WITH.DEFAULT) {
        return defaultStepSource({ platformId, scope, log })
    }
    if (searchWith === SEARCH_WITH.MODEL) {
        return { kind: 'model' }
    }
    if (searchWith.startsWith(SEARCH_WITH.SERVICE_PREFIX)) {
        const provider = searchWith.slice(SEARCH_WITH.SERVICE_PREFIX.length)
        const tool = await aiToolConfigService(log).getServiceTool({ platformId, capability: AiToolCapability.WEB_SEARCH, provider })
        return isNil(tool) ? null : { kind: 'service', provider }
    }
    if (searchWith.startsWith(SEARCH_WITH.KEY_PREFIX)) {
        const configId = searchWith.slice(SEARCH_WITH.KEY_PREFIX.length)
        const credentials = await aiProviderService(log).findKeyConfig({ platformId, configId, scope })
        return isNil(credentials) || !aiUtils.supportsWebSearch(credentials.provider) ? null : keyStepSource({ platformId, credentials, scope, log })
    }
    return null
}

async function defaultStepSource({ platformId, scope, log }: { platformId: string, scope: ProviderScope, log: FastifyBaseLogger }): Promise<AiStepWebSearchSource> {
    const { webSearch } = await aiToolSources(log).forRun({ platformId, scope })
    switch (webSearch.kind) {
        case 'service':
            return { kind: 'service', provider: webSearch.tool.provider }
        case 'key':
            return await keyStepSource({ platformId, credentials: webSearch.credentials, scope, log }) ?? { kind: 'model' }
        case 'model': {
            const chatKey = await aiProviderService(log).getChatProvider({ platformId, scope })
            const chatKeySearches = !isNil(chatKey) && aiUtils.supportsWebSearch(chatKey.provider)
            return (chatKeySearches ? await keyStepSource({ platformId, credentials: chatKey, scope, log }) : null) ?? { kind: 'model' }
        }
    }
}

async function keyStepSource({ platformId, credentials, scope, log }: { platformId: string, credentials: GetProviderConfigResponse, scope: ProviderScope, log: FastifyBaseLogger }): Promise<AiStepWebSearchSource | null> {
    const { data: modelId, error } = await tryCatch(() => keyModelIds.resolveFastModelId({ platformId, providerConfig: credentials, surface: 'flow', scope, log }))
    if (error) {
        log.warn({ error, aiProvider: { id: credentials.configId } }, '[aiToolSources#forStepSearch] The search key has no usable model')
        return null
    }
    return { kind: 'key', provider: credentials.provider, configId: credentials.configId, modelId }
}

async function defaultImageSource({ platformId, scope, log }: { platformId: string, scope: ProviderScope, log: FastifyBaseLogger }): Promise<StepImage | null> {
    const { imageGeneration } = await aiToolSources(log).forRun({ platformId, scope })
    switch (imageGeneration.kind) {
        case 'service':
            return imageGeneration.tool.provider === AiToolProvider.FAL ? { kind: 'fal', modelId: FAL_IMAGE_MODELS[0].id } : null
        case 'key':
            return { kind: 'key', provider: imageGeneration.credentials.provider, providerConfigId: imageGeneration.credentials.configId, modelId: imageGeneration.modelId, adminChosen: true }
        case 'model': {
            const chatKey = await aiProviderService(log).getChatProvider({ platformId, scope })
            if (isNil(chatKey) || !AI_PROVIDER_CAPABILITIES[chatKey.provider].supportsImageGeneration) {
                return null
            }
            const modelId = await keyModelIds.resolveImageModelId({ platformId, providerConfig: chatKey, scope, log })
            return isNil(modelId) ? null : { kind: 'key', provider: chatKey.provider, providerConfigId: chatKey.configId, modelId }
        }
    }
}

function imageLabel({ image, keys }: { image: StepImage | null, keys: AIProviderWithoutSensitiveData[] }): string {
    if (isNil(image)) {
        return 'not set up'
    }
    if (image.kind === 'fal') {
        return FAL_LABEL
    }
    const keyName = keys.find((key) => key.id === image.providerConfigId)?.name
    return [image.modelId, keyName].filter(Boolean).join(' · ')
}

function sourceLabel({ source, keys }: { source: AiStepWebSearchSource, keys: AIProviderWithoutSensitiveData[] }): string {
    switch (source.kind) {
        case 'service':
            return isAiToolService(source.provider) ? AI_TOOL_SERVICES[source.provider].name : source.provider
        case 'key':
            return `${keys.find((key) => key.id === source.configId)?.name ?? 'AI key'} search`
        case 'model':
            return MODEL_SEARCH_LABEL
    }
}

function pick<K extends KeySource>({ service, key }: { service: ResolvedAiTool | undefined, key: K | null }): ToolSource<K> {
    if (!isNil(service)) {
        return { kind: 'service', tool: service }
    }
    return isNil(key) ? { kind: 'model' } : { kind: 'key', ...key }
}

async function keyCredentials({ platformId, configs, choice, scope, log }: { platformId: string, configs: AIProviderWithoutSensitiveData[], choice: AiProviderToolConfig | undefined, scope: ProviderScope, log: FastifyBaseLogger }): Promise<GetProviderConfigResponse | null> {
    const row = isNil(choice) ? undefined : configs.find((config) => config.id === choice.aiProviderId)
    if (isNil(row)) {
        return null
    }
    const { data, error } = await tryCatch(() => aiProviderService(log).getConfigOrThrow({ platformId, provider: row.provider, scope, configId: row.id }))
    if (error) {
        log.warn({ error, aiProvider: { id: row.id } }, '[aiToolSources#forRun] Chosen AI key cannot serve this run, using the model\'s own ability')
    }
    return data ?? null
}

function keyAllowsModel({ credentials, modelId, log }: { credentials: GetProviderConfigResponse, modelId: string, log: FastifyBaseLogger }): boolean {
    const allowed = credentials.modelScope !== 'selected' || credentials.modelIds.includes(modelId)
    if (!allowed) {
        log.warn({ aiProvider: { id: credentials.configId } }, '[aiToolSources#forRun] Chosen image model is no longer allowed on its key, using the model\'s own ability')
    }
    return allowed
}

function defaultEmbeddingModel(key: GetProviderConfigResponse): string | undefined {
    return aiProviderUtils.embeddingModelIds({ provider: key.provider, config: key.config })[0]
}

const MODEL_SEARCH_LABEL = 'Model\'s own search'
const MODEL_IMAGES_LABEL = 'Chat model\'s own images'
const FETCH_LABEL = 'Basic page fetch'
const KEEP_DEFAULT = Symbol('keep-default')
const FAL_LABEL = 'fal.ai'

type KeySource = { credentials: GetProviderConfigResponse, modelId?: string }

export type ToolSource<K extends KeySource = KeySource> =
    | { kind: 'service', tool: ResolvedAiTool }
    | ({ kind: 'key' } & K)
    | { kind: 'model' }

export type RunToolSources = {
    webSearch: ToolSource<{ credentials: GetProviderConfigResponse }>
    imageGeneration: ToolSource<{ credentials: GetProviderConfigResponse, modelId: string }>
    webScraping: { kind: 'service', tool: ResolvedAiTool } | null
}

export const TOOL_CHOICE = {
    DEFAULT: 'default',
    MODEL: 'model',
    FETCH: 'fetch',
    SERVICE_PREFIX: 'service:',
    KEY_PREFIX: 'key:',
} as const

export type AgentToolSourceOptions = { search: SearchSourceOption[], images: SearchSourceOption[], scrape: SearchSourceOption[] }

export type EmbeddingSource = { credentials: GetProviderConfigResponse, modelId: string }

export const SEARCH_WITH = {
    DEFAULT: 'default',
    MODEL: 'model',
    SERVICE_PREFIX: 'service:',
    KEY_PREFIX: 'key:',
} as const

export type StepSearch = { source?: AiStepWebSearchSource, note?: string }

export type SearchSourceOption = { value: string, label: string }

export const IMAGE_SOURCE = {
    DEFAULT: 'default',
    FAL: 'fal',
} as const

export type ImageSourceChoice = typeof IMAGE_SOURCE[keyof typeof IMAGE_SOURCE]

export type StepImage =
    | { kind: 'key', provider: AIProviderName, providerConfigId: string, modelId: string, adminChosen?: boolean }
    | { kind: 'fal', modelId: string }

export type ImageSourceOption = { value: string, label: string, models?: { value: string, label: string }[] }
