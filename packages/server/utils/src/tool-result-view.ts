import { isNil, isObject, spreadIfDefined, tryCatchSync, unique } from '@activepieces/core-utils'
import { largeResultUtils, READ_RESULT_TOOL_NAME } from './large-result-utils'

function textOf(result: unknown): string | null {
    return largeResultUtils.textPartsOf(result)?.join('\n') ?? null
}

function modelVisibleBytes(result: unknown): number | null {
    return largeResultUtils.byteSizeOf(textOf(result) ?? result)
}

function read({ stored, fileId, path, fields, where, offset = 0, limit, search }: ReadParams): string {
    const { text, json, textIsJson } = payloadOf(stored)
    const wantsJson = json !== null && (isNil(text) || textIsJson || !isNil(path) || (fields?.length ?? 0) > 0 || !isNil(where))
    if (!wantsJson) {
        return readText({ text: text ?? '', fileId, offset, limit: limit ?? DEFAULT_LINE_LIMIT, search: search || undefined, budget: READ_BYTES })
    }
    return readJson({ payload: json, fileId, path: path || undefined, fields, where, offset, limit, search: search || undefined, budget: READ_BYTES })
}

function payloadOf(stored: unknown): { text: string | null, json: unknown, textIsJson: boolean } {
    const text = typeof stored === 'string' ? stored : textOf(stored) || null
    if (text === null) {
        return { text, json: stored, textIsJson: false }
    }
    const parsed = parseJson(text)
    if (parsed !== null) {
        return { text, json: parsed, textIsJson: true }
    }
    return { text, json: isObject(stored) ? stored['structuredContent'] ?? null : null, textIsJson: false }
}

function readText({ text, fileId, path, offset, limit, search, budget }: { text: string, fileId: string, path?: string, offset: number, limit: number, search?: string, budget: number }): string {
    const lines = linesOf(text)
    if (!isNil(search)) {
        const needle = search.toLowerCase()
        const matches = lines.flatMap((line, index) => line.toLowerCase().includes(needle) ? [`${index + 1}: ${line}`] : [])
        if (matches.length === 0) {
            return `No line contains "${search}" (${lines.length} lines). Try a shorter search or read by offset.`
        }
        if (offset >= matches.length) {
            return pastEnd({ offset, total: matches.length })
        }
        return framedLines({
            lines: matches,
            offset,
            limit,
            budget,
            header: (end) => `${matches.length} line(s) contain "${search}", matches ${offset + 1}–${end} shown. Read around one without search, with offset: <line - 1>.`,
            footer: ({ end, total }) => more({ fileId, path, search, offset: end, total, limit }),
        })
    }
    if (offset >= lines.length && lines.length > 0) {
        return pastEnd({ offset, total: lines.length })
    }
    return framedLines({
        lines,
        offset,
        limit,
        budget,
        header: (end) => `Lines ${offset + 1}–${end} of ${lines.length}:`,
        footer: ({ end, total }) => more({ fileId, path, offset: end, total, limit }),
    })
}

function framedLines({ lines, offset, limit, budget, header, footer }: { lines: string[], offset: number, limit: number, budget: number, header: (end: number) => string, footer: (page: { end: number, total: number }) => string }): string {
    const widestEnd = Math.min(offset + limit, lines.length)
    const frameBytes = Buffer.byteLength(`${header(widestEnd)}\n${footer({ end: widestEnd, total: widestEnd + lines.length + 1 })}`, 'utf8')
    const kept = linesWithinBudget({ lines, start: offset, maxLines: limit, budget: budget - frameBytes })
    const end = offset + kept.length
    return `${header(end)}\n${kept.join('\n')}${footer({ end, total: lines.length })}`
}

