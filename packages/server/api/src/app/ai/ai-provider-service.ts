import { ActivepiecesError, AiProviderKeyStatus, AIProviderName, apId, classifyProviderOutcome, ErrorCode, isNil, PlatformId, ProviderOutcomeSignal, spreadIfDefined, toProviderOutcomeSignal, tryCatch, unique } from '@activepieces/core-utils'
import { modelCatalog, modelTierCatalog } from '@activepieces/server-utils'
import { ActivePiecesProviderAuthConfig, AI_PROVIDER_ENTITY_TYPES, AIProviderAuthConfig, AIProviderConfig, aiProviderCredentials, AIProviderModel, AIProviderModelType, AiProviderProjectScope, AiProviderToolConfig, aiProviderUtils, AIProviderWithoutSensitiveData, AiToolCapability, AiToolProvider, CreateAIProviderRequest, GetProviderConfigResponse, ProjectAIProvider, SelfServeTrialState, UpdateAIProviderRequest } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import cron from 'node-cron'
import { EntityManager, FindOptionsWhere, Not } from 'typeorm'
import { repoFactory } from '../core/db/repo-factory'
import { transaction } from '../core/db/transaction'
import { getAiProviderConfirmKey, getAiProviderUpdateLockKey, getManagedAiProviderKeyLockKey } from '../database/redis/keys'
import { distributedLock, distributedStore } from '../database/redis-connections'
import { openRouterApi } from '../ee/platform/platform-plan/openrouter/openrouter-api'
import { flagService } from '../flags/flag.service'
import { EncryptedObject, encryptUtils } from '../helper/encryption'
import { sleep } from '../helper/sleep'
import { system } from '../helper/system/system'
import { AppSystemProp } from '../helper/system/system-props'
import { billingProvider } from '../platform/billing-provider'
import { platformConfigurationService } from '../platform/platform-configuration.service'
import { platformService } from '../platform/platform.service'
import { aiKeyScope, ProviderScope } from './ai-key-scope'
import { AIProviderEntity, AIProviderSchema } from './ai-provider-entity'
import { aiProviderHealth } from './ai-provider-health'
import { AiToolConfigEntity } from './ai-tool-config-entity'
import { aiUsageHooks } from './ai-usage-hooks'
import { platformModelTierService } from './platform-model-tier-service'
import { aiProviders } from './providers'
import { ModelSyncMode } from './providers/ai-provider'

const aiProviderRepo = repoFactory<AIProviderSchema>(AIProviderEntity)

const modelsCache = new Map<string, AIProviderModel[]>()

const MANAGED_OPENROUTER_KEY_MONTHLY_LIMIT_USD = 500
const MANAGED_OPENROUTER_KEY_LIMIT_RESET = 'monthly'
const MANAGED_OPENROUTER_KEY_LOCK_TIMEOUT_SECONDS = 60
const KEY_UPDATE_LOCK_TIMEOUT_SECONDS = 60
const MANAGED_OPENROUTER_KEY_LIVE_WAIT_MS = 30_000
const MANAGED_OPENROUTER_KEY_LIVE_POLL_MS = 1_000
const MANAGED_OPENROUTER_KEY_LIVE_PASSES_IN_A_ROW = 3
const MANAGEMENT_KEY_VISIBLE_PREFIX_LENGTH = 12
const MANAGEMENT_KEY_VISIBLE_SUFFIX_LENGTH = 3

// A passing check must not lock out the next real failure, so the claim is a floor between
// checks rather than a window that swallows them. A confirmed failure needs no floor: the row
// stops being active, and only an active key asks for confirmation.
const CONFIRM_MIN_INTERVAL_SECONDS = 10

