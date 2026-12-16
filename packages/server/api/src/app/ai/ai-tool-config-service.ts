import { ActivepiecesError, apId, ErrorCode, isNil, PlatformId, spreadIfDefined, tryCatch } from '@activepieces/core-utils'
import { aiToolServices, aiUtils } from '@activepieces/server-utils'
import { AI_TOOL_SERVICES, AIProviderModelType, AiProviderToolChoices, AiProviderToolConfig, aiProviderUtils, AIProviderWithoutSensitiveData, AiToolAuthConfig, AiToolCapability, AiToolConfigWithoutSensitiveData, AiToolProvider, AiToolProviderConfig, AiToolService, CreateAiToolConfigRequest, GetEnabledAiToolsResponse, isAiToolService, ResolvedAiTool, UpdateAiToolConfigRequest } from '@activepieces/shared'
import { embed } from 'ai'
import { FastifyBaseLogger } from 'fastify'
import { EntityManager, Not } from 'typeorm'
import { repoFactory } from '../core/db/repo-factory'
import { transaction } from '../core/db/transaction'
import { encryptUtils } from '../helper/encryption'
import { aiKeyScope } from './ai-key-scope'
import { AIProviderEntity } from './ai-provider-entity'
import { aiProviderService } from './ai-provider-service'
import { AiToolConfigEntity, AiToolConfigSchema } from './ai-tool-config-entity'
import { platformModelTierService } from './platform-model-tier-service'

const aiToolConfigRepo = repoFactory<AiToolConfigSchema>(AiToolConfigEntity)

export const aiToolConfigService = (log: FastifyBaseLogger) => ({
    async list({ platformId, includeSaved }: { platformId: PlatformId, includeSaved: boolean }): Promise<AiToolConfigWithoutSensitiveData[]> {
        const configs = await aiToolConfigRepo().findBy({ platformId, ...(includeSaved ? {} : { isDefault: true }) })
        return Promise.all(configs.filter((row) => row.provider === AiToolProvider.AI_PROVIDER || isAiToolService(row.provider)).map(toWithoutSensitiveData))
    },

    async upsert(platformId: PlatformId, request: CreateAiToolConfigRequest): Promise<void> {
        const existing = await aiToolConfigRepo().findOneBy({ platformId, capability: request.capability, provider: request.provider })
        assertProviderKindFits({ capability: request.capability, provider: request.provider })
        if (request.provider === AiToolProvider.AI_PROVIDER) {
            await assertProviderChoice({ platformId, capability: request.capability, config: request.config, log })
        }
        const encryptedAuth = request.provider === AiToolProvider.AI_PROVIDER
            ? await encryptUtils.encryptObject({})
            : await checkedServiceAuth({ provider: request.provider, auth: request.auth, config: request.config, saved: existing })
        await saveUnderPlatformLock({
            platformId,
            capability: request.capability,
            choice: request.provider === AiToolProvider.AI_PROVIDER ? request.config : null,
            write: async (manager) => {
                const current = await aiToolConfigRepo(manager).findOneBy({ platformId, capability: request.capability, provider: request.provider })
                const id = current?.id ?? apId()
                await demoteOtherSources({ manager, platformId, capability: request.capability, keepId: id })
                await aiToolConfigRepo(manager).save({
                    id,
                    platformId,
                    capability: request.capability,
                    provider: request.provider,
                    auth: encryptedAuth,
                    config: request.config ?? null,
                    enabled: request.enabled ?? true,
                    isDefault: true,
                })
            },
        })
    },

    async update(platformId: PlatformId, id: string, request: UpdateAiToolConfigRequest): Promise<void> {
        const config = await aiToolConfigRepo().findOneBy({ platformId, id })
        if (isNil(config)) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityId: id, entityType: 'AiToolConfig' },
            })
        }
        if (!isNil(request.provider) && request.provider !== config.provider) {
            return this.upsert(platformId, {
                capability: config.capability,
                provider: request.provider,
                ...spreadIfDefined('auth', request.auth),
                ...spreadIfDefined('config', request.config),
                enabled: request.enabled ?? config.enabled,
            })
        }
        const provider = config.provider
        assertProviderKindFits({ capability: config.capability, provider })
        if (provider === AiToolProvider.AI_PROVIDER && !isNil(request.config)) {
            await assertProviderChoice({ platformId, capability: config.capability, config: request.config, log })
        }
        const changesService = provider !== AiToolProvider.AI_PROVIDER && (!isNil(request.config) || !isNil(request.auth))
        const encryptedAuth = changesService
            ? await checkedServiceAuth({ provider, auth: request.auth, config: request.config ?? config.config, saved: config })
            : undefined
        await saveUnderPlatformLock({
            platformId,
            capability: config.capability,
            choice: provider === AiToolProvider.AI_PROVIDER ? request.config ?? config.config : null,
            write: async (manager) => {
                const current = await aiToolConfigRepo(manager).findOneBy({ platformId, id })
                const promotes = !isNil(current) && !current.isDefault && request.enabled === true
                if (promotes) {
                    await demoteOtherSources({ manager, platformId, capability: config.capability, keepId: id })
                }
                await aiToolConfigRepo(manager).update({ platformId, id }, {
                    ...spreadIfDefined('auth', encryptedAuth),
                    ...spreadIfDefined('config', request.config),
                    ...spreadIfDefined('enabled', request.enabled),
                    ...(promotes ? { isDefault: true } : {}),
                })
            },
        })
    },

    async delete(platformId: PlatformId, id: string): Promise<void> {
        await aiToolConfigRepo().delete({ platformId, id })
    },

    async getEnabledTools({ platformId }: { platformId: PlatformId }): Promise<GetEnabledAiToolsResponse> {
        const configs = await aiToolConfigRepo().findBy({ platformId, enabled: true, isDefault: true })
        const result: GetEnabledAiToolsResponse = {}
        for (const config of configs.filter((row) => isAiToolService(row.provider))) {
            const resolved = await toResolvedTool(config)
            if (isNil(resolved)) {
                continue
            }
            switch (config.capability) {
                case AiToolCapability.WEB_SEARCH:
                    result.webSearch = resolved
                    break
                case AiToolCapability.WEB_SCRAPING:
                    result.webScraping = resolved
                    break
                case AiToolCapability.IMAGE_GENERATION:
                    result.imageGeneration = resolved
                    break
                case AiToolCapability.EMBEDDINGS:
                    break
            }
        }
        return result
    },

    async getServiceTool({ platformId, capability, provider }: { platformId: PlatformId, capability: AiToolCapability, provider: string }): Promise<ResolvedAiTool | null> {
        if (!isAiToolService(provider) || AI_TOOL_SERVICES[provider].capability !== capability) {
            return null
        }
        const config = await aiToolConfigRepo().findOneBy({ platformId, capability, provider })
        return isNil(config) ? null : toResolvedTool(config)
    },

    async getProviderChoices({ platformId }: { platformId: PlatformId }): Promise<AiProviderToolChoices> {
        const configs = await aiToolConfigRepo().findBy({ platformId, enabled: true, isDefault: true, provider: AiToolProvider.AI_PROVIDER })
        return Object.fromEntries(configs.flatMap((config) => {
            const choice = AiProviderToolConfig.safeParse(config.config)
            const key = CHOICE_KEY_BY_CAPABILITY[config.capability]
            return choice.success && !isNil(key) ? [[key, choice.data]] : []
        }))
    },
})

