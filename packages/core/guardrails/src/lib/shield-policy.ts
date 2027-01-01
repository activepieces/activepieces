import { PiiEntity, SecretsPermissiveness, ShieldAction, ShieldCheck, ShieldFailMode, ShieldMode, ShieldRule, ShieldStage } from './shield-types'

function recommended(): ShieldRule[] {
    return [
        ...modelBoundaryFloor().slice(0, 1),
        {
            id: 'recommended-secrets',
            name: 'Redact secrets',
            enabled: true,
            check: ShieldCheck.SECRETS,
            stages: [ShieldStage.INPUT, ShieldStage.TOOL_RESULT, ShieldStage.MODEL_IO, ShieldStage.OUTPUT],
            action: ShieldAction.REDACT,
            mode: ShieldMode.ENFORCE,
            config: { permissiveness: SecretsPermissiveness.BALANCED },
        },
        {
            id: 'recommended-prompt-injection',
            name: 'Block prompt injection in tool results',
            enabled: true,
            check: ShieldCheck.PROMPT_INJECTION,
            stages: [ShieldStage.TOOL_RESULT],
            action: ShieldAction.BLOCK,
            mode: ShieldMode.ENFORCE,
            failMode: ShieldFailMode.OPEN,
            config: { threshold: 0.7, useModel: true },
        },
        {
            id: 'recommended-jailbreak',
            name: 'Monitor jailbreak attempts',
            enabled: true,
            check: ShieldCheck.JAILBREAK,
            stages: [ShieldStage.INPUT],
            action: ShieldAction.BLOCK,
            mode: ShieldMode.MONITOR,
            failMode: ShieldFailMode.OPEN,
            config: { threshold: 0.7, useModel: false },
        },
        {
            id: 'recommended-exfiltration',
            name: 'Approve sensitive data leaving to external destinations',
            enabled: true,
            check: ShieldCheck.EXFILTRATION,
            stages: [ShieldStage.TOOL_ARGS],
            action: ShieldAction.APPROVE,
            mode: ShieldMode.ENFORCE,
            config: { allowedDomains: [] },
        },
        {
            id: 'recommended-restricted-output',
            name: 'Redact restricted data in agent replies',
            enabled: true,
            check: ShieldCheck.PII,
            stages: [ShieldStage.OUTPUT],
            action: ShieldAction.REDACT,
            mode: ShieldMode.ENFORCE,
            config: { entities: RESTRICTED_ENTITIES },
        },
        {
            id: 'recommended-nsfw',
            name: 'Monitor NSFW content',
            enabled: false,
            check: ShieldCheck.NSFW,
            stages: [ShieldStage.INPUT, ShieldStage.OUTPUT],
            action: ShieldAction.FLAG,
            mode: ShieldMode.MONITOR,
            failMode: ShieldFailMode.OPEN,
            config: { threshold: 0.7 },
        },
    ]
}

function modelBoundaryFloor(): ShieldRule[] {
    return [
        {
            id: 'recommended-pii-model-boundary',
            name: 'Tokenize PII before it reaches a model',
            enabled: true,
            check: ShieldCheck.PII,
            stages: [ShieldStage.MODEL_IO],
            action: ShieldAction.REDACT,
            mode: ShieldMode.ENFORCE,
            config: { entities: Object.values(PiiEntity) },
        },
        {
            id: 'recommended-secrets',
            name: 'Redact secrets',
            enabled: true,
            check: ShieldCheck.SECRETS,
            stages: [ShieldStage.MODEL_IO],
            action: ShieldAction.REDACT,
            mode: ShieldMode.ENFORCE,
            config: { permissiveness: SecretsPermissiveness.BALANCED },
        },
    ]
}

