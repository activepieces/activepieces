import { BrowserController, BrowserProvider, BrowserSessionStatus } from '@activepieces/core-execution'
import { ApId, BaseModelSchema, Nullable } from '@activepieces/core-utils'
import { z } from 'zod'
import { formErrors } from '../../form-errors'

export enum BrowserConnectionScope {
    USER = 'USER',
    PLATFORM = 'PLATFORM',
}

export enum BrowserViewerMode {
    READ_ONLY = 'read_only',
    INTERACTIVE = 'interactive',
}

export const BROWSER_IDLE_TIMEOUT_MINUTES = { min: 1, max: 60, default: 5 } as const
export const BROWSER_MAX_DURATION_MINUTES = { min: 5, max: 240, default: 20 } as const

export const BrowserIdleTimeoutMinutes = z.number({ error: formErrors.browserIdleTimeoutRange }).int(formErrors.browserIdleTimeoutRange).min(BROWSER_IDLE_TIMEOUT_MINUTES.min, formErrors.browserIdleTimeoutRange).max(BROWSER_IDLE_TIMEOUT_MINUTES.max, formErrors.browserIdleTimeoutRange)
export const BrowserMaxDurationMinutes = z.number({ error: formErrors.browserMaxDurationRange }).int(formErrors.browserMaxDurationRange).min(BROWSER_MAX_DURATION_MINUTES.min, formErrors.browserMaxDurationRange).max(BROWSER_MAX_DURATION_MINUTES.max, formErrors.browserMaxDurationRange)

const IDLE_WITHIN_MAX_ISSUE = { message: formErrors.browserIdleExceedsMax, path: ['idleTimeoutMinutes'] }

export const ChatBrowserConnection = z.object({
    ...BaseModelSchema,
    platformId: ApId,
    scope: z.enum(BrowserConnectionScope),
    userId: Nullable(ApId),
    provider: z.enum(BrowserProvider),
    idleTimeoutMinutes: BrowserIdleTimeoutMinutes,
    maxDurationMinutes: BrowserMaxDurationMinutes,
    stealthOnPublicSites: z.boolean(),
})
export type ChatBrowserConnection = z.infer<typeof ChatBrowserConnection>

export const BrowserProviderInfo = z.object({
    provider: z.enum(BrowserProvider),
    readOnlyPreview: z.boolean(),
    revocablePreview: z.boolean(),
    stealth: z.boolean(),
    dashboardNotes: z.array(z.string()),
})
export type BrowserProviderInfo = z.infer<typeof BrowserProviderInfo>

export const GetBrowserConnectionResponse = z.object({
    connection: ChatBrowserConnection.nullable(),
    platformConnected: z.boolean(),
    providers: z.array(BrowserProviderInfo),
})
export type GetBrowserConnectionResponse = z.infer<typeof GetBrowserConnectionResponse>

export const ConnectBrowserProviderRequest = z.object({
    provider: z.enum(BrowserProvider),
    apiKey: z.string().trim().min(1, formErrors.required).max(512, formErrors.browserApiKeyTooLong),
    idleTimeoutMinutes: BrowserIdleTimeoutMinutes.default(BROWSER_IDLE_TIMEOUT_MINUTES.default),
    maxDurationMinutes: BrowserMaxDurationMinutes.default(BROWSER_MAX_DURATION_MINUTES.default),
    stealthOnPublicSites: z.boolean().optional(),
}).refine(idleWithinMax, IDLE_WITHIN_MAX_ISSUE)
export type ConnectBrowserProviderRequest = z.infer<typeof ConnectBrowserProviderRequest>

export const UpdateBrowserConnectionSettingsRequest = z.object({
    idleTimeoutMinutes: BrowserIdleTimeoutMinutes,
    maxDurationMinutes: BrowserMaxDurationMinutes,
    stealthOnPublicSites: z.boolean().optional(),
}).refine(idleWithinMax, IDLE_WITHIN_MAX_ISSUE)
export type UpdateBrowserConnectionSettingsRequest = z.infer<typeof UpdateBrowserConnectionSettingsRequest>

export const BrowserConnectionForceQuery = z.object({
    force: z.stringbool().optional(),
})
export type BrowserConnectionForceQuery = z.infer<typeof BrowserConnectionForceQuery>

export const MintBrowserViewerRequest = z.object({
    mode: z.enum(BrowserViewerMode),
})
export type MintBrowserViewerRequest = z.infer<typeof MintBrowserViewerRequest>

export const MintBrowserViewerResponse = z.object({
    mode: z.enum(BrowserViewerMode),
    controller: z.enum(BrowserController),
    url: z.string(),
    expiresAt: z.string().nullable(),
})
export type MintBrowserViewerResponse = z.infer<typeof MintBrowserViewerResponse>

export const FlowRunBrowserGate = z.object({
    gateId: z.string(),
    toolName: z.string(),
    displayName: z.string(),
    toolInput: z.record(z.string(), z.unknown()),
})
export type FlowRunBrowserGate = z.infer<typeof FlowRunBrowserGate>

export const AnswerBrowserGateRequest = z.object({
    approved: z.boolean(),
})
export type AnswerBrowserGateRequest = z.infer<typeof AnswerBrowserGateRequest>

export const FlowRunBrowserResponse = z.object({
    conversationId: z.string(),
    status: BrowserSessionStatus,
    gate: FlowRunBrowserGate.nullable(),
}).nullable()
export type FlowRunBrowserResponse = z.infer<typeof FlowRunBrowserResponse>

function idleWithinMax({ idleTimeoutMinutes, maxDurationMinutes }: { idleTimeoutMinutes: number, maxDurationMinutes: number }): boolean {
    return idleTimeoutMinutes <= maxDurationMinutes
}
