import { isNil, tryCatch } from '@activepieces/core-utils'
import { AiProviderToolConfig, aiProviderUtils, AIProviderWithoutSensitiveData, GetProviderConfigResponse, ResolvedAiTool } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { aiProviderService, ProviderScope } from './ai-provider-service'
import { aiToolConfigService } from './ai-tool-config-service'

export const aiToolSources = (log: FastifyBaseLogger) => ({
    async forRun({ platformId, scope }: { platformId: string, scope: ProviderScope }): Promise<RunToolSources> {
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

export type EmbeddingSource = { credentials: GetProviderConfigResponse, modelId: string }
