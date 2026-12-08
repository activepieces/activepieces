import { isNil, tryCatch } from '@activepieces/core-utils'
import { ApEdition, ApEnvironment, PlatformSettingKey } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../core/db/repo-factory'
import { encryptUtils } from '../helper/encryption'
import { pubsub } from '../helper/pubsub'
import { system } from '../helper/system/system'
import { AppSystemProp } from '../helper/system/system-props'
import { PlatformConfigurationEntity, PlatformSettingsColumns } from './platform-configuration.entity'
import { platformSettings, SavedSettingValues, SettingValue } from './platform-settings'

const platformConfigurationRepo = repoFactory(PlatformConfigurationEntity)

const CACHE_TTL_MS = 60 * 60 * 1000
const INVALIDATION_CHANNEL = 'platform-settings-invalidation'

let refreshTimer: NodeJS.Timeout | undefined
let startedLoads = 0
let appliedLoad = 0

export const platformSettingsStore = {
    async init({ log }: { log: FastifyBaseLogger }): Promise<void> {
        if (!isEditable()) {
            return
        }
        platformSettings.replaceSavedValues({ values: await loadSavedValues() })
        warnAboutEnvOnlySettings({ log })
        if (!isNil(refreshTimer)) {
            return
        }
        refreshTimer = setInterval(() => {
            platformSettingsStore.refresh({ log }).catch(() => undefined)
        }, CACHE_TTL_MS)
        refreshTimer.unref()
        if (system.get(AppSystemProp.ENVIRONMENT) === ApEnvironment.TESTING) {
            return
        }
        const { error } = await tryCatch(() => pubsub.subscribe(INVALIDATION_CHANNEL, () => {
            platformSettingsStore.refresh({ log }).catch(() => undefined)
        }))
        if (error) {
            log.warn({ error }, '[platformSettingsStore#init] Failed to subscribe to setting changes; other app instances will pick up a change within the cache lifetime')
        }
    },
    async refresh({ log }: { log: FastifyBaseLogger }): Promise<void> {
        if (!isEditable()) {
            return
        }
        startedLoads += 1
        const load = startedLoads
        const { data, error } = await tryCatch(loadSavedValues)
        if (error) {
            log.warn({ error }, '[platformSettingsStore#refresh] Failed to load saved settings, keeping the previous values')
            return
        }
        if (load < appliedLoad) {
            return
        }
        appliedLoad = load
        platformSettings.replaceSavedValues({ values: data })
    },
    async invalidate({ log }: { log: FastifyBaseLogger }): Promise<void> {
        await platformSettingsStore.refresh({ log })
        if (system.get(AppSystemProp.ENVIRONMENT) === ApEnvironment.TESTING) {
            return
        }
        const { error } = await tryCatch(() => pubsub.publish(INVALIDATION_CHANNEL, '1'))
        if (error) {
            log.warn({ error }, '[platformSettingsStore#invalidate] Failed to notify other app instances of a setting change')
        }
    },
    stop(): void {
        if (!isNil(refreshTimer)) {
            clearInterval(refreshTimer)
            refreshTimer = undefined
        }
    },
    isEditable,
}

function isEditable(): boolean {
    return system.getEdition() !== ApEdition.CLOUD
}

async function loadSavedValues(): Promise<SavedSettingValues> {
    const row = await platformConfigurationRepo()
        .createQueryBuilder('configuration')
        .innerJoin('platform', 'platform', 'platform.id = configuration."platformId"')
        .orderBy('platform.created', 'ASC')
        .limit(1)
        .getOne()
    if (isNil(row)) {
        return {}
    }
    return toSavedValues(row)
}

async function toSavedValues(row: PlatformSettingsColumns): Promise<SavedSettingValues> {
    const entries = await Promise.all(PlatformSettingKey.options.map(async (key): Promise<[PlatformSettingKey, SettingValue][]> => {
        const stored = row[key]
        if (isNil(stored)) {
            return []
        }
        if (typeof stored === 'object') {
            return [[key, await encryptUtils.decryptString(stored)]]
        }
        return [[key, stored]]
    }))
    return Object.fromEntries(entries.flat())
}

function warnAboutEnvOnlySettings({ log }: { log: FastifyBaseLogger }): void {
    const envOnly = platformSettings.list().filter((setting) => setting.source === 'ENV').map((setting) => setting.envVar)
    if (envOnly.length === 0) {
        return
    }
    log.warn({ envVars: envOnly }, '[platformSettingsStore#init] These settings are read from environment variables. Values saved in Platform Admin override the matching environment variables.')
}
