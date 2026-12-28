import { ShieldSpan } from '../shield-types'

function matches({ text, pattern, group }: { text: string, pattern: RegExp, group?: number }): Range[] {
    const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`
    const regex = new RegExp(pattern.source, isNilGroup(group) ? flags : `${flags}d`)
    return regionStarts({ length: text.length }).flatMap((regionStart) => matchesInRegion({ text, regex, group, regionStart }))
}

function dedupe({ spans }: { spans: ShieldSpan[] }): ShieldSpan[] {
    const sorted = [...spans].sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start))
    return sorted.reduce<ShieldSpan[]>((kept, span) => {
        const covered = kept.some((existing) => existing.start <= span.start && existing.end >= span.end)
        return covered ? kept : [...kept, span]
    }, [])
}

function sanitize({ text, spans }: { text: string, spans: ShieldSpan[] }): string {
    const merged = [...spans].sort((a, b) => a.start - b.start).reduce<ShieldSpan[]>((acc, span) => {
        const last = acc.at(-1)
        if (last !== undefined && span.start < last.end) {
            return [...acc.slice(0, -1), { ...last, end: Math.max(last.end, span.end) }]
        }
        return [...acc, span]
    }, [])
    const { output, cursor } = merged.reduce(
        (acc, span) => ({ output: `${acc.output}${text.slice(acc.cursor, span.start)}[${span.label}]`, cursor: span.end }),
        { output: '', cursor: 0 },
    )
    return `${output}${text.slice(cursor)}`
}

function matchesInRegion({ text, regex, group, regionStart }: { text: string, regex: RegExp, group: number | undefined, regionStart: number }): Range[] {
    const regionEnd = regionStart + REGION_CHARS
    const windowStart = Math.max(0, regionStart - REGION_OVERLAP_CHARS)
    const window = text.slice(windowStart, regionEnd + REGION_OVERLAP_CHARS)
    return [...window.matchAll(new RegExp(regex.source, regex.flags))]
        .filter((match) => match[0].length > 0)
        .filter((match) => windowStart + match.index >= regionStart && windowStart + match.index < regionEnd)
        .map((match) => {
            if (isNilGroup(group)) {
                return { start: windowStart + match.index, end: windowStart + match.index + match[0].length }
            }
            const groupRange = match.indices?.[group]
            return groupRange === undefined ? undefined : { start: windowStart + groupRange[0], end: windowStart + groupRange[1] }
        })
        .filter((range): range is Range => range !== undefined)
}

function regionStarts({ length }: { length: number }): number[] {
    return Array.from({ length: Math.max(1, Math.ceil(length / REGION_CHARS)) }, (_, index) => index * REGION_CHARS)
}

function isNilGroup(group: number | undefined): group is undefined {
    return group === undefined
}

const REGION_CHARS = 200_000
const REGION_OVERLAP_CHARS = 4_096

export const spanUtils = { matches, dedupe, sanitize }

type Range = { start: number, end: number }
