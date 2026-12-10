import { createRequire } from 'module'
import fs from 'fs'
import path from 'path'
import { describe, it, expect, beforeAll, beforeEach } from 'vitest'
import { hubspotTestKit } from './support/hubspot-test-kit'

const hubspotRequire = createRequire(path.resolve(__dirname, '../package.json'))
const sdkRequire = createRequire(fs.realpathSync(hubspotRequire.resolve('@hubspot/api-client')))

type Rec = { id: string, modified: number, props: Record<string, string>, history: Record<string, { value: string, timestamp: number }[]> }
const MODIFIED_PROP: Record<string, string> = { contacts: 'lastmodifieddate', tickets: 'hs_lastmodifieddate', companies: 'hs_lastmodifieddate' }
const portal: { objects: Record<string, Rec[]>, historyReads: number, searchCalls: number, accepted: number[], rateLimited: number, peakInWindow: number } = { objects: { contacts: [], tickets: [], companies: [] }, historyReads: 0, searchCalls: 0, accepted: [], rateLimited: 0, peakInWindow: 0 }
let burstLimit = 190
const WINDOW_MS = 10000

function jsonResponse({ status, body }: { status: number, body: unknown }) {
    const text = JSON.stringify(body)
    const headers = new Map<string, string>([['content-type', 'application/json']])
    return {
        status,
        headers: { forEach: (cb: (v: string, k: string) => void) => headers.forEach((v, k) => cb(v, k)) },
        text: async () => text,
        buffer: async () => Buffer.from(text),
    }
}

function project({ type, r, properties }: { type: string, r: Rec, properties?: string[] }) {
    const modifiedProp = MODIFIED_PROP[type]
    const always: Record<string, string> = { hs_object_id: r.id, createdate: '2020-01-01T00:00:00.000Z', [modifiedProp]: new Date(r.modified).toISOString() }
    const requested = properties && properties.length > 0 ? properties : Object.keys(r.props)
    const props: Record<string, string> = { ...always }
    for (const p of requested) if (p in r.props) props[p] = r.props[p]
    return { id: r.id, properties: props, createdAt: '2020-01-01T00:00:00.000Z', updatedAt: new Date(r.modified).toISOString(), archived: false }
}

async function fakeHubspotFetch({ url, init }: { url: string, init: { method: string, body?: string } }) {
    const u = new URL(url)
    const m = u.pathname.match(/^\/crm\/v3\/objects\/(contacts|tickets|companies)\/(search|batch\/read)$/)
    if (init.method !== 'POST' || !m) return jsonResponse({ status: 404, body: { message: `unexpected ${init.method} ${u.pathname}` } })
    const type = m[1]
    const req = JSON.parse(init.body ?? '{}')
    const modifiedProp = MODIFIED_PROP[type]
    if (m[2] === 'search') {
        portal.searchCalls++
        const limit = Math.min(req.limit ?? 10, 200)
        const offset = req.after ? parseInt(req.after) : 0
        if (offset + limit > 10000) return jsonResponse({ status: 400, body: { category: 'VALIDATION_ERROR' } })
        let rows = [...portal.objects[type]]
        for (const g of req.filterGroups ?? []) for (const f of g.filters ?? []) {
            if (f.operator === 'GT' && f.propertyName === modifiedProp) rows = rows.filter((r) => r.modified > Number(f.value))
            if (f.operator === 'HAS_PROPERTY') rows = rows.filter((r) => f.propertyName in r.props)
        }
        rows.sort((a, b) => b.modified - a.modified)
        const page = rows.slice(offset, offset + limit)
        return jsonResponse({ status: 200, body: { total: rows.length, results: page.map((r) => project({ type, r, properties: req.properties })), paging: offset + limit < rows.length ? { next: { after: String(offset + limit) } } : undefined } })
    }
    if (req.inputs.length > 50) return jsonResponse({ status: 400, body: { category: 'VALIDATION_ERROR', message: 'max 50 inputs with history' } })
    const now = Date.now()
    portal.accepted = portal.accepted.filter((t) => t > now - WINDOW_MS)
    if (portal.accepted.length >= burstLimit) {
        portal.rateLimited++
        return jsonResponse({ status: 429, body: { status: 'error', message: 'You have reached your ten_secondly_rolling limit.', errorType: 'RATE_LIMIT', correlationId: 'x', policyName: 'TEN_SECONDLY_ROLLING' } })
    }
    portal.accepted.push(now)
    portal.peakInWindow = Math.max(portal.peakInWindow, portal.accepted.length)
    portal.historyReads += req.inputs.length
    const results = req.inputs.map((i: { id: string }) => {
        const r = portal.objects[type].find((x) => x.id === i.id)!
        const withHistory: Record<string, { value: string, timestamp: string }[]> = {}
        for (const p of req.propertiesWithHistory ?? []) {
            withHistory[p] = (r.history[p] ?? []).map((h) => ({ value: h.value, timestamp: new Date(h.timestamp).toISOString() }))
        }
        return { ...project({ type, r, properties: req.properties }), propertiesWithHistory: withHistory }
    })
    return jsonResponse({ status: 200, body: { status: 'COMPLETE', results, startedAt: new Date().toISOString(), completedAt: new Date().toISOString() } })
}

