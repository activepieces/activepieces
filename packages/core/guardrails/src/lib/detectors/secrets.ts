import { SecretsPermissiveness, ShieldSpan } from '../shield-types'
import { spanUtils } from './span-utils'

function detect({ text, permissiveness }: { text: string, permissiveness: SecretsPermissiveness }): ShieldSpan[] {
    const patterns = PATTERNS.filter((pattern) => LEVELS[permissiveness].includes(pattern.level))
    const spans = patterns.flatMap((pattern) => spanUtils.matches({ text, pattern: pattern.regex, ...(pattern.group === undefined ? {} : { group: pattern.group }) })
        .filter((range) => pattern.accept === undefined || pattern.accept(text.slice(range.start, range.end)))
        .map((range) => ({ ...range, label: 'SECRET' })))
    const entropy = permissiveness === SecretsPermissiveness.STRICT ? highEntropyTokens(text) : []
    return spanUtils.dedupe({ spans: [...spans, ...entropy] })
}

function highEntropyTokens(text: string): ShieldSpan[] {
    return spanUtils.matches({ text, pattern: /(?<![A-Za-z0-9+/=_-])[A-Za-z0-9+/=_-]{32,}(?![A-Za-z0-9+/=_-])/g })
        .filter((range) => {
            const token = text.slice(range.start, range.end)
            return mixesClasses(token) && shannonEntropy(token) >= 4.2
        })
        .map((range) => ({ ...range, label: 'SECRET' }))
}

function mixesClasses(token: string): boolean {
    return /[a-z]/.test(token) && /[A-Z]/.test(token) && /\d/.test(token)
}

function looksLikeToken(token: string): boolean {
    return (/[a-z]/.test(token) && /[A-Z]/.test(token) && /\d/.test(token)) || /^[a-f0-9]{32,}$/i.test(token) || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)
}

function shannonEntropy(token: string): number {
    const counts = [...token].reduce<Map<string, number>>((acc, char) => acc.set(char, (acc.get(char) ?? 0) + 1), new Map())
    return [...counts.values()].reduce((sum, count) => {
        const p = count / token.length
        return sum - p * Math.log2(p)
    }, 0)
}

const PATTERNS: SecretPattern[] = [
    { level: 'provider', regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY(?: BLOCK)?-----|$)/g },
    { level: 'provider', regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
    { level: 'provider', regex: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g },
    { level: 'provider', regex: /\bgithub_pat_[A-Za-z0-9_]{60,}\b/g },
    { level: 'provider', regex: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
    { level: 'provider', regex: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b/g },
    { level: 'provider', regex: /\bsk-ant-[A-Za-z0-9_-]{20,}/g },
    { level: 'provider', regex: /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{32,}/g },
    { level: 'provider', regex: /\bAIza[0-9A-Za-z_-]{35}\b/g },
    { level: 'provider', regex: /\bSG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}\b/g },
    { level: 'provider', regex: /\bhttps:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/]{20,}/g },
    { level: 'structured', regex: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g },
    { level: 'structured', regex: /\bBearer\s+([A-Za-z0-9._~+/-]{20,}=*)/g, group: 1, accept: looksLikeToken },
    { level: 'structured', regex: /\bBasic\s+([A-Za-z0-9+/]{20,}={0,2})(?![A-Za-z0-9+/=-])/g, group: 1, accept: (token) => /[a-z]/.test(token) && /[A-Z]/.test(token) },
    { level: 'structured', regex: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|rediss|amqps?|mssql):\/\/[^\s:/@]+:([^\s@/]+)@/g, group: 1 },
    { level: 'structured', regex: /[?&](?:sig|signature|X-Amz-Signature|token|access_token)=([A-Za-z0-9%._~+/-]{16,})/g, group: 1 },
    { level: 'structured', regex: /["']?\b(?:api[_-]?key|apikey|secret|client[_-]?secret|password|passwd|pwd|access[_-]?token|auth[_-]?token|x-api-key)\b["']?\s*[:=]\s*["']?([^\s"',;{}]{8,})/gi, group: 1, accept: (value) => !value.startsWith('{{') && !/^\*+$/.test(value) },
]

const LEVELS: Record<SecretsPermissiveness, SecretLevel[]> = {
    [SecretsPermissiveness.PERMISSIVE]: ['provider'],
    [SecretsPermissiveness.BALANCED]: ['provider', 'structured'],
    [SecretsPermissiveness.STRICT]: ['provider', 'structured'],
}

export const secretsDetector = { detect }

type SecretLevel = 'provider' | 'structured'
type SecretPattern = {
    level: SecretLevel
    regex: RegExp
    group?: number
    accept?: (match: string) => boolean
}
