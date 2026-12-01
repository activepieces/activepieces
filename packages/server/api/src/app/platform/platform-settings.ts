import { isNil } from '@activepieces/core-utils'
import { PlatformSettingKey, PlatformSettingSource, PlatformSettingView } from '@activepieces/shared'
import { system } from '../helper/system/system'
import { AppSystemProp, environmentVariables } from '../helper/system/system-props'

let savedValues: SavedSettingValues = {}

export const platformSettings = {
    getString(key: PlatformSettingKey): string | undefined {
        const saved = savedValues[key]
        return isNil(saved) ? system.get(PLATFORM_SETTING_SPECS[key].prop) : String(saved)
    },
    getNumber(key: PlatformSettingKey): number | undefined {
        const saved = savedValues[key]
        return typeof saved === 'number' ? saved : system.getNumber(PLATFORM_SETTING_SPECS[key].prop) ?? undefined
    },
    getNumberOrThrow(key: PlatformSettingKey): number {
        const saved = savedValues[key]
        return typeof saved === 'number' ? saved : system.getNumberOrThrow(PLATFORM_SETTING_SPECS[key].prop)
    },
    getBoolean(key: PlatformSettingKey): boolean | undefined {
        const saved = savedValues[key]
        return typeof saved === 'boolean' ? saved : system.getBoolean(PLATFORM_SETTING_SPECS[key].prop)
    },
    list(): PlatformSettingView[] {
        return PlatformSettingKey.options.map((key) => {
            const spec = PLATFORM_SETTING_SPECS[key]
            const envValue = environmentVariables.getEnvironment(spec.prop)
            const { value, source } = platformSettingsResolver.resolve({
                kind: spec.kind,
                saved: savedValues[key],
                envValue,
                defaultValue: isNil(envValue) ? system.get(spec.prop) : undefined,
            })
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
    replaceSavedValues({ values }: { values: SavedSettingValues }): void {
        savedValues = values
    },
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
    flowTimeoutSeconds: { prop: AppSystemProp.FLOW_TIMEOUT_SECONDS, kind: 'NUMBER' },
    triggerTimeoutSeconds: { prop: AppSystemProp.TRIGGER_TIMEOUT_SECONDS, kind: 'NUMBER' },
    triggerHooksTimeoutSeconds: { prop: AppSystemProp.TRIGGER_HOOKS_TIMEOUT_SECONDS, kind: 'NUMBER' },
    eventDestinationTimeoutSeconds: { prop: AppSystemProp.EVENT_DESTINATION_TIMEOUT_SECONDS, kind: 'NUMBER' },
    flowRunLogInputTruncateThresholdKb: { prop: AppSystemProp.FLOW_RUN_LOG_INPUT_TRUNCATE_THRESHOLD_KB, kind: 'NUMBER' },
    flowRunLogSliceThresholdKb: { prop: AppSystemProp.FLOW_RUN_LOG_SLICE_THRESHOLD_KB, kind: 'NUMBER' },
    webhookPayloadInlineThresholdKb: { prop: AppSystemProp.WEBHOOK_PAYLOAD_INLINE_THRESHOLD_KB, kind: 'NUMBER' },
    enforceConnectionPieceBinding: { prop: AppSystemProp.ENFORCE_CONNECTION_PIECE_BINDING, kind: 'BOOLEAN' },
    auditLogRetentionPaused: { prop: AppSystemProp.AUDIT_LOG_RETENTION_PAUSED, kind: 'BOOLEAN' },
    toolSearchEnabled: { prop: AppSystemProp.TOOL_SEARCH_ENABLED, kind: 'BOOLEAN' },
    piecesSyncMode: { prop: AppSystemProp.PIECES_SYNC_MODE, kind: 'PIECES_SYNC_MODE' },
    appWebhookSecrets: { prop: AppSystemProp.APP_WEBHOOK_SECRETS, kind: 'SECRET' },
}

type PlatformSettingKind = PlatformSettingView['kind']

type PlatformSettingSpec = {
    prop: AppSystemProp
    kind: PlatformSettingKind
}

export type SettingValue = string | number | boolean

export type SavedSettingValues = Partial<Record<PlatformSettingKey, SettingValue>>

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
