import { AIProviderName } from '@activepieces/core-utils'
import { AIProviderAuthConfig, AIProviderConfig } from '@activepieces/shared'
import { AIProviderStrategy } from './ai-provider'
import { anthropicProvider } from './anthropic-provider'
import { azureProvider } from './azure-provider'
import { bedrockProvider } from './bedrock-provider'
import { cloudflareGatewayProvider } from './cloudflare-gateway-provider'
import { cohereProvider } from './cohere-provider'
import { googleProvider } from './google-provider'
import { mistralProvider } from './mistral-provider'
import { litellmProvider, openAICompatibleProvider } from './openai-compatible-gateway-provider'
import { openAiCompatibleVendor } from './openai-compatible-vendor'
import { openaiProvider } from './openai-provider'
import { openRouterProvider } from './openrouter-provider'
import { vercelGatewayProvider } from './vercel-gateway-provider'
import { vertexProvider } from './vertex-provider'

export const aiProviders: Record<AIProviderName, AIProviderStrategy<AIProviderAuthConfig, AIProviderConfig>> = {
    [AIProviderName.OPENAI]: openaiProvider,
    [AIProviderName.ANTHROPIC]: anthropicProvider,
    [AIProviderName.OPENROUTER]: openRouterProvider,
    [AIProviderName.AZURE]: azureProvider,
    [AIProviderName.GOOGLE]: googleProvider,
    [AIProviderName.CLOUDFLARE_GATEWAY]: cloudflareGatewayProvider,
    [AIProviderName.CUSTOM]: openAICompatibleProvider,
    [AIProviderName.LITELLM]: litellmProvider,
    [AIProviderName.BEDROCK]: bedrockProvider,
    [AIProviderName.VERTEX]: vertexProvider,
    [AIProviderName.MISTRAL]: mistralProvider,
    [AIProviderName.XAI]: openAiCompatibleVendor({ name: 'xAI', provider: AIProviderName.XAI }),
    [AIProviderName.DEEPSEEK]: openAiCompatibleVendor({ name: 'DeepSeek', provider: AIProviderName.DEEPSEEK }),
    [AIProviderName.ZAI]: openAiCompatibleVendor({ name: 'Z.ai', provider: AIProviderName.ZAI }),
    [AIProviderName.QWEN]: openAiCompatibleVendor({ name: 'Qwen', provider: AIProviderName.QWEN }),
    [AIProviderName.MINIMAX]: openAiCompatibleVendor({ name: 'MiniMax', provider: AIProviderName.MINIMAX }),
    [AIProviderName.MOONSHOT]: openAiCompatibleVendor({ name: 'Moonshot AI', provider: AIProviderName.MOONSHOT }),
    [AIProviderName.META]: openAiCompatibleVendor({ name: 'Meta', provider: AIProviderName.META }),
    [AIProviderName.NVIDIA]: openAiCompatibleVendor({ name: 'NVIDIA', provider: AIProviderName.NVIDIA }),
    [AIProviderName.COHERE]: cohereProvider,
    [AIProviderName.VERCEL_GATEWAY]: vercelGatewayProvider,
    [AIProviderName.ACTIVEPIECES]: {
        ...openRouterProvider,
        name: 'Activepieces',
        async validateConnection(_authConfig, _config, _log): Promise<void> {
            // Activepieces provider is managed internally, no external validation needed
        },
    },
}

export { AIProviderStrategy } from './ai-provider'
