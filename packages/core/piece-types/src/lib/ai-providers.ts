import { AiProviderCredentials, AIProviderName, isNil, unique } from '@activepieces/core-utils'
import * as z from 'zod/mini'

export enum AIProviderModelType {
    IMAGE = 'image',
    TEXT = 'text',
    EMBEDDING = 'embedding',
}

export const BaseAIProviderAuthConfig = z.object({
    apiKey: z.string(),
})
export type BaseAIProviderAuthConfig = z.infer<typeof BaseAIProviderAuthConfig>

const AnthropicProviderAuthConfig = BaseAIProviderAuthConfig
const ActivePiecesProviderAuthConfig = z.object({
    apiKey: z.string(),
    apiKeyHash: z.string(),
})
const OpenAICompatibleProviderAuthConfig = BaseAIProviderAuthConfig
const CloudflareGatewayProviderAuthConfig = BaseAIProviderAuthConfig
const AzureProviderAuthConfig = BaseAIProviderAuthConfig
const GoogleProviderAuthConfig = BaseAIProviderAuthConfig
const OpenAIProviderAuthConfig = BaseAIProviderAuthConfig
const OpenRouterProviderAuthConfig = BaseAIProviderAuthConfig
const MistralProviderAuthConfig = BaseAIProviderAuthConfig

export const VertexProviderAuthConfig = z.object({
    serviceAccountJson: z.string().check(z.minLength(1)),
})
export type VertexProviderAuthConfig = z.infer<typeof VertexProviderAuthConfig>

export const BedrockProviderAuthConfig = z.object({
    accessKeyId: z.string().check(z.minLength(1)),
    secretAccessKey: z.string().check(z.minLength(1)),
    sessionToken: z.optional(z.string()),
})
export type BedrockProviderAuthConfig = z.infer<typeof BedrockProviderAuthConfig>

const AnthropicProviderConfig = z.object({})
const ActivePiecesProviderConfig = z.object({})
const GoogleProviderConfig = z.object({})
const OpenAIProviderConfig = z.object({})
const OpenRouterProviderConfig = z.object({})
const MistralProviderConfig = z.object({})

export const ProviderModelConfig = z.object({
    modelId: z.string(),
    modelName: z.string(),
    modelType: z.enum(AIProviderModelType),
    discovered: z.optional(z.boolean()),
    metadata: z.optional(z.object({
        contextTokens: z.optional(z.number()),
        maxOutputTokens: z.optional(z.number()),
        releaseDate: z.optional(z.string()),
        inputCostPerMillionTokens: z.optional(z.number()),
        outputCostPerMillionTokens: z.optional(z.number()),
        cacheReadCostPerMillionTokens: z.optional(z.number()),
        cacheWriteCostPerMillionTokens: z.optional(z.number()),
        supportsToolCalling: z.optional(z.boolean()),
        supportsReasoning: z.optional(z.boolean()),
        supportsVision: z.optional(z.boolean()),
        realModelId: z.optional(z.string()),
    })),
})
export type ProviderModelConfig = z.infer<typeof ProviderModelConfig>

export const OpenAICompatibleProviderConfig = z.object({
    apiKeyHeader: z.string(),
    baseUrl: z.string(),
    models: z.array(ProviderModelConfig),
    defaultHeaders: z.optional(z.record(z.string(), z.string())),
    apiStyle: z.optional(z.enum(['chat', 'responses'])),
})
export type OpenAICompatibleProviderConfig = z.infer<typeof OpenAICompatibleProviderConfig>

export const CloudflareGatewayProviderConfig = z.object({
    accountId: z.string(),
    gatewayId: z.string(),
    models: z.array(ProviderModelConfig),
    vertexProject: z.optional(z.string()),
    vertexRegion: z.optional(z.string()),
})
export type CloudflareGatewayProviderConfig = z.infer<typeof CloudflareGatewayProviderConfig>

export const AzureProviderConfig = z.object({
    resourceName: z.string(),
    apiVersion: z.pipe(
        z.transform((v) => (typeof v === 'string' && v.trim().length === 0 ? undefined : v)),
        z.optional(z.string()),
    ),
})
export type AzureProviderConfig = z.infer<typeof AzureProviderConfig>

