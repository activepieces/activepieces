import { isNil } from '@activepieces/core-utils'
import { PlatformSettingKey, PlatformSettingSource, PlatformSettingView, SMTP_CONNECTION_SETTING_KEYS } from '@activepieces/shared'
import { system } from '../helper/system/system'
import { AppSystemProp, environmentVariables } from '../helper/system/system-props'

let savedValues: SavedSettingValues = {}

export const platformSettings = {
    getString(key: PlatformSettingKey): string | undefined {
        const saved = savedValues[key]
        if (!isNil(saved)) {
            return String(saved)
        }
        return readsSavedValuesOnly(key) ? undefined : system.get(PLATFORM_SETTING_SPECS[key].prop)
    },
    getNumber(key: PlatformSettingKey): number | undefined {
        const saved = savedValues[key]
        if (typeof saved === 'number') {
            return saved
        }
        return readsSavedValuesOnly(key) ? undefined : system.getNumber(PLATFORM_SETTING_SPECS[key].prop) ?? undefined
    },
    getBoolean(key: PlatformSettingKey): boolean | undefined {
        const saved = savedValues[key]
        if (typeof saved === 'boolean') {
            return saved
        }
        return readsSavedValuesOnly(key) ? undefined : system.getBoolean(PLATFORM_SETTING_SPECS[key].prop)
    },
    list(): PlatformSettingView[] {
        return PlatformSettingKey.options.map((key) => {
            const spec = PLATFORM_SETTING_SPECS[key]
            const savedOnly = readsSavedValuesOnly(key)
            const envValue = savedOnly ? undefined : environmentVariables.getEnvironment(spec.prop)
            const fallback = savedOnly ? SAVED_CONNECTION_DEFAULTS[key] : system.get(spec.prop)
            const { value, source } = platformSettingsResolver.resolve({
                kind: spec.kind,
                saved: savedValues[key],
                envValue,
                defaultValue: isNil(envValue) ? fallback : undefined,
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

function readsSavedValuesOnly(key: PlatformSettingKey): boolean {
    return SMTP_CONNECTION_SETTING_KEYS.includes(key)
        && SMTP_CONNECTION_SETTING_KEYS.some((connectionKey) => !isNil(savedValues[connectionKey]))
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
}

const SAVED_CONNECTION_DEFAULTS: Partial<Record<PlatformSettingKey, string>> = {
    smtpTlsRejectUnauthorized: 'true',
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
