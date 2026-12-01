import { ApId } from '@activepieces/core-utils'
import { z } from 'zod'

export enum EmailChangeBlockedReason {
    MANAGED = 'MANAGED',
    ENTERPRISE = 'ENTERPRISE',
    ENTERPRISE_TRIAL = 'ENTERPRISE_TRIAL',
    TEAM_NOT_OWNER = 'TEAM_NOT_OWNER',
}

export enum EmailChangeAddressRefusalReason {
    INVALID_FORMAT = 'INVALID_FORMAT',
    SAME_AS_CURRENT = 'SAME_AS_CURRENT',
    TAKEN = 'TAKEN',
    PLATFORM_WOULD_GOVERN = 'PLATFORM_WOULD_GOVERN',
    DOMAIN_NOT_ALLOWED = 'DOMAIN_NOT_ALLOWED',
    UNDELIVERABLE_OR_THROWAWAY = 'UNDELIVERABLE_OR_THROWAWAY',
}

export const EmailChangeBlockedPlatform = z.object({
    platformId: ApId,
    platformName: z.string(),
    reason: z.enum(EmailChangeBlockedReason),
})
export type EmailChangeBlockedPlatform = z.infer<typeof EmailChangeBlockedPlatform>

export const EmailChangeAddressRefusal = z.object({
    reason: z.enum(EmailChangeAddressRefusalReason),
    platformName: z.string().optional(),
    domainToAdd: z.string().optional(),
})
export type EmailChangeAddressRefusal = z.infer<typeof EmailChangeAddressRefusal>

export const EmailChangeAddressCheck = z.object({
    valid: z.boolean(),
    available: z.boolean(),
    refusal: EmailChangeAddressRefusal.optional(),
})
export type EmailChangeAddressCheck = z.infer<typeof EmailChangeAddressCheck>

export const EmailChangeEligibility = z.object({
    allowed: z.boolean(),
    blockedBy: z.array(EmailChangeBlockedPlatform),
    address: EmailChangeAddressCheck.optional(),
})
export type EmailChangeEligibility = z.infer<typeof EmailChangeEligibility>

export const CheckEmailChangeRequestBody = z.object({
    email: z.string().optional(),
})
export type CheckEmailChangeRequestBody = z.infer<typeof CheckEmailChangeRequestBody>

export const RequestEmailChangeCodeRequestBody = z.object({
    email: z.string(),
})
export type RequestEmailChangeCodeRequestBody = z.infer<typeof RequestEmailChangeCodeRequestBody>

export const ConfirmEmailChangeRequestBody = z.object({
    email: z.string(),
    code: z.string(),
    projectId: z.optional(ApId),
})
export type ConfirmEmailChangeRequestBody = z.infer<typeof ConfirmEmailChangeRequestBody>