export const BedrockProviderConfig = z.object({
    region: z.string().check(z.minLength(1)),
})
export type BedrockProviderConfig = z.infer<typeof BedrockProviderConfig>

export const VertexProviderConfig = z.object({
    project: z.string().check(z.regex(/^[a-z0-9][a-z0-9-]{0,62}$/)),
    region: z.string().check(z.regex(/^[a-z0-9][a-z0-9-]{0,62}$/)),
    models: z.array(ProviderModelConfig),
})
export type VertexProviderConfig = z.infer<typeof VertexProviderConfig>

export const OpenAiCompatibleVendorConfig = z.object({})
export type OpenAiCompatibleVendorConfig = z.infer<typeof OpenAiCompatibleVendorConfig>

export const AIProviderAuthConfig = z.union([
    AnthropicProviderAuthConfig,
    AzureProviderAuthConfig,
    GoogleProviderAuthConfig,
    OpenAIProviderAuthConfig,
    OpenRouterProviderAuthConfig,
    CloudflareGatewayProviderAuthConfig,
    OpenAICompatibleProviderAuthConfig,
    ActivePiecesProviderAuthConfig,
    BedrockProviderAuthConfig,
    VertexProviderAuthConfig,
    MistralProviderAuthConfig,
])
export type AIProviderAuthConfig = z.infer<typeof AIProviderAuthConfig>

// Order matters, put schemas with required fields first, empty ones last. This is to avoid empty objects matching any object.
export const AIProviderConfig = z.union([
    OpenAICompatibleProviderConfig,
    CloudflareGatewayProviderConfig,
    AzureProviderConfig,
    VertexProviderConfig,
    BedrockProviderConfig,
    AnthropicProviderConfig,
    GoogleProviderConfig,
    OpenAIProviderConfig,
    OpenRouterProviderConfig,
    ActivePiecesProviderConfig,
    MistralProviderConfig,
    OpenAiCompatibleVendorConfig,
])
export type AIProviderConfig = z.infer<typeof AIProviderConfig>

export const AIProviderModel = z.object({
    id: z.string(),
    name: z.string(),
    type: z.enum(AIProviderModelType),
})
export type AIProviderModel = z.infer<typeof AIProviderModel>

export const AIProviderWithoutSensitiveData = z.object({
    id: z.string(),
    name: z.string(),
    provider: z.enum(AIProviderName),
    config: AIProviderConfig,
    enabledForChat: z.boolean(),
})
export type AIProviderWithoutSensitiveData = z.infer<typeof AIProviderWithoutSensitiveData>

export const ProjectAIProvider = z.object({
    provider: z.enum(AIProviderName),
    name: z.string(),
    enabledForChat: z.boolean(),
    keys: z.array(z.object({
        id: z.string(),
        name: z.string(),
    })),
})
export type ProjectAIProvider = z.infer<typeof ProjectAIProvider>

export const GetProviderConfigResponse = z.object({
    provider: z.enum(AIProviderName),
    configId: z.string(),
    config: AIProviderConfig,
    auth: AIProviderAuthConfig,
    platformId: z.string(),
})
export type GetProviderConfigResponse = z.infer<typeof GetProviderConfigResponse>

export function splitCloudflareGatewayModelId(modelId: string): {
    provider: 'google-vertex-ai'
    publisher: string
    model: string
} | {
    provider: string
    model: string
    publisher: undefined
} | {
    provider: undefined
    model: string
    publisher: undefined
} {
    const slashIndex = modelId.indexOf('/')
    if (slashIndex === -1) {
        return {
            provider: undefined,
            model: modelId,
            publisher: undefined,
        }
    }
    const provider = modelId.substring(0, slashIndex).trim().toLowerCase()
    const rest = modelId.substring(slashIndex + 1)

    if (provider === 'google-vertex-ai') {
        const secondSlashIndex = rest.indexOf('/')
        if (secondSlashIndex === -1) {
            return {
                provider: undefined,
                model: modelId,
                publisher: undefined,
            }
        }
        return {
            provider: 'google-vertex-ai',
            publisher: rest.substring(0, secondSlashIndex),
            model: rest.substring(secondSlashIndex + 1),
        }
    }

    return {
        provider,
        model: rest,
        publisher: undefined,
    }
}

