import { isObject, tryCatch, tryCatchSync } from '@activepieces/core-utils'

async function boundToolResult({ result, save }: { result: unknown, save?: SaveFullOutput }): Promise<unknown> {
    const { parts, control, hiddenChars } = splitResult(result)
    const controlChars = Object.keys(control).length === 0 ? 0 : render(control).length
    const total = textSize(parts) + controlChars + hiddenChars
    if (total <= MAX_TOOL_RESULT_CHARS) {
        return result
    }
    const expanded = parts.map((part): Part => part.kind === 'media' ? part : { kind: 'data', value: expandJson({ value: part.value }) })
    const shown = fitParts({ parts: expanded, budget: Math.max(MAX_TOOL_RESULT_CHARS - NOTICE_RESERVE_CHARS - controlChars, 0) })
    const fullData = fullDataOf(expanded)
    const fileId = await saveFullData({ fullData, save })
    const notice = cutNotice({ shown: textSize(shown) + controlChars, total, saved: fileId === null ? null : { fileId, shape: describeShape(fullData) } })
    return {
        content: [{ type: 'text', text: notice }, ...shown.map(toContentPart)],
        ...control,
    }
}

function shrinkValue({ value, limits, ancestors = new Set<object>() }: { value: unknown, limits: ShrinkLimits, ancestors?: Set<object> }): unknown {
    if (typeof value === 'string') {
        return cutString({ text: value, keep: limits.maxStringLength })
    }
    if (!Array.isArray(value) && !isObject(value)) return value
    if (ancestors.has(value)) return '[circular]'
    ancestors.add(value)
    const shrunk = Array.isArray(value)
        ? shrinkArray({ value, limits, ancestors })
        : Object.fromEntries(Object.entries(value).map(([key, val]) => [key, shrinkValue({ value: val, limits, ancestors })]))
    ancestors.delete(value)
    return shrunk
}

function fitToBudget<T>({ value, maxBytes, wrap }: {
    value: unknown
    maxBytes: number
    wrap: (json: string) => T
}): T | null {
    for (const limits of SHRINK_LADDER) {
        const json = serialize(shrinkValue({ value, limits }))
        if (json === null) return null
        const wrapped = wrap(json)
        const size = byteSizeOf(wrapped)
        if (size !== null && size <= maxBytes) return wrapped
    }
    return null
}

function byteSizeOf(value: unknown): number | null {
    const serialized = typeof value === 'string' ? value : serialize(value)
    return serialized === null ? null : Buffer.byteLength(serialized, 'utf8')
}

function shrinkArray({ value, limits, ancestors }: { value: unknown[], limits: ShrinkLimits, ancestors: Set<object> }): unknown[] {
    const kept = value.slice(0, limits.maxArrayItems).map((item) => shrinkValue({ value: item, limits, ancestors }))
    return value.length > limits.maxArrayItems
        ? [...kept, `…and ${value.length - limits.maxArrayItems} more items`]
        : kept
}

function cutString({ text, keep }: { text: string, keep: number }): string {
    if (text.length <= keep) return text
    const headEnd = Math.floor(keep * HEAD_SHARE)
    const tailStart = text.length - (keep - headEnd)
    return `${text.slice(0, headEnd)}…[${tailStart - headEnd} chars omitted]${text.slice(tailStart)}`
}

function splitResult(result: unknown): { parts: Part[], control: Record<string, unknown>, hiddenChars: number } {
    if (!isObject(result)) {
        return { parts: [{ kind: 'data', value: result }], control: {}, hiddenChars: 0 }
    }
    const control = Object.fromEntries(Object.entries(result).filter(([key]) => CONTROL_KEYS.includes(key)))
    const body = Object.fromEntries(Object.entries(result).filter(([key]) => !CONTROL_KEYS.includes(key)))
    const content = body['content']
    if (!Array.isArray(content)) {
        return { parts: [{ kind: 'data', value: body }], control, hiddenChars: 0 }
    }
    const siblings = Object.fromEntries(Object.entries(body).filter(([key]) => !ENVELOPE_KEYS.includes(key)))
    const siblingParts: Part[] = Object.keys(siblings).length === 0 ? [] : [{ kind: 'data', value: siblings }]
    return {
        parts: [...content.map(toPart), ...siblingParts],
        control,
        hiddenChars: body['structuredContent'] === undefined ? 0 : render(body['structuredContent']).length,
    }
}

