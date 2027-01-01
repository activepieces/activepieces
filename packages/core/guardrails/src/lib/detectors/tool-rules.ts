import { PiiEntity, SecretsPermissiveness, ShieldToolCall } from '../shield-types'
import { piiDetector } from './pii'
import { secretsDetector } from './secrets'
import { urlDetector } from './urls'

function matchesTool({ toolName, patterns }: { toolName: string, patterns: string[] }): boolean {
    return patterns.some((pattern) => globToRegex(pattern.trim()).test(toolName))
}

function exfiltration({ toolCall, allowedDomains }: { toolCall: ShieldToolCall, allowedDomains: string[] }): ExfiltrationResult {
    if (!toolCall.isWrite) {
        return { external: [], sensitive: [] }
    }
    const text = stringLeaves(toolCall.input).join('\n')
    const emailHosts = piiDetector.detect({ text, entities: [PiiEntity.EMAIL_ADDRESS] })
        .map((span) => text.slice(span.start, span.end).split('@')[1]?.toLowerCase())
    const urlHosts = urlDetector.find({ text }).map((found) => urlDetector.hostOf(found.raw))
    const external = unique([...emailHosts, ...urlHosts].filter((host): host is string => typeof host === 'string' && host.length > 0)
        .filter((host) => !urlDetector.hostAllowed({ host, allowedDomains, allowSubdomains: true })))
    if (external.length === 0) {
        return { external, sensitive: [] }
    }
    const piiLabels = piiDetector.detect({ text, entities: SENSITIVE_PII }).map((span) => span.label)
    const secretLabels = secretsDetector.detect({ text, permissiveness: SecretsPermissiveness.BALANCED }).map((span) => span.label)
    return { external, sensitive: unique([...piiLabels, ...secretLabels]) }
}

function stringLeaves(value: unknown): string[] {
    if (typeof value === 'string') {
        return [value]
    }
    if (Array.isArray(value)) {
        return value.flatMap(stringLeaves)
    }
    if (value !== null && typeof value === 'object') {
        return Object.values(value).flatMap(stringLeaves)
    }
    return []
}

function globToRegex(pattern: string): RegExp {
    const source = pattern.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')
    return new RegExp(`^${source}$`, 'i')
}

function unique(values: string[]): string[] {
    return [...new Set(values)]
}

const SENSITIVE_PII: PiiEntity[] = Object.values(PiiEntity).filter((entity) => entity !== PiiEntity.EMAIL_ADDRESS)

export const toolRules = { matchesTool, exfiltration, stringLeaves }

type ExfiltrationResult = { external: string[], sensitive: string[] }