export function getEffectiveProviderAndModel({
    provider,
    model,
}: {
    provider: string | undefined
    model: string | undefined
}): { provider: string | undefined, model: string | undefined } {
    if (provider !== AIProviderName.CLOUDFLARE_GATEWAY || !model) {
        return { provider, model }
    }
    const split = splitCloudflareGatewayModelId(model)
    const gatewaySubmodelPrefix = (split.provider ?? '').trim().toLowerCase()
    const mapped = CF_GATEWAY_SUBMODEL_TO_PROVIDER[gatewaySubmodelPrefix]
    if (!mapped) {
        return { provider, model }
    }
    return { provider: mapped, model: split.model }
}

const CF_GATEWAY_SUBMODEL_TO_PROVIDER: Record<string, AIProviderName> = {
    openai: AIProviderName.OPENAI,
    anthropic: AIProviderName.ANTHROPIC,
    'google-ai-studio': AIProviderName.GOOGLE,
    'google-vertex-ai': AIProviderName.GOOGLE,
}

const OPENAI_CHAT_MODELS = ['gpt-5.5', 'gpt-5.6-sol', 'gpt-5.6-terra', 'gpt-5.6-luna', 'gpt-5.4-mini', 'gpt-5.4-nano', 'gpt-4.1', 'gpt-4.1-mini'] as const
const ANTHROPIC_CHAT_MODELS = ['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5'] as const
const DEPRECATED_ANTHROPIC_CHAT_MODELS = ['claude-sonnet-4-6', 'claude-opus-4-7', 'claude-haiku-4-5'] as const
const ANTHROPIC_OPENROUTER_CHAT_MODELS = ['claude-sonnet-4.6', 'claude-opus-4.7', 'claude-opus-4.8', 'claude-haiku-4.5'] as const
const GOOGLE_CHAT_MODELS = ['gemini-3.7-flash', 'gemini-3.1-pro-preview', 'gemini-3-flash-preview'] as const
const DEPRECATED_GOOGLE_CHAT_MODELS = ['gemini-2.5-pro', 'gemini-2.5-flash'] as const
const X_AI_OPENROUTER_CHAT_MODELS = ['grok-4.20'] as const

const DEPRECATED_CHAT_MODELS_BY_PROVIDER: Partial<Record<AIProviderName, readonly string[]>> = {
    [AIProviderName.ANTHROPIC]: DEPRECATED_ANTHROPIC_CHAT_MODELS,
    [AIProviderName.GOOGLE]: DEPRECATED_GOOGLE_CHAT_MODELS,
    [AIProviderName.VERTEX]: DEPRECATED_GOOGLE_CHAT_MODELS,
}

const REASONING_OPTIONAL_CHAT_MODELS: readonly string[] = [
    ...ANTHROPIC_OPENROUTER_CHAT_MODELS.map((model) => `${AIProviderName.ANTHROPIC}/${model}`),
    'deepseek/deepseek-v4.1-flash',
]

export const ALLOWED_CHAT_MODELS_BY_PROVIDER: Partial<Record<AIProviderName, readonly string[]>> = {
    [AIProviderName.OPENAI]: OPENAI_CHAT_MODELS,
    [AIProviderName.ANTHROPIC]: ANTHROPIC_CHAT_MODELS,
    [AIProviderName.GOOGLE]: GOOGLE_CHAT_MODELS,
    [AIProviderName.VERTEX]: GOOGLE_CHAT_MODELS,
    [AIProviderName.ACTIVEPIECES]: [
        ...ANTHROPIC_OPENROUTER_CHAT_MODELS.map((m) => `${AIProviderName.ANTHROPIC}/${m}`),
        ...OPENAI_CHAT_MODELS.map((m) => `${AIProviderName.OPENAI}/${m}`),
        ...[...GOOGLE_CHAT_MODELS, ...DEPRECATED_GOOGLE_CHAT_MODELS].map((m) => `${AIProviderName.GOOGLE}/${m}`),
        ...X_AI_OPENROUTER_CHAT_MODELS.map((m) => `x-ai/${m}`),
    ],
}