export const aiProviderService = (log: FastifyBaseLogger) => ({
    async setup(): Promise<void> {
        await modelTierCatalog.warmUp()
        cron.schedule('0 0 * * *', () => {
            log.info('Clearing AI provider models cache')
            modelsCache.clear()
        })
    },

    async listConfigs(platformId: PlatformId): Promise<AIProviderWithoutSensitiveData[]> {
        const rows = await listVisibleRows({ platformId, log })
        const chatRowId = pickChatRow(rows)?.id
        return rows.map((row) => toConfigResponse({ row, enabledForChat: row.id === chatRowId }))
    },

    async getConfig({ platformId, configId }: { platformId: PlatformId, configId: string }): Promise<AIProviderWithoutSensitiveData> {
        const rows = await aiProviderRepo().findBy({ platformId })
        const row = rows.find((candidate) => candidate.id === configId)
        if (isNil(row)) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityId: configId, entityType: AI_PROVIDER_ENTITY_TYPES.provider },
            })
        }
        return toConfigResponse({ row, enabledForChat: row.id === pickChatRow(rows)?.id })
    },

    async listForProject({ platformId, projectId }: { platformId: PlatformId, projectId: string }): Promise<ProjectAIProvider[]> {
        const rows = await listVisibleRows({ platformId, log })
        const eligible = rows.filter((row) => aiKeyScope.rowAllowsScope({ row, scope: { type: 'project', projectId } }))
        const ranked = rankRows({ rows: eligible, scope: { type: 'project', projectId } })
        const chatRow = pickChatRow(ranked)
        return unique(ranked.map((row) => row.provider)).map((provider) => {
            const rows = ranked.filter((row) => row.provider === provider)
            return {
                provider,
                name: aiProviders[provider].name,
                enabledForChat: provider === chatRow?.provider,
                keys: rows.map((row) => ({ id: row.id, name: row.displayName })),
            }
        })
    },

    async listModels({ platformId, provider, scope, configId }: { platformId: PlatformId, provider: AIProviderName, scope: ProviderScope, configId?: string }): Promise<AIProviderModel[]> {
        const aiProvider = await resolveRowForScope({ platformId, provider, scope, configId })
        const models = await fetchModels({ aiProvider, platformId, log })
        return aiProvider.modelScope === 'selected'
            ? models.filter((model) => aiProvider.modelIds.includes(model.id))
            : models
    },

    async listKeysForProject({ platformId, projectId }: { platformId: PlatformId, projectId: string }): Promise<ProjectKeyModels[]> {
        const rows = await listVisibleRows({ platformId, log })
        const scope: ProviderScope = { type: 'project', projectId }
        return withModels({ ranked: rankRows({ rows: rows.filter((row) => aiKeyScope.rowAllowsScope({ row, scope })), scope }), platformId, log })
    },

    async listKeysForPlatform({ platformId }: { platformId: PlatformId }): Promise<ProjectKeyModels[]> {
        const rows = await listVisibleRows({ platformId, log })
        return withModels({ ranked: rankRows({ rows, scope: { type: 'platform' } }), platformId, log })
    },

    async markDefaultKey({ manager, platformId, configId }: { manager: EntityManager, platformId: PlatformId, configId: string }): Promise<void> {
        await manager.update(AIProviderEntity, { platformId }, { enabledForChat: false })
        await manager.update(AIProviderEntity, { platformId, id: configId }, { enabledForChat: true })
    },

    async listModelsForConfig({ platformId, configId }: { platformId: PlatformId, configId: string }): Promise<AIProviderModel[]> {
        const aiProvider = await getRowByIdOrThrow({ platformId, configId })
        const models = await fetchModels({ aiProvider, platformId, log })
        return [...models, ...await builtInEmbeddingRows({ aiProvider, listed: models })]
    },

    async suggestModelsForConfig({ platformId, configId }: { platformId: PlatformId, configId: string }): Promise<string[]> {
        const aiProvider = await getRowByIdOrThrow({ platformId, configId })
        const strategy = aiProviders[aiProvider.provider]
        if (isNil(strategy.suggestModels)) {
            return []
        }
        const auth = await decryptRowAuth({ aiProvider, platformId, log })
        const { data, error } = await tryCatch(async () => strategy.suggestModels?.(auth, aiProvider.config))
        if (!isNil(error)) {
            log.warn({ error, providerId: aiProvider.id }, '[aiProviderService#suggestModelsForConfig] could not fetch model suggestions')
            return []
        }
        return data ?? []
    },

    async create(platformId: PlatformId, request: CreateAIProviderRequest): Promise<AIProviderWithoutSensitiveData> {
        if (request.provider === AIProviderName.ACTIVEPIECES) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: 'aiProvider.activepiecesIsManaged' },
            })
        }
        await assertDisplayNameIsFree({ platformId, provider: request.provider, displayName: request.displayName })
        await this.validateProviderCredentials(request.provider, request.auth, request.config)
        const config = await this.syncProviderModels({ provider: request.provider, auth: request.auth, config: request.config, mode: 'save' }) ?? request.config
        const auth = await encryptUtils.encryptObject(request.auth)
        const { saved, isFirstKey } = await transaction(async (manager) => {
            await platformModelTierService.lockPlatform({ manager, platformId })
            const hasDefaultChatModel = !isNil((await platformConfigurationService(log).getOrCreateForPlatform({ platformId })).defaultChatModel)
            const firstKey = !hasDefaultChatModel && !await aiProviderRepo(manager).existsBy({ platformId, provider: Not(AIProviderName.ACTIVEPIECES) })
            if (firstKey) {
                await aiProviderRepo(manager).update({ platformId }, { enabledForChat: false })
            }
            const row = await aiProviderRepo(manager).save({
                id: apId(),
                enabledForChat: firstKey,
                auth,
                config,
                provider: request.provider,
                displayName: request.displayName,
                platformId,
                modelScope: 'all',
                modelIds: [],
                projectScope: 'all',
                projectIds: [],
                status: 'active',
                statusReason: null,
                statusUpdated: new Date().toISOString(),
            })
            return { saved: row, isFirstKey: firstKey }
        })
        return toConfigResponse({ row: saved, enabledForChat: isFirstKey })
    },
    async assertCanUpdate({ platformId, providerId, request }: { platformId: PlatformId, providerId: string, request: UpdateAIProviderRequest }): Promise<void> {
        const aiProvider = await aiProviderRepo().findOneByOrFail({ platformId, id: providerId })
        await this.assertAiProvidersPlan(platformId)
        await assertDisplayNameIsFree({ platformId, provider: aiProvider.provider, displayName: request.displayName, exceptId: providerId })
        await transaction((manager) => assertKeyKeepsUsers({ manager, platformId, providerId, request }))
    },
    async update(platformId: PlatformId, providerId: string, request: UpdateAIProviderRequest): Promise<void> {
        await withKeyUpdateLock({ providerId, log, fn: () => this.updateKey({ platformId, providerId, request, syncMode: 'save' }) })
    },

    async refreshModels({ platformId, providerId }: { platformId: PlatformId, providerId: string }): Promise<AIProviderModel[]> {
        await withKeyUpdateLock({
            providerId,
            log,
            fn: async () => {
                const aiProvider = await getRowByIdOrThrow({ platformId, configId: providerId })
                if (isNil(aiProviders[aiProvider.provider].syncModels)) {
                    throw new ActivepiecesError({
                        code: ErrorCode.VALIDATION,
                        params: { message: `${aiProviders[aiProvider.provider].name} keys have no model list to refresh` },
                    })
                }
                await this.updateKey({ platformId, providerId, request: { displayName: aiProvider.displayName, config: aiProvider.config }, syncMode: 'refresh' })
            },
        })
        return this.listModelsForConfig({ platformId, configId: providerId })
    },

    async updateKey({ platformId, providerId, request, syncMode }: { platformId: PlatformId, providerId: string, request: UpdateAIProviderRequest, syncMode: ModelSyncMode }): Promise<void> {
        const aiProvider = await aiProviderRepo().findOneBy({
            platformId,
            id: providerId,
        })
        if (isNil(aiProvider)) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityId: providerId, entityType: AI_PROVIDER_ENTITY_TYPES.provider },
            })
        }

        if (aiProvider.provider === AIProviderName.ACTIVEPIECES) {
            if (request.enabledForChat === true) {
                await aiProviderRepo().manager.transaction(async (manager) => {
                    await manager.update(AIProviderEntity, { platformId }, { enabledForChat: false })
                    await manager.update(AIProviderEntity, providerId, { enabledForChat: true })
                })
            }
            return
        }

        await this.assertAiProvidersPlan(platformId)
        await assertDisplayNameIsFree({ platformId, provider: aiProvider.provider, displayName: request.displayName, exceptId: providerId })

        const config = request.config ?? aiProvider.config
        const revalidated = !isNil(request.auth) || !isNil(request.config)
        const auth = revalidated ? request.auth ?? await decryptRowAuth({ aiProvider, platformId, log }) : undefined
        if (!isNil(auth)) {
            await this.validateProviderCredentials(aiProvider.provider, auth, config)
        }
        const nextConfig = isNil(auth)
            ? request.config
            : await this.syncProviderModels({ provider: aiProvider.provider, auth, config, mode: syncMode }) ?? request.config

        const encryptedAuth = !isNil(request.auth) ? await encryptUtils.encryptObject(request.auth) : undefined
        const updates = {
            ...spreadIfDefined('auth', encryptedAuth),
            ...spreadIfDefined('config', nextConfig),
            ...spreadIfDefined('enabledForChat', request.enabledForChat),
            ...spreadIfDefined('modelScope', request.modelScope),
            ...spreadIfDefined('modelIds', request.modelIds),
            ...spreadIfDefined('projectScope', request.projectScope),
            ...spreadIfDefined('projectIds', request.projectIds),
            ...(revalidated ? provedHealthy() : {}),
            displayName: request.displayName,
        }

        const changesModelScope = !isNil(request.modelScope) || !isNil(request.modelIds) || !isNil(aiKeyScope.manualModelIdsOf({ config: nextConfig }))
        await transaction(async (manager) => {
            await platformModelTierService.lockPlatform({ manager, platformId })
            await assertKeyKeepsUsers({ manager, platformId, providerId, request: { ...request, config: nextConfig } })
            if (request.enabledForChat === true) {
                await manager.update(AIProviderEntity, { platformId }, { enabledForChat: false })
            }
            await manager.update(AIProviderEntity, providerId, updates)
            if (changesModelScope || !isNil(request.projectScope) || !isNil(request.projectIds)) {
                const key = await manager.findOneByOrFail(AIProviderEntity, { platformId, id: providerId })
                await aiUsageHooks.get(log).unpinConversationsFromKey({ manager, platformId, configId: providerId, key })
            }
        })
    },

    async getChatProviderName({ platformId, scope }: { platformId: PlatformId, scope: ProviderScope }): Promise<AIProviderName | null> {
        const chatProvider = await findAvailableChatProviderRow({ platformId, scope, log })
        return chatProvider?.provider ?? null
    },

    async getChatKey({ platformId, scope }: { platformId: PlatformId, scope: ProviderScope }): Promise<AIProviderSchema | null> {
        return findAvailableChatProviderRow({ platformId, scope, log })
    },

    async findRunKeyId({ platformId, provider, scope, preferredConfigId, entityManager }: { platformId: PlatformId, provider: AIProviderName, scope: ProviderScope, preferredConfigId?: string, entityManager?: EntityManager }): Promise<string | null> {
        const rows = await aiProviderRepo(entityManager).findBy({ platformId, provider })
        const eligible = rows.filter((row) => aiKeyScope.rowAllowsScope({ row, scope }))
        const preferred = eligible.find((row) => row.id === preferredConfigId)
        return (preferred ?? rankRows({ rows: eligible, scope })[0])?.id ?? null
    },

    async getChatProvider({ platformId, scope }: { platformId: PlatformId, scope: ProviderScope }): Promise<GetProviderConfigResponse | null> {
        const chatProvider = await findAvailableChatProviderRow({ platformId, scope, log })
        if (isNil(chatProvider)) {
            return null
        }
        const auth = await decryptRowAuth({ aiProvider: chatProvider, platformId, log })
        return { ...aiProviderCredentials({ provider: chatProvider.provider, auth, config: chatProvider.config }), configId: chatProvider.id, platformId, modelScope: chatProvider.modelScope, modelIds: chatProvider.modelIds }
    },

    async findCreditsConfig({ platformId, scope }: { platformId: PlatformId, scope: ProviderScope }): Promise<GetProviderConfigResponse | null> {
        const row = (await listVisibleRows({ platformId, log })).find((candidate) => candidate.provider === AIProviderName.ACTIVEPIECES)
        return isNil(row) ? null : this.findKeyConfig({ platformId, configId: row.id, scope })
    },

    async findKeyConfig({ platformId, configId, scope }: { platformId: PlatformId, configId: string, scope: ProviderScope }): Promise<GetProviderConfigResponse | null> {
        const row = await aiProviderRepo().findOneBy({ platformId, id: configId })
        if (isNil(row) || !aiKeyScope.rowAllowsScope({ row, scope })) {
            return null
        }
        if (row.provider === AIProviderName.ACTIVEPIECES && await isActivepiecesAiProviderHidden({ platformId, log })) {
            return null
        }
        return this.configForTierKey({ platformId, key: row })
    },

    async findProviderName({ platformId, configId }: { platformId: PlatformId, configId: string }): Promise<AIProviderName | null> {
        const row = await aiProviderRepo().findOne({ where: { platformId, id: configId }, select: { provider: true } })
        return row?.provider ?? null
    },

    async keyServesScope({ platformId, provider, configId, resolvedFor, target }: { platformId: PlatformId, provider?: AIProviderName, configId?: string, resolvedFor: ProviderScope, target: ProviderScope }): Promise<boolean> {
        const candidates = await findRunKeyCandidates({ platformId, provider, configId, scope: resolvedFor, log })
        return candidates.every((row) => target.type === 'platform'
            ? row.projectScope === 'all'
            : aiKeyScope.rowAllowsScope({ row, scope: target }))
    },

    async exists({ platformId, provider, scope, configId }: { platformId: PlatformId, provider: AIProviderName, scope: ProviderScope, configId?: string }): Promise<boolean> {
        const rows = await aiProviderRepo().findBy({ platformId, provider })
        return rows.some((row) => aiKeyScope.rowAllowsScope({ row, scope }) && (isNil(configId) || row.id === configId))
    },

    async delete(platformId: PlatformId, providerId: string): Promise<void> {
        const deleted = await transaction(async (manager) => {
            await platformModelTierService.removeKeyFromTiers({ manager, platformId, configId: providerId })
            await manager.query(
                'UPDATE "platform_configuration" SET "defaultChatModel" = NULL WHERE "platformId" = $1 AND "defaultChatModel"->>\'providerConfigId\' = $2',
                [platformId, providerId],
            )
            await manager.query(
                'DELETE FROM "ai_tool_config" WHERE "platformId" = $1 AND "provider" = $2 AND "config"->>\'aiProviderId\' = $3',
                [platformId, AiToolProvider.AI_PROVIDER, providerId],
            )
            const row = await deleteRowForUpdate({ manager, where: { platformId, id: providerId } })
            await aiUsageHooks.get(log).unpinConversationsFromKey({ manager, platformId, configId: providerId, key: null })
            return row
        })
        await revokeKeyIfManaged({ row: deleted, log })
    },
    async deleteManagedProvider({ platformId, inSameTransaction }: { platformId: PlatformId, inSameTransaction?: (manager: EntityManager) => Promise<unknown> }): Promise<void> {
        const deleted = await transaction(async (manager) => {
            await lockPlatformForUpdate({ manager, platformId })
            const row = await deleteRowForUpdate({ manager, where: { platformId, provider: AIProviderName.ACTIVEPIECES } })
            if (!isNil(row)) {
                await aiUsageHooks.get(log).unpinConversationsFromKey({ manager, platformId, configId: row.id, key: null })
            }
            await inSameTransaction?.(manager)
            return row
        })
        await revokeKeyIfManaged({ row: deleted, log })
    },
    async recordKeyObservation({ platformId, providerId, signal }: { platformId: PlatformId, providerId: string, signal: ProviderOutcomeSignal }): Promise<void> {
        const status = classifyProviderOutcome(signal)
        if (status === 'no_change') {
            return
        }
        const aiProvider = await aiProviderRepo().findOneBy({ id: providerId, platformId })
        if (isNil(aiProvider)) {
            return
        }
        const demotesHealthyKey = status !== 'active' && aiProvider.status === 'active'
        if (!demotesHealthyKey || aiProvider.provider === AIProviderName.ACTIVEPIECES) {
            await aiProviderHealth(log).record({ platformId, providerId, signal })
            return
        }
        await distributedStore.runOnceWithin(
            getAiProviderConfirmKey(providerId),
            CONFIRM_MIN_INTERVAL_SECONDS,
            () => this.recheck({ platformId, providerId, expectVersion: aiProvider.statusVersion }),
        )
    },

    async confirmReportedOutcome({ platformId, providerId, signal }: { platformId: PlatformId, providerId: string, signal: ProviderOutcomeSignal }): Promise<void> {
        const status = classifyProviderOutcome(signal)
        if (status === 'no_change') {
            return
        }
        const aiProvider = await aiProviderRepo().findOneBy({ id: providerId, platformId })
        if (isNil(aiProvider) || aiProvider.status === status || aiProvider.provider === AIProviderName.ACTIVEPIECES) {
            return
        }
        if (aiProviders[aiProvider.provider].validationSkipsModelEndpoint === true) {
            await aiProviderHealth(log).record({ platformId, providerId, signal, expectVersion: aiProvider.statusVersion })
            return
        }
        await distributedStore.runOnceWithin(
            getAiProviderConfirmKey(providerId),
            CONFIRM_MIN_INTERVAL_SECONDS,
            () => this.recheck({ platformId, providerId, expectVersion: aiProvider.statusVersion }),
        )
    },

    async recheck({ platformId, providerId, expectVersion }: { platformId: PlatformId, providerId: string, expectVersion?: number }): Promise<AiProviderKeyStatus> {
        const aiProvider = await getRowByIdOrThrow({ platformId, configId: providerId })
        if (aiProvider.provider === AIProviderName.ACTIVEPIECES) {
            return aiProvider.status
        }
        const auth = await decryptRowAuth({ aiProvider, platformId, log })
        const { error } = await tryCatch(() => aiProviders[aiProvider.provider].validateConnection(auth, aiProvider.config, log))
        const signal = isNil(error) ? { statusCode: 200 } : toProviderOutcomeSignal(error)
        const recorded = await aiProviderHealth(log).record({ platformId, providerId, signal, throttled: false, expectVersion: expectVersion ?? aiProvider.statusVersion })
        return recorded ?? (await getRowByIdOrThrow({ platformId, configId: providerId })).status
    },

    async validateProviderCredentials(provider: AIProviderName, auth: AIProviderAuthConfig, config: AIProviderConfig): Promise<void> {
        const { error } = await tryCatch(() => aiProviders[provider].validateConnection(auth, config, log))
        if (!isNil(error)) {
            log.error({ error }, '[aiProviderService#validateProviderCredentials] Failed to validate provider credentials')
            throw credentialsError({ provider, error })
        }
    },
    async syncProviderModels({ provider, auth, config, mode }: { provider: AIProviderName, auth: AIProviderAuthConfig, config: AIProviderConfig, mode: ModelSyncMode }): Promise<AIProviderConfig | undefined> {
        const { data, error } = await tryCatch(async () => aiProviders[provider].syncModels?.({ authConfig: auth, config, mode }))
        if (!isNil(error)) {
            log.warn({ error, provider }, '[aiProviderService#syncProviderModels] Could not sync the provider models')
            throw credentialsError({ provider, error })
        }
        return data ?? undefined
    },
    async assertModelAllowed({ platformId, provider, scope, configId, modelId }: { platformId: PlatformId, provider: AIProviderName, scope: ProviderScope, configId?: string, modelId: string }): Promise<void> {
        const aiProvider = await resolveRowForScope({ platformId, provider, scope, configId })
        this.assertKeyAllowsModel({ key: aiProvider, modelId })
    },
    async assertAiProvidersPlan(platformId: PlatformId): Promise<void> {
        const platform = await platformService(log).getOneWithPlanOrThrow(platformId)
        if (!platform.plan.aiProvidersEnabled) {
            throw new ActivepiecesError({
                code: ErrorCode.FEATURE_DISABLED,
                params: { message: 'AI providers are not included in your plan' },
            })
        }
    },
    assertKeyAllowsModel({ key, modelId }: { key: Pick<AIProviderSchema, 'modelScope' | 'modelIds'>, modelId: string }): void {
        if (!aiKeyScope.scopeAllows({ modelScope: key.modelScope, modelIds: key.modelIds, modelId })) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: `The model "${modelId}" isn't allowed for this AI provider key anymore. Pick another model for this step.` },
            })
        }
    },
    async getConfigOrThrow({ platformId, provider, scope, configId }: { platformId: PlatformId, provider: AIProviderName, scope: ProviderScope, configId?: string }): Promise<GetProviderConfigResponse> {
        const aiProvider = await resolveRowForScope({ platformId, provider, scope, configId })
        const auth = await decryptRowAuth({ aiProvider, platformId, log })
        return { ...aiProviderCredentials({ provider: aiProvider.provider, auth, config: aiProvider.config }), configId: aiProvider.id, platformId, modelScope: aiProvider.modelScope, modelIds: aiProvider.modelIds }
    },
    async configForTierKey({ platformId, key }: { platformId: PlatformId, key: AIProviderSchema }): Promise<GetProviderConfigResponse> {
        const auth = await decryptRowAuth({ aiProvider: key, platformId, log })
        return { ...aiProviderCredentials({ provider: key.provider, auth, config: key.config }), configId: key.id, platformId, modelScope: key.modelScope, modelIds: key.modelIds }
    },
    async getOrCreateActivePiecesProviderAuthConfig(platformId: PlatformId): Promise<ActivePiecesProviderAuthConfig> {
        await ensureManagedProviderRow({ platformId })
        const { auth } = await this.getConfigOrThrow({ platformId, provider: AIProviderName.ACTIVEPIECES, scope: { type: 'platform' } })
        return auth as ActivePiecesProviderAuthConfig
    },
})

