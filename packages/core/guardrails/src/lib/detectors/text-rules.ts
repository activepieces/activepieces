import { ShieldSpan } from '../shield-types'
import { safeRegex } from './safe-regex'
import { spanUtils } from './span-utils'

function keywords({ text, words }: { text: string, words: string[] }): ShieldSpan[] {
    const spans = words.flatMap((word) => {
        const escaped = escapeRegex(word.trim())
        if (escaped.length === 0) {
            return []
        }
        return spanUtils.matches({ text, pattern: new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, 'giu') })
            .map((range) => ({ ...range, label: 'KEYWORD' }))
    })
    return spanUtils.dedupe({ spans })
}

function customRegex({ text, pattern, flags, placeholder }: { text: string, pattern: string, flags?: string, placeholder: string }): ShieldSpan[] {
    const compiled = safeRegex.compile({ pattern, ...(flags === undefined ? {} : { flags }) })
    if (compiled === null) {
        return []
    }
    return safeRegex.matches({ text, regex: compiled }).map((range) => ({ ...range, label: placeholder }))
}

function escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export const textRules = { keywords, customRegex }
