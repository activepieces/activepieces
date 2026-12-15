import { InputPropertyMap, StaticPropsValue, Store } from '@activepieces/pieces-framework'
import { vi } from 'vitest'
import { isObject, memoryStore, pollingContext } from './context'

export { memoryStore }

export const fakeSalesforce = {
    tables: new Map<string, Row[]>(),
    queries: new Array<string>(),
    batchSize: 2000,
    failOnPage: optionalNumber(),
    cursors: new Map<string, Row[]>(),
    pageRequests: 0,
    clock: Date.parse('2026-11-01T10:00:00.000Z'),
    onRequest: noHook(),
}

export function resetFakeSalesforce() {
    fakeSalesforce.tables.clear()
    fakeSalesforce.queries.length = 0
    fakeSalesforce.batchSize = 2000
    fakeSalesforce.failOnPage = undefined
    fakeSalesforce.cursors.clear()
    fakeSalesforce.pageRequests = 0
    fakeSalesforce.onRequest = noHook()
    fakeSalesforce.clock = Date.parse('2026-11-01T10:00:00.000Z')
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(fakeSalesforce.clock)
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
        fakeSalesforce.pageRequests += 1
        if (fakeSalesforce.failOnPage !== undefined && fakeSalesforce.pageRequests === fakeSalesforce.failOnPage) {
            return json({ status: 500, body: [{ errorCode: 'UNKNOWN_EXCEPTION', message: 'boom' }] })
        }
        const url = new URL(input instanceof Request ? input.url : String(input))
        const reaction = fakeSalesforce.onRequest?.({ q: url.searchParams.get('q') ?? '', count: fakeSalesforce.pageRequests })
        if (reaction === 'text') {
            return new Response('<html>maintenance</html>', { status: 200, headers: { 'content-type': 'text/html' } })
        }
        const more = /\/query\/(.+)$/.exec(url.pathname)
        if (more) {
            const rest = fakeSalesforce.cursors.get(more[1]) ?? []
            fakeSalesforce.cursors.delete(more[1])
            return json({ status: 200, body: page({ rows: rest }) })
        }
        const result = runSoql({ soql: url.searchParams.get('q') ?? '' })
        return 'error' in result ? json({ status: 400, body: [result.error] }) : json({ status: 200, body: page({ rows: result.rows }) })
    }))
}

export function sfDate({ ms }: { ms: number }): string {
    return new Date(Math.floor(ms / 1000) * 1000).toISOString().replace('Z', '+0000')
}

export function advance({ ms }: { ms: number }): number {
    fakeSalesforce.clock += ms
    vi.setSystemTime(fakeSalesforce.clock)
    return fakeSalesforce.clock
}

export function table({ name }: { name: string }): Row[] {
    const existing = fakeSalesforce.tables.get(name)
    if (existing) return existing
    const created: Row[] = []
    fakeSalesforce.tables.set(name, created)
    return created
}

export function hookContext<P extends InputPropertyMap>({ store, propsValue, isRepublish }: { store: Store, propsValue: StaticPropsValue<P>, isRepublish?: boolean }) {
    return pollingContext<P>({ store, propsValue, isRepublish })
}

function noHook(): RequestHook | undefined {
    return undefined
}

function optionalNumber(): number | undefined {
    return undefined
}

function json({ status, body }: { status: number, body: unknown }): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

function page({ rows }: { rows: Row[] }) {
    const first = rows.slice(0, fakeSalesforce.batchSize)
    const rest = rows.slice(fakeSalesforce.batchSize)
    if (rest.length === 0) return { totalSize: rows.length, done: true, records: first }
    const id = `01g${fakeSalesforce.cursors.size}x${Math.random().toString(36).slice(2)}`
    fakeSalesforce.cursors.set(id, rest)
    return { totalSize: rows.length, done: false, nextRecordsUrl: `/services/data/v56.0/query/${id}`, records: first }
}

function resolve({ row, path }: { row: Row, path: string }): unknown {
    if (!path.includes('.')) return row[path]
    const [rel, field] = path.split('.')
    const nested = row[rel]
    if (isObject(nested) && field in nested) return nested[field]
    const linked = (fakeSalesforce.tables.get(rel) ?? []).find((candidate) => candidate['Id'] === row[`${rel}Id`])
    return linked?.[field]
}

function comparable({ value }: { value: unknown }): unknown {
    if (typeof value === 'string' && DATETIME.test(value.replace('+0000', 'Z'))) return Date.parse(value.replace('+0000', 'Z'))
    return value
}

function literal({ raw }: { raw: string }): unknown {
    if (raw.startsWith("'")) return raw.slice(1, -1)
    if (DATETIME.test(raw)) return Date.parse(raw)
    if (/^-?\d+$/.test(raw)) return Number(raw)
    throw new Error(`fake SOQL: literal ${raw}`)
}

