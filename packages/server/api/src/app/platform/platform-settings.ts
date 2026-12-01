import { isNil, tryCatch } from '@activepieces/core-utils'
import { ApEdition, ApEnvironment, PlatformSettingKey, PlatformSettingSource, PlatformSettingView } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../core/db/repo-factory'
import { encryptUtils } from '../helper/encryption'
import { pubsub } from '../helper/pubsub'
import { system } from '../helper/system/system'
import { AppSystemProp, environmentVariables } from '../helper/system/system-props'
import { PlatformConfigurationEntity, PlatformConfigurationSchema } from './platform-configuration.entity'

const platformConfigurationRepo = repoFactory(PlatformConfigurationEntity)

const CACHE_TTL_MS = 60 * 60 * 1000
const INVALIDATION_CHANNEL = 'platform-settings-invalidation'

let savedValues: SavedValues = {}
let refreshTimer: NodeJS.Timeout | undefined

export const platformSettings = {
    async init({ log }: { log: FastifyBaseLogger }): Promise<void> {
        if (!isEditable()) {
            return
        }
        await platformSettings.refresh({ log })
        warnAboutEnvOnlySettings({ log })
        if (!isNil(refreshTimer)) {
            return
        }
        refreshTimer = setInterval(() => {
            platformSettings.refresh({ log }).catch(() => undefined)
        }, CACHE_TTL_MS)
        refreshTimer.unref()
        if (system.get(AppSystemProp.ENVIRONMENT) === ApEnvironment.TESTING) {
            return
        }
        const { error } = await tryCatch(() => pubsub.subscribe(INVALIDATION_CHANNEL, () => {
            platformSettings.refresh({ log }).catch(() => undefined)
        }))
        if (error) {
            log.warn({ error }, '[platformSettings#init] Failed to subscribe to setting changes; other app instances will pick up a change within the cache lifetime')
        }
    },
    async invalidate({ log }: { log: FastifyBaseLogger }): Promise<void> {
        await platformSettings.refresh({ log })
        if (system.get(AppSystemProp.ENVIRONMENT) === ApEnvironment.TESTING) {
            return
        }
        const { error } = await tryCatch(() => pubsub.publish(INVALIDATION_CHANNEL, '1'))
        if (error) {
            log.warn({ error }, '[platformSettings#invalidate] Failed to notify other app instances of a setting change')
        }
    },
    async refresh({ log }: { log: FastifyBaseLogger }): Promise<void> {
        if (!isEditable()) {
            return
        }
        const { data, error } = await tryCatch(loadSavedValues)
        if (error) {
            log.warn({ error }, '[platformSettings#refresh] Failed to load saved settings, keeping the previous values')
            return
        }
        savedValues = data
    },
    stop(): void {
        if (!isNil(refreshTimer)) {
            clearInterval(refreshTimer)
            refreshTimer = undefined
        }
    },
    getString(key: PlatformSettingKey): string | undefined {
        const { value } = resolve(key)
        return isNil(value) ? undefined : String(value)
    },
    getNumber(key: PlatformSettingKey): number | undefined {
        const { value } = resolve(key)
        return typeof value === 'number' ? value : undefined
    },
    getNumberOrThrow(key: PlatformSettingKey): number {
        const value = platformSettings.getNumber(key)
        if (isNil(value)) {
            return system.getNumberOrThrow(PLATFORM_SETTING_SPECS[key].prop)
        }
        return value
    },
    getBoolean(key: PlatformSettingKey): boolean | undefined {
        const { value } = resolve(key)
        return typeof value === 'boolean' ? value : undefined
    },
    list(): PlatformSettingView[] {
        return PlatformSettingKey.options.map((key) => {
            const spec = PLATFORM_SETTING_SPECS[key]
            const { value, source } = resolve(key)
            return {
                key,
                envVar: `AP_${spec.prop}`,
                kind: spec.kind,
                source,
                value: spec.kind === 'SECRET' ? null : value ?? null,
                isSet: !isNil(value),
            }
        })
    },
    isEditable,
}

export const platformSettingsResolver = {
    resolve({ kind, saved, envValue, defaultValue }: ResolveParams): ResolvedSetting {
        if (!isNil(saved)) {
            return { value: saved, source: 'SAVED' }
        }
        if (!isNil(envValue)) {
            return { value: parse({ kind, raw: envValue }), source: 'ENV' }
        }
        return { value: isNil(defaultValue) ? undefined : parse({ kind, raw: defaultValue }), source: 'DEFAULT' }
    },
}

function isEditable(): boolean {
    return system.getEdition() !== ApEdition.CLOUD
}

function resolve(key: PlatformSettingKey): ResolvedSetting {
    const spec = PLATFORM_SETTING_SPECS[key]
    const envValue = environmentVariables.getEnvironment(spec.prop)
    return platformSettingsResolver.resolve({
        kind: spec.kind,
        saved: isEditable() ? savedValues[key] : undefined,
        envValue,
        defaultValue: isNil(envValue) ? system.get(spec.prop) : undefined,
    })
}

function parse({ kind, raw }: { kind: PlatformSettingKind, raw: string }): SettingValue | undefined {
    if (kind === 'NUMBER') {
        const parsed = Number.parseInt(raw, 10)
        return Number.isNaN(parsed) ? undefined : parsed
    }
    if (kind === 'BOOLEAN') {
        return raw === 'true'
    }
    return raw
}