function template({ check, id }: { check: ShieldCheck, id: string }): ShieldRule {
    const base = { id, enabled: true, mode: ShieldMode.MONITOR }
    switch (check) {
        case ShieldCheck.KEYWORDS:
            return { ...base, check, name: 'Keywords', stages: [ShieldStage.INPUT, ShieldStage.OUTPUT], action: ShieldAction.BLOCK, config: { keywords: ['confidential'] } }
        case ShieldCheck.CUSTOM_REGEX:
            return { ...base, check, name: 'Custom regex', stages: [ShieldStage.INPUT, ShieldStage.OUTPUT], action: ShieldAction.REDACT, config: { pattern: '\\bORDER-\\d{6}\\b', placeholder: 'ORDER_ID' } }
        case ShieldCheck.URLS:
            return { ...base, check, name: 'URLs', stages: [ShieldStage.INPUT, ShieldStage.OUTPUT], action: ShieldAction.FLAG, config: { allowedDomains: [], allowedSchemes: ['https'], blockUserinfo: true, allowSubdomains: true } }
        case ShieldCheck.SECRETS:
            return { ...base, check, name: 'Secrets', stages: [ShieldStage.INPUT, ShieldStage.TOOL_RESULT, ShieldStage.MODEL_IO, ShieldStage.OUTPUT], action: ShieldAction.REDACT, config: { permissiveness: SecretsPermissiveness.BALANCED } }
        case ShieldCheck.PII:
            return { ...base, check, name: 'PII', stages: [ShieldStage.MODEL_IO], action: ShieldAction.REDACT, config: { entities: Object.values(PiiEntity) } }
        case ShieldCheck.PROMPT_INJECTION:
            return { ...base, check, name: 'Prompt injection', stages: [ShieldStage.TOOL_RESULT], action: ShieldAction.BLOCK, failMode: ShieldFailMode.OPEN, config: { threshold: 0.7, useModel: false } }
        case ShieldCheck.JAILBREAK:
            return { ...base, check, name: 'Jailbreak', stages: [ShieldStage.INPUT], action: ShieldAction.BLOCK, failMode: ShieldFailMode.OPEN, config: { threshold: 0.7, useModel: false } }
        case ShieldCheck.NSFW:
            return { ...base, check, name: 'NSFW', stages: [ShieldStage.INPUT, ShieldStage.OUTPUT], action: ShieldAction.FLAG, failMode: ShieldFailMode.OPEN, config: { threshold: 0.7 } }
        case ShieldCheck.TOPICAL:
            return { ...base, check, name: 'Topical alignment', stages: [ShieldStage.INPUT], action: ShieldAction.BLOCK, failMode: ShieldFailMode.OPEN, config: { threshold: 0.7, scope: 'Customer support for our product: accounts, billing, orders and troubleshooting.' } }
        case ShieldCheck.CUSTOM_LLM:
            return { ...base, check, name: 'Custom check', stages: [ShieldStage.INPUT], action: ShieldAction.FLAG, failMode: ShieldFailMode.OPEN, config: { threshold: 0.7, prompt: 'the text asks for legal or medical advice.' } }
        case ShieldCheck.TOOL_POLICY:
            return { ...base, check, name: 'Tool approval', stages: [ShieldStage.TOOL_ARGS], action: ShieldAction.APPROVE, config: { tools: ['*delete*'] } }
        case ShieldCheck.EXFILTRATION:
            return { ...base, check, name: 'Exfiltration', stages: [ShieldStage.TOOL_ARGS], action: ShieldAction.APPROVE, config: { allowedDomains: [] } }
    }
}

function outputMaskedLabels(rules: ShieldRule[]): string[] {
    const labels = rules
        .filter((rule) => rule.enabled && rule.mode === ShieldMode.ENFORCE && rule.action === ShieldAction.REDACT && rule.stages.includes(ShieldStage.OUTPUT))
        .flatMap((rule): string[] => {
            switch (rule.check) {
                case ShieldCheck.PII:
                    return rule.config.entities
                case ShieldCheck.SECRETS:
                    return ['SECRET']
                default:
                    return []
            }
        })
    return [...new Set(labels)]
}

function effective({ platformRules, projectRules }: { platformRules: ShieldRule[], projectRules: ShieldRule[] }): ShieldRule[] {
    const platformIds = new Set(platformRules.map((rule) => rule.id))
    return [...platformRules, ...projectRules.filter((rule) => !platformIds.has(rule.id))]
}

const RESTRICTED_ENTITIES: PiiEntity[] = [
    PiiEntity.US_SSN,
    PiiEntity.CREDIT_CARD,
    PiiEntity.BANK_ACCOUNT,
    PiiEntity.US_BANK_ROUTING,
    PiiEntity.IBAN,
    PiiEntity.SWIFT_BIC,
    PiiEntity.DRIVER_LICENSE,
    PiiEntity.DATE_OF_BIRTH,
]

export const shieldPolicy = { recommended, modelBoundaryFloor, template, effective, outputMaskedLabels, RESTRICTED_ENTITIES }