async function demoteOtherSources({ manager, platformId, capability, keepId }: { manager: EntityManager, platformId: PlatformId, capability: AiToolCapability, keepId: string }): Promise<void> {
    await aiToolConfigRepo(manager).delete({ platformId, capability, provider: AiToolProvider.AI_PROVIDER, id: Not(keepId) })
    await aiToolConfigRepo(manager).update({ platformId, capability, id: Not(keepId) }, { isDefault: false, enabled: false })
}

async function saveUnderPlatformLock({ platformId, capability, choice, write }: { platformId: PlatformId, capability: AiToolCapability, choice: AiToolProviderConfig | null | undefined, write: (manager: EntityManager) => Promise<unknown> }): Promise<void> {
    await transaction(async (manager) => {
        await platformModelTierService.lockPlatform({ manager, platformId })
        const parsed = AiProviderToolConfig.safeParse(choice)
        if (parsed.success) {
            const key = await manager.getRepository(AIProviderEntity).findOneBy({ platformId, id: parsed.data.aiProviderId })
            const modelId = parsed.data.modelId
            const dropsModel = capability !== AiToolCapability.EMBEDDINGS && !isNil(key) && !isNil(modelId) && !aiKeyScope.keyOffersModel({ key, modelId })
            if (isNil(key) || key.projectScope !== 'all' || dropsModel) {
                throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: 'This AI provider cannot be used for this capability' } })
            }
        }
        await write(manager)
    })
}

async function assertProviderChoice({ platformId, capability, config, log }: { platformId: PlatformId, capability: AiToolCapability, config: AiToolProviderConfig | null | undefined, log: FastifyBaseLogger }): Promise<void> {
    const choice = AiProviderToolConfig.safeParse(config)
    const configs = choice.success ? await aiProviderService(log).listConfigs(platformId) : []
    const aiProvider = choice.success ? configs.find((row) => row.id === choice.data.aiProviderId) : undefined
    if (!choice.success || isNil(aiProvider) || !await providerCovers({ platformId, capability, aiProvider, modelId: choice.data.modelId, log })) {
        throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: 'This AI provider cannot be used for this capability' } })
    }
    if (capability === AiToolCapability.EMBEDDINGS) {
        await assertEmbeddingModelWorks({ platformId, aiProvider, modelId: choice.data.modelId, log })
    }
}

