import { AIProviderAuthConfig, AIProviderConfig, AIProviderModel, AIProviderSuggestedModel, AIProviderTestModelResult } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'

export const MODEL_LIST_TIMEOUT_MS = 15_000

export type AIProviderStrategy<T extends AIProviderAuthConfig, C extends AIProviderConfig> = {
    name: string
    modelIdsAreCustomerNamed?: boolean
    validationSkipsModelEndpoint?: boolean
    listModels(authConfig: T, config: C): Promise<AIProviderModel[]>
    suggestModels?(authConfig: T, config: C): Promise<AIProviderSuggestedModel[]>
    validateConnection(authConfig: T, config: C, log: FastifyBaseLogger): Promise<void>
    checkConnection?(authConfig: T, config: C): Promise<void>
    testModel?(params: { authConfig: T, config: C, modelId: string }): Promise<AIProviderTestModelResult>
    syncModels?(params: { authConfig: T, config: C, mode: ModelSyncMode }): Promise<C>
}

export type ModelSyncMode = 'save' | 'refresh'
