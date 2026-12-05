import { litellmAuth } from '@activepieces/ai-providers'
import { ActivepiecesError, AIProviderModel, AIProviderSuggestedModel, AIProviderTestModelResult, aiProviderUtils, ErrorCode, isNil, OpenAICompatibleProviderAuthConfig, OpenAICompatibleProviderConfig, spreadIfDefined, tryCatchSync } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { AIProviderStrategy } from './ai-provider'
import { litellmDiscovery } from './litellm-discovery'
import { openAiCompatibleModels } from './openai-compatible-models'

function assertUsableBaseUrl({ baseUrl }: { baseUrl: string }): void {
    const { data: parsed } = tryCatchSync(() => new URL(baseUrl))
    if (!isNil(parsed) && HTTP_PROTOCOLS.includes(parsed.protocol)) {
        return
    }
    throw new ActivepiecesError({
        code: ErrorCode.VALIDATION,
        params: { message: `"${baseUrl}" is not a valid base URL. Enter the full address of the API over http or https, for example https://api.example.com/v1` },
    })
}

function assertUsableHeader({ name, value, field }: { name: string, value: string, field: string }): void {
    const { error } = tryCatchSync(() => new Headers({ [name]: value }))
    if (isNil(error)) {
        return
    }
    throw new ActivepiecesError({
        code: ErrorCode.VALIDATION,
        params: { message: `${field} cannot be sent as written. Enter the header name on its own, for example Authorization, put its value in the API key field, and keep line breaks out of both` },
    })
}

const HTTP_PROTOCOLS = ['http:', 'https:']

export const openAICompatibleProvider: AIProviderStrategy<OpenAICompatibleProviderAuthConfig, OpenAICompatibleProviderConfig> = {
    name: 'OpenAI Compatible',
    validationSkipsModelEndpoint: true,
    async validateConnection(authConfig: OpenAICompatibleProviderAuthConfig, providerConfig: OpenAICompatibleProviderConfig, _log: FastifyBaseLogger): Promise<void> {
        assertUsableBaseUrl({ baseUrl: providerConfig.baseUrl })
        assertUsableHeader({ name: providerConfig.apiKeyHeader, value: authConfig.apiKey, field: 'The API key header' })
        for (const [name, value] of Object.entries(providerConfig.defaultHeaders ?? {})) {
            assertUsableHeader({ name, value, field: `The extra header "${name}"` })
        }
    },
    async listModels(_authConfig: OpenAICompatibleProviderAuthConfig, config: OpenAICompatibleProviderConfig): Promise<AIProviderModel[]> {
        return config.models.map(m => ({
            id: m.modelId,
            name: m.modelName,
            type: m.modelType,
        }))
    },
    async suggestModels(authConfig: OpenAICompatibleProviderAuthConfig, config: OpenAICompatibleProviderConfig): Promise<AIProviderSuggestedModel[]> {
        const models = await openAiCompatibleModels.suggestModels({
            baseUrl: config.baseUrl,
            headers: customHeaders({ authConfig, config }),
        })
        return models.filter((model) => aiProviderUtils.isChatModelId({ modelId: model.id }))
    },
    async checkConnection(authConfig: OpenAICompatibleProviderAuthConfig, config: OpenAICompatibleProviderConfig): Promise<void> {
        await openAiCompatibleModels.checkConnection({
            baseUrl: config.baseUrl,
            headers: customHeaders({ authConfig, config }),
        })
    },
    async testModel({ authConfig, config, modelId }: { authConfig: OpenAICompatibleProviderAuthConfig, config: OpenAICompatibleProviderConfig, modelId: string }): Promise<AIProviderTestModelResult> {
        return openAiCompatibleModels.testModel({
            baseUrl: config.baseUrl,
            headers: customHeaders({ authConfig, config }),
            modelId,
            apiStyle: config.apiStyle,
        })
    },
}

export const litellmProvider: AIProviderStrategy<OpenAICompatibleProviderAuthConfig, OpenAICompatibleProviderConfig> = {
    ...openAICompatibleProvider,
    name: 'LiteLLM',
    syncModels: litellmDiscovery.syncModels,
    async listModels(_authConfig: OpenAICompatibleProviderAuthConfig, config: OpenAICompatibleProviderConfig): Promise<AIProviderModel[]> {
        return config.models.map(m => ({
            id: m.modelId,
            name: m.modelName,
            type: m.modelType,
            ...spreadIfDefined('metadata', m.metadata),
        }))
    },
    async suggestModels(authConfig: OpenAICompatibleProviderAuthConfig, config: OpenAICompatibleProviderConfig): Promise<AIProviderSuggestedModel[]> {
        const models = await openAiCompatibleModels.suggestModels({
            baseUrl: config.baseUrl,
            headers: litellmHeaders({ authConfig, config }),
        })
        return models.filter((model) => aiProviderUtils.isChatModelId({ modelId: model.id }))
    },
    async checkConnection(authConfig: OpenAICompatibleProviderAuthConfig, config: OpenAICompatibleProviderConfig): Promise<void> {
        await openAiCompatibleModels.checkConnection({
            baseUrl: config.baseUrl,
            headers: litellmHeaders({ authConfig, config }),
        })
    },
    async testModel({ authConfig, config, modelId }: { authConfig: OpenAICompatibleProviderAuthConfig, config: OpenAICompatibleProviderConfig, modelId: string }): Promise<AIProviderTestModelResult> {
        return openAiCompatibleModels.testModel({
            baseUrl: config.baseUrl,
            headers: litellmHeaders({ authConfig, config }),
            modelId,
            apiStyle: 'chat',
        })
    },
}

function customHeaders({ authConfig, config }: { authConfig: OpenAICompatibleProviderAuthConfig, config: OpenAICompatibleProviderConfig }): Record<string, string> {
    return { ...(config.defaultHeaders ?? {}), [config.apiKeyHeader]: authConfig.apiKey }
}

function litellmHeaders({ authConfig, config }: { authConfig: OpenAICompatibleProviderAuthConfig, config: OpenAICompatibleProviderConfig }): Record<string, string> {
    return litellmAuth.buildHeaders({ apiKeyHeader: config.apiKeyHeader, apiKey: authConfig.apiKey, defaultHeaders: config.defaultHeaders })
}