async function shouldHideActivepiecesAiProvider({ platformId, log }: { platformId: PlatformId, log: FastifyBaseLogger }): Promise<boolean> {
    const { plan } = await platformService(log).getOneWithPlanOrThrow(platformId)
    if (!plan.embeddingEnabled) {
        return false
    }
    const selfServeTrial = await billingProvider.get(log).getSelfServeTrialInfo({ platformId })
    return selfServeTrial.state !== SelfServeTrialState.ACTIVE
}


const CAPABILITY_LABELS: Record<AiToolCapability, string> = {
    [AiToolCapability.WEB_SEARCH]: 'web search',
    [AiToolCapability.WEB_SCRAPING]: 'web scraping',
    [AiToolCapability.IMAGE_GENERATION]: 'image generation',
    [AiToolCapability.EMBEDDINGS]: 'embeddings',
}

const PLATFORM_SCOPE_PREFERENCE: Record<AiProviderProjectScope, number> = {
    all: 0,
    except: 1,
    selected: 2,
}

const PROJECT_SCOPE_SPECIFICITY: Record<AiProviderProjectScope, number> = {
    selected: 0,
    except: 1,
    all: 2,
}

async function withModels({ ranked, platformId, log }: { ranked: AIProviderSchema[], platformId: PlatformId, log: FastifyBaseLogger }): Promise<ProjectKeyModels[]> {
    const chatRowId = pickChatRow(ranked)?.id
    return Promise.all(ranked.map(async (row) => {
        const { data } = row.provider === AIProviderName.ACTIVEPIECES
            ? { data: null }
            : await tryCatch(() => fetchModels({ aiProvider: row, platformId, log }))
        return {
            row,
            isChatKey: row.id === chatRowId,
            models: isNil(data) ? null : data.filter((model) => aiKeyScope.scopeAllows({ modelScope: row.modelScope, modelIds: row.modelIds, modelId: model.id })),
        }
    }))
}

