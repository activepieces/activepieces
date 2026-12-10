import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { Store } from '@activepieces/pieces-framework'
import * as http from 'http'
import '../src/index'
import { newCaseCreatedTrigger } from '../src/lib/trigger/new-case-in-queue'
import { idsOf, isObject, memoryStore, pollingContext, pollingTrigger } from './support/context'

const BATCH = 2000
const QUEUE_ID = '00G5g000001QUEUEAA'
const OTHER_QUEUE = '00G5g000002OTHERAA'

const sfDate = (ms: number) => new Date(ms).toISOString().replace('Z', '+0000')

class FakeSalesforce {
    history: HistoryRow[] = []
    direct: DirectRow[] = []
    cursors = new Map<string, unknown[]>()
    seq = 0
    server = http.createServer((req, res) => this.handle({ req, res }))
    url = ''

    async start() {
        await new Promise<void>((r) => this.server.listen(0, '127.0.0.1', () => r()))
        const address = this.server.address()
        this.url = isObject(address) ? `http://127.0.0.1:${String(address['port'])}` : ''
    }
    async stop() {
        await new Promise<void>((r) => this.server.close(() => r()))
    }

    page(all: unknown[]) {
        const first = all.slice(0, BATCH)
        if (all.length <= BATCH) {
            return { totalSize: all.length, done: true, records: first }
        }
        const locator = `01gFAKE${++this.seq}-${BATCH}`
        this.cursors.set(locator, all.slice(BATCH))
        return { totalSize: all.length, done: false, nextRecordsUrl: `/services/data/v56.0/query/${locator}`, records: first }
    }

    handle({ req, res }: { req: http.IncomingMessage, res: http.ServerResponse }) {
        const u = new URL(req.url ?? '/', this.url)
        const send = (body: unknown) => {
            res.writeHead(200, { 'content-type': 'application/json' })
            res.end(JSON.stringify(body))
        }
        const more = u.pathname.match(/^\/services\/data\/v56\.0\/query\/(.+)$/)
        if (more) {
            const rest = this.cursors.get(more[1]) ?? []
            this.cursors.delete(more[1])
            return send(this.page(rest))
        }
        if (u.pathname !== '/services/data/v56.0/query') {
            res.writeHead(404)
            return res.end('[]')
        }
        const q = u.searchParams.get('q') ?? ''
        const after = q.match(/CreatedDate > (\S+)/)
        const afterMs = after ? new Date(after[1]).getTime() : 0
        if (q.startsWith('SELECT CaseId, CreatedDate, Field, DataType, OldValue, NewValue FROM CaseHistory')) {
            return send(this.page(this.history.filter((r) => new Date(r.CreatedDate).getTime() > afterMs)))
        }
        if (q.startsWith('SELECT Id, CreatedDate, OwnerId FROM Case WHERE CreatedDate')) {
            return send(this.page(this.direct.filter((r) => new Date(r.CreatedDate).getTime() > afterMs).map((r) => ({ ...r, OwnerId: QUEUE_ID }))))
        }
        if (q.startsWith('SELECT Id, CreatedDate FROM Case WHERE OwnerId')) {
            const owner = q.match(/OwnerId = '([^']+)'/)?.[1]
            return send(this.page(owner === QUEUE_ID ? this.direct.filter((r) => new Date(r.CreatedDate).getTime() > afterMs) : []))
        }
        if (q.startsWith('SELECT FIELDS(ALL) FROM Case WHERE Id IN')) {
            const ids = [...q.matchAll(/'([^']+)'/g)].map((m) => m[1])
            return send(this.page(ids.map((Id) => ({ Id, CreatedDate: sfDate(0), Subject: `Case ${Id}` }))))
        }
        return send({ totalSize: 0, done: true, records: [] })
    }
}

let sf: FakeSalesforce
const trigger = pollingTrigger(newCaseCreatedTrigger)

beforeAll(async () => {
    sf = new FakeSalesforce()
    await sf.start()
})
afterAll(async () => { await sf.stop() })

function ctx(store: Store) {
    return pollingContext<typeof newCaseCreatedTrigger.props>({ store, propsValue: { caseQueueId: QUEUE_ID }, instanceUrl: sf.url })
}

describe('C0229 Salesforce New Case in Queue – discovery pagination', () => {
    it('emits a case moved into the queue even when its CaseHistory row is in the second result batch', async () => {
        sf.history = []
        sf.direct = []
        const store = memoryStore()
        const c = ctx(store)
        await trigger.onEnable(c)
        const t0 = (await store.get<number>('lastPoll')) ?? 0

        for (let i = 0; i < 2400; i++) {
            sf.history.push({ CaseId: `500OTHER${i}`, CreatedDate: sfDate(t0 + 1000 + i), NewValue: i % 2 ? OTHER_QUEUE : 'Tier 2 Queue' })
        }
        sf.history[500] = { CaseId: '500CASEYYYYYYYYYAA', CreatedDate: sfDate(t0 + 1500), NewValue: QUEUE_ID }
        sf.history[2100] = { CaseId: '500CASEXXXXXXXXXAA', CreatedDate: sfDate(t0 + 3100), NewValue: QUEUE_ID }
        sf.direct = [{ Id: '500CASEZZZZZZZZZAA', CreatedDate: sfDate(t0 + 5000) }]

        const emitted: string[] = []
        for (let poll = 0; poll < 3; poll++) {
            emitted.push(...idsOf({ rows: await trigger.run(c) }))
        }

        expect(emitted.sort()).toEqual(['500CASEXXXXXXXXXAA', '500CASEYYYYYYYYYAA', '500CASEZZZZZZZZZAA'])
    })

    it('does not stall when the first result batch holds only other queues\' owner changes', async () => {
        sf.history = []
        sf.direct = []
        const store = memoryStore()
        const c = ctx(store)
        await trigger.onEnable(c)
        const t0 = (await store.get<number>('lastPoll')) ?? 0

        for (let i = 0; i < 2400; i++) {
            sf.history.push({ CaseId: `500OTHER${i}`, CreatedDate: sfDate(t0 + 1000 + i), NewValue: i % 2 ? OTHER_QUEUE : 'Tier 2 Queue' })
        }
        sf.history[2300] = { CaseId: '500CASEWWWWWWWWWAA', CreatedDate: sfDate(t0 + 3300), NewValue: QUEUE_ID }

        const emitted: string[] = []
        for (let poll = 0; poll < 3; poll++) {
            emitted.push(...idsOf({ rows: await trigger.run(c) }))
        }

        expect(emitted).toEqual(['500CASEWWWWWWWWWAA'])
    })
})

type HistoryRow = { CaseId: string; CreatedDate: string; NewValue: string }

type DirectRow = { Id: string; CreatedDate: string }
