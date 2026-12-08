import { isNil } from '@activepieces/core-utils'
import { AiToolCapability, PlatformModelTier } from '@activepieces/shared'
import { aiProviderService } from '../../../ai/ai-provider-service'
import { aiToolConfigService } from '../../../ai/ai-tool-config-service'
import { platformModelTierService } from '../../../ai/platform-model-tier-service'
import { aiProviders } from '../../../ai/providers'
import { platformConfigurationService } from '../../../platform/platform-configuration.service'
import { AdminChangeTemplate, DescribeInput, kit } from './admin-change-kit'

const { k, text, summary } = kit

async function keyOf({ platformId, params, log }: DescribeInput) {
    const key = await aiProviderService(log).getConfig({ platformId, configId: params.id })
    return { key, names: { provider: aiProviders[key.provider].name, name: key.name } }
}

function tierName(tier: Pick<PlatformModelTier, 'name'>): string {
    return tier.name
}

async function liveTiers(platformId: string): Promise<PlatformModelTier[]> {
    return platformModelTierService.list({ platformId })
}

async function tierOf({ platformId, id }: { platformId: string, id: string }): Promise<PlatformModelTier> {
    return kit.found(liveTiers(platformId).then((tiers) => tiers.find((tier) => tier.id === id)), 'Tier')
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
    'POST /api/v1/ai-providers/:id/recheck': async (input) => {
        const { names } = await keyOf(input)
        return summary({ risk: 'setting', page: '/platform/ai', verb: text(k.verbCheck), headline: text(k.recheckKey, names), done: text(k.recheckedKey, names) })
    },
    'POST /api/v1/ai-providers/:id/refresh-models': async (input) => {
        const { names } = await keyOf(input)
        return summary({ risk: 'setting', page: '/platform/ai', verb: text(k.verbReload), headline: text(k.reloadKey, names), done: text(k.reloadedKey, names), consequences: [text(k.modelsMayChange)] })
    },
    'DELETE /api/v1/ai-providers/:id': async (input) => {
        const { key, names } = await keyOf(input)
        const [tiers, config] = await Promise.all([liveTiers(input.platformId), platformConfigurationService(input.log).getOrCreateForPlatform({ platformId: input.platformId })])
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
                emptied.length > 0 && text(isNil(replacement) ? k.keyEmptiesLastTiers : k.keyEmptiesTiers, { count: emptied.length, tiers: emptied.map(tierName).join(', '), ...(isNil(replacement) ? {} : { replacement: tierName(replacement) }) }),
                emptied.length > 0 && isNil(replacement) && text(k.specificModelsBack),
                clearsDefault && text(k.keyClearsDefaultModel),
                kept.length > 0 && text(k.keyLeavesTiers, { tiers: kept.map(tierName).join(', ') }),
            ],
        })
    },
    'DELETE /api/v1/platform-model-tiers/:id': async ({ platformId, params, query }) => {
        const tiers = await liveTiers(platformId)
        const tier = await tierOf({ platformId, id: params.id })
        const replacedBy = typeof query.replacedBy === 'string' ? query.replacedBy : undefined
        if (isNil(replacedBy) && tiers.length > 1) {
            kit.refuse('Pick a tier to move this tier\'s users to: send replacedBy with another tier id.')
        }
        const replacement = isNil(replacedBy) ? undefined : tierName(await tierOf({ platformId, id: replacedBy }))
        const names = { tier: tierName(tier), ...(isNil(replacement) ? {} : { replacement }) }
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