function rankRows({ rows, scope }: { rows: AIProviderSchema[], scope: ProviderScope }): AIProviderSchema[] {
    const order = scope.type === 'platform' ? PLATFORM_SCOPE_PREFERENCE : PROJECT_SCOPE_SPECIFICITY
    return [...rows].sort((a, b) => {
        const specificityDelta = order[a.projectScope] - order[b.projectScope]
        if (specificityDelta !== 0) {
            return specificityDelta
        }
        return new Date(b.created).getTime() - new Date(a.created).getTime()
    })
}

function provedHealthy(): { status: AiProviderKeyStatus, statusReason: null, statusUpdated: () => string, statusVersion: () => string } {
    return { status: 'active', statusReason: null, statusUpdated: () => 'now()', statusVersion: () => '"statusVersion" + 1' }
}

function toConfigResponse({ row, enabledForChat }: { row: AIProviderSchema, enabledForChat: boolean }): AIProviderWithoutSensitiveData {
    return {
        id: row.id,
        name: row.displayName,
        provider: row.provider,
        config: row.config,
        enabledForChat,
        modelScope: row.modelScope,
        modelIds: row.modelIds,
        projectScope: row.projectScope,
        projectIds: row.projectIds,
        status: row.status,
        statusReason: row.statusReason,
        statusUpdated: row.statusUpdated,
    }
}

