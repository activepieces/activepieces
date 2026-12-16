import { setTimeout as delay } from 'node:timers/promises'
import { ActivepiecesError, AIProviderName, ErrorCode, isNil, spreadIfDefined, tryCatch, tryCatchSync } from '@activepieces/core-utils'
import { modelTierCatalog, ModelTierSurface } from '@activepieces/server-utils'
import { AI_PROVIDER_CAPABILITIES, AIProviderModelType, GetProviderConfigResponse } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { aiProviderService, ProviderScope } from './ai-provider-service'
import { modelTierResolution } from './model-tier-resolution'

async function resolveModelId({ platformId, providerConfig, selectedModel, surface, scope, fallbackModelId, log }: { platformId: string, providerConfig: GetProviderConfigResponse, selectedModel: string | null, surface: ModelTierSurface, scope: ProviderScope, fallbackModelId?: string, log: FastifyBaseLogger }): Promise<string> {
    const { provider, config, modelScope, modelIds, configId } = providerConfig
    const { data, error } = tryCatchSync(() => modelTierResolution.resolveModelIdForProvider({ provider, selectedModel, surface, config, modelScope, modelIds }))
    if (!isNil(data)) {
        return data
    }
    const keyServesNoKnownModel = error instanceof ActivepiecesError && error.error.code === ErrorCode.ENTITY_NOT_FOUND
    if (!keyServesNoKnownModel) {
        throw error
    }
    const fallbackStillAllowed = !isNil(fallbackModelId) && (modelScope !== 'selected' || modelIds.includes(fallbackModelId))
    if (fallbackStillAllowed) {
        return fallbackModelId
    }
    const offered = await aiProviderService(log).listModels({ platformId, provider, scope, configId })
    const textModels = offered.filter((model) => model.type === AIProviderModelType.TEXT)
    if (textModels.length === 0) {
        throw error
    }
    const tier = modelTierResolution.resolveTier({ tierId: selectedModel, surface })
    const nativeModelId = modelTierResolution.nativeModelIdFor({ tier })
    const picked = textModels.find((model) => model.id === selectedModel)
        ?? (isNil(nativeModelId) ? undefined : textModels.find((model) => model.id.includes(nativeModelId)))
        ?? textModels[0]
    return picked.id
}

async function resolveFastModelId({ platformId, providerConfig, surface, scope, fallbackModelId, log }: { platformId: string, providerConfig: GetProviderConfigResponse, surface: ModelTierSurface, scope: ProviderScope, fallbackModelId?: string, log: FastifyBaseLogger }): Promise<string> {
    return resolveModelId({ platformId, providerConfig, selectedModel: modelTierCatalog.current(surface).fastTierId, surface, scope, log, ...spreadIfDefined('fallbackModelId', fallbackModelId) })
}

async function resolveImageModelId({ platformId, providerConfig, scope, log }: { platformId: string, providerConfig: GetProviderConfigResponse, scope: ProviderScope, log: FastifyBaseLogger }): Promise<string | undefined> {
    const { provider, configId } = providerConfig
    const preferred = AI_PROVIDER_CAPABILITIES[provider].defaultImageModel
    if (isNil(preferred) || provider === AIProviderName.ACTIVEPIECES) {
        return preferred
    }
    const listed = await Promise.race([
        tryCatch(() => aiProviderService(log).listModels({ platformId, provider, scope, configId })),
        delay(IMAGE_MODEL_LOOKUP_TIMEOUT_MS, null),
    ])
    if (isNil(listed) || isNil(listed.data)) {
        log.warn({ error: listed?.error, provider }, '[keyModelIds#resolveImageModelId] Could not list the key\'s models in time, leaving image generation off')
        return undefined
    }
    const versionAt = preferred.search(/\d/)
    const family = versionAt === -1 ? preferred : preferred.slice(0, versionAt)
    const imageModelIds = listed.data.filter((model) => model.type === AIProviderModelType.IMAGE).map((model) => model.id)
    if (imageModelIds.includes(preferred)) {
        return preferred
    }
    const fallback = imageModelIds.find((id) => id.startsWith(family))
    if (!isNil(fallback)) {
        log.warn({ provider, preferred, fallback }, '[keyModelIds#resolveImageModelId] Default image model is not offered by this key, falling back')
    }
    return fallback
}

const IMAGE_MODEL_LOOKUP_TIMEOUT_MS = 3_000

export const keyModelIds = {
    resolveModelId,
    resolveFastModelId,
    resolveImageModelId,
}
