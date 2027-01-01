import { injectionDetector } from './detectors/injection'
import { piiDetector } from './detectors/pii'
import { secretsDetector } from './detectors/secrets'
import { spanUtils } from './detectors/span-utils'
import { textRules } from './detectors/text-rules'
import { toolRules } from './detectors/tool-rules'
import { urlDetector } from './detectors/urls'
import { DataSensitivity, SHIELD_MODEL_ONLY_CHECKS, ShieldAction, ShieldCheck, ShieldEvaluation, ShieldFailMode, ShieldHit, ShieldMode, ShieldRule, ShieldSpan, ShieldStage, ShieldToolCall } from './shield-types'

function evaluate({ rules, stage, text, toolCall }: EvaluateParams): ShieldEvaluation {
    const active = activeRules({ rules, stage })
    const hits = active.flatMap((rule) => {
        const result = runDeterministic({ rule, text, toolCall })
        return result === null ? [] : [toHit({ rule, stage, score: result.score, spans: result.spans, labels: result.labels, source: 'DETERMINISTIC' })]
    })
    const pendingModelRuleIds = active.filter(needsModel).map((rule) => rule.id)
    return finalize({ stage, text, hits, pendingModelRuleIds })
}

function applyModelScores({ evaluation, rules, text, scores }: ApplyModelScoresParams): ShieldEvaluation {
    const pending = rules.filter((rule) => evaluation.pendingModelRuleIds.includes(rule.id))
    const modelHits = pending.flatMap((rule): ShieldHit[] => {
        const scored = scores[rule.id]
        if (scored === undefined) {
            return rule.failMode === ShieldFailMode.CLOSED ? [toHit({ rule, stage: evaluation.stage, score: 1, spans: [], labels: ['MODEL_UNAVAILABLE'], source: 'FAIL_CLOSED' })] : []
        }
        const existing = evaluation.hits.find((hit) => hit.ruleId === rule.id)
        const best = Math.max(scored.score, existing?.score ?? 0)
        if (best < thresholdOf(rule)) {
            return []
        }
        return [toHit({ rule, stage: evaluation.stage, score: best, spans: existing?.spans ?? [], labels: [...(existing?.labels ?? []), 'MODEL'], source: 'MODEL' })]
    })
    const replaced = new Set(modelHits.map((hit) => hit.ruleId))
    const hits = [...evaluation.hits.filter((hit) => !replaced.has(hit.ruleId)), ...modelHits]
    return finalize({ stage: evaluation.stage, text, hits, pendingModelRuleIds: [] })
}

function evaluateValue({ rules, stage, value, toolCall }: EvaluateValueParams): ValueEvaluation {
    const text = toolRules.stringLeaves(value).join('\n')
    const evaluation = evaluate({ rules, stage, text, toolCall })
    const redacting = evaluation.hits.some((hit) => hit.mode === ShieldMode.ENFORCE && hit.action === ShieldAction.REDACT && hit.spans.length > 0)
    return { evaluation, sanitizedValue: redacting ? mapStrings({ value, map: (leaf) => evaluate({ rules, stage, text: leaf, toolCall }).sanitizedText }) : value }
}

function sanitize({ text, hits }: { text: string, hits: ShieldHit[] }): string {
    return spanUtils.sanitize({ text, spans: hits.flatMap((hit) => hit.spans) })
}

function strictest(actions: ShieldAction[]): ShieldAction | null {
    return ACTION_ORDER.find((action) => actions.includes(action)) ?? null
}

function activeRules({ rules, stage }: { rules: ShieldRule[], stage: ShieldStage }): ShieldRule[] {
    return rules.filter((rule) => rule.enabled && rule.stages.includes(stage))
}

function needsModel(rule: ShieldRule): boolean {
    if (SHIELD_MODEL_ONLY_CHECKS.includes(rule.check)) {
        return true
    }
    return (rule.check === ShieldCheck.PROMPT_INJECTION || rule.check === ShieldCheck.JAILBREAK) && rule.config.useModel
}

