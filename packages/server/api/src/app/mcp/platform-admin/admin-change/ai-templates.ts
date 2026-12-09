import { AdminChangeValue, AIProviderName, isNil, tryCatch } from '@activepieces/core-utils'
import { AiToolCapability, CreatePlatformModelTierRequest, ModelChoice, PlatformModelTier, PlatformModelTierEntry, UpdateAIProviderRequest, UpdatePlatformConfigurationRequestBody, UpdatePlatformModelTierRequest } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { aiProviderService } from '../../../ai/ai-provider-service'
import { aiToolConfigService } from '../../../ai/ai-tool-config-service'
import { platformModelTierService } from '../../../ai/platform-model-tier-service'
import { aiProviders } from '../../../ai/providers'
import { platformConfigurationService } from '../../../platform/platform-configuration.service'
import { AdminChangeTemplate, DescribeInput, kit, SETTING_KEYS } from './admin-change-kit'

const { k, text, row, group, summary, value } = kit

async function keyOf({ platformId, params, log }: DescribeInput) {
    const key = await aiProviderService(log).getConfig({ platformId, configId: params.id })
    return { key, names: { provider: aiProviders[key.provider].name, name: key.name } }
}

async function modelNames({ platformId, configId, log }: { platformId: string, configId: string, log: FastifyBaseLogger }): Promise<Map<string, string>> {
    const { data } = await tryCatch(() => aiProviderService(log).listModelsForConfig({ platformId, configId }))
    return new Map((data ?? []).map((model) => [model.id, model.name]))
}

async function entryNames({ platformId, entries, log }: { platformId: string, entries: PlatformModelTierEntry[], log: FastifyBaseLogger }): Promise<string[]> {
    const byKey = new Map(await Promise.all([...new Set(entries.map((entry) => entry.configId))].map(async (configId) => [configId, await modelNames({ platformId, configId, log })] as const)))
    return entries.map((entry) => byKey.get(entry.configId)?.get(entry.modelId) ?? entry.modelId)
}

function tierLabel(tier: Pick<PlatformModelTier, 'emoji' | 'name'>): string {
    return `${tier.emoji} ${tier.name}`
}

async function tierOf({ tiers, id }: { tiers: PlatformModelTier[], id: string }): Promise<PlatformModelTier> {
    return kit.found(Promise.resolve(tiers.find((tier) => tier.id === id)), 'Tier')
}

async function modelChoiceName({ platformId, tiers, choice, log }: { platformId: string, tiers: PlatformModelTier[], choice: ModelChoice | null | undefined, log: FastifyBaseLogger }): Promise<AdminChangeValue> {
    if (isNil(choice)) {
        return value.label(k.valueNotSet)
    }
    if (choice.type === 'tier') {
        return value.text((await tierOf({ tiers, id: choice.tierId })).name)
    }
    const names = await modelNames({ platformId, configId: choice.providerConfigId, log })
    return value.text(names.get(choice.modelId) ?? choice.modelId)
}

async function modelChoiceNames({ platformId, choices, log }: { platformId: string, choices: (ModelChoice | null | undefined)[], log: FastifyBaseLogger }): Promise<AdminChangeValue[]> {
    const tiers = choices.some((choice) => choice?.type === 'tier') ? await platformModelTierService.list({ platformId }) : []
    return Promise.all(choices.map((choice) => modelChoiceName({ platformId, tiers, choice, log })))
}

function descriptionOf(description: string | null | undefined): AdminChangeValue {
    return isNil(description) || description === '' ? value.label(k.valueNotSet) : value.text(description)
}

function thinking(budget: number | null | undefined): AdminChangeValue {
    return isNil(budget) || budget === 0 ? value.label(k.valueOff) : value.label(k.valueThinkingTokens, { count: budget })
}

const CAPABILITY_NAMES: Record<AiToolCapability, string> = {
    [AiToolCapability.WEB_SEARCH]: k.webSearch,
    [AiToolCapability.WEB_SCRAPING]: k.webScraping,
    [AiToolCapability.IMAGE_GENERATION]: k.imageGeneration,
    [AiToolCapability.EMBEDDINGS]: k.embeddings,
}

async function capabilityOf({ platformId, params, log }: DescribeInput) {
    const config = await kit.found(aiToolConfigService(log).list(platformId).then((configs) => configs.find((item) => item.id === params.id)), 'Capability')
    return { config, capability: { key: CAPABILITY_NAMES[config.capability] } }
}

