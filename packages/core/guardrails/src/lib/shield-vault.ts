import { shieldEngine } from './shield-engine'
import { ShieldAction, ShieldHit, ShieldMode, ShieldRule, ShieldStage } from './shield-types'

function create(): ShieldVault {
    const tokenByValue = new Map<string, string>()
    const valueByToken = new Map<string, string>()
    const countByLabel = new Map<string, number>()

    const tokenFor = ({ value, label }: { value: string, label: string }): string => {
        const existing = tokenByValue.get(value)
        if (existing !== undefined) {
            return existing
        }
        const next = (countByLabel.get(label) ?? 0) + 1
        countByLabel.set(label, next)
        const token = `<${label}_${next}>`
        tokenByValue.set(value, token)
        valueByToken.set(token, value)
        return token
    }

    const replaceKnown = (text: string): string => [...tokenByValue.entries()]
        .sort(([a], [b]) => b.length - a.length)
        .reduce((acc, [value, token]) => (acc.includes(value) ? acc.split(value).join(token) : acc), text)

    const tokenize = ({ text: raw, rules }: { text: string, rules: ShieldRule[] }): TokenizeResult => {
        const text = replaceKnown(raw)
        const evaluation = shieldEngine.evaluate({ rules, stage: ShieldStage.MODEL_IO, text })
        const redacting = evaluation.hits.filter((hit) => hit.mode === ShieldMode.ENFORCE && hit.action === ShieldAction.REDACT)
        const spans = mergedSpans(redacting)
        const { output, cursor } = spans.reduce(
            (acc, span) => ({ output: `${acc.output}${text.slice(acc.cursor, span.start)}${tokenFor({ value: text.slice(span.start, span.end), label: span.label })}`, cursor: span.end }),
            { output: '', cursor: 0 },
        )
        return { text: `${output}${text.slice(cursor)}`, hits: evaluation.hits }
    }

    const detokenize = (text: string): string => {
        if (valueByToken.size === 0 || !text.includes('<')) {
            return text
        }
        return text.replace(TOKEN_PATTERN, (token) => valueByToken.get(token) ?? token)
    }

    const detokenizeJson = (text: string): string => {
        if (valueByToken.size === 0 || !text.includes('<')) {
            return text
        }
        return text.replace(TOKEN_PATTERN, (token) => {
            const value = valueByToken.get(token)
            return value === undefined ? token : JSON.stringify(value).slice(1, -1)
        })
    }

    const reveal = ({ text, maskedLabels }: { text: string, maskedLabels: string[] }): string => {
        if (maskedLabels.length === 0) {
            return detokenize(text)
        }
        if (valueByToken.size === 0 || !text.includes('<')) {
            return text
        }
        return text.replace(TOKEN_PATTERN, (token) => {
            const value = valueByToken.get(token)
            if (value === undefined) {
                return token
            }
            const label = token.slice(1, token.lastIndexOf('_'))
            return maskedLabels.includes(label) ? `[${label}]` : value
        })
    }

    return {
        tokenize,
        detokenize,
        detokenizeJson,
        reveal,
        detokenizeValue: (value) => shieldEngine.mapStrings({ value, map: detokenize }),
        size: () => valueByToken.size,
    }
}

function mergedSpans(hits: ShieldHit[]): ShieldHit['spans'] {
    return hits.flatMap((hit) => hit.spans)
        .sort((a, b) => a.start - b.start || b.end - a.end)
        .reduce<ShieldHit['spans']>((acc, span) => {
            const last = acc.at(-1)
            return last !== undefined && span.start < last.end ? acc : [...acc, span]
        }, [])
}

const TOKEN_PATTERN = /<[A-Z_]+_\d+>/g

export const shieldVault = { create, TOKEN_PATTERN }

export type ShieldVault = {
    tokenize: (input: { text: string, rules: ShieldRule[] }) => TokenizeResult
    detokenize: (text: string) => string
    detokenizeJson: (text: string) => string
    reveal: (input: { text: string, maskedLabels: string[] }) => string
    detokenizeValue: (value: unknown) => unknown
    size: () => number
}
type TokenizeResult = { text: string, hits: ShieldHit[] }
