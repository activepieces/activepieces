import http from 'node:http'
import { afterAll, beforeAll } from 'vitest'
import { isObject } from './context'

export const tables: Record<string, Rec[]> = {}
export const soqlLog: string[] = []
export const tableStandIn: { base: string, beforeQuery: (soql: string) => Promise<void> | void } = {
    base: '',
    beforeQuery: () => undefined,
}

export function useTableStandIn() {
    beforeAll(async () => {
        await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
        const address = server.address()
        tableStandIn.base = isObject(address) ? `http://127.0.0.1:${String(address['port'])}` : ''
    })
    afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())))
}

export function sfTime(ms: number): string {
    return new Date(Math.floor(ms / 1000) * 1000).toISOString().replace('Z', '+0000')
}

export function sleep(ms: number): Promise<void> {
    return new Promise((r) => setTimeout(r, ms))
}

function lit(raw: string): unknown {
    const v = raw.trim()
    if (v.startsWith("'")) return v.slice(1, -1)
    if (ISO.test(v)) return Date.parse(v)
    if (v === 'true' || v === 'false') return v === 'true'
    return Number(v)
}

function fieldVal({ r, f }: { r: Rec, f: string }): unknown {
    const v = r[f]
    return typeof v === 'string' && ISO.test(v.replace('+0000', 'Z')) ? Date.parse(v.replace('+0000', 'Z')) : v
}

function compare({ a, b, op }: { a: unknown, b: unknown, op: string }): boolean {
    if (op === '=') return a === b
    if (op === '!=') return a !== b
    if (typeof a !== 'number' || typeof b !== 'number') return false
    switch (op) { case '>': return a > b; case '>=': return a >= b; case '<': return a < b; default: return a <= b }
}

function runSoql(soql: string): { status: number, body: unknown } {
    const q = soql.replace(/\s+/g, ' ').trim()
    const from = /FROM (\w+)/i.exec(q)?.[1] ?? ''
    const rows: Rec[] | undefined = from === 'ContentVersion' && tables['ContentDocumentLink']
        ? tables['ContentDocumentLink'].map((l) => ({ Id: `068${String(l['ContentDocumentId'])}`, ContentDocumentId: l['ContentDocumentId'], VersionNumber: '1', CreatedDate: l['SystemModstamp'] }))
        : tables[from]
    if (!rows) {
        return { status: 400, body: [{ message: `sObject type '${from}' is not supported. If you are attempting to use a custom object, be sure to append the '__c' after the entity name.`, errorCode: 'INVALID_TYPE' }] }
    }
    const where = /WHERE (.*?)( ORDER BY .*?)?( LIMIT \d+)?$/i.exec(q)?.[1]
    const clauses = where ? where.split(/ AND /i) : []
    let out = rows.filter((r) => clauses.every((c) => {
        const inM = /^(\S+) IN \((.*)\)$/i.exec(c)
        if (inM) return inM[2].split(',').map(lit).includes(r[inM[1]])
        const m = /^(\S+) ?(=|!=|>=|<=|>|<) ?(.+)$/.exec(c)
        if (!m) return false
        return compare({ a: fieldVal({ r, f: m[1] }), b: lit(m[3]), op: m[2] })
    }))
    const ord = / ORDER BY (\w+)( ASC| DESC)?/i.exec(q)
    if (ord) out = [...out].sort((x, y) => (Number(fieldVal({ r: x, f: ord[1] })) - Number(fieldVal({ r: y, f: ord[1] }))) * (/DESC/i.test(ord[2] ?? '') ? -1 : 1))
    const lim = / LIMIT (\d+)/i.exec(q)
    if (lim) out = out.slice(0, Number(lim[1]))
    const sel = /^SELECT (.*?) FROM/i.exec(q)?.[1] ?? ''
    const records = out.map((r) => {
        const visible = Object.fromEntries(Object.entries(r).filter(([k]) => !k.includes('.')))
        const picked = /FIELDS\(ALL\)/i.test(sel) ? visible : Object.fromEntries(sel.split(',').map((f) => f.trim()).map((f) => [f, r[f]]))
        return { attributes: { type: from }, ...picked }
    })
    return { status: 200, body: { totalSize: records.length, done: true, records } }
}

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:?\d{2})$/

const server = http.createServer(async (req, res) => {
    const soql = new URL(req.url ?? '', 'http://x').searchParams.get('q') ?? ''
    soqlLog.push(soql.replace(/\s+/g, ' ').trim())
    await tableStandIn.beforeQuery(soql.replace(/\s+/g, ' ').trim())
    const { status, body } = runSoql(soql)
    res.writeHead(status, { 'content-type': 'application/json', connection: 'close' }).end(JSON.stringify(body))
})

type Rec = Record<string, unknown>