const CHAT_MODEL_LABELS: Record<string, string> = {
    'gpt-5.5': 'GPT-5.5',
    'gpt-5.6-sol': 'GPT-5.6 Sol',
    'gpt-5.6-terra': 'GPT-5.6 Terra',
    'gpt-5.6-luna': 'GPT-5.6 Luna',
    'gpt-5.4-mini': 'GPT-5.4 mini',
    'gpt-5.4-nano': 'GPT-5.4 nano',
    'gpt-4.1': 'GPT-4.1',
    'gpt-4.1-mini': 'GPT-4.1 mini',
    'claude-sonnet-5-5': 'Claude Sonnet 5.5',
    'claude-opus-5-5': 'Claude Opus 5.5',
    'claude-haiku-5-5': 'Claude Haiku 5.5',
    'claude-sonnet-4-6': 'Claude Sonnet 4.6',
    'claude-opus-4-7': 'Claude Opus 4.7',
    'claude-haiku-4-5': 'Claude Haiku 4.5',
    'gemini-2.5-pro': 'Gemini 2.5 Pro',
    'gemini-2.5-flash': 'Gemini 2.5 Flash',
    'gemini-3.7-flash': 'Gemini 3.7 Flash',
    'gemini-3.1-pro-preview': 'Gemini 3.1 Pro Preview',
    'gemini-3-flash-preview': 'Gemini 3 Flash Preview',
}

function getCuratedChatModels({ provider }: { provider: AIProviderName }): { id: string, label: string }[] | undefined {
    const curatedIds = provider === AIProviderName.ACTIVEPIECES ? undefined : ALLOWED_CHAT_MODELS_BY_PROVIDER[provider]
    if (isNil(curatedIds) || curatedIds.length === 0) {
        return undefined
    }
    return curatedIds.map((id) => ({ id, label: CHAT_MODEL_LABELS[id] ?? id }))
}

function runnableChatModelIds({ provider }: { provider: AIProviderName }): string[] {
    const offered = (getCuratedChatModels({ provider }) ?? []).map((model) => model.id)
    return unique([...offered, ...(DEPRECATED_CHAT_MODELS_BY_PROVIDER[provider] ?? [])])
}

function canDisableReasoning({ modelId }: { modelId: string }): boolean {
    return REASONING_OPTIONAL_CHAT_MODELS.includes(modelId)
}

function managedChatModelIds(): string[] {
    return unique([
        ...ALLOWED_CHAT_MODELS_BY_PROVIDER[AIProviderName.ACTIVEPIECES] ?? [],
        ...ACTIVEPIECES_CHAT_TIERS.map((tier) => tier.modelId),
    ])
}

function isManagedChatModelId({ modelId }: { modelId: string }): boolean {
    return managedChatModelIds().includes(modelId)
}

function curatedChatModelIds(): string[] {
    return unique([
        ...ACTIVEPIECES_CHAT_TIERS.flatMap((tier) => [tier.id, tier.modelId]),
        ...Object.values(ALLOWED_CHAT_MODELS_BY_PROVIDER).flatMap((curatedIds) => curatedIds ?? []),
        ...Object.values(DEPRECATED_CHAT_MODELS_BY_PROVIDER).flatMap((deprecatedIds) => deprecatedIds ?? []),
    ])
}

function isCuratedChatModelId({ modelId }: { modelId: string }): boolean {
    return curatedChatModelIds().includes(modelId)
}

function isChatModelId({ modelId }: { modelId: string }): boolean {
    const baseModelId = fineTuneBaseModelId({ modelId: modelId.trim().toLowerCase() })
    if (NON_CHAT_MODEL_IDS.includes(baseModelId)) {
        return false
    }
    if (NON_CHAT_MODEL_ID_PREFIXES.some((prefix) => baseModelId.startsWith(prefix))) {
        return false
    }
    if (NON_CHAT_MODEL_ID_FRAGMENTS.some((fragment) => baseModelId.includes(fragment))) {
        return false
    }
    const idTokens = baseModelId.split(MODEL_ID_TOKEN_SEPARATOR)
    return !NON_CHAT_MODEL_ID_TOKENS.some((token) => idTokens.includes(token))
}