function toPart(contentPart: unknown): Part {
    if (!isObject(contentPart)) return { kind: 'data', value: contentPart }
    if (typeof contentPart['type'] === 'string' && MEDIA_PART_TYPES.includes(contentPart['type'])) return { kind: 'media', part: contentPart }
    const isText = contentPart['type'] === 'text' && typeof contentPart['text'] === 'string'
    return { kind: 'data', value: isText ? contentPart['text'] : contentPart }
}

function expandJson({ value, ancestors = new Set<object>() }: { value: unknown, ancestors?: Set<object> }): unknown {
    if (typeof value === 'string') {
        const parsed = parseJsonText(value)
        return parsed === value ? value : expandJson({ value: parsed, ancestors })
    }
    if (!Array.isArray(value) && !isObject(value)) return value
    if (ancestors.has(value)) return '[circular]'
    ancestors.add(value)
    const expanded = Array.isArray(value)
        ? value.map((item) => expandJson({ value: item, ancestors }))
        : Object.fromEntries(Object.entries(value).map(([key, item]) => [key, expandJson({ value: item, ancestors })]))
    ancestors.delete(value)
    return expanded
}

function parseJsonText(text: string): unknown {
    const trimmed = text.trimStart()
    if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return text
    const { data } = tryCatchSync((): unknown => JSON.parse(text))
    return Array.isArray(data) || isObject(data) ? data : text
}

function fitParts({ parts, budget }: { parts: Part[], budget: number }): Part[] {
    if (parts.every((part) => part.kind === 'media' || typeof part.value === 'string')) {
        return cutInOrder({ parts, budget })
    }
    for (const limits of SHRINK_LADDER) {
        const shrunk = shrinkParts({ parts, limits })
        if (textSize(shrunk) <= budget) return shrunk
    }
    return cutInOrder({ parts: shrinkParts({ parts, limits: SMALLEST_LIMITS }), budget })
}

function shrinkParts({ parts, limits }: { parts: Part[], limits: ShrinkLimits }): Part[] {
    return parts.map((part) => part.kind === 'media' ? part : { kind: 'data', value: shrinkValue({ value: part.value, limits }) })
}

function cutInOrder({ parts, budget }: { parts: Part[], budget: number }): Part[] {
    const kept: Part[] = []
    let left = budget
    let omitted = 0
    for (const part of parts) {
        if (part.kind === 'media') {
            kept.push(part)
            continue
        }
        const text = render(part.value)
        if (left <= 0) {
            omitted += text.length
            continue
        }
        kept.push({ kind: 'data', value: cutString({ text, keep: left }) })
        left -= text.length
    }
    return omitted === 0 ? kept : [...kept, { kind: 'data', value: `…[${omitted} chars omitted]` }]
}

function fullDataOf(parts: Part[]): unknown {
    const data = parts.flatMap((part) => part.kind === 'data' ? [part.value] : [])
    if (data.length === 1) return data[0]
    const largest = data.reduce<{ value: unknown, size: number }>((best, value) => {
        const size = render(value).length
        return size > best.size ? { value, size } : best
    }, { value: undefined, size: -1 })
    return largest.size >= textSize(parts) * DOMINANT_SHARE ? largest.value : data
}

async function saveFullData({ fullData, save }: { fullData: unknown, save: SaveFullOutput | undefined }): Promise<string | null> {
    const json = serialize(fullData)
    if (save === undefined || json === null) return null
    const { data } = await tryCatch(() => save({ json }))
    return data ?? null
}

