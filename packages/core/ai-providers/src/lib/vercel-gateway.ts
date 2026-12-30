import { AIProviderName, AiProviderCredentials, isNil, observedProviderFetch, ProviderOutcomeReporter, spreadIfDefined } from '@activepieces/core-utils'
import { createGateway, EmbeddingModel, ImageModel, LanguageModel } from 'ai'

function createVercelGatewayLanguageModel({ credentials, modelId, onOutcome }: VercelGatewayModelParams): LanguageModel {
    return vercelGatewayClient({ credentials, onOutcome }).languageModel(modelId)
}

function createVercelGatewayImageModel({ credentials, modelId, onOutcome }: VercelGatewayModelParams): ImageModel {
    return vercelGatewayClient({ credentials, onOutcome }).imageModel(modelId)
}

function createVercelGatewayEmbeddingModel({ credentials, modelId, onOutcome }: VercelGatewayModelParams): EmbeddingModel {
    return vercelGatewayClient({ credentials, onOutcome }).embeddingModel(modelId)
}

function vercelGatewayClient({ credentials, onOutcome }: Omit<VercelGatewayModelParams, 'modelId'>): ReturnType<typeof createGateway> {
    const { apiKey } = credentials.auth
    if (isNil(apiKey) || apiKey.length === 0) {
        throw new Error('The Vercel AI Gateway key has no API key')
    }
    return createGateway({ apiKey, ...spreadIfDefined('fetch', observedProviderFetch(onOutcome)) })
}

export const vercelGateway = {
    createLanguageModel: createVercelGatewayLanguageModel,
    createImageModel: createVercelGatewayImageModel,
    createEmbeddingModel: createVercelGatewayEmbeddingModel,
}

type VercelGatewayModelParams = {
    credentials: Extract<AiProviderCredentials, { provider: AIProviderName.VERCEL_GATEWAY }>
    modelId: string
    onOutcome?: ProviderOutcomeReporter
}