function fineTuneBaseModelId({ modelId }: { modelId: string }): string {
    if (modelId.startsWith(FINE_TUNE_PREFIX)) {
        return modelId.split(FINE_TUNE_SEGMENT_SEPARATOR)[1] ?? modelId
    }
    const azureFineTuneStart = modelId.indexOf(AZURE_FINE_TUNE_INFIX)
    return azureFineTuneStart > 0 ? modelId.slice(0, azureFineTuneStart) : modelId
}

const FINE_TUNE_PREFIX = 'ft:'

const FINE_TUNE_SEGMENT_SEPARATOR = ':'

const AZURE_FINE_TUNE_INFIX = '.ft-'

const NON_CHAT_MODEL_IDS = ['babbage-002', 'davinci-002', 'sora']

const NON_CHAT_MODEL_ID_PREFIXES = [
    'text-embedding-',
    'text-moderation-',
    'omni-moderation-',
    'tts-',
    'whisper-',
    'dall-e-',
    'sora-',
    'computer-use-',
    'codex-',
    'gpt-image-',
    'chatgpt-image-',
]

const NON_CHAT_MODEL_ID_FRAGMENTS = [
    'realtime',
    'audio',
    'transcribe',
    'whisper',
    'embed',
    'rerank',
    'moderation',
    'speech',
    'voice',
    'guard',
    'safety',
    'reward',
    'parse',
    'clip',
    'detector',
    'calibration',
    'deplot',
]

const NON_CHAT_MODEL_ID_TOKENS = ['tts', 'asr']

const MODEL_ID_TOKEN_SEPARATOR = /[-_.:/]/

const DEFAULT_MAX_CONTEXT_TOKENS = 128_000

const PROVIDER_MAX_CONTEXT_TOKENS: Partial<Record<AIProviderName, number>> = {
    [AIProviderName.OPENAI]: 128_000,
    [AIProviderName.ANTHROPIC]: 200_000,
    [AIProviderName.GOOGLE]: 1_048_576,
    [AIProviderName.BEDROCK]: 200_000,
    [AIProviderName.VERTEX]: 1_048_576,
    [AIProviderName.AZURE]: 128_000,
    [AIProviderName.OPENROUTER]: 128_000,
    [AIProviderName.VERCEL_GATEWAY]: 128_000,
    [AIProviderName.ACTIVEPIECES]: 200_000,
    [AIProviderName.MISTRAL]: 128_000,
    [AIProviderName.META]: 1_048_576,
}

function getMaxContextTokens({ provider }: { provider: AIProviderName | undefined }): number {
    if (!provider) return DEFAULT_MAX_CONTEXT_TOKENS
    return PROVIDER_MAX_CONTEXT_TOKENS[provider] ?? DEFAULT_MAX_CONTEXT_TOKENS
}

const BUILT_IN_EMBEDDING_MODELS: Partial<Record<AIProviderName, readonly string[]>> = {
    [AIProviderName.OPENAI]: ['text-embedding-3-small', 'text-embedding-3-large'],
    [AIProviderName.GOOGLE]: ['text-embedding-004', 'gemini-embedding-001'],
    [AIProviderName.AZURE]: ['text-embedding-3-small', 'text-embedding-3-large'],
    [AIProviderName.ACTIVEPIECES]: ['text-embedding-3-small'],
    [AIProviderName.OPENROUTER]: ['openai/text-embedding-3-small', 'openai/text-embedding-3-large'],
    [AIProviderName.VERCEL_GATEWAY]: ['openai/text-embedding-3-small', 'openai/text-embedding-3-large'],
}

const TYPED_EMBEDDING_PROVIDERS = new Set<AIProviderName>([AIProviderName.CUSTOM, AIProviderName.LITELLM, AIProviderName.CLOUDFLARE_GATEWAY])

function builtInEmbeddingModels({ provider }: { provider: AIProviderName }): readonly string[] {
    return BUILT_IN_EMBEDDING_MODELS[provider] ?? []
}

function embeddingModelIds({ provider, config }: { provider: AIProviderName, config: AIProviderConfig | AiProviderCredentials['config'] }): string[] {
    const typed = TYPED_EMBEDDING_PROVIDERS.has(provider) && 'models' in config ? (config.models ?? []).filter((model) => model.modelType === AIProviderModelType.EMBEDDING && canEmbedTypedModel({ provider, modelId: model.modelId })).map((model) => model.modelId) : []
    return [...builtInEmbeddingModels({ provider }), ...typed]
}