function runDeterministic({ rule, text, toolCall }: { rule: ShieldRule, text: string, toolCall?: ShieldToolCall }): DeterministicResult | null {
    switch (rule.check) {
        case ShieldCheck.KEYWORDS:
            return fromSpans(textRules.keywords({ text, words: rule.config.keywords }))
        case ShieldCheck.CUSTOM_REGEX:
            return fromSpans(textRules.customRegex({ text, pattern: rule.config.pattern, placeholder: rule.config.placeholder, ...(rule.config.flags === undefined ? {} : { flags: rule.config.flags }) }))
        case ShieldCheck.URLS:
            return fromSpans(urlDetector.detect({ text, ...rule.config }))
        case ShieldCheck.SECRETS:
            return fromSpans(secretsDetector.detect({ text, permissiveness: rule.config.permissiveness }))
        case ShieldCheck.PII:
            return fromSpans(piiDetector.detect({ text, entities: rule.config.entities }))
        case ShieldCheck.PROMPT_INJECTION:
            return fromScore({ result: injectionDetector.promptInjection({ text }), threshold: rule.config.threshold })
        case ShieldCheck.JAILBREAK:
            return fromScore({ result: injectionDetector.jailbreak({ text }), threshold: rule.config.threshold })
        case ShieldCheck.TOOL_POLICY:
            return toolCall !== undefined && toolRules.matchesTool({ toolName: toolCall.toolName, patterns: rule.config.tools })
                ? { score: 1, spans: [], labels: [`TOOL:${toolCall.toolName}`] }
                : null
        case ShieldCheck.EXFILTRATION: {
            if (toolCall === undefined) {
                return null
            }
            const { external, sensitive } = toolRules.exfiltration({ toolCall, allowedDomains: rule.config.allowedDomains })
            return sensitive.length > 0 ? { score: 1, spans: [], labels: [...sensitive, ...external.map((host) => `DESTINATION:${host}`)] } : null
        }
        case ShieldCheck.NSFW:
        case ShieldCheck.TOPICAL:
        case ShieldCheck.CUSTOM_LLM:
            return null
    }
}

function fromSpans(spans: ShieldSpan[]): DeterministicResult | null {
    return spans.length === 0 ? null : { score: 1, spans, labels: uniqueLabels(spans) }
}

function fromScore({ result, threshold }: { result: { score: number, spans: ShieldSpan[] }, threshold: number }): DeterministicResult | null {
    return result.score >= threshold ? { score: result.score, spans: result.spans, labels: uniqueLabels(result.spans) } : null
}

function thresholdOf(rule: ShieldRule): number {
    switch (rule.check) {
        case ShieldCheck.PROMPT_INJECTION:
        case ShieldCheck.JAILBREAK:
        case ShieldCheck.NSFW:
        case ShieldCheck.TOPICAL:
        case ShieldCheck.CUSTOM_LLM:
            return rule.config.threshold
        default:
            return 0.5
    }
}

function toHit({ rule, stage, score, spans, labels, source }: { rule: ShieldRule, stage: ShieldStage, score: number, spans: ShieldSpan[], labels: string[], source: ShieldHit['source'] }): ShieldHit {
    return {
        ruleId: rule.id,
        ruleName: rule.name,
        check: rule.check,
        stage,
        action: rule.action,
        mode: rule.mode,
        score,
        spans,
        labels: [...new Set(labels)],
        sensitivity: highestSensitivity({ labels }),
        source,
    }
}

function highestSensitivity({ labels }: { labels: string[] }): DataSensitivity | null {
    const levels = labels.map(piiDetector.sensitivityOf)
    if (levels.includes(DataSensitivity.RESTRICTED)) {
        return DataSensitivity.RESTRICTED
    }
    return levels.includes(DataSensitivity.CONFIDENTIAL) ? DataSensitivity.CONFIDENTIAL : null
}

function finalize({ stage, text, hits, pendingModelRuleIds }: { stage: ShieldStage, text: string, hits: ShieldHit[], pendingModelRuleIds: string[] }): ShieldEvaluation {
    const enforced = hits.filter((hit) => hit.mode === ShieldMode.ENFORCE)
    const redactions = enforced.filter((hit) => hit.action === ShieldAction.REDACT)
    return {
        stage,
        hits,
        verdict: strictest(enforced.map((hit) => hit.action)),
        sanitizedText: redactions.length === 0 ? text : sanitize({ text, hits: redactions }),
        pendingModelRuleIds,
    }
}

function mapStrings({ value, map }: { value: unknown, map: (leaf: string) => string }): unknown {
    if (typeof value === 'string') {
        return map(value)
    }
    if (Array.isArray(value)) {
        return value.map((item) => mapStrings({ value: item, map }))
    }
    if (value !== null && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapStrings({ value: item, map })]))
    }
    return value
}

function uniqueLabels(spans: ShieldSpan[]): string[] {
    return [...new Set(spans.map((span) => span.label))]
}

const ACTION_ORDER: ShieldAction[] = [ShieldAction.BLOCK, ShieldAction.APPROVE, ShieldAction.REDACT, ShieldAction.FLAG]

export const shieldEngine = { evaluate, applyModelScores, evaluateValue, sanitize, strictest, needsModel, mapStrings, activeRules }

type EvaluateParams = {
    rules: ShieldRule[]
    stage: ShieldStage
    text: string
    toolCall?: ShieldToolCall
}
type EvaluateValueParams = Omit<EvaluateParams, 'text'> & { value: unknown }
type ValueEvaluation = { evaluation: ShieldEvaluation, sanitizedValue: unknown }
type ApplyModelScoresParams = {
    evaluation: ShieldEvaluation
    rules: ShieldRule[]
    text: string
    scores: Record<string, { score: number, reason: string }>
}
type DeterministicResult = { score: number, spans: ShieldSpan[], labels: string[] }