async function ensureManagedProviderRow({ platformId }: { platformId: PlatformId }): Promise<void> {
    const exists = await aiProviderRepo().existsBy({ platformId, provider: AIProviderName.ACTIVEPIECES })
    if (exists) {
        return
    }
    // Two concurrent readers both miss the existsBy above, so the row is inserted with
    // ON CONFLICT DO NOTHING and idx_ai_provider_platform_id_managed - a partial unique
    // index on (platformId) WHERE provider = 'activepieces' - decides which one lands.
    await aiProviderRepo().createQueryBuilder()
        .insert()
        .values({
            id: apId(),
            auth: await encryptUtils.encryptObject({}),
            config: {},
            provider: AIProviderName.ACTIVEPIECES,
            displayName: 'Activepieces',
            platformId,
            modelScope: 'all',
            modelIds: [],
            projectScope: 'all',
            projectIds: [],
        })
        .orIgnore()
        .execute()
}

async function listVisibleRows({ platformId, log }: { platformId: PlatformId, log: FastifyBaseLogger }): Promise<AIProviderSchema[]> {
    if (flagService(log).aiCreditsEnabled()) {
        await ensureManagedProviderRow({ platformId })
    }
    const rows = await aiProviderRepo().findBy({ platformId })
    const hasActivepiecesRow = rows.some((row) => row.provider === AIProviderName.ACTIVEPIECES)
    const hideActivepieces = hasActivepiecesRow && await isActivepiecesAiProviderHidden({ platformId, log })
    return rows.filter((row) => !(hideActivepieces && row.provider === AIProviderName.ACTIVEPIECES))
}

