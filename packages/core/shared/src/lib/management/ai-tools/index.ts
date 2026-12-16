import { BaseModelSchema } from '@activepieces/core-utils'
import { z } from 'zod'
import { formErrors } from '../../form-errors'

export enum AiToolCapability {
    WEB_SEARCH = 'WEB_SEARCH',
    WEB_SCRAPING = 'WEB_SCRAPING',
    IMAGE_GENERATION = 'IMAGE_GENERATION',
    EMBEDDINGS = 'EMBEDDINGS',
}

export enum AiToolProvider {
    TAVILY = 'tavily',
    FIRECRAWL = 'firecrawl',
    APIFY = 'apify',
    FAL = 'fal',
    SEARXNG = 'searxng',
    AI_PROVIDER = 'ai_provider',
}

export const AiToolAuthConfig = z.object({
    apiKey: z.string().min(1, formErrors.required),
})
export type AiToolAuthConfig = z.infer<typeof AiToolAuthConfig>

export const AiToolProviderConfig = z.record(z.string(), z.unknown())
export type AiToolProviderConfig = z.infer<typeof AiToolProviderConfig>

export const AiProviderToolConfig = z.object({
    aiProviderId: z.string().min(1, formErrors.required),
    modelId: z.string().min(1, formErrors.required).optional(),
})
export type AiProviderToolConfig = z.infer<typeof AiProviderToolConfig>

export const AiToolConfig = z.object({
    ...BaseModelSchema,
    platformId: z.string(),
    capability: z.enum(AiToolCapability),
    provider: z.enum(AiToolProvider),
    config: AiToolProviderConfig.nullable(),
    enabled: z.boolean(),
})
export type AiToolConfig = z.infer<typeof AiToolConfig>

export const AiToolConfigWithoutSensitiveData = z.object({
    id: z.string(),
    capability: z.enum(AiToolCapability),
    provider: z.enum(AiToolProvider),
    config: AiToolProviderConfig.nullable(),
    enabled: z.boolean(),
    isDefault: z.boolean(),
    hasApiKey: z.boolean(),
})
export type AiToolConfigWithoutSensitiveData = z.infer<typeof AiToolConfigWithoutSensitiveData>

export const ListAiToolConfigsRequest = z.object({
    include: z.enum(['saved']).optional(),
})
export type ListAiToolConfigsRequest = z.infer<typeof ListAiToolConfigsRequest>

export const CreateAiToolConfigRequest = z.object({
    capability: z.enum(AiToolCapability),
    provider: z.enum(AiToolProvider),
    auth: AiToolAuthConfig.optional(),
    config: AiToolProviderConfig.optional(),
    enabled: z.boolean().optional(),
})
export type CreateAiToolConfigRequest = z.infer<typeof CreateAiToolConfigRequest>

export const UpdateAiToolConfigRequest = z.object({
    provider: z.enum(AiToolProvider).optional(),
    auth: AiToolAuthConfig.optional(),
    config: AiToolProviderConfig.optional(),
    enabled: z.boolean().optional(),
})
export type UpdateAiToolConfigRequest = z.infer<typeof UpdateAiToolConfigRequest>

export const ResolvedAiTool = z.object({
    provider: z.enum(AiToolProvider),
    apiKey: z.string().optional(),
    config: AiToolProviderConfig.optional(),
})
export type ResolvedAiTool = z.infer<typeof ResolvedAiTool>

export const GetEnabledAiToolsResponse = z.object({
    webSearch: ResolvedAiTool.optional(),
    webScraping: ResolvedAiTool.optional(),
    imageGeneration: ResolvedAiTool.optional(),
})
export type GetEnabledAiToolsResponse = z.infer<typeof GetEnabledAiToolsResponse>

export type AiProviderToolChoices = {
    webSearch?: AiProviderToolConfig
    imageGeneration?: AiProviderToolConfig
    embeddings?: AiProviderToolConfig
}

export function isAiToolService(provider: string): provider is AiToolService {
    return Object.hasOwn(AI_TOOL_SERVICES, provider)
}

export type AiToolService = Exclude<AiToolProvider, AiToolProvider.AI_PROVIDER>

export type AiToolServiceSpec = {
    name: string
    capability: AiToolCapability
    keyOptional?: boolean
    baseUrl?: boolean
}

export const AI_TOOL_SERVICES: Record<AiToolService, AiToolServiceSpec> = {
    [AiToolProvider.TAVILY]: { name: 'Tavily', capability: AiToolCapability.WEB_SEARCH },
    [AiToolProvider.FIRECRAWL]: { name: 'Firecrawl', capability: AiToolCapability.WEB_SCRAPING },
    [AiToolProvider.APIFY]: { name: 'Apify', capability: AiToolCapability.WEB_SCRAPING },
    [AiToolProvider.FAL]: { name: 'fal.ai', capability: AiToolCapability.IMAGE_GENERATION },
    [AiToolProvider.SEARXNG]: { name: 'SearXNG', capability: AiToolCapability.WEB_SEARCH, keyOptional: true, baseUrl: true },
}

export const AiToolServiceConfig = z.object({
    baseUrl: z.url({ protocol: /^https?$/, abort: true }).refine((url) => {
        const { username, password } = new URL(url)
        return username === '' && password === ''
    }),
})
export type AiToolServiceConfig = z.infer<typeof AiToolServiceConfig>
