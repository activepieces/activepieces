import { AIProviderName, AiUsageEnvironment, AiUsageOrigin } from '@activepieces/core-utils'
import { BrowserProvider } from '@activepieces/shared'
import { z } from 'zod'

const ID_MAX = 21
const MODEL_ID_MAX = 255

const nullableId = z.string().max(ID_MAX).nullish().transform((value) => value ?? null)
const counter = z.number().finite().nonnegative()
const tokenCounter = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)

export const AiUsageBlock = z.object({
    v: z.literal(1),
    platformId: z.string().min(1).max(ID_MAX),
    origin: z.enum(AiUsageOrigin),
    environment: z.enum(AiUsageEnvironment),
    projectId: nullableId,
    flowId: nullableId,
    agentId: nullableId,
    userId: nullableId,
    runId: nullableId,
    provider: z.union([z.enum(AIProviderName), z.enum(BrowserProvider)]),
    providerConfigId: nullableId,
    modelId: z.string().min(1).max(MODEL_ID_MAX),
    inputTokens: tokenCounter,
    outputTokens: tokenCounter,
    cacheReadTokens: tokenCounter,
    cacheWriteTokens: tokenCounter,
    reasoningTokens: tokenCounter,
    reportedCostUsd: counter,
    estimatedCostUsd: counter,
    managedCredits: counter,
    unpriced: z.boolean(),
})
export type AiUsageBlock = z.infer<typeof AiUsageBlock>
