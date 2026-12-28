import { z } from 'zod'
import { safeRegex } from './detectors/safe-regex'

function translationKey<K extends string>(key: K): K {
    return key
}

export enum ShieldCheck {
    KEYWORDS = 'KEYWORDS',
    CUSTOM_REGEX = 'CUSTOM_REGEX',
    URLS = 'URLS',
    SECRETS = 'SECRETS',
    PII = 'PII',
    PROMPT_INJECTION = 'PROMPT_INJECTION',
    JAILBREAK = 'JAILBREAK',
    NSFW = 'NSFW',
    TOPICAL = 'TOPICAL',
    CUSTOM_LLM = 'CUSTOM_LLM',
    TOOL_POLICY = 'TOOL_POLICY',
    EXFILTRATION = 'EXFILTRATION',
}

export enum ShieldStage {
    INPUT = 'INPUT',
    TOOL_ARGS = 'TOOL_ARGS',
    TOOL_RESULT = 'TOOL_RESULT',
    MODEL_IO = 'MODEL_IO',
    OUTPUT = 'OUTPUT',
}

export enum ShieldAction {
    BLOCK = 'BLOCK',
    APPROVE = 'APPROVE',
    REDACT = 'REDACT',
    FLAG = 'FLAG',
}

export enum ShieldMode {
    ENFORCE = 'ENFORCE',
    MONITOR = 'MONITOR',
}

export enum ShieldFailMode {
    OPEN = 'OPEN',
    CLOSED = 'CLOSED',
}

export enum PiiEntity {
    EMAIL_ADDRESS = 'EMAIL_ADDRESS',
    PHONE_NUMBER = 'PHONE_NUMBER',
    CREDIT_CARD = 'CREDIT_CARD',
    US_SSN = 'US_SSN',
    IP_ADDRESS = 'IP_ADDRESS',
    IBAN = 'IBAN',
    US_BANK_ROUTING = 'US_BANK_ROUTING',
    VIN = 'VIN',
    DRIVER_LICENSE = 'DRIVER_LICENSE',
    BANK_ACCOUNT = 'BANK_ACCOUNT',
    SWIFT_BIC = 'SWIFT_BIC',
    DATE_OF_BIRTH = 'DATE_OF_BIRTH',
}

export enum DataSensitivity {
    RESTRICTED = 'RESTRICTED',
    CONFIDENTIAL = 'CONFIDENTIAL',
}

export enum SecretsPermissiveness {
    STRICT = 'STRICT',
    BALANCED = 'BALANCED',
    PERMISSIVE = 'PERMISSIVE',
}

export const SHIELD_LLM_CHECKS: ReadonlyArray<ShieldCheck> = [
    ShieldCheck.JAILBREAK,
    ShieldCheck.PROMPT_INJECTION,
    ShieldCheck.NSFW,
    ShieldCheck.TOPICAL,
    ShieldCheck.CUSTOM_LLM,
]

export const SHIELD_MODEL_ONLY_CHECKS: ReadonlyArray<ShieldCheck> = [
    ShieldCheck.NSFW,
    ShieldCheck.TOPICAL,
    ShieldCheck.CUSTOM_LLM,
]

const RuleBase = {
    id: z.string().min(1),
    name: z.string().min(1),
    enabled: z.boolean(),
    stages: z.array(z.enum(ShieldStage)).min(1),
    action: z.enum(ShieldAction),
    mode: z.enum(ShieldMode),
    failMode: z.enum(ShieldFailMode).optional(),
}

const Threshold = z.number().min(0).max(1)

export const ShieldRule = z.discriminatedUnion('check', [
    z.object({ ...RuleBase, check: z.literal(ShieldCheck.KEYWORDS), config: z.object({ keywords: z.array(z.string().min(1)).min(1) }) }),
    z.object({ ...RuleBase, check: z.literal(ShieldCheck.CUSTOM_REGEX), config: z.object({ pattern: z.string().min(1).max(500).refine((pattern) => safeRegex.isValid({ pattern }), translationKey('unsafeRegex')), flags: z.string().regex(/^[imsu]*$/).optional(), placeholder: z.string().min(1).max(64) }) }),
    z.object({ ...RuleBase, check: z.literal(ShieldCheck.URLS), config: z.object({ allowedDomains: z.array(z.string().min(1)), allowedSchemes: z.array(z.string().min(1)).min(1), blockUserinfo: z.boolean(), allowSubdomains: z.boolean() }) }),
    z.object({ ...RuleBase, check: z.literal(ShieldCheck.SECRETS), config: z.object({ permissiveness: z.enum(SecretsPermissiveness) }) }),
    z.object({ ...RuleBase, check: z.literal(ShieldCheck.PII), config: z.object({ entities: z.array(z.enum(PiiEntity)).min(1) }) }),
    z.object({ ...RuleBase, check: z.literal(ShieldCheck.PROMPT_INJECTION), config: z.object({ threshold: Threshold, useModel: z.boolean() }) }),
    z.object({ ...RuleBase, check: z.literal(ShieldCheck.JAILBREAK), config: z.object({ threshold: Threshold, useModel: z.boolean() }) }),
    z.object({ ...RuleBase, check: z.literal(ShieldCheck.NSFW), config: z.object({ threshold: Threshold }) }),
    z.object({ ...RuleBase, check: z.literal(ShieldCheck.TOPICAL), config: z.object({ threshold: Threshold, scope: z.string().min(1).max(2000) }) }),
    z.object({ ...RuleBase, check: z.literal(ShieldCheck.CUSTOM_LLM), config: z.object({ threshold: Threshold, prompt: z.string().min(1).max(2000) }) }),
    z.object({ ...RuleBase, check: z.literal(ShieldCheck.TOOL_POLICY), config: z.object({ tools: z.array(z.string().min(1)).min(1) }) }),
    z.object({ ...RuleBase, check: z.literal(ShieldCheck.EXFILTRATION), config: z.object({ allowedDomains: z.array(z.string().min(1)) }) }),
])

export const ShieldSpan = z.object({
    start: z.number(),
    end: z.number(),
    label: z.string(),
})

export const ShieldHit = z.object({
    ruleId: z.string(),
    ruleName: z.string(),
    check: z.enum(ShieldCheck),
    stage: z.enum(ShieldStage),
    action: z.enum(ShieldAction),
    mode: z.enum(ShieldMode),
    score: z.number(),
    spans: z.array(ShieldSpan),
    labels: z.array(z.string()),
    sensitivity: z.enum(DataSensitivity).nullable(),
    source: z.enum(['DETERMINISTIC', 'MODEL', 'FAIL_CLOSED']),
})

export const ShieldEvaluation = z.object({
    stage: z.enum(ShieldStage),
    hits: z.array(ShieldHit),
    verdict: z.enum(ShieldAction).nullable(),
    sanitizedText: z.string(),
    pendingModelRuleIds: z.array(z.string()),
})

export type ShieldRule = z.infer<typeof ShieldRule>
export type ShieldSpan = z.infer<typeof ShieldSpan>
export type ShieldHit = z.infer<typeof ShieldHit>
export type ShieldEvaluation = z.infer<typeof ShieldEvaluation>
export type ShieldToolCall = {
    toolName: string
    input: unknown
    isWrite: boolean
}
export type DetectorResult = {
    spans: ShieldSpan[]
    score: number
}