function canEmbedTypedModel({ provider, modelId }: { provider: AIProviderName, modelId: string }): boolean {
    return provider !== AIProviderName.CLOUDFLARE_GATEWAY || splitCloudflareGatewayModelId(modelId).provider === 'openai'
}

const WEB_SEARCH_MODE_BY_PROVIDER: Partial<Record<AIProviderName, AIWebSearchMode>> = {
    [AIProviderName.ANTHROPIC]: 'native',
    [AIProviderName.GOOGLE]: 'native',
    [AIProviderName.OPENAI]: 'native',
    [AIProviderName.OPENROUTER]: 'plugin',
    [AIProviderName.ACTIVEPIECES]: 'plugin',
}

const NO_IMAGE_GENERATION_PROVIDERS = new Set<AIProviderName>([
    AIProviderName.ANTHROPIC,
    AIProviderName.MISTRAL,
    AIProviderName.XAI,
    AIProviderName.DEEPSEEK,
    AIProviderName.ZAI,
    AIProviderName.QWEN,
    AIProviderName.MINIMAX,
    AIProviderName.MOONSHOT,
    AIProviderName.META,
    AIProviderName.NVIDIA,
    AIProviderName.COHERE,
])

export const OPENAI_COMPATIBLE_VENDOR_BASE_URLS: Record<OpenAiCompatibleVendor, string> = {
    [AIProviderName.XAI]: 'https://api.x.ai/v1',
    [AIProviderName.DEEPSEEK]: 'https://api.deepseek.com/v1',
    [AIProviderName.ZAI]: 'https://api.z.ai/api/paas/v4',
    [AIProviderName.QWEN]: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
    [AIProviderName.MINIMAX]: 'https://api.minimax.io/v1',
    [AIProviderName.MOONSHOT]: 'https://api.moonshot.ai/v1',
    [AIProviderName.META]: 'https://api.meta.ai/v1',
    [AIProviderName.NVIDIA]: 'https://integrate.api.nvidia.com/v1',
}

function buildProviderCapabilities(provider: AIProviderName): AIProviderCapabilities {
    return {
        chatModels: ALLOWED_CHAT_MODELS_BY_PROVIDER[provider],
        maxContextTokens: getMaxContextTokens({ provider }),
        supportsEmbedding: builtInEmbeddingModels({ provider }).length > 0 || TYPED_EMBEDDING_PROVIDERS.has(provider),
        typedEmbeddingModels: TYPED_EMBEDDING_PROVIDERS.has(provider),
        supportsImageGeneration: !NO_IMAGE_GENERATION_PROVIDERS.has(provider),
        defaultImageModel: DEFAULT_IMAGE_MODELS[provider],
        webSearch: WEB_SEARCH_MODE_BY_PROVIDER[provider],
    }
}

export const ACTIVEPIECES_CHAT_TIERS = [
    { id: 'fast', label: 'Fast', modelId: 'anthropic/claude-haiku-4.5', nativeModelId: 'claude-haiku-4-5', thinkingBudget: 5_000 },
    { id: 'smart', label: 'Expert', modelId: 'anthropic/claude-sonnet-4.6', nativeModelId: 'claude-sonnet-4-6', thinkingBudget: 10_000 },
    { id: 'premium', label: 'Heavy', modelId: 'anthropic/claude-opus-4.8', nativeModelId: 'claude-opus-4-7', thinkingBudget: 20_000 },
] as const

export const DEFAULT_CHAT_TIER_ID = 'smart' as const

export type ActivepiecesChatTier = typeof ACTIVEPIECES_CHAT_TIERS[number]

export const ACTIVEPIECES_IMAGE_TIERS = [
    { id: 'fast', label: 'Fast', modelId: 'google/gemini-3.1-flash-lite-image' },
    { id: 'smart', label: 'Expert', modelId: 'google/gemini-3.1-flash-image' },
    { id: 'premium', label: 'Heavy', modelId: 'google/gemini-3-pro-image' },
] as const

export type ActivepiecesImageTier = typeof ACTIVEPIECES_IMAGE_TIERS[number]

