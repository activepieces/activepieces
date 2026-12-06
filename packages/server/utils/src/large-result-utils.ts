import { isObject, tryCatch, tryCatchSync } from '@activepieces/core-utils'

async function boundToolResult({ result, toolName, saveFullOutput }: { result: unknown, toolName: string, saveFullOutput?: SaveFullOutput }): Promise<unknown> {
    const total = visibleSize(result)
    if (total <= MAX_TOOL_RESULT_CHARS) {
        return result
    }
    const { parts, kept } = splitResult(result)
    const { fullData, largestPart } = fullDataOf({ result, parts })
    const fileId = await saveFullData({ fullData, fileName: `${toolName}-result.json`, saveFullOutput })
    const expanded = expandJson({ value: fullData })
    const saved = fileId === null ? null : {
        fileId,
        shape: `${describeShape(expanded)}${largestPart === null ? '' : `; the largest part is [${largestPart}]`}`,
        howToRead: largestPart === null ? listHint({ value: expanded, fileId }) : null,
    }
    return fitOutput({
        parts: mapData({ parts, map: (value) => expandJson({ value }) }),
        kept,
        notice: (shown) => cutNotice({ shown, total, saved }),
    })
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

function textPartsOf(result: unknown): string[] | null {
    if (!isObject(result) || !Array.isArray(result['content'])) {
        return null
    }
    return result['content'].flatMap((part) => isObject(part) && part['type'] === 'text' && typeof part['text'] === 'string' ? [part['text']] : [])
}

function wasCut(result: unknown): boolean {
    return textPartsOf(result)?.at(-1)?.startsWith(CUT_NOTICE_PREFIX) ?? false
}

function cutBodyOf(result: unknown): unknown {
    return wasCut(result) ? parseJsonText(textPartsOf(result)?.slice(0, -1).join('') ?? '') : result
}

function savedFileIdOf(output: unknown): string | null {
    const result = unwrapModelOutput(parseJsonText(output))
    if (!wasCut(result)) {
        return null
    }
    return textPartsOf(result)?.at(-1)?.match(SAVED_FILE_PATTERN)?.[1] ?? null
}

function unwrapModelOutput(output: unknown): unknown {
    if (!isObject(output)) return output
    if (output['type'] === 'json' && 'value' in output) return output['value']
    if (output['type'] === 'content' && Array.isArray(output['value'])) return { content: output['value'] }
    return output
}

function fitOutput({ parts, kept, notice }: { parts: Part[], kept: Record<string, unknown>, notice: (shown: number) => string }): Record<string, unknown> {
    const emptyOutput = { content: [{ type: 'text', text: notice(MAX_TOOL_RESULT_CHARS) }], ...kept }
    const fitted = fitParts({ parts, budget: MAX_TOOL_RESULT_CHARS - visibleSize(emptyOutput) })
    const escapeTrimmed = trimOvershoot({ shown: fitted, kept, notice, ratio: escapeRatio(fitted) })
    return toOutput({ shown: trimOvershoot({ shown: escapeTrimmed, kept, notice, ratio: 1 }), kept, notice })
}

function trimOvershoot({ shown, kept, notice, ratio }: { shown: Part[], kept: Record<string, unknown>, notice: (shown: number) => string, ratio: number }): Part[] {
    const overshoot = visibleSize(toOutput({ shown, kept, notice })) - MAX_TOOL_RESULT_CHARS
    if (overshoot <= 0) {
        return shown
    }
    return cutInOrder({ parts: shown, budget: Math.max(textSize(shown) - Math.ceil(overshoot / ratio) - CUT_MARGIN_CHARS, 0) })
}

function escapeRatio(parts: Part[]): number {
    const raw = textSize(parts)
    return raw === 0 ? 1 : Math.max(serializedPartsSize(parts) / raw, 1)
}

function toOutput({ shown, kept, notice }: { shown: Part[], kept: Record<string, unknown>, notice: (shown: number) => string }): Record<string, unknown> {
    return { content: [...shown.map(toContentPart), { type: 'text', text: notice(textSize(shown)) }], ...kept }
}

function splitResult(result: unknown): { parts: Part[], kept: Record<string, unknown> } {
    if (!isObject(result)) {
        return { parts: [{ kind: 'data', value: result }], kept: {} }
    }
    const content = result['content']
    const kept: Record<string, unknown> = {}
    const folded: Record<string, unknown> = {}
    let keptChars = 0
    for (const [key, value] of Object.entries(result)) {
        if (Array.isArray(content) && ENVELOPE_KEYS.includes(key)) continue
        const size = key.length + render(value).length
        if (key !== 'content' && size <= SMALL_FIELD_CHARS && keptChars + size <= KEPT_FIELDS_CHARS) {
            kept[key] = value
            keptChars += size
        }
        else {
            folded[key] = value
        }
    }
    const foldedValues = Object.values(folded)
    const foldedParts: Part[] = foldedValues.length === 0 ? [] : [{ kind: 'data', value: foldedValues.length === 1 && typeof foldedValues[0] === 'string' ? foldedValues[0] : folded }]
    return { parts: [...(Array.isArray(content) ? content.map(toPart) : []), ...foldedParts], kept }
}

function toPart(contentPart: unknown): Part {
    if (isMediaPart(contentPart)) return { kind: 'media', part: contentPart }
    const isText = isObject(contentPart) && contentPart['type'] === 'text' && typeof contentPart['text'] === 'string'
    return { kind: 'data', value: isText ? contentPart['text'] : contentPart }
}

function fullDataOf({ result, parts }: { result: unknown, parts: Part[] }): { fullData: unknown, largestPart: number | null } {
    if (isObject(result) && !Array.isArray(result['content'])) {
        return { fullData: result, largestPart: null }
    }
    const values = parts.flatMap((part) => part.kind === 'data' ? [part.value] : [])
    if (values.length < 2) {
        return { fullData: values.length === 1 ? values[0] : values, largestPart: null }
    }
    return { fullData: values, largestPart: largestIndexOf(values) }
}

function largestIndexOf(values: unknown[]): number {
    const sizes = values.map((value) => render(value).length)
    return sizes.indexOf(Math.max(...sizes))
}

function expandJson({ value, depth = 0, ancestors = new Set<object>() }: { value: unknown, depth?: number, ancestors?: Set<object> }): unknown {
    if (depth > MAX_DEPTH) return TOO_DEEP
    if (typeof value === 'string') {
        const parsed = parseJsonText(value)
        return parsed === value ? value : expandJson({ value: parsed, depth: depth + 1, ancestors })
    }
    if (!Array.isArray(value) && !isObject(value)) return value
    if (ancestors.has(value)) return '[circular]'
    ancestors.add(value)
    const expanded = Array.isArray(value)
        ? value.map((item) => expandJson({ value: item, depth: depth + 1, ancestors }))
        : Object.fromEntries(Object.entries(value).map(([key, item]) => [key, expandJson({ value: item, depth: depth + 1, ancestors })]))
    ancestors.delete(value)
    return expanded
}

function parseJsonText(value: unknown): unknown {
    if (typeof value !== 'string') return value
    const trimmed = value.trimStart()
    if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return value
    const { data } = tryCatchSync((): unknown => JSON.parse(value))
    return Array.isArray(data) || isObject(data) ? data : value
}

function fitParts({ parts, budget }: { parts: Part[], budget: number }): Part[] {
    if (parts.every((part) => part.kind === 'media' || typeof part.value === 'string')) {
        return cutInOrder({ parts, budget })
    }
    for (const limits of SHRINK_LADDER) {
        const shrunk = shrinkParts({ parts, limits })
        if (serializedPartsSize(shrunk) <= budget) return shrunk
    }
    return cutInOrder({ parts: shrinkParts({ parts, limits: SMALLEST_LIMITS }), budget })
}

function shrinkParts({ parts, limits }: { parts: Part[], limits: ShrinkLimits }): Part[] {
    return mapData({ parts, map: (value) => shrinkValue({ value, limits }) })
}

function mapData({ parts, map }: { parts: Part[], map: (value: unknown) => unknown }): Part[] {
    return parts.map((part) => part.kind === 'media' ? part : { kind: 'data', value: map(part.value) })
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

function shrinkArray({ value, limits, ancestors }: { value: unknown[], limits: ShrinkLimits, ancestors: Set<object> }): unknown[] {
    const kept = value.slice(0, limits.maxArrayItems).map((item) => shrinkValue({ value: item, limits, ancestors }))
    return value.length > limits.maxArrayItems
        ? [...kept, `…and ${value.length - limits.maxArrayItems} more items`]
        : kept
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

function cutString({ text, keep }: { text: string, keep: number }): string {
    if (text.length <= keep) return text
    const headEnd = Math.floor(keep * HEAD_SHARE)
    const tailStart = text.length - (keep - headEnd)
    return `${text.slice(0, headEnd)}…[${tailStart - headEnd} chars omitted]${text.slice(tailStart)}`
}

async function saveFullData({ fullData, fileName, saveFullOutput }: { fullData: unknown, fileName: string, saveFullOutput: SaveFullOutput | undefined }): Promise<string | null> {
    const json = serialize(fullData)
    if (saveFullOutput === undefined || json === null) return null
    const { data } = await tryCatch(() => saveFullOutput({ json, fileName }))
    return data ?? null
}

function cutNotice({ shown, total, saved }: { shown: number, total: number, saved: { fileId: string, shape: string, howToRead: string | null } | null }): string {
    const head = `${CUT_NOTICE_PREFIX} showing about ${shown} of ${total} chars. Shortened values are marked "…[N chars omitted]". This is not the full data.`
    if (saved === null) {
        return `${head} Not saved: narrow the request (filter, fewer fields, a page).]`
    }
    const howToRead = saved.howToRead ?? `Read only the part you need with ${READ_RESULT_TOOL_NAME}: fileId plus path, fields, where, search, or offset/limit.`
    return `${head} ${SAVED_FILE_PREFIX} ${saved.fileId} (${saved.shape}). ${howToRead} Do not repeat this call to get it.]`
}

function listHint({ value, fileId }: { value: unknown, fileId: string }): string | null {
    const list = largestList(value)
    if (list === null || (list.path !== null && list.path.length > SHAPE_KEY_CHARS)) {
        return null
    }
    const location = list.path === null ? 'the root' : `path "${list.path}"`
    const example = exampleFilter(list.items[0])
    const args = {
        fileId,
        ...(list.path === null ? {} : { path: list.path }),
        ...(example === null ? { offset: 0, limit: 20 } : { where: example, limit: 1 }),
    }
    const call = `${READ_RESULT_TOOL_NAME}(${JSON.stringify(args)})`
    const purpose = example === null
        ? `Its list of ${list.items.length} items is at ${location}. Read a page with ${call}.`
        : `Its list of ${list.items.length} items is at ${location}. To count or find items, filter by field values, e.g. ${call}; the header gives the number of matching items.`
    return `${purpose} To page, call again with the offset given in the [More: …] footer.`
}

function largestList(value: unknown): { path: string | null, items: unknown[] } | null {
    if (Array.isArray(value)) {
        return value.length === 0 ? null : { path: null, items: value }
    }
    if (!isObject(value)) {
        return null
    }
    const lists = Object.entries(value).flatMap(([key, item]) => Array.isArray(item) && item.length > 0 ? [{ path: key, items: item }] : [])
    return lists.reduce<{ path: string | null, items: unknown[] } | null>((largest, list) => largest === null || list.items.length > largest.items.length ? list : largest, null)
}

function exampleFilter(item: unknown): Record<string, string | number | boolean> | null {
    if (!isObject(item)) {
        return null
    }
    const field = Object.entries(item).find(([key, value]) => key.length <= SHAPE_KEY_CHARS && (typeof value === 'number' || typeof value === 'boolean' || (typeof value === 'string' && value.length <= EXAMPLE_VALUE_CHARS)))
    if (field === undefined) {
        return null
    }
    const [key, value] = field
    return typeof value === 'number' || typeof value === 'boolean' || typeof value === 'string' ? { [key]: value } : null
}

function describeShape(value: unknown): string {
    if (typeof value === 'string') return `a string of ${value.length} chars; search or slice it as a string`
    if (Array.isArray(value)) return `an array of ${value.length} items`
    if (!isObject(value)) return `a ${value === null ? 'null' : typeof value}`
    const entries = Object.entries(value)
    const fields = entries.slice(0, SHAPE_FIELD_LIMIT).map(([key, item]) => `${key.slice(0, SHAPE_KEY_CHARS)}: ${fieldType(item)}`)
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

function serializedPartsSize(parts: Part[]): number {
    return parts.reduce((sum, part) => part.kind === 'media' ? sum : sum + render(toContentPart(part)).length + 1, 0)
}

function textSize(parts: Part[]): number {
    return parts.reduce((sum, part) => part.kind === 'media' ? sum : sum + render(part.value).length, 0)
}

function visibleSize(result: unknown): number {
    if (!isObject(result) || !Array.isArray(result['content'])) {
        return render(result).length
    }
    const fields = Object.fromEntries(Object.entries(result).filter(([key]) => !ENVELOPE_KEYS.includes(key)))
    return render({ ...fields, content: result['content'].filter((part) => !isMediaPart(part)) }).length
}

function isMediaPart(part: unknown): boolean {
    return isObject(part) && part['type'] === 'image' && typeof part['data'] === 'string' && typeof part['mimeType'] === 'string'
}

function byteSizeOf(value: unknown): number | null {
    const serialized = typeof value === 'string' ? value : serialize(value)
    return serialized === null ? null : Buffer.byteLength(serialized, 'utf8')
}

function render(value: unknown): string {
    if (typeof value === 'string') return value
    return serialize(value) ?? serialize(expandJson({ value })) ?? String(value)
}

function serialize(value: unknown): string | null {
    const { data } = tryCatchSync((): string | undefined => JSON.stringify(value))
    return data ?? null
}

const HEAD_SHARE = 0.8
const CUT_MARGIN_CHARS = 100
const MAX_DEPTH = 32
const TOO_DEEP = '…[nested too deep]'
const SMALL_FIELD_CHARS = 200
const KEPT_FIELDS_CHARS = 1_000
const SHAPE_FIELD_LIMIT = 8
const SHAPE_KEY_CHARS = 40
const EXAMPLE_VALUE_CHARS = 40
const SAVED_FILE_PREFIX = 'Full output is saved as file'
const SAVED_FILE_PATTERN = new RegExp(`${SAVED_FILE_PREFIX} ([^\\s:"\\\\]+)`)
const ENVELOPE_KEYS = ['content', 'structuredContent']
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

type ShrinkLimits = { maxStringLength: number, maxArrayItems: number }

export const MAX_TOOL_RESULT_CHARS = 40_000

export const MAX_TOOL_RESULT_BYTES = 128 * 1024

export const READ_RESULT_TOOL_NAME = 'ap_read_result'

export const CUT_NOTICE_PREFIX = '[Output cut:'

export const largeResultUtils = {
    boundToolResult,
    fitToBudget,
    byteSizeOf,
    textPartsOf,
    wasCut,
    cutBodyOf,
    savedFileIdOf,
    parseJsonText,
}

export type SaveFullOutput = (args: { json: string, fileName: string }) => Promise<string | null>