function cutNotice({ shown, total, saved }: { shown: number, total: number, saved: { fileId: string, shape: string } | null }): string {
    const head = `${CUT_NOTICE_PREFIX} showing about ${shown} of ${total} chars. Shortened values are marked "…[N chars omitted]". This is not the full data.`
    if (saved === null) {
        return `${head} Not saved: narrow the request (filter, fewer fields, a page).]`
    }
    return `${head} Full output is saved as file ${saved.fileId}: to use the rest, call ap_run_code with inputFileIds:["${saved.fileId}"] and read inputs.data (${saved.shape}). Do not repeat this call to get it.]`
}

function describeShape(value: unknown): string {
    if (typeof value === 'string') return `a string of ${value.length} chars; search or slice it as a string`
    if (Array.isArray(value)) return `an array of ${value.length} items`
    if (!isObject(value)) return `a ${value === null ? 'null' : typeof value}`
    const entries = Object.entries(value)
    const fields = entries.slice(0, SHAPE_FIELD_LIMIT).map(([key, item]) => `${key}: ${fieldType(item)}`)
    return `an object {${fields.join(', ')}${entries.length > SHAPE_FIELD_LIMIT ? ', …' : ''}}`
}

function fieldType(value: unknown): string {
    if (Array.isArray(value)) return `array(${value.length})`
    if (value === null) return 'null'
    return isObject(value) ? 'object' : typeof value
}

function toContentPart(part: Part): unknown {
    return part.kind === 'media' ? part.part : { type: 'text', text: render(part.value) }
}

function textSize(parts: Part[]): number {
    return parts.reduce((sum, part) => part.kind === 'media' ? sum : sum + render(part.value).length, 0)
}

function render(value: unknown): string {
    if (typeof value === 'string') return value
    return serialize(value) ?? serialize(shrinkValue({ value, limits: UNLIMITED })) ?? String(value)
}

function serialize(value: unknown): string | null {
    const { data } = tryCatchSync((): string | undefined => JSON.stringify(value))
    return data ?? null
}

const HEAD_SHARE = 0.8
const NOTICE_RESERVE_CHARS = 600
const DOMINANT_SHARE = 0.9
const SHAPE_FIELD_LIMIT = 8
const MEDIA_PART_TYPES = ['image', 'media', 'file', 'audio']
const CONTROL_KEYS = ['_meta', 'isError', 'billedAtCost', 'producedFiles']
const ENVELOPE_KEYS = ['content', 'structuredContent']
const UNLIMITED: ShrinkLimits = { maxStringLength: Number.POSITIVE_INFINITY, maxArrayItems: Number.POSITIVE_INFINITY }
const SMALLEST_LIMITS: ShrinkLimits = { maxStringLength: 40, maxArrayItems: 10 }

const SHRINK_LADDER: ShrinkLimits[] = [
    { maxStringLength: 32_000, maxArrayItems: 200 },
    { maxStringLength: 8_000, maxArrayItems: 200 },
    { maxStringLength: 2_000, maxArrayItems: 200 },
    { maxStringLength: 400, maxArrayItems: 100 },
    { maxStringLength: 200, maxArrayItems: 50 },
    { maxStringLength: 80, maxArrayItems: 25 },
    SMALLEST_LIMITS,
]

type Part = { kind: 'media', part: unknown } | { kind: 'data', value: unknown }

export const MAX_TOOL_RESULT_CHARS = 40_000

export const MAX_TOOL_RESULT_BYTES = 128 * 1024

export const CUT_NOTICE_PREFIX = '[Output cut:'

export const largeResultUtils = {
    boundToolResult,
    shrinkValue,
    fitToBudget,
    byteSizeOf,
}

export type ShrinkLimits = { maxStringLength: number, maxArrayItems: number }

export type SaveFullOutput = (args: { json: string }) => Promise<string | null>