async function findRunKeyCandidates({ platformId, provider, configId, scope, log }: { platformId: PlatformId, provider?: AIProviderName, configId?: string, scope: ProviderScope, log: FastifyBaseLogger }): Promise<AIProviderSchema[]> {
    if (!isNil(configId)) {
        const pinnedRow = await aiProviderRepo().findOneBy({ id: configId, platformId })
        return isNil(pinnedRow) ? [] : [pinnedRow]
    }
    const chatRow = await findAvailableChatProviderRow({ platformId, scope, log })
    const namedRow = isNil(provider) ? null : await findEligibleRow({ platformId, provider, scope })
    return [chatRow, namedRow].reduce<AIProviderSchema[]>((acc, row) => (
        isNil(row) || acc.some((seen) => seen.id === row.id) ? acc : [...acc, row]
    ), [])
}

async function assertKeyKeepsUsers({ manager, platformId, providerId, request }: { manager: EntityManager, platformId: PlatformId, providerId: string, request: UpdateAIProviderRequest }): Promise<void> {
    await assertCapabilitiesKeepKey({ manager, platformId, providerId, request })
    if (!isNil(request.modelScope) || !isNil(request.modelIds) || !isNil(aiKeyScope.manualModelIdsOf({ config: request.config }))) {
        await platformModelTierService.assertKeyScopeKeepsTiers({ manager, platformId, configId: providerId, modelScope: request.modelScope, modelIds: request.modelIds, config: request.config })
    }
}

async function assertCapabilitiesKeepKey({ manager, platformId, providerId, request }: { manager: EntityManager, platformId: PlatformId, providerId: string, request: UpdateAIProviderRequest }): Promise<void> {
    const changesScope = !isNil(request.projectScope) || !isNil(request.modelScope) || !isNil(request.modelIds) || !isNil(request.config)
    if (!changesScope) {
        return
    }
    const key = await manager.getRepository(AIProviderEntity).findOneByOrFail({ platformId, id: providerId })
    const next = {
        projectScope: request.projectScope ?? key.projectScope,
        modelScope: request.modelScope ?? key.modelScope,
        modelIds: request.modelIds ?? key.modelIds,
        config: request.config,
    }
    const toolConfigs = await manager.getRepository(AiToolConfigEntity).findBy({ platformId, provider: AiToolProvider.AI_PROVIDER })
    const broken = toolConfigs.flatMap((toolConfig) => {
        const choice = AiProviderToolConfig.safeParse(toolConfig.config)
        if (!choice.success || choice.data.aiProviderId !== providerId) {
            return []
        }
        const losesProjects = next.projectScope !== 'all'
        const losesModel = toolConfig.capability !== AiToolCapability.EMBEDDINGS && !isNil(choice.data.modelId) && !aiKeyScope.keyOffersModel({ key: next, modelId: choice.data.modelId })
        return losesProjects || losesModel ? [CAPABILITY_LABELS[toolConfig.capability]] : []
    })
    if (broken.length > 0) {
        throw new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: { message: `This key powers ${broken.join(', ')} for every project. Pick another key there before limiting its projects or removing that model.` },
        })
    }
}

async function findEligibleRow({ platformId, provider, scope }: { platformId: PlatformId, provider: AIProviderName, scope: ProviderScope }): Promise<AIProviderSchema | null> {
    const rows = await aiProviderRepo().findBy({ platformId, provider })
    const eligible = rows.filter((row) => aiKeyScope.rowAllowsScope({ row, scope }))
    return rankRows({ rows: eligible, scope })[0] ?? null
}

async function resolveEligibleRow({ platformId, provider, scope }: { platformId: PlatformId, provider: AIProviderName, scope: ProviderScope }): Promise<AIProviderSchema> {
    const winner = await findEligibleRow({ platformId, provider, scope })
    if (isNil(winner)) {
        throw new ActivepiecesError({
            code: ErrorCode.ENTITY_NOT_FOUND,
            params: {
                entityId: provider,
                entityType: AI_PROVIDER_ENTITY_TYPES.provider,
            },
        }, scope.type === 'platform'
            ? `the ${provider} AI provider is not configured on this platform`
            : `no ${provider} AI provider key is available to this project`)
    }
    return winner
}

async function resolveRowForScope({ platformId, provider, scope, configId }: { platformId: PlatformId, provider: AIProviderName, scope: ProviderScope, configId?: string }): Promise<AIProviderSchema> {
    if (isNil(configId)) {
        return resolveEligibleRow({ platformId, provider, scope })
    }
    const rows = await aiProviderRepo().findBy({ platformId, provider })
    const row = rows.find((candidate) => candidate.id === configId && aiKeyScope.rowAllowsScope({ row: candidate, scope }))
    if (isNil(row)) {
        throw new ActivepiecesError({
            code: ErrorCode.ENTITY_NOT_FOUND,
            params: {
                entityId: configId,
                entityType: AI_PROVIDER_ENTITY_TYPES.provider,
            },
        }, scope.type === 'platform'
            ? `the ${provider} AI provider key is not configured on this platform`
            : `the ${provider} AI provider key is not available to this project`)
    }
    return row
}

async function assertDisplayNameIsFree({ platformId, provider, displayName, exceptId }: { platformId: PlatformId, provider: AIProviderName, displayName: string, exceptId?: string }): Promise<void> {
    if (provider === AIProviderName.ACTIVEPIECES) {
        return
    }
    const rows = await aiProviderRepo().findBy({ platformId, provider })
    const taken = rows.some((row) => row.id !== exceptId && row.displayName.trim().toLowerCase() === displayName.trim().toLowerCase())
    if (taken) {
        throw new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: { message: 'Another key of this provider already uses this name' },
        })
    }
}

async function getRowByIdOrThrow({ platformId, configId }: { platformId: PlatformId, configId: string }): Promise<AIProviderSchema> {
    const aiProvider = await aiProviderRepo().findOneBy({ id: configId, platformId })
    if (isNil(aiProvider)) {
        throw new ActivepiecesError({
            code: ErrorCode.ENTITY_NOT_FOUND,
            params: {
                entityId: configId,
                entityType: AI_PROVIDER_ENTITY_TYPES.provider,
            },
        })
    }
    return aiProvider
}