function parseWhere({ where }: { where: string }): Cond {
    const tokens = where.match(/'(?:[^'\\]|\\.)*'|>=|<=|!=|[(),=<>]|[^\s(),=<>!']+/g) ?? []
    let i = 0
    const factor = (): Cond => {
        if (tokens[i] === '(') { i++; const inner = expr(); i++; return inner }
        const field = tokens[i++]
        const op = tokens[i++]
        if (op.toUpperCase() === 'IN') {
            i++
            const values: unknown[] = []
            while (tokens[i] !== ')') { const t = tokens[i++]; if (t !== ',') values.push(literal({ raw: t })) }
            i++
            return { kind: 'in', field, values }
        }
        return { kind: 'cmp', field, op, value: literal({ raw: tokens[i++] }) }
    }
    const term = (): Cond => {
        const parts = [factor()]
        while (tokens[i]?.toUpperCase() === 'AND') { i++; parts.push(factor()) }
        return parts.length === 1 ? parts[0] : { kind: 'and', parts }
    }
    const expr = (): Cond => {
        const parts = [term()]
        while (tokens[i]?.toUpperCase() === 'OR') { i++; parts.push(term()) }
        return parts.length === 1 ? parts[0] : { kind: 'or', parts }
    }
    return expr()
}

function evaluate({ cond, row }: { cond: Cond, row: Row }): boolean {
    if (cond.kind === 'and') return cond.parts.every((part) => evaluate({ cond: part, row }))
    if (cond.kind === 'or') return cond.parts.some((part) => evaluate({ cond: part, row }))
    const actual = comparable({ value: resolve({ row, path: cond.field }) })
    if (cond.kind === 'in') return cond.values.includes(actual)
    const expected = cond.value
    if (typeof actual === 'number' && typeof expected === 'number') {
        switch (cond.op) {
            case '>': return actual > expected
            case '<': return actual < expected
            case '>=': return actual >= expected
            case '<=': return actual <= expected
        }
    }
    if (typeof actual === 'string' && typeof expected === 'string') {
        switch (cond.op) {
            case '>': return actual > expected
            case '<': return actual < expected
        }
    }
    if (cond.op === '=') return actual === expected
    if (cond.op === '!=') return actual !== expected
    return false
}

function runSoql({ soql }: { soql: string }): { rows: Row[] } | { error: { errorCode: string, message: string } } {
    const q = soql.replace(/\s+/g, ' ').trim()
    fakeSalesforce.queries.push(q)
    const m = /^SELECT (.+?) FROM (\w+)(?: WHERE (.+?))?(?: ORDER BY (.+?))?(?: LIMIT (\d+))?$/i.exec(q)
    if (!m) throw new Error(`fake SOQL: ${q}`)
    const [, select, from, where, orderBy, limit] = m
    if (/FIELDS\(ALL\)/i.test(select) && (!limit || Number(limit) > 200)) {
        return { error: { errorCode: 'MALFORMED_QUERY', message: 'FIELDS needs LIMIT 200' } }
    }
    const rows = fakeSalesforce.tables.get(from)
    if (!rows) return { error: { errorCode: 'INVALID_TYPE', message: `sObject type '${from}' is not supported.` } }
    let out = where ? rows.filter((row) => evaluate({ cond: parseWhere({ where }), row })) : [...rows]
    if (orderBy) {
        const keys = orderBy.split(',').map((k) => { const [f, d] = k.trim().split(' '); return { f, desc: d?.toUpperCase() === 'DESC' } })
        out = [...out].sort((a, b) => {
            for (const { f, desc } of keys) {
                const x = comparable({ value: resolve({ row: a, path: f }) })
                const y = comparable({ value: resolve({ row: b, path: f }) })
                if (x === y) continue
                return (String(x) < String(y) && typeof x !== 'number') || (typeof x === 'number' && typeof y === 'number' && x < y) ? (desc ? 1 : -1) : (desc ? -1 : 1)
            }
            return 0
        })
    }
    if (limit) out = out.slice(0, Number(limit))
    return { rows: out.map((row) => {
        const visible = Object.fromEntries(Object.entries(row).filter(([k]) => !k.startsWith('__')))
        if (/FIELDS\(ALL\)/i.test(select)) return { attributes: { type: from }, ...visible }
        const picked: Row = { attributes: { type: from } }
        for (const field of select.split(',').map((s) => s.trim())) {
            if (field.includes('.')) {
                const [rel, sub] = field.split('.')
                const current = picked[rel]
                picked[rel] = { ...(isObject(current) ? current : {}), [sub]: resolve({ row, path: field }) ?? null }
            } else {
                picked[field] = row[field] ?? null
            }
        }
        return picked
    }) }
}

const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:?\d{2})$/

type Row = Record<string, unknown>

type Cond =
    | { kind: 'cmp', field: string, op: string, value: unknown }
    | { kind: 'in', field: string, values: unknown[] }
    | { kind: 'and', parts: Cond[] }
    | { kind: 'or', parts: Cond[] }

type RequestHook = (params: { q: string, count: number }) => 'text' | 'json'