const cases = [
    { name: 'New Ticket Property Change', type: 'tickets', file: 'new-ticket-property-change', exportName: 'newTicketPropertyChangeTrigger', watched: 'hs_ticket_priority' },
    { name: 'New Company Property Change', type: 'companies', file: 'new-company-property-change', exportName: 'newCompanyPropertyChangeTrigger', watched: 'lifecyclestage' },
]

describe('HubSpot property-change triggers on a 10,000-record change window', () => {
    beforeAll(() => {
        sdkRequire('node-fetch').default = (url: string, init: { method: string, body?: string }) => fakeHubspotFetch({ url, init })
    })
    beforeEach(() => {
        portal.objects = { contacts: [], tickets: [], companies: [] }
        portal.historyReads = 0
        portal.searchCalls = 0
        portal.accepted = []
        portal.rateLimited = 0
        portal.peakInWindow = 0
    })

    for (const c of cases) for (const limit of [190, 100]) {
        it(`${c.name}: the poll stays within a ${limit}-per-10-second API burst limit`, async () => {
            burstLimit = limit
            const mod = await import(`../src/lib/triggers/${c.file}.ts`)
            const trigger = mod[c.exportName]
            const store = hubspotTestKit.memoryStore()
            const ctx = hubspotTestKit.pollingContext({ store, propsValue: { propertyName: c.watched } })

            await trigger.onEnable(ctx)
            const enabledAt = (await store.get<number>('lastPoll'))!
            for (let i = 0; i < 10000; i++) {
                const changed = i % 100 === 0
                portal.objects[c.type].push({
                    id: `${c.type}-${i}`,
                    modified: enabledAt + 1000 + i,
                    props: { [c.watched]: changed ? 'new' : 'old' },
                    history: { [c.watched]: changed ? [{ value: 'new', timestamp: enabledAt + 1000 + i }, { value: 'old', timestamp: enabledAt - 86400000 }] : [{ value: 'old', timestamp: enabledAt - 86400000 }] },
                })
            }

            const started = Date.now()
            const out: unknown[] = await trigger.run(ctx)
            const tookMs = Date.now() - started
            console.log(`PIE-1129 ${c.name}: emitted=${out.length} historyReads=${portal.historyReads} searches=${portal.searchCalls} rateLimited429=${portal.rateLimited} peakAcceptedIn10s=${portal.peakInWindow} pollMs=${tookMs}`)
            expect(out.length).toBe(100)
            expect(portal.rateLimited).toBe(0)
        }, 120000)
    }
})
