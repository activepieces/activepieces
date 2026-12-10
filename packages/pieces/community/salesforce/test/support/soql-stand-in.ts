import { vi } from 'vitest'

export const sf = {
    tables: new Map<string, Row[]>(),
    queries: new Array<string>(),
    failures: new Map<string, Failure>(),
}

export function installSalesforceStandIn() {
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
        const url = new URL(input instanceof Request ? input.url : String(input))
        if (!/\/services\/data\/v\d+\.\d+\/query$/.test(url.pathname)) {
            return json({ status: 404, body: [{ errorCode: 'NOT_FOUND', message: `stand-in Salesforce: unexpected request ${url.pathname}` }] })
        }
        const result = runSoql({ soqlRaw: url.searchParams.get('q') ?? '' })
        if ('failure' in result) {
            return json({ status: result.failure.status, body: [{ errorCode: result.failure.errorCode, message: result.failure.message }] })
        }
        return json({ status: 200, body: result })
    }))
}

export function sfDate(iso: string): string {
    const d = new Date(iso)
    d.setUTCMilliseconds(0)
    return d.toISOString().replace('Z', '+0000')
}

export function at(hhmmss: string): string {
    return `2026-10-01T${hhmmss}Z`
}

function json({ status, body }: { status: number, body: unknown }): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

function tokenize(where: string): string[] {
    const re = /\s*('(?:[^'\\]|\\.)*'|>=|<=|!=|[(),=<>]|[^\s(),=<>!']+)/g
    const out: string[] = []
    let m: RegExpExecArray | null
    while ((m = re.exec(where)) !== null) {
        if (m[1].trim() !== '') out.push(m[1])
    }
    return out
}

function literal(raw: string): { value: SfValue, isDate: boolean } {
    if (raw.startsWith("'")) return { value: raw.slice(1, -1), isDate: false }
    if (DATETIME_RE.test(raw)) return { value: new Date(raw).getTime(), isDate: true }
    if (/^(true|false)$/i.test(raw)) return { value: raw.toLowerCase() === 'true', isDate: false }
    if (/^null$/i.test(raw)) return { value: null, isDate: false }
    if (/^-?\d+(\.\d+)?$/.test(raw)) return { value: Number(raw), isDate: false }
    throw new Error(`stand-in SOQL: unsupported literal ${raw}`)
}

function parseWhere(where: string): Cond {
    const toks = tokenize(where)
    let i = 0
    const peek = () => toks[i]
    const next = () => toks[i++]
    function factor(): Cond {
        if (peek() === '(') { next(); const e = expr(); if (next() !== ')') throw new Error('stand-in SOQL: missing )'); return e }
        const field = next(); const op = next()
        if (op.toUpperCase() === 'IN') {
            if (next() !== '(') throw new Error('stand-in SOQL: IN needs (')
            const values: SfValue[] = []
            while (peek() !== ')') { const t = next(); if (t !== ',') values.push(literal(t).value) }
            next()
            return { kind: 'in', field, values }
        }
        const v = literal(next())
        if (!['=', '!=', '>', '<', '>=', '<='].includes(op)) throw new Error(`stand-in SOQL: unsupported operator ${op}`)
        return { kind: 'cmp', field, op, ...v }
    }
    function term(): Cond {
        const parts = [factor()]
        while (peek() && peek().toUpperCase() === 'AND') { next(); parts.push(factor()) }
        return parts.length === 1 ? parts[0] : { kind: 'and', parts }
    }
    function expr(): Cond {
        const parts = [term()]
        while (peek() && peek().toUpperCase() === 'OR') { next(); parts.push(term()) }
        return parts.length === 1 ? parts[0] : { kind: 'or', parts }
    }
    const e = expr()
    if (i !== toks.length) throw new Error(`stand-in SOQL: trailing tokens ${toks.slice(i).join(' ')}`)
    return e
}

function isSfValue(value: unknown): value is SfValue {
    return value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
}

