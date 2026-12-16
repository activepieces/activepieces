import { ActivepiecesError, ErrorCode, isNil, spreadIfDefined, tryCatchSync } from '@activepieces/core-utils'
import { modelTierCatalog, ModelTierSurface } from '@activepieces/server-utils'
import { AIProviderModelType, GetProviderConfigResponse } from '@activepieces/shared'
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

export const keyModelIds = {
    resolveModelId,
    resolveFastModelId,
}
