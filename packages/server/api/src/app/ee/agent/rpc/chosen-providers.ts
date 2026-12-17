import { AgentToolChoices } from '@activepieces/core-execution'
import { tryCatch } from '@activepieces/core-utils'
import { ModelTierSurface } from '@activepieces/server-utils'
import { GetEnabledAiToolsResponse, GetProviderConfigResponse } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { ProviderScope } from '../../../ai/ai-provider-service'
import { aiToolSources } from '../../../ai/ai-tool-sources'
import { agentHelpers } from '../agent-helpers'

async function resolveForRun({ platformId, surface, scope, toolChoices, log }: { platformId: string, surface: ModelTierSurface, scope: ProviderScope, toolChoices?: AgentToolChoices | null, log: FastifyBaseLogger }): Promise<ChosenProviders> {
    const { webSearch, imageGeneration, webScraping } = await aiToolSources(log).forRun({ platformId, scope, toolChoices })
    const search = webSearch.kind === 'key'
        ? await searchKeyWithFastModel({ platformId, credentials: webSearch.credentials, surface, scope, log })
        : null
    return {
        aiTools: {
            ...(webSearch.kind === 'service' ? { webSearch: webSearch.tool } : {}),
            ...(imageGeneration.kind === 'service' ? { imageGeneration: imageGeneration.tool } : {}),
            ...(webScraping === null ? {} : { webScraping: webScraping.tool }),
        },
        search,
        image: imageGeneration.kind === 'key' ? { credentials: imageGeneration.credentials, modelId: imageGeneration.modelId } : null,
    }
}

async function searchKeyWithFastModel({ platformId, credentials, surface, scope, log }: { platformId: string, credentials: GetProviderConfigResponse, surface: ModelTierSurface, scope: ProviderScope, log: FastifyBaseLogger }): Promise<ChosenProvider | null> {
    const { data: modelId, error } = await tryCatch(() => agentHelpers.resolveFastModelId({ platformId, providerConfig: credentials, surface, scope, log }))
    if (error) {
        log.warn({ error, aiProvider: { id: credentials.configId } }, '[chosenProviders#resolveForRun] Chosen search provider has no usable model, using the chat provider')
        return null
    }
    return { credentials, modelId }
}

export const chosenProviders = {
    resolveForRun,
}

export const NO_CHOSEN_PROVIDERS: ChosenProviders = { aiTools: {}, search: null, image: null }

type ChosenProvider = {
    credentials: GetProviderConfigResponse
    modelId: string
}

type ChosenProviders = {
    aiTools: GetEnabledAiToolsResponse
    search: ChosenProvider | null
    image: ChosenProvider | null
}
