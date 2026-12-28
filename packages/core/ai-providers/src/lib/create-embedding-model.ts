import { AiProviderCredentials, AIProviderName, isNil, observedProviderFetch, ProviderOutcomeReporter, spreadIfDefined } from '@activepieces/core-utils'
import { createAzure } from '@ai-sdk/azure'
import { createGoogleGenerativeAI } from '@ai-sdk/google'
import { createOpenAI } from '@ai-sdk/openai'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { SharedV3ProviderOptions } from '@ai-sdk/provider'
import { createOpenRouter } from '@openrouter/ai-sdk-provider'
import { EmbeddingModel } from 'ai'
import { createCloudflareGatewayEmbeddingModel } from './create-cloudflare-gateway-model'
import { buildOpenAICompatibleHeaders } from './create-language-model'
import { litellm } from './litellm'
import { vercelGateway } from './vercel-gateway'

export function createEmbeddingModel({ credentials, modelId, options = {} }: CreateEmbeddingModelParams): ProviderEmbeddingModel | undefined {
    const observed = spreadIfDefined('fetch', observedProviderFetch(options.onOutcome))
    switch (credentials.provider) {
        case AIProviderName.OPENAI:
            return { model: createOpenAI({ apiKey: credentials.auth.apiKey, ...observed }).embeddingModel(modelId), providerOptions: OPENAI_EMBEDDING_PROVIDER_OPTIONS }
        case AIProviderName.GOOGLE:
            return { model: createGoogleGenerativeAI({ apiKey: credentials.auth.apiKey, ...observed }).textEmbeddingModel(modelId), providerOptions: {} }
        case AIProviderName.AZURE: {
            const { resourceName, apiVersion } = credentials.config
            return {
                model: createAzure({ resourceName: resourceName ?? '', apiKey: credentials.auth.apiKey, ...spreadIfDefined('apiVersion', apiVersion), ...observed }).embeddingModel(modelId),
                providerOptions: OPENAI_EMBEDDING_PROVIDER_OPTIONS,
            }
        }
        case AIProviderName.ACTIVEPIECES:
        case AIProviderName.OPENROUTER:
            return {
                model: createOpenRouter({ apiKey: credentials.auth.apiKey, ...observed }).textEmbeddingModel(modelId, EMBEDDING_REPORTS_WHAT_IT_COST),
                providerOptions: OPENROUTER_EMBEDDING_PROVIDER_OPTIONS,
            }
        case AIProviderName.CUSTOM: {
            const { apiKey } = credentials.auth
            const { apiKeyHeader, baseUrl, defaultHeaders } = credentials.config
            const model = createOpenAICompatible({
                name: 'openai-compatible',
                baseURL: baseUrl ?? '',
                headers: buildOpenAICompatibleHeaders({ apiKeyHeader: apiKeyHeader ?? AUTHORIZATION_HEADER, apiKey: apiKey ?? '', defaultHeaders, extraHeaders: options.extraHeaders }),
                ...observed,
            }).embeddingModel(modelId)
            return { model, providerOptions: {} }
        }
        case AIProviderName.LITELLM:
            return { model: litellm.createEmbeddingModel({ credentials, modelId, onOutcome: options.onOutcome, extraHeaders: options.extraHeaders }), providerOptions: {} }
        case AIProviderName.VERCEL_GATEWAY:
            return { model: vercelGateway.createEmbeddingModel({ credentials, modelId, onOutcome: options.onOutcome }), providerOptions: OPENAI_EMBEDDING_PROVIDER_OPTIONS }
        case AIProviderName.CLOUDFLARE_GATEWAY: {
            const model = createCloudflareGatewayEmbeddingModel({ credentials, modelId, onOutcome: options.onOutcome })
            return isNil(model) ? undefined : { model, providerOptions: OPENAI_EMBEDDING_PROVIDER_OPTIONS }
        }
        case AIProviderName.ANTHROPIC:
        case AIProviderName.BEDROCK:
        case AIProviderName.VERTEX:
        case AIProviderName.MISTRAL:
        case AIProviderName.XAI:
        case AIProviderName.DEEPSEEK:
        case AIProviderName.ZAI:
        case AIProviderName.QWEN:
        case AIProviderName.MINIMAX:
        case AIProviderName.MOONSHOT:
        case AIProviderName.META:
        case AIProviderName.NVIDIA:
        case AIProviderName.COHERE:
            return undefined
        default: {
            const exhaustiveCheck: never = credentials
            throw new Error(`Unsupported provider: ${exhaustiveCheck}`)
        }
    }
}

const AUTHORIZATION_HEADER = 'authorization'
const EMBEDDING_REPORTS_WHAT_IT_COST = { extraBody: { usage: { include: true } } } as const

export const EMBEDDING_DIMENSIONS = 768

const OPENAI_EMBEDDING_PROVIDER_OPTIONS: SharedV3ProviderOptions = {
    openai: { dimensions: EMBEDDING_DIMENSIONS },
}

const OPENROUTER_EMBEDDING_PROVIDER_OPTIONS: SharedV3ProviderOptions = {
    openrouter: { dimensions: EMBEDDING_DIMENSIONS },
    openai: { dimensions: EMBEDDING_DIMENSIONS },
}

export type ProviderEmbeddingModel = {
    model: EmbeddingModel
    providerOptions: SharedV3ProviderOptions
}

export type CreateEmbeddingModelParams = {
    credentials: AiProviderCredentials
    modelId: string
    options?: {
        onOutcome?: ProviderOutcomeReporter
        extraHeaders?: Record<string, string>
    }
}