const DEFAULT_IMAGE_MODELS: Partial<Record<AIProviderName, string>> = {
    [AIProviderName.ACTIVEPIECES]: ACTIVEPIECES_IMAGE_TIERS[0].modelId,
    [AIProviderName.OPENROUTER]: 'google/gemini-3.1-flash-lite-image',
    [AIProviderName.VERCEL_GATEWAY]: 'google/gemini-3.1-flash-lite-image',
    [AIProviderName.OPENAI]: 'gpt-image-1.5',
    [AIProviderName.GOOGLE]: 'gemini-3.1-flash-image',
}

export const AI_PROVIDER_CAPABILITIES: Record<AIProviderName, AIProviderCapabilities> = {
    [AIProviderName.OPENAI]: buildProviderCapabilities(AIProviderName.OPENAI),
    [AIProviderName.ANTHROPIC]: buildProviderCapabilities(AIProviderName.ANTHROPIC),
    [AIProviderName.OPENROUTER]: buildProviderCapabilities(AIProviderName.OPENROUTER),
    [AIProviderName.AZURE]: buildProviderCapabilities(AIProviderName.AZURE),
    [AIProviderName.GOOGLE]: buildProviderCapabilities(AIProviderName.GOOGLE),
    [AIProviderName.CLOUDFLARE_GATEWAY]: buildProviderCapabilities(AIProviderName.CLOUDFLARE_GATEWAY),
    [AIProviderName.CUSTOM]: buildProviderCapabilities(AIProviderName.CUSTOM),
    [AIProviderName.BEDROCK]: buildProviderCapabilities(AIProviderName.BEDROCK),
    [AIProviderName.VERTEX]: buildProviderCapabilities(AIProviderName.VERTEX),
    [AIProviderName.MISTRAL]: buildProviderCapabilities(AIProviderName.MISTRAL),
    [AIProviderName.ACTIVEPIECES]: buildProviderCapabilities(AIProviderName.ACTIVEPIECES),
    [AIProviderName.XAI]: buildProviderCapabilities(AIProviderName.XAI),
    [AIProviderName.DEEPSEEK]: buildProviderCapabilities(AIProviderName.DEEPSEEK),
    [AIProviderName.ZAI]: buildProviderCapabilities(AIProviderName.ZAI),
    [AIProviderName.QWEN]: buildProviderCapabilities(AIProviderName.QWEN),
    [AIProviderName.MINIMAX]: buildProviderCapabilities(AIProviderName.MINIMAX),
    [AIProviderName.MOONSHOT]: buildProviderCapabilities(AIProviderName.MOONSHOT),
    [AIProviderName.META]: buildProviderCapabilities(AIProviderName.META),
    [AIProviderName.NVIDIA]: buildProviderCapabilities(AIProviderName.NVIDIA),
    [AIProviderName.COHERE]: buildProviderCapabilities(AIProviderName.COHERE),
    [AIProviderName.LITELLM]: buildProviderCapabilities(AIProviderName.LITELLM),
    [AIProviderName.VERCEL_GATEWAY]: buildProviderCapabilities(AIProviderName.VERCEL_GATEWAY),
}

export const aiProviderUtils = {
    getMaxContextTokens,
    getCuratedChatModels,
    runnableChatModelIds,
    isCuratedChatModelId,
    managedChatModelIds,
    isManagedChatModelId,
    canDisableReasoning,
    isChatModelId,
    builtInEmbeddingModels,
    embeddingModelIds,
}

export const AI_PROVIDER_ENTITY_TYPES = {
    provider: 'AIProvider',
    chatProvider: 'ChatAiProvider',
} as const

export type AIWebSearchMode = 'native' | 'plugin'

export type OpenAiCompatibleVendor =
    | AIProviderName.XAI
    | AIProviderName.DEEPSEEK
    | AIProviderName.ZAI
    | AIProviderName.QWEN
    | AIProviderName.MINIMAX
    | AIProviderName.MOONSHOT
    | AIProviderName.META
    | AIProviderName.NVIDIA

export type AIProviderCapabilities = {
    chatModels?: readonly string[] | undefined
    maxContextTokens: number
    supportsEmbedding: boolean
    typedEmbeddingModels: boolean
    supportsImageGeneration: boolean
    defaultImageModel: string | undefined
    webSearch: AIWebSearchMode | undefined
}