function readJson({ payload, fileId, path, fields, where, offset, limit, search, budget }: { payload: unknown, fileId: string, path?: string, fields?: string[], where?: WhereFilter, offset: number, limit?: number, search?: string, budget: number }): string {
    const target = largeResultUtils.parseJsonText(isNil(path) ? payload : valueAt({ value: payload, path }))
    if (target === undefined) {
        return `Nothing at "${path}". ${describeKeys(payload)}`
    }
    if (typeof target === 'string') {
        return readText({ text: target, fileId, path, offset, limit: limit ?? DEFAULT_LINE_LIMIT, search, budget })
    }
    const location = isNil(path) ? 'the root' : `"${path}"`
    if (!Array.isArray(target) && (!isNil(search) || !isNil(where) || offset > 0)) {
        return `search, where and offset filter a list or text, but the value at ${location} is ${isObject(target) ? 'an object' : `a ${target === null ? 'null' : typeof target}`}. ${listsIn({ value: target, path })}`
    }
    if (!Array.isArray(target)) {
        return fitted({ header: `Value at ${location}:`, value: pick({ value: target, fields }), footer: missingFieldsNote({ values: [target], fields }), budget })
    }
    if (!isNil(where) && Object.keys(where).length === 0) {
        return emptyWhereGuidance({ first: target[0] })
    }
    const needle = search?.toLowerCase()
    const matching = target.filter((item) => matchesWhere({ item, where }) && matchesSearch({ item, needle }))
    if (offset >= matching.length && matching.length > 0) {
        return pastEnd({ offset, total: matching.length })
    }
    const items = matching.slice(offset, offset + (limit ?? DEFAULT_ITEM_LIMIT))
    const page = pageThatFits({ items: items.map((item) => pick({ value: item, fields })), budget: budget - PAGE_FRAME_BYTES })
    const end = offset + page.length
    const filter = filterLabel({ where, search })
    const header = isNil(filter)
        ? `Items ${offset + 1}–${end} of ${matching.length} at ${location}:`
        : `${matching.length} items match ${filter} at ${location}. Showing ${offset + 1}–${end}:`
    const footer = `${missingFieldsNote({ values: items.slice(0, page.length), fields })}${more({ fileId, path, fields, where, search, offset: end, total: matching.length, limit })}`
    return fitted({ header, value: page, footer, budget })
}

function listsIn({ value, path }: { value: unknown, path?: string }): string {
    const lists = isObject(value) ? Object.entries(value).filter(([, item]) => Array.isArray(item)) : []
    if (lists.length === 0) {
        return `${describeKeys(value)} Read it without them.`
    }
    const named = lists.slice(0, 20).map(([key, item]) => `"${isNil(path) ? key : `${path}.${key}`}" (${Array.isArray(item) ? item.length : 0} items)`)
    return `Lists in it: ${named.join(', ')}. Pass one as path.`
}

function matchesSearch({ item, needle }: { item: unknown, needle?: string }): boolean {
    return isNil(needle) || (JSON.stringify(item) ?? '').toLowerCase().includes(needle)
}

function matchesWhere({ item, where }: { item: unknown, where?: WhereFilter }): boolean {
    return isNil(where) || Object.entries(where).every(([key, value]) => valueAt({ value: item, path: key }) === value)
}

function emptyWhereGuidance({ first }: { first: unknown }): string {
    const entries = isObject(first) ? Object.entries(first) : []
    const example = entries.find(([key, value]) => key.length <= MAX_KEY_CHARS && isShortScalar(value)) ?? ['<field>', '<value>']
    const shortKeys = entries.map(([key]) => key).filter((key) => key.length <= MAX_KEY_CHARS)
    const keys = shortKeys.length === 0 ? '' : ` Keys: ${shortKeys.slice(0, MAX_LISTED_KEYS).join(', ')}${shortKeys.length > MAX_LISTED_KEYS || shortKeys.length < entries.length ? ', …' : ''}.`
    return `where is empty, so nothing was filtered. Put a field and value in it, e.g. {"where":${JSON.stringify({ [example[0]]: example[1] })}}, or leave where out and use search or offset.${keys}`
}

function isShortScalar(value: unknown): boolean {
    return typeof value === 'number' || typeof value === 'boolean' || (typeof value === 'string' && value.length > 0 && value.length <= MAX_EXAMPLE_CHARS)
}

function filterLabel({ where, search }: { where?: WhereFilter, search?: string }): string | null {
    const filters = [
        ...(isNil(where) || Object.keys(where).length === 0 ? [] : [JSON.stringify(where)]),
        ...(isNil(search) ? [] : [`"${search}"`]),
    ]
    return filters.length === 0 ? null : filters.join(' and ')
}

function pastEnd({ offset, total }: { offset: number, total: number }): string {
    return `No items at offset ${offset}; there are ${total}.`
}

function pageThatFits({ items, budget }: { items: unknown[], budget: number }): unknown[] {
    if (items.length <= 1 || (largeResultUtils.byteSizeOf(items) ?? 0) <= budget) {
        return items
    }
    return pageThatFits({ items: items.slice(0, Math.ceil(items.length / 2)), budget })
}

function fitted({ header, value, footer, budget }: { header: string, value: unknown, footer: string, budget: number }): string {
    const whole = `${header}\n${JSON.stringify(value)}${footer}`
    if (Buffer.byteLength(whole, 'utf8') <= budget) {
        return whole
    }
    return largeResultUtils.fitToBudget({ value, maxBytes: budget, wrap: (shrunk) => `${header} (shortened; read a deeper path, pass fields or lower limit for full values)\n${shrunk}${footer}` })
        ?? `${header} too large to show. ${describeKeys(value)}${footer}`
}

