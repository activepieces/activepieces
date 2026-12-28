import { RE2JS } from 're2js'

function compile({ pattern, flags }: { pattern: string, flags?: string }): RE2JS | null {
    try {
        return RE2JS.compile(pattern, flagBits({ flags: flags ?? '' }))
    }
    catch {
        return null
    }
}

function isValid({ pattern, flags }: { pattern: string, flags?: string }): boolean {
    return compile({ pattern, ...(flags === undefined ? {} : { flags }) }) !== null
}

function matches({ text, regex }: { text: string, regex: RE2JS }): Range[] {
    const matcher = regex.matcher(text)
    const found: Range[] = []
    while (matcher.find()) {
        if (matcher.end() > matcher.start()) {
            found.push({ start: matcher.start(), end: matcher.end() })
        }
    }
    return found
}

function flagBits({ flags }: { flags: string }): number {
    return [...flags].reduce((bits, flag) => bits | (FLAG_BITS[flag] ?? 0), 0)
}

const FLAG_BITS: Record<string, number> = {
    i: RE2JS.CASE_INSENSITIVE,
    m: RE2JS.MULTILINE,
    s: RE2JS.DOTALL,
}

export const safeRegex = { compile, isValid, matches }

type Range = { start: number, end: number }
