import { isNil, Nullable } from '@activepieces/core-utils'
import { z } from 'zod'
import { formErrors } from '../../form-errors'

export const PlatformSettingsUpdate = z.object({
    smtpHost: Nullable(nonEmptyText()),
    smtpPort: Nullable(wholeNumberAtLeastOne().max(65_535, formErrors.invalidPort)),
    smtpUsername: Nullable(nonEmptyText()),
    smtpPassword: Nullable(z.string().min(1, formErrors.required)),
    smtpSenderEmail: Nullable(z.email({ error: formErrors.invalidEmail })),
    smtpSenderName: Nullable(nonEmptyText()),
    smtpTlsRejectUnauthorized: Nullable(z.boolean()),
})
export type PlatformSettingsUpdate = z.infer<typeof PlatformSettingsUpdate>

export const PlatformSettingKey = PlatformSettingsUpdate.keyof()
export type PlatformSettingKey = z.infer<typeof PlatformSettingKey>

export const SMTP_CONNECTION_SETTING_KEYS: PlatformSettingKey[] = ['smtpHost', 'smtpPort', 'smtpUsername', 'smtpPassword', 'smtpTlsRejectUnauthorized']

export const SMTP_REQUIRED_CONNECTION_SETTING_KEYS: PlatformSettingKey[] = ['smtpHost', 'smtpPort', 'smtpUsername', 'smtpPassword']

export const PlatformSettingSource = z.enum(['SAVED', 'ENV', 'DEFAULT'])
export type PlatformSettingSource = z.infer<typeof PlatformSettingSource>

export const PlatformSettingView = z.object({
    key: PlatformSettingKey,
    envVar: z.string(),
    kind: z.enum(['TEXT', 'NUMBER', 'BOOLEAN', 'SECRET']),
    source: PlatformSettingSource,
    value: Nullable(z.union([z.string(), z.number(), z.boolean()])),
    isSet: z.boolean(),
})
export type PlatformSettingView = z.infer<typeof PlatformSettingView>

export const ListPlatformSettingsResponse = z.object({
    settings: z.array(PlatformSettingView),
})
export type ListPlatformSettingsResponse = z.infer<typeof ListPlatformSettingsResponse>

function wholeNumberAtLeastOne() {
    return z
        .int({ error: (issue) => isNil(issue.input) ? formErrors.required : formErrors.wholeNumber })
        .min(1, formErrors.atLeastOne)
}

function nonEmptyText() {
    return z.string().trim().min(1, formErrors.required)
}