async function fetchModels({ aiProvider, platformId, log }: { aiProvider: AIProviderSchema, platformId: PlatformId, log: FastifyBaseLogger }): Promise<AIProviderModel[]> {
    const { provider, config } = aiProvider
    const auth = await decryptRowAuth({ aiProvider, platformId, log })
    const cacheKey = getModelsCacheKey({ provider, auth, config })
    if (!modelsCache.has(cacheKey) || 'models' in config) {
        const { data, error } = await tryCatch(() => aiProviders[provider].listModels(auth, config))
        if (!isNil(error) || isNil(data)) {
            await aiProviderService(log).recordKeyObservation({ platformId, providerId: aiProvider.id, signal: toProviderOutcomeSignal(error) })
            throw error
        }
        const catalog = await modelCatalog.load()
        const offerableModels = appliesChatModelIdRule({ provider, config }) ? data.filter(model => model.type !== AIProviderModelType.TEXT || aiProviderUtils.isChatModelId({ modelId: model.id })) : data
        modelsCache.set(cacheKey, offerableModels.map(model => ({
            id: model.id,
            name: model.name,
            type: model.type,
            ...spreadIfDefined('metadata', catalog.lookup({ provider, modelId: model.id }) ?? model.metadata),
        })))
    }
    return modelsCache.get(cacheKey)!
}

async function builtInEmbeddingRows({ aiProvider, listed }: { aiProvider: AIProviderSchema, listed: AIProviderModel[] }): Promise<AIProviderModel[]> {
    const missing = aiProviderUtils.embeddingModelIds(aiProvider).filter((modelId) => !listed.some((model) => model.id === modelId))
    if (missing.length === 0) {
        return []
    }
    const catalog = await modelCatalog.load()
    return missing.map((modelId) => ({
        id: modelId,
        name: modelId,
        type: AIProviderModelType.EMBEDDING,
        ...spreadIfDefined('metadata', catalog.lookup({ provider: aiProvider.provider, modelId })),
    }))
}

function appliesChatModelIdRule({ provider, config }: { provider: AIProviderName, config: AIProviderConfig }): boolean {
    return !('models' in config) && aiProviders[provider].modelIdsAreCustomerNamed !== true
}

async function decryptRowAuth({ aiProvider, platformId, log }: { aiProvider: AIProviderSchema, platformId: PlatformId, log: FastifyBaseLogger }): Promise<AIProviderAuthConfig> {
    const auth = await encryptUtils.decryptObject<AIProviderAuthConfig>(aiProvider.auth)
    if (aiProvider.provider === AIProviderName.ACTIVEPIECES && !hasManagedKey(auth)) {
        return enrichWithKeysIfNeeded({ providerId: aiProvider.id, platformId, log })
    }
    return auth
}

function hasManagedKey(auth: AIProviderAuthConfig | null): auth is AIProviderAuthConfig {
    return !isNil(auth) && 'apiKey' in auth && !isNil(auth.apiKey) && auth.apiKey !== ''
}

async function findAvailableChatProviderRow({ platformId, scope, log }: { platformId: PlatformId, scope: ProviderScope, log: FastifyBaseLogger }): Promise<AIProviderSchema | null> {
    if (flagService(log).aiCreditsEnabled()) {
        await ensureManagedProviderRow({ platformId })
    }
    const candidates = await aiProviderRepo().findBy([
        { platformId, enabledForChat: true },
        { platformId, provider: AIProviderName.ACTIVEPIECES },
    ])
    const rows = candidates.filter((row) => aiKeyScope.rowAllowsScope({ row, scope }))
    const chatRow = pickChatRow(rows)
    if (chatRow?.provider !== AIProviderName.ACTIVEPIECES) {
        return chatRow
    }
    const activepiecesHidden = await isActivepiecesAiProviderHidden({ platformId, log })
    return activepiecesHidden ? pickChatRow(rows.filter((row) => row.provider !== AIProviderName.ACTIVEPIECES)) : chatRow
}

function pickChatRow(rows: AIProviderSchema[]): AIProviderSchema | null {
    return rows.find((row) => row.enabledForChat)
        ?? rows.find((row) => row.provider === AIProviderName.ACTIVEPIECES)
        ?? null
}

async function isActivepiecesAiProviderHidden({ platformId, log }: { platformId: PlatformId, log: FastifyBaseLogger }): Promise<boolean> {
    if (!flagService(log).aiCreditsEnabled()) {
        return true
    }
    return shouldHideActivepiecesAiProvider({ platformId, log })
}

function withKeyUpdateLock<T>({ providerId, log, fn }: { providerId: string, log: FastifyBaseLogger, fn: () => Promise<T> }): Promise<T> {
    return distributedLock(log).runExclusive({ key: getAiProviderUpdateLockKey(providerId), timeoutInSeconds: KEY_UPDATE_LOCK_TIMEOUT_SECONDS, fn })
}

async function enrichWithKeysIfNeeded({ providerId, platformId, log }: { providerId: string, platformId: PlatformId, log: FastifyBaseLogger }): Promise<AIProviderAuthConfig> {
    if (isNil(platformId)) {
        throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: 'platformId is required' } })
    }
    await platformService(log).getOneOrThrow(platformId)
    return distributedLock(log).runExclusive({
        key: getManagedAiProviderKeyLockKey(platformId),
        timeoutInSeconds: MANAGED_OPENROUTER_KEY_LOCK_TIMEOUT_SECONDS,
        fn: async () => {
            const current = await getRowByIdOrThrow({ platformId, configId: providerId })
            const currentAuth = await encryptUtils.decryptObject<AIProviderAuthConfig>(current.auth)
            if (hasManagedKey(currentAuth)) {
                return currentAuth
            }
            const { key, data } = await openRouterApi.createKey({
                name: `Platform ${platformId}`,
                external: { user: maskedManagementKey() },
                limit: MANAGED_OPENROUTER_KEY_MONTHLY_LIMIT_USD,
                limit_reset: MANAGED_OPENROUTER_KEY_LIMIT_RESET,
            })
            const minted: ActivePiecesProviderAuthConfig = { apiKey: key, apiKeyHash: data.hash }
            await waitUntilKeyIsLive({ minted, platformId, log })
            const { data: stored, error } = await tryCatch(() => storeKeyIfAuthUnchanged({ providerId, platformId, observedAuth: current.auth, auth: minted }))
            if (isNil(stored) || managedKeyHash(stored) !== minted.apiKeyHash) {
                await revokeManagedKey({ hash: minted.apiKeyHash, platformId, log })
            }
            if (!isNil(error)) {
                throw error
            }
            if (!hasManagedKey(stored)) {
                throw new Error(`[aiProviderService#enrichWithKeysIfNeeded] Managed AI provider ${providerId} has no stored key`)
            }
            log.info({ platform: { id: platformId }, aiProvider: { id: providerId } }, '[aiProviderService#enrichWithKeysIfNeeded] Minted a managed OpenRouter key')
            return stored
        },
    })
}