function fieldValue({ rec, field, asDate }: { rec: Row, field: string, asDate: boolean }): SfValue {
    const v = rec[field]
    if (!isSfValue(v)) throw new Error(`stand-in SOQL: No such column '${field}'`)
    if (asDate && typeof v === 'string') return new Date(v).getTime()
    return v
}

function evalCond({ c, rec }: { c: Cond, rec: Row }): boolean {
    if (c.kind === 'and') return c.parts.every((p) => evalCond({ c: p, rec }))
    if (c.kind === 'or') return c.parts.some((p) => evalCond({ c: p, rec }))
    if (c.kind === 'in') return c.values.includes(fieldValue({ rec, field: c.field, asDate: false }))
    const a = fieldValue({ rec, field: c.field, asDate: c.isDate })
    const b = c.value
    switch (c.op) {
        case '=': return a === b
        case '!=': return a !== b
        case '>': return a !== null && b !== null && a > b
        case '<': return a !== null && b !== null && a < b
        case '>=': return a !== null && b !== null && a >= b
        case '<=': return a !== null && b !== null && a <= b
    }
    return false
}

function runSoql({ soqlRaw }: { soqlRaw: string }): { totalSize: number, done: boolean, records: Row[] } | { failure: Failure } {
    const soql = soqlRaw.replace(/\s+/g, ' ').trim()
    sf.queries.push(soql)
    const m = soql.match(/^SELECT (.+?) FROM (\w+)(?: WHERE (.+?))?(?: ORDER BY (.+?))?(?: LIMIT (\d+))?(?: OFFSET (\d+))?$/i)
    if (!m) throw new Error(`stand-in SOQL: cannot parse ${soql}`)
    const [, select, from, where, orderBy, limitRaw, offsetRaw] = m
    const limit = limitRaw === undefined ? undefined : Number(limitRaw)
    if (/FIELDS\(ALL\)/i.test(select) && (limit === undefined || limit > 200)) {
        return { failure: { status: 400, errorCode: 'MALFORMED_QUERY', message: 'The SOQL FIELDS function must have a LIMIT of at most 200' } }
    }
    const failure = sf.failures.get(from)
    if (failure) return { failure }
    const table = sf.tables.get(from)
    if (!table) return { failure: { status: 400, errorCode: 'INVALID_TYPE', message: `sObject type '${from}' is not supported. If you are attempting to use a custom object, be sure to append the '__c' after the entity name.` } }
    let rows = [...table]
    if (where) { const cond = parseWhere(where); rows = rows.filter((r) => evalCond({ c: cond, rec: r })) }
    if (orderBy) {
        const keys = orderBy.split(',').map((k) => { const [f, dir] = k.trim().split(/\s+/); return { f, desc: (dir ?? 'ASC').toUpperCase() === 'DESC' } })
        rows.sort((x, y) => {
            for (const { f, desc } of keys) {
                const raw = x[f]
                const isDate = typeof raw === 'string' && DATETIME_RE.test(raw)
                const a = fieldValue({ rec: x, field: f, asDate: isDate }) ?? 0
                const b = fieldValue({ rec: y, field: f, asDate: isDate }) ?? 0
                if (a < b) return desc ? 1 : -1
                if (a > b) return desc ? -1 : 1
            }
            return 0
        })
    }
    const offset = offsetRaw === undefined ? 0 : Number(offsetRaw)
    rows = rows.slice(offset, limit === undefined ? undefined : offset + limit)
    return { totalSize: rows.length, done: true, records: rows.map((r) => ({ attributes: { type: from }, ...r })) }
}

const DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:?\d{2})$/

type Row = Record<string, unknown>

type SfValue = string | number | boolean | null

type Failure = { status: number, errorCode: string, message: string }

type Cond =
    | { kind: 'cmp', field: string, op: string, value: SfValue, isDate: boolean }
    | { kind: 'in', field: string, values: SfValue[] }
    | { kind: 'and', parts: Cond[] }
    | { kind: 'or', parts: Cond[] }
