import http from 'node:http'
import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest'
import { newCaseAttachment } from '../../src/lib/trigger/new-case-attachment'
import { isObject, memoryStore, pollingContext, pollingTrigger } from './context'

export const db: Record<string, Rec[]> = {}
export const queries: string[] = []
export const standIn = { unordered: 'insertion', base: '' }

export function useCaseAttachmentStandIn() {
    beforeAll(async () => {
        await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
        const address = server.address()
        standIn.base = address !== null && typeof address === 'object' ? `http://127.0.0.1:${address.port}` : ''
    })
    afterAll(async () => {
        await new Promise<void>((resolve) => server.close(() => resolve()))
    })
    afterEach(() => {
        vi.useRealTimers()
    })
    beforeEach(() => {
        for (const k of Object.keys(db)) delete db[k]
        db['Attachment'] = []
        db['Case'] = []
        db['ContentDocumentLink'] = []
        db['ContentDocument'] = []
        versionCreated.clear()
        standIn.unordered = 'insertion'
        queries.length = 0
    })
}

export function sfDate(ms: number): string {
    return new Date(ms).toISOString().replace('Z', '+0000')
}

export function caseRow({ id, modMs }: { id: string, modMs: number }): Rec {
    return { Id: id, CaseNumber: id.slice(-5), Subject: `Case ${id}`, CreatedDate: sfDate(modMs - 86_400_000), SystemModstamp: sfDate(modMs) }
}

export function attachmentRow({ id, caseId, ms }: { id: string, caseId: string, ms: number }): Rec {
    return { Id: id, ParentId: caseId, Name: `${id}.png`, ContentType: 'image/png', CreatedDate: sfDate(ms), LastModifiedDate: sfDate(ms), SystemModstamp: sfDate(ms), __rel: { Parent: { Type: 'Case' } } }
}

export function linkRow({ id, caseId, docId, ms }: { id: string, caseId: string, docId: string, ms: number }): Rec {
    return { Id: id, LinkedEntityId: caseId, ContentDocumentId: docId, IsDeleted: false, SystemModstamp: sfDate(ms), ShareType: 'V', Visibility: 'AllUsers' }
}

export async function enable(): Promise<{ t0: number, pollOnce: () => Promise<string[]>, runOnce: () => Promise<Rec[]> }> {
    const store = memoryStore()
    const ctx = () => pollingContext<typeof newCaseAttachment.props>({ store, propsValue: {}, instanceUrl: standIn.base })
    await trigger.onEnable(ctx())
    const t0 = (await store.get<number>('lastPoll')) ?? 0
    let polls = 0
    const advanceClock = () => { polls += 1; vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(t0 + polls * 600_000) }
    const runOnce = async () => { advanceClock(); return (await trigger.run(ctx())).filter(isObject) }
    return { t0, runOnce, pollOnce: async () => (await runOnce()).map((r) => String(r['Id'])) }
}

export function diffIds({ emitted, expected }: { emitted: string[], expected: string[] }) {
    const missing = expected.filter((id) => !emitted.includes(id))
    const extra = emitted.filter((id) => !expected.includes(id))
    return { missingCount: missing.length, firstMissing: missing.slice(0, 3), extra }
}

function resolvePath({ rec, path }: { rec: Rec, path: string }): unknown {
    const parts = path.split('.')
    if (parts.length === 1) return rec[path]
    const relations = rec['__rel']
    const rel = isObject(relations) ? relations[parts[0]] : undefined
    if (isObject(rel)) return rel[parts[1]]
    const target = (db[parts[0]] ?? []).find((r) => r['Id'] === rec[`${parts[0]}Id`])
    return target?.[parts[1]]
}

function seededShuffle<T>(arr: T[]): T[] {
    const out = [...arr]
    let seed = 42
    for (let i = out.length - 1; i > 0; i--) {
        seed = (seed * 1103515245 + 12345) % 2147483648
        const j = seed % (i + 1)
        const swap = out[i]
        out[i] = out[j]
        out[j] = swap
    }
    return out
}

function sourceRows(object: string): Rec[] {
    if (object !== 'ContentVersion') return db[object] ?? []
    return (db['ContentDocumentLink'] ?? []).map((link) => {
        const key = String(link['ContentDocumentId'])
        if (!versionCreated.has(key)) versionCreated.set(key, link['SystemModstamp'])
        return { Id: `068${key}`, ContentDocumentId: key, VersionNumber: '1', CreatedDate: versionCreated.get(key) }
    })
}