async function assertEmbeddingModelWorks({ platformId, aiProvider, modelId, log }: { platformId: PlatformId, aiProvider: AIProviderWithoutSensitiveData, modelId: string | undefined, log: FastifyBaseLogger }): Promise<void> {
    const embeddingModelId = modelId ?? aiProviderUtils.embeddingModelIds({ provider: aiProvider.provider, config: aiProvider.config })[0]
    const builtIn = aiProviderUtils.builtInEmbeddingModels({ provider: aiProvider.provider }).includes(embeddingModelId)
    const credentials = builtIn ? null : await aiProviderService(log).findKeyConfig({ platformId, configId: aiProvider.id, scope: { type: 'platform' } })
    if (isNil(credentials)) {
        return
    }
    const { error } = await tryCatch(async () => {
        const { model, providerOptions } = aiUtils.createEmbeddingModel({ credentials, modelId: embeddingModelId, billing: null })
        const { embedding } = await embed({ model, value: 'activepieces', providerOptions })
        aiUtils.toStorageEmbedding(embedding)
    })
    if (!isNil(error)) {
        throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: `The embedding model ${embeddingModelId} did not work: ${error.message}` } })
    }
}

function assertProviderKindFits({ capability, provider }: { capability: AiToolCapability, provider: AiToolProvider }): void {
    if (capability === AiToolCapability.EMBEDDINGS && provider !== AiToolProvider.AI_PROVIDER) {
        throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: 'Embeddings must use one of your AI provider keys' } })
    }
    const serviceFits = provider === AiToolProvider.AI_PROVIDER || (isAiToolService(provider) && AI_TOOL_SERVICES[provider].capability === capability)
    if (!serviceFits) {
        throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: 'This service does not provide this capability' } })
    }
}

async function providerCovers({ platformId, capability, aiProvider, modelId, log }: { platformId: PlatformId, capability: AiToolCapability, aiProvider: AIProviderWithoutSensitiveData, modelId: string | undefined, log: FastifyBaseLogger }): Promise<boolean> {
    if (capability === AiToolCapability.WEB_SEARCH) {
        return aiUtils.supportsWebSearch(aiProvider.provider)
    }
    if (capability === AiToolCapability.EMBEDDINGS) {
        const embeddingModels = aiProviderUtils.embeddingModelIds({ provider: aiProvider.provider, config: aiProvider.config })
        return embeddingModels.length > 0 && (isNil(modelId) || embeddingModels.includes(modelId))
    }
    if (capability !== AiToolCapability.IMAGE_GENERATION || isNil(modelId)) {
        return false
    }
    const models = await aiProviderService(log).listModels({ platformId, provider: aiProvider.provider, scope: { type: 'platform' }, configId: aiProvider.id })
    return models.some((model) => model.id === modelId && model.type === AIProviderModelType.IMAGE)
}

async function checkedServiceAuth({ provider, auth, config, saved }: { provider: AiToolService, auth: AiToolAuthConfig | undefined, config: AiToolProviderConfig | null | undefined, saved: AiToolConfigSchema | null }): Promise<AiToolConfigSchema['auth']> {
    const keepsSavedKey = isNil(auth) && saved?.provider === provider && saved.config?.['baseUrl'] === config?.['baseUrl']
    const apiKey = auth?.apiKey ?? (keepsSavedKey ? await savedApiKey(saved) : undefined)
    if (isNil(apiKey) && !AI_TOOL_SERVICES[provider].keyOptional) {
        throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: 'An API key is required for this service' } })
    }
    await aiToolServices.testConnection({ tool: { provider, ...spreadIfDefined('apiKey', apiKey), ...spreadIfDefined('config', config ?? undefined) } })
    return keepsSavedKey ? saved.auth : encryptUtils.encryptObject(auth ?? {})
}

async function savedApiKey(config: AiToolConfigSchema): Promise<string | undefined> {
    const auth = await encryptUtils.decryptObject<Partial<AiToolAuthConfig>>(config.auth)
    return isNil(auth?.apiKey) || auth.apiKey === '' ? undefined : auth.apiKey
}

async function toWithoutSensitiveData(config: AiToolConfigSchema): Promise<AiToolConfigWithoutSensitiveData> {
    return {
        id: config.id,
        capability: config.capability,
        provider: config.provider,
        config: config.config,
        enabled: config.enabled,
        isDefault: config.isDefault,
        hasApiKey: config.provider !== AiToolProvider.AI_PROVIDER && !isNil(await savedApiKey(config)),
    }
}

async function toResolvedTool(config: AiToolConfigSchema): Promise<ResolvedAiTool | null> {
    const apiKey = await savedApiKey(config)
    if (isNil(apiKey) && !(isAiToolService(config.provider) && AI_TOOL_SERVICES[config.provider].keyOptional)) {
        return null
    }
    return {
        provider: config.provider,
        ...spreadIfDefined('apiKey', apiKey),
        ...spreadIfDefined('config', config.config ?? undefined),
    }
}

const CHOICE_KEY_BY_CAPABILITY: Partial<Record<AiToolCapability, keyof AiProviderToolChoices>> = {
    [AiToolCapability.WEB_SEARCH]: 'webSearch',
    [AiToolCapability.IMAGE_GENERATION]: 'imageGeneration',
    [AiToolCapability.EMBEDDINGS]: 'embeddings',
}