async function loadSavedValues(): Promise<SavedValues> {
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

async function toSavedValues(row: PlatformConfigurationSchema): Promise<SavedValues> {
    const smtpPassword = isNil(row.smtpPassword) ? undefined : await encryptUtils.decryptString(row.smtpPassword)
    return {
        smtpHost: row.smtpHost ?? undefined,
        smtpPort: row.smtpPort ?? undefined,
        smtpUsername: row.smtpUsername ?? undefined,
        smtpPassword,
        smtpSenderEmail: row.smtpSenderEmail ?? undefined,
        smtpSenderName: row.smtpSenderName ?? undefined,
        smtpTlsRejectUnauthorized: row.smtpTlsRejectUnauthorized ?? undefined,
        allowOpenSignUp: row.allowOpenSignUp ?? undefined,
        scimDefaultProjectRole: row.scimDefaultProjectRole ?? undefined,
        maxRecordsPerTable: row.maxRecordsPerTable ?? undefined,
        maxFieldsPerTable: row.maxFieldsPerTable ?? undefined,
        triggerDefaultPollInterval: row.triggerDefaultPollInterval ?? undefined,
        enableFlowOnPublish: row.enableFlowOnPublish ?? undefined,
        defaultConcurrentJobsLimit: row.defaultConcurrentJobsLimit ?? undefined,
        projectRateLimiterEnabled: row.projectRateLimiterEnabled ?? undefined,
        webhookTimeoutSeconds: row.webhookTimeoutSeconds ?? undefined,
        maxWebhookPayloadSizeMb: row.maxWebhookPayloadSizeMb ?? undefined,
        executionDataRetentionDays: row.executionDataRetentionDays ?? undefined,
    }
}

function warnAboutEnvOnlySettings({ log }: { log: FastifyBaseLogger }): void {
    const envOnly = platformSettings.list().filter((setting) => setting.source === 'ENV').map((setting) => setting.envVar)
    if (envOnly.length === 0) {
        return
    }
    log.warn({ envVars: envOnly }, '[platformSettings#init] These settings are read from environment variables. Save them in Platform Admin: the environment variables stop being read in the next release.')
}

export const PLATFORM_SETTING_SPECS: Record<PlatformSettingKey, PlatformSettingSpec> = {
    smtpHost: { prop: AppSystemProp.SMTP_HOST, kind: 'TEXT' },
    smtpPort: { prop: AppSystemProp.SMTP_PORT, kind: 'NUMBER' },
    smtpUsername: { prop: AppSystemProp.SMTP_USERNAME, kind: 'TEXT' },
    smtpPassword: { prop: AppSystemProp.SMTP_PASSWORD, kind: 'SECRET' },
    smtpSenderEmail: { prop: AppSystemProp.SMTP_SENDER_EMAIL, kind: 'TEXT' },
    smtpSenderName: { prop: AppSystemProp.SMTP_SENDER_NAME, kind: 'TEXT' },
    smtpTlsRejectUnauthorized: { prop: AppSystemProp.SMTP_TLS_REJECT_UNAUTHORIZED, kind: 'BOOLEAN' },
    allowOpenSignUp: { prop: AppSystemProp.ALLOW_OPEN_SIGN_UP, kind: 'BOOLEAN' },
    scimDefaultProjectRole: { prop: AppSystemProp.SCIM_DEFAULT_PROJECT_ROLE, kind: 'PROJECT_ROLE' },
    maxRecordsPerTable: { prop: AppSystemProp.MAX_RECORDS_PER_TABLE, kind: 'NUMBER' },
    maxFieldsPerTable: { prop: AppSystemProp.MAX_FIELDS_PER_TABLE, kind: 'NUMBER' },
    triggerDefaultPollInterval: { prop: AppSystemProp.TRIGGER_DEFAULT_POLL_INTERVAL, kind: 'NUMBER' },
    enableFlowOnPublish: { prop: AppSystemProp.ENABLE_FLOW_ON_PUBLISH, kind: 'BOOLEAN' },
    defaultConcurrentJobsLimit: { prop: AppSystemProp.DEFAULT_CONCURRENT_JOBS_LIMIT, kind: 'NUMBER' },
    projectRateLimiterEnabled: { prop: AppSystemProp.PROJECT_RATE_LIMITER_ENABLED, kind: 'BOOLEAN' },
    webhookTimeoutSeconds: { prop: AppSystemProp.WEBHOOK_TIMEOUT_SECONDS, kind: 'NUMBER' },
    maxWebhookPayloadSizeMb: { prop: AppSystemProp.MAX_WEBHOOK_PAYLOAD_SIZE_MB, kind: 'NUMBER' },
    executionDataRetentionDays: { prop: AppSystemProp.EXECUTION_DATA_RETENTION_DAYS, kind: 'NUMBER' },
}

type PlatformSettingKind = PlatformSettingView['kind']

type PlatformSettingSpec = {
    prop: AppSystemProp
    kind: PlatformSettingKind
}

type SettingValue = string | number | boolean

type SavedValues = Partial<Record<PlatformSettingKey, SettingValue>>

type ResolveParams = {
    kind: PlatformSettingKind
    saved: SettingValue | undefined
    envValue: string | undefined
    defaultValue: string | undefined
}

type ResolvedSetting = {
    value: SettingValue | undefined
    source: PlatformSettingSource
}