function more({ fileId, path, fields, where, search, offset, total, limit }: { fileId: string, path?: string, fields?: string[], where?: WhereFilter, search?: string, offset: number, total: number, limit?: number }): string {
    if (offset >= total) {
        return ''
    }
    const args = {
        fileId,
        ...spreadIfDefined('path', path),
        ...spreadIfDefined('fields', fields),
        ...spreadIfDefined('where', where),
        ...spreadIfDefined('search', search),
        offset,
        ...spreadIfDefined('limit', limit),
    }
    return `\n\n[More: ${total - offset} left — next call: ${READ_RESULT_TOOL_NAME}(${JSON.stringify(args)})]`
}

function valueAt({ value: raw, path }: { value: unknown, path: string }): unknown {
    const value = largeResultUtils.parseJsonText(raw)
    if (isObject(value) && Object.hasOwn(value, path)) {
        return value[path]
    }
    const head = path.match(PATH_TOKEN)?.[0]
    if (isNil(head)) {
        return value
    }
    const rest = path.slice(path.indexOf(head) + head.length).replace(LEADING_SEPARATORS, '')
    const child = childAt({ value, token: head })
    return rest.length === 0 || child === undefined ? child : valueAt({ value: child, path: rest })
}

function childAt({ value, token }: { value: unknown, token: string }): unknown {
    if (Array.isArray(value)) return /^\d+$/.test(token) ? value[Number(token)] : undefined
    if (isObject(value)) return value[token]
    return undefined
}

function missingFieldsNote({ values, fields }: { values: unknown[], fields?: string[] }): string {
    const objects = values.filter(isObject)
    if (isNil(fields) || fields.length === 0 || objects.length === 0) {
        return ''
    }
    const missing = fields.filter((field) => objects.every((value) => valueAt({ value, path: field }) === undefined))
    if (missing.length === 0) {
        return ''
    }
    const keys = unique(objects.flatMap((value) => Object.keys(value))).slice(0, 40)
    return `\n\nFields not found: ${missing.join(', ')}. Keys: ${keys.join(', ')}.`
}

function pick({ value, fields }: { value: unknown, fields?: string[] }): unknown {
    if (isNil(fields) || fields.length === 0 || !isObject(value)) {
        return value
    }
    return Object.fromEntries(fields.map((field) => [field, valueAt({ value, path: field })]).filter(([, val]) => val !== undefined))
}

function describeKeys(payload: unknown): string {
    if (Array.isArray(payload)) return `It is a list of ${payload.length} items; use offset/limit, or a path like "0.name".`
    if (isObject(payload)) return `Top-level keys: ${Object.keys(payload).slice(0, 40).join(', ')}.`
    return 'It has no keys.'
}

function linesWithinBudget({ lines, start, maxLines, budget }: { lines: string[], start: number, maxLines: number, budget: number }): string[] {
    const kept: string[] = []
    let bytes = 0
    for (const line of lines.slice(start, start + maxLines)) {
        bytes += Buffer.byteLength(line, 'utf8') + 1
        if (bytes > budget && kept.length > 0) {
            break
        }
        kept.push(line)
    }
    return kept
}

function linesOf(text: string): string[] {
    return text.split('\n').flatMap((line) => line.length <= MAX_LINE_CHARS
        ? [line]
        : Array.from({ length: Math.ceil(line.length / MAX_LINE_CHARS) }, (_, index) => line.slice(index * MAX_LINE_CHARS, (index + 1) * MAX_LINE_CHARS)))
}

function parseJson(text: string): unknown {
    const { data, error } = tryCatchSync((): unknown => JSON.parse(text))
    return isNil(error) ? data : null
}

const PATH_TOKEN = /[^.[\]]+/g
const LEADING_SEPARATORS = /^[.[\]]+/
const DEFAULT_LINE_LIMIT = 200
const DEFAULT_ITEM_LIMIT = 20
const MAX_LINE_CHARS = 2_000
const MAX_EXAMPLE_CHARS = 40
const MAX_KEY_CHARS = 40
const MAX_LISTED_KEYS = 20
const READ_BYTES = 24 * 1024
const PAGE_FRAME_BYTES = 1024

export const toolResultView = {
    textOf,
    modelVisibleBytes,
    read,
}

type ReadParams = {
    stored: unknown
    fileId: string
    path?: string
    fields?: string[]
    where?: WhereFilter
    offset?: number
    limit?: number
    search?: string
}

type WhereFilter = Record<string, string | number | boolean | null>