export const aiTemplates: Record<string, AdminChangeTemplate> = {
    'POST /api/v1/platform-configurations': async ({ platformId, body, log }) => {
        const request = body as UpdatePlatformConfigurationRequestBody
        await platformConfigurationService(log).assertCanUpdate({ platformId, aiSpecificModelsVisible: request.aiSpecificModelsVisible, defaultChatModel: request.defaultChatModel })
        const before = await platformConfigurationService(log).getOrCreateForPlatform({ platformId })
        const after = { ...before, ...request }
        const [chatModelBefore, chatModelAfter] = body.defaultChatModel === undefined ? [] : await modelChoiceNames({ platformId, choices: [before.defaultChatModel, after.defaultChatModel], log })
        const rows = [
            row(text(k.productAnalytics), value.on(before.isProductTelemetryEnabled), value.on(after.isProductTelemetryEnabled)),
            row(text(k.infraAnalytics), value.on(before.isInfraSetupTelemetryEnabled), value.on(after.isInfraSetupTelemetryEnabled)),
            row(text(k.maxBarrierSignals), value.number(before.maxBarrierSignals), value.number(after.maxBarrierSignals)),
            row(text(k.specificModelsVisible), value.on(before.aiSpecificModelsVisible), value.on(after.aiSpecificModelsVisible)),
            body.defaultChatModel === undefined ? null : row(text(k.defaultChatModel), chatModelBefore, chatModelAfter),
        ]
        const changed = group(undefined, rows)
        return summary({
            risk: 'setting', page: '/platform/configurations', verb: text(k.verbSave), changes: true, groups: [changed],
            ...kit.settingsHeadline({ rows: changed?.rows ?? [], keys: SETTING_KEYS }),
            consequences: [
                changed?.rows.some((item) => item.label.key === k.defaultChatModel) && text(k.appliesToNewChats),
                before.aiSpecificModelsVisible && after.aiSpecificModelsVisible === false && text(k.tiersOnly),
            ],
        })
    },
    'POST /api/v1/ai-providers/:id': async (input) => {
        const { key, names } = await keyOf(input)
        if (key.provider === AIProviderName.ACTIVEPIECES) {
            kit.refuse('Nothing to change: Activepieces manages this key, so it can\'t be renamed or limited. Tell the user.')
        }
        const request = input.body as UpdateAIProviderRequest
        await aiProviderService(input.log).assertCanUpdate({ platformId: input.platformId, providerId: key.id, request })
        const after = { name: request.displayName ?? key.name, scope: request.modelScope ?? key.modelScope, ids: request.modelIds ?? key.modelIds }
        const models = await modelNames({ platformId: input.platformId, configId: key.id, log: input.log })
        const modelsOf = (scope: string, ids: string[]) => scope === 'all' ? value.label(k.valueAllModels) : kit.list(ids.map((id) => models.get(id) ?? id))
        const modelRow = row(text(k.keyModels), modelsOf(key.modelScope, key.modelIds), modelsOf(after.scope, after.ids))
        const nameRow = row(text(k.keyName), value.text(key.name), value.text(after.name))
        const params = { ...names, newName: after.name, count: after.ids.length }
        const [headline, done] = !isNil(modelRow) && !isNil(nameRow) ? [k.changeKey, k.changedKey] : isNil(modelRow) ? [k.renameKey, k.renamedKey] : after.scope === 'all' ? [k.openKey, k.openedKey] : [k.limitKey, k.limitedKey]
        return summary({
            risk: 'access', page: '/platform/ai', verb: text(k.verbSave), changes: true,
            headline: text(headline, params), done: text(done, params),
            groups: [group(undefined, [nameRow, modelRow])],
            consequences: [after.scope === 'selected' && !isNil(modelRow) && text(k.onlyTheseModels)],
        })
    },
    'POST /api/v1/ai-providers/:id/recheck': async (input) => {
        const { names } = await keyOf(input)
        return summary({ risk: 'setting', page: '/platform/ai', verb: text(k.verbCheck), headline: text(k.recheckKey, names), done: text(k.recheckedKey, names) })
    },
    'POST /api/v1/ai-providers/:id/refresh-models': async (input) => {
        const { key, names } = await keyOf(input)
        if (isNil(aiProviders[key.provider].syncModels)) {
            kit.refuse(`${names.provider} keys have no model list to reload. Do not offer this change.`)
        }
        return summary({ risk: 'setting', page: '/platform/ai', verb: text(k.verbReload), headline: text(k.reloadKey, names), done: text(k.reloadedKey, names), consequences: [text(k.modelsMayChange)] })
    },
    'DELETE /api/v1/ai-providers/:id': async (input) => {
        const { key, names } = await keyOf(input)
        const [tiers, config] = await Promise.all([platformModelTierService.list({ platformId: input.platformId }), platformConfigurationService(input.log).getOrCreateForPlatform({ platformId: input.platformId })])
        const using = tiers.filter((tier) => tier.entries.some((entry) => entry.configId === key.id))
        const emptied = using.filter((tier) => tier.entries.every((entry) => entry.configId === key.id))
        const kept = using.filter((tier) => !emptied.includes(tier))
        const replacement = tiers.find((tier) => !emptied.includes(tier))
        const choice = config.defaultChatModel
        const clearsDefault = choice?.type === 'model' && choice.providerConfigId === key.id
        return summary({
            risk: 'destructive', page: '/platform/ai', verb: text(k.verbDelete),
            headline: text(k.deleteKey, names), done: text(k.deletedKey, names),
            consequences: [
                text(k.keyUsersFail),
                emptied.length > 0 && text(isNil(replacement) ? k.keyEmptiesLastTiers : k.keyEmptiesTiers, { count: emptied.length, tiers: emptied.map((tier) => tier.name).join(', '), ...(isNil(replacement) ? {} : { replacement: replacement.name }) }),
                emptied.length > 0 && isNil(replacement) && text(k.specificModelsBack),
                clearsDefault && text(k.keyClearsDefaultModel),
                kept.length > 0 && text(k.keyLeavesTiers, { tiers: kept.map((tier) => tier.name).join(', ') }),
            ],
        })
    },
    'POST /api/v1/platform-model-tiers': async ({ platformId, body, log }) => {
        const request = body as CreatePlatformModelTierRequest
        await platformModelTierService.assertCanSave({ platformId, request })
        const tier = { tier: request.name }
        const isFirst = (await platformModelTierService.list({ platformId })).length === 0
        return summary({
            risk: 'setting', page: '/platform/ai/tiers', verb: text(k.verbCreate),
            headline: text(k.createTier, tier), done: text(k.createdTier, tier),
            groups: [group(undefined, [
                row(text(k.tierModels), undefined, kit.list(await entryNames({ platformId, entries: request.entries, log }))),
                row(text(k.tierThinking), undefined, thinking(request.thinkingBudget)),
                row(text(k.tierDescription), undefined, kit.defined(request.description ?? undefined, value.text)),
            ])],
            consequences: [isFirst && text(k.firstTier)],
        })
    },
    'POST /api/v1/platform-model-tiers/reorder': async ({ platformId, body }) => {
        const tiers = await platformModelTierService.list({ platformId })
        const byId = new Map(tiers.map((tier) => [tier.id, tier.name]))
        const tierIds = body.tierIds as string[]
        const order = tierIds.map((id) => byId.get(id) ?? kit.refuse('Every tier id must be a live tier on this platform. Read GET /v1/platform-model-tiers first.'))
        if (tierIds.length !== tiers.length || new Set(tierIds).size !== tierIds.length) {
            kit.refuse('Reorder must list every tier exactly once. Read GET /v1/platform-model-tiers first.')
        }
        return summary({
            risk: 'cosmetic', page: '/platform/ai/tiers', verb: text(k.verbSave), changes: true,
            headline: text(k.reorderTiers), done: text(k.reorderedTiers),
            groups: [group(undefined, [row(text(k.tierOrder), kit.list(tiers.map((tier) => tier.name)), kit.list(order))])],
        })
    },
    'POST /api/v1/platform-model-tiers/:id': async ({ platformId, params, body, log }) => {
        const tiers = await platformModelTierService.list({ platformId })
        const tier = await tierOf({ tiers, id: params.id })
        const request = body as UpdatePlatformModelTierRequest
        await platformModelTierService.assertCanSave({ platformId, id: params.id, request })
        const names = { tier: tier.name }
        const [entriesBefore, entriesAfter] = request.entries ? await Promise.all([entryNames({ platformId, entries: tier.entries, log }), entryNames({ platformId, entries: request.entries, log })]) : [undefined, undefined]
        const holder = (flag: 'isDefault' | 'isFast') => tiers.find((item) => item[flag])
        const flagRow = (flag: 'isDefault' | 'isFast', label: string) => request[flag] === true && !tier[flag] ? row(text(label), kit.defined(holder(flag), (item) => value.text(item.name)) ?? value.label(k.valueNotSet), value.text(tier.name)) : null
        const rows = [
            row(text(k.tierName), value.text(tierLabel(tier)), value.text(tierLabel({ emoji: request.emoji ?? tier.emoji, name: request.name ?? tier.name }))),
            row(text(k.tierDescription), descriptionOf(tier.description), request.description === undefined ? undefined : descriptionOf(request.description)),
            isNil(entriesBefore) || isNil(entriesAfter) ? null : row(text(k.tierModels), kit.list(entriesBefore), kit.list(entriesAfter)),
            request.thinkingBudget === undefined ? null : row(text(k.tierThinking), thinking(tier.thinkingBudget), thinking(request.thinkingBudget)),
            flagRow('isDefault', k.defaultTier),
            flagRow('isFast', k.fastTier),
        ]
        const changed = group(undefined, rows)
        const onlyFlag = changed?.rows.length === 1 ? changed.rows[0].label.key : undefined
        const [headline, done] = onlyFlag === k.defaultTier ? [k.makeDefaultTier, k.madeDefaultTier] : onlyFlag === k.fastTier ? [k.makeFastTier, k.madeFastTier] : [k.changeTier, k.changedTier]
        return summary({ risk: 'setting', page: '/platform/ai/tiers', verb: text(k.verbSave), changes: true, headline: text(headline, names), done: text(done, names), groups: [changed] })
    },
    'DELETE /api/v1/platform-model-tiers/:id': async ({ platformId, params, query }) => {
        const tiers = await platformModelTierService.list({ platformId })
        const tier = await tierOf({ tiers, id: params.id })
        const replacedBy = typeof query.replacedBy === 'string' ? query.replacedBy : undefined
        if (replacedBy === tier.id) {
            kit.refuse('A tier cannot replace itself: send replacedBy with another tier id.')
        }
        if (isNil(replacedBy) && tiers.length > 1) {
            kit.refuse('Pick a tier to move this tier\'s users to: send replacedBy with another tier id.')
        }
        const replacement = isNil(replacedBy) ? undefined : (await tierOf({ tiers, id: replacedBy })).name
        const names = { tier: tier.name, ...(isNil(replacement) ? {} : { replacement }) }
        return summary({
            risk: 'destructive', page: '/platform/ai/tiers', verb: text(k.verbDelete),
            headline: text(k.deleteTier, names), done: text(k.deletedTier, names),
            consequences: isNil(replacement)
                ? [text(k.tierUsersStop, names), text(k.specificModelsBack)]
                : [text(k.tierMovesTo, names), tier.isDefault && tier.isFast ? text(k.tierBecomesDefaultAndFast, names) : (tier.isDefault && text(k.tierBecomesDefault, names)) || (tier.isFast && text(k.tierBecomesFast, names))],
        })
    },
    'POST /api/v1/ai-tools/:id': async (input) => {
        const { config, capability } = await capabilityOf(input)
        if (typeof input.body.enabled !== 'boolean') {
            kit.refuse('Nothing to change: send enabled as true or false.')
        }
        const on = input.body.enabled
        if (on === config.enabled) {
            kit.refuse(`Nothing would change: this capability is already ${on ? 'on' : 'off'}. Tell the user it is already done.`)
        }
        return summary({
            risk: 'setting', page: '/platform/ai/capabilities', verb: text(on ? k.verbTurnOn : k.verbTurnOff),
            headline: text(on ? k.turnOnCapability : k.turnOffCapability, { capability }), done: text(on ? k.turnedOnCapability : k.turnedOffCapability, { capability }),
            consequences: [!on && text(k.capabilityOff)],
        })
    },
    'DELETE /api/v1/ai-tools/:id': async (input) => {
        const { config, capability } = await capabilityOf(input)
        const fallback = config.capability !== AiToolCapability.WEB_SCRAPING
        return summary({ risk: 'setting', page: '/platform/ai/capabilities', verb: text(k.verbReset), headline: text(k.resetCapability, { capability }), done: text(k.resetCapabilityDone, { capability }), consequences: [text(fallback ? k.capabilityBackToDefault : k.capabilityNoFallback)] })
    },
}