function maskedManagementKey(): string {
    const managementKey = system.get(AppSystemProp.OPENROUTER_PROVISION_KEY) ?? ''
    return `${managementKey.slice(0, MANAGEMENT_KEY_VISIBLE_PREFIX_LENGTH)}...${managementKey.slice(-MANAGEMENT_KEY_VISIBLE_SUFFIX_LENGTH)}`
}

async function waitUntilKeyIsLive({ minted, platformId, log }: { minted: ActivePiecesProviderAuthConfig, platformId: PlatformId, log: FastifyBaseLogger }): Promise<void> {
    const deadline = Date.now() + MANAGED_OPENROUTER_KEY_LIVE_WAIT_MS
    let passesInARow = 0
    while (Date.now() < deadline) {
        passesInARow = await openRouterApi.isKeyLive({ key: minted.apiKey }) ? passesInARow + 1 : 0
        if (passesInARow === MANAGED_OPENROUTER_KEY_LIVE_PASSES_IN_A_ROW) {
            return
        }
        await sleep(MANAGED_OPENROUTER_KEY_LIVE_POLL_MS)
    }
    log.warn({ platform: { id: platformId }, openRouterKey: { hash: minted.apiKeyHash } }, '[aiProviderService#waitUntilKeyIsLive] New managed OpenRouter key is still not live, using it anyway')
}

async function storeKeyIfAuthUnchanged({ providerId, platformId, observedAuth, auth }: { providerId: string, platformId: PlatformId, observedAuth: EncryptedObject, auth: ActivePiecesProviderAuthConfig }): Promise<AIProviderAuthConfig> {
    await aiProviderRepo().createQueryBuilder()
        .update()
        .set({ auth: await encryptUtils.encryptObject(auth) })
        .where({ id: providerId, platformId })
        .andWhere('"auth"::jsonb = CAST(:observedAuth AS jsonb)', { observedAuth: JSON.stringify(observedAuth) })
        .execute()
    const row = await getRowByIdOrThrow({ platformId, configId: providerId })
    return encryptUtils.decryptObject<AIProviderAuthConfig>(row.auth)
}

async function lockPlatformForUpdate({ manager, platformId }: { manager: EntityManager, platformId: PlatformId }): Promise<void> {
    await manager.query('SELECT 1 FROM "platform" WHERE "id" = $1 FOR UPDATE', [platformId])
}

async function deleteRowForUpdate({ manager, where }: { manager: EntityManager, where: FindOptionsWhere<AIProviderSchema> }): Promise<AIProviderSchema | null> {
    const row = await aiProviderRepo(manager).findOne({ where, lock: { mode: 'pessimistic_write' } })
    if (isNil(row)) {
        return null
    }
    await aiProviderRepo(manager).delete({ platformId: row.platformId, id: row.id })
    return row
}

async function revokeKeyIfManaged({ row, log }: { row: AIProviderSchema | null, log: FastifyBaseLogger }): Promise<void> {
    if (isNil(row) || row.provider !== AIProviderName.ACTIVEPIECES) {
        return
    }
    await revokeStoredManagedKey({ auth: row.auth, platformId: row.platformId, log })
}

function managedKeyHash(auth: AIProviderAuthConfig): string | undefined {
    return 'apiKeyHash' in auth ? auth.apiKeyHash : undefined
}

async function revokeStoredManagedKey({ auth, platformId, log }: { auth: EncryptedObject, platformId: PlatformId, log: FastifyBaseLogger }): Promise<void> {
    const { data: stored } = await tryCatch(() => encryptUtils.decryptObject<AIProviderAuthConfig>(auth))
    const hash = isNil(stored) ? undefined : managedKeyHash(stored)
    if (isNil(hash) || hash === '') {
        return
    }
    await revokeManagedKey({ hash, platformId, log })
}

async function revokeManagedKey({ hash, platformId, log }: { hash: string, platformId: PlatformId, log: FastifyBaseLogger }): Promise<void> {
    const { error } = await tryCatch(() => openRouterApi.deleteKey({ hash }))
    if (!isNil(error)) {
        log.error({ error, platform: { id: platformId }, openRouterKey: { hash } }, '[aiProviderService#revokeManagedKey] Could not revoke a managed OpenRouter key, so it stays live upstream')
    }
}


function credentialsError({ provider, error }: { provider: AIProviderName, error: unknown }): ActivepiecesError {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    const configProblem = ownConfigProblem(error)
    const providerName = aiProviders[provider].name
    const includeHttpErrorInMessage = provider === AIProviderName.CLOUDFLARE_GATEWAY
    return new ActivepiecesError({
        code: ErrorCode.INVALID_AI_PROVIDER_CREDENTIALS,
        params: {
            provider,
            message: !isNil(configProblem)
                ? configProblem
                : includeHttpErrorInMessage
                    ? `Failed to validate credentials for ${providerName}, ${errorMessage}`
                    : `Failed to validate credentials for ${providerName}`,
            httpErrorResponse: errorMessage,
        },
    })
}

function ownConfigProblem(error: unknown): string | undefined {
    if (!(error instanceof ActivepiecesError) || error.error.code !== ErrorCode.VALIDATION) {
        return undefined
    }
    const { message } = error.error.params
    return typeof message === 'string' ? message : undefined
}

function getModelsCacheKey({ provider, auth, config }: { provider: AIProviderName, auth: AIProviderAuthConfig, config: AIProviderConfig }): string {
    return `${provider}-${JSON.stringify(auth)}-${JSON.stringify(config)}`
}

export type { ProviderScope }

export type ProjectKeyModels = {
    row: AIProviderSchema
    isChatKey: boolean
    models: AIProviderModel[] | null
}
