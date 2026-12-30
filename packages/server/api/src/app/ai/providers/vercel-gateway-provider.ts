import { safeHttp } from '@activepieces/server-utils'
import { AIProviderModel, AIProviderModelType, BaseAIProviderAuthConfig, isNil, OpenAiCompatibleVendorConfig } from '@activepieces/shared'
import { AIProviderStrategy, MODEL_LIST_TIMEOUT_MS } from './ai-provider'

export const vercelGatewayProvider: AIProviderStrategy<BaseAIProviderAuthConfig, OpenAiCompatibleVendorConfig> = {
    name: 'Vercel AI Gateway',
    async validateConnection(authConfig: BaseAIProviderAuthConfig): Promise<void> {
        await safeHttp.axios.get(`${VERCEL_GATEWAY_URL}/v1/credits`, {
            timeout: MODEL_LIST_TIMEOUT_MS,
            headers: { Authorization: `Bearer ${authConfig.apiKey}` },
        })
    },
    async listModels(): Promise<AIProviderModel[]> {
        const response = await safeHttp.axios.get<{ data?: VercelGatewayModel[] }>(`${VERCEL_GATEWAY_URL}/v1/models`, {
            timeout: MODEL_LIST_TIMEOUT_MS,
            maxContentLength: MAX_MODELS_RESPONSE_BYTES,
        })
        return (response.data.data ?? []).flatMap((model) => {
            const type = modelTypeOf(model)
            return isNil(type) ? [] : [{ id: model.id, name: model.name ?? model.id, type }]
        })
    },
}

function modelTypeOf(model: VercelGatewayModel): AIProviderModelType | undefined {
    if (model.type === 'image') {
        return AIProviderModelType.IMAGE
    }
    if (model.type !== 'language') {
        return undefined
    }
    return model.modalities?.output?.includes('image') ? AIProviderModelType.IMAGE : AIProviderModelType.TEXT
}

const VERCEL_GATEWAY_URL = 'https://ai-gateway.vercel.sh'

const MAX_MODELS_RESPONSE_BYTES = 10 * 1024 * 1024

type VercelGatewayModel = {
    id: string
    name?: string
    type?: string
    modalities?: {
        output?: string[]
    }
}