function runSoql(q: string): Rec[] {
    const norm = q.replace(/\s+/g, ' ').trim()
    const m = /^SELECT (.+?) FROM (\w+)(?: WHERE (.+?))?(?: ORDER BY ([\w.]+)(?: (ASC|DESC))?(?:, [\w.]+(?: (?:ASC|DESC))?)*)?(?: LIMIT (\d+))?$/i.exec(norm)
    if (!m) throw new SoqlError(`unsupported query: ${norm}`)
    const [, select, object, where, orderBy, dir, limit] = m
    const fieldsAll = /FIELDS\(ALL\)/i.test(select)
    if (fieldsAll && (!limit || Number(limit) > 200)) {
        throw new SoqlError('The SOQL FIELDS function must have a LIMIT of at most 200')
    }
    const conds = where ? where.split(/ AND /i) : []
    if (object === 'ContentDocumentLink' && !conds.some((c) => /^(LinkedEntityId|ContentDocumentId) (=|IN)/.test(c))) {
        throw new SoqlError('Implementation restriction: ContentDocumentLink requires a filter by a single Id on ContentDocumentId or LinkedEntityId using the equals operator or multiple Id\'s using the IN operator.')
    }
    let rows = sourceRows(object).filter((rec) =>
        conds.every((c) => {
            let mm = /^([\w.]+) = '([^']*)'$/.exec(c)
            if (mm) return resolvePath({ rec, path: mm[1] }) === mm[2]
            mm = /^([\w.]+) > (\S+)$/.exec(c)
            if (mm) return new Date(String(resolvePath({ rec, path: mm[1] }))).getTime() > new Date(mm[2]).getTime()
            mm = /^([\w.]+) < (\S+)$/.exec(c)
            if (mm) return new Date(String(resolvePath({ rec, path: mm[1] }))).getTime() < new Date(mm[2]).getTime()
            mm = /^([\w.]+) IN \((.*)\)$/.exec(c)
            if (mm) return mm[2].split(',').map((s) => s.trim().replace(/^'|'$/g, '')).includes(String(resolvePath({ rec, path: mm[1] })))
            throw new SoqlError(`unsupported condition: ${c}`)
        }),
    )
    if (orderBy) {
        const sign = (dir ?? 'ASC').toUpperCase() === 'DESC' ? -1 : 1
        rows = [...rows].sort((a, b) => sign * (new Date(String(resolvePath({ rec: a, path: orderBy }))).getTime() - new Date(String(resolvePath({ rec: b, path: orderBy }))).getTime()))
    } else if (standIn.unordered === 'shuffle') {
        rows = seededShuffle(rows)
    }
    if (limit) rows = rows.slice(0, Number(limit))
    return rows.map((rec) => {
        const out: Rec = { attributes: { type: object, url: `/services/data/v56.0/sobjects/${object}/${rec['Id']}` } }
        const listed = select.split(',').map((s) => s.trim()).filter((s) => !/^FIELDS\(/i.test(s))
        const fields = fieldsAll
            ? [...Object.keys(rec).filter((k) => !k.startsWith('__')), ...listed]
            : listed
        for (const f of fields) {
            const parts = f.split('.')
            if (parts.length === 1) {
                out[f] = rec[f] ?? null
            }
            else {
                const current = out[parts[0]]
                out[parts[0]] = { ...(isObject(current) ? current : {}), [parts[1]]: resolvePath({ rec, path: f }) ?? null }
            }
        }
        return out
    })
}

function respondPage({ res, rows }: { res: http.ServerResponse, rows: Rec[] }) {
    const page = rows.slice(0, BATCH)
    const rest = rows.slice(BATCH)
    const body: Rec = { totalSize: rows.length, done: rest.length === 0, records: page }
    if (rest.length > 0) {
        const id = `01g${cursors.size}-${BATCH}`
        cursors.set(id, rest)
        body['nextRecordsUrl'] = `/services/data/v56.0/query/${id}`
    }
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify(body))
}

class SoqlError extends Error {}

const trigger = pollingTrigger(newCaseAttachment)
const cursors = new Map<string, Rec[]>()
const versionCreated = new Map<string, unknown>()
const BATCH = 2000

const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const more = /^\/services\/data\/v\d+\.\d+\/query\/(.+)$/.exec(url.pathname)
    const pending = more ? cursors.get(more[1]) : undefined
    if (more && pending) {
        cursors.delete(more[1])
        return respondPage({ res, rows: pending })
    }
    if (!/^\/services\/data\/v\d+\.\d+\/query\/?$/.test(url.pathname)) {
        res.statusCode = 404
        return res.end('[]')
    }
    const q = url.searchParams.get('q') ?? ''
    queries.push(q.replace(/\s+/g, ' ').trim())
    try {
        respondPage({ res, rows: runSoql(q) })
    }
    catch (e) {
        res.statusCode = 400
        res.setHeader('content-type', 'application/json')
        res.end(JSON.stringify([{ message: e instanceof Error ? e.message : String(e), errorCode: 'MALFORMED_QUERY' }]))
    }
})

type Rec = Record<string, unknown>
