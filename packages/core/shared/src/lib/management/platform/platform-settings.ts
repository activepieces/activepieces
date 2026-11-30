import { isNil, Nullable } from '@activepieces/core-utils'
import { z } from 'zod'
import { formErrors } from '../../form-errors'
import { DefaultProjectRole } from '../project/project-member'

export const PlatformSettingsUpdate = z.object({
    smtpHost: Nullable(nonEmptyText()),
    smtpPort: Nullable(wholeNumberAtLeastOne()),
    smtpUsername: Nullable(nonEmptyText()),
    smtpPassword: Nullable(nonEmptyText()),
    smtpSenderEmail: Nullable(nonEmptyText()),
    smtpSenderName: Nullable(nonEmptyText()),
    smtpTlsRejectUnauthorized: Nullable(z.boolean()),
    allowOpenSignUp: Nullable(z.boolean()),
    scimDefaultProjectRole: Nullable(z.enum(DefaultProjectRole)),
    maxRecordsPerTable: Nullable(wholeNumberAtLeastOne()),
    maxFieldsPerTable: Nullable(wholeNumberAtLeastOne()),
    triggerDefaultPollInterval: Nullable(wholeNumberAtLeastOne()),
    enableFlowOnPublish: Nullable(z.boolean()),
    defaultConcurrentJobsLimit: Nullable(wholeNumberAtLeastOne()),
    projectRateLimiterEnabled: Nullable(z.boolean()),
    webhookTimeoutSeconds: Nullable(wholeNumberAtLeastOne()),
    maxWebhookPayloadSizeMb: Nullable(wholeNumberAtLeastOne()),
    executionDataRetentionDays: Nullable(wholeNumberAtLeastOne()),
})
export type PlatformSettingsUpdate = z.infer<typeof PlatformSettingsUpdate>

export const PlatformSettingKey = PlatformSettingsUpdate.keyof()
export type PlatformSettingKey = z.infer<typeof PlatformSettingKey>

export const PlatformSettingSource = z.enum(['SAVED', 'ENV', 'DEFAULT'])
export type PlatformSettingSource = z.infer<typeof PlatformSettingSource>

export const PlatformSettingView = z.object({
    key: PlatformSettingKey,
    envVar: z.string(),
    kind: z.enum(['TEXT', 'NUMBER', 'BOOLEAN', 'SECRET', 'PROJECT_ROLE']),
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
