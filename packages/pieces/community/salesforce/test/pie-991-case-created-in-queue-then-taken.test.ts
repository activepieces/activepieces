import * as http from 'node:http'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import '../src/index'
import { newCaseCreatedTrigger } from '../src/lib/trigger/new-case-in-queue'
import { idsOf, isObject, memoryStore, pollingContext, pollingTrigger } from './support/context'

const trigger = pollingTrigger(newCaseCreatedTrigger)

const QUEUE = '00G5g000001QUEUEAA'
const QUEUE_NAME = 'Support Queue'
const AGENT = '0055g000001AGENTAA'
const AGENT2 = '0055g000002AGENTAA'

const sfDate = (ms: number) => new Date(ms).toISOString().replace('Z', '+0000')
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

class FakeSalesforce {
    cases: CaseRow[] = []
    history: HistoryRow[] = []
    queries: string[] = []
    server = http.createServer((req, res) => this.handle({ req, res }))
    url = ''

    async start() {
        await new Promise<void>((r) => this.server.listen(0, '127.0.0.1', () => r()))
        const address = this.server.address()
        this.url = isObject(address) ? `http://127.0.0.1:${String(address['port'])}` : ''
    }

    async stop() {
        this.server.closeAllConnections()
        await new Promise<void>((r) => this.server.close(() => r()))
    }

    ownerChange({ caseId, at, from, to }: { caseId: string, at: number, from: [string, string], to: [string, string] }) {
        this.history.push({ CaseId: caseId, CreatedDate: sfDate(at), Field: 'Owner', OldValue: from[0], NewValue: to[0] })
        this.history.push({ CaseId: caseId, CreatedDate: sfDate(at), Field: 'Owner', OldValue: from[1], NewValue: to[1] })
    }

    handle({ req, res }: { req: http.IncomingMessage, res: http.ServerResponse }) {
        const u = new URL(req.url ?? '/', this.url)
        const send = ({ status, body }: { status: number, body: unknown }) => {
            res.writeHead(status, { 'content-type': 'application/json' })
            res.end(JSON.stringify(body))
        }
        if (u.pathname !== '/services/data/v56.0/query') {
            return send({ status: 404, body: [{ errorCode: 'NOT_FOUND' }] })
        }
        const q = (u.searchParams.get('q') ?? '').replace(/\s+/g, ' ').trim()
        this.queries.push(q)
        const pick = ({ row, fields }: { row: Record<string, unknown>, fields: string[] }) => Object.fromEntries(fields.map((f) => [f, row[f]]))
        const select = (q.match(/^SELECT (.+?) FROM /)?.[1] ?? '').split(',').map((s) => s.trim())
        const after = q.match(/CreatedDate > (\S+)/)?.[1]
        const afterMs = after ? Date.parse(after) : NaN

        let m: RegExpMatchArray | null
        if (/ FROM CaseHistory WHERE Field IN \('Owner',[^)]*\) AND CreatedDate > /.test(q)) {
            const rows = this.history.filter((h) => h.Field === 'Owner' && Date.parse(h.CreatedDate) > afterMs)
            return send({ status: 200, body: { totalSize: rows.length, done: true, records: rows.map((r) => pick({ row: r, fields: select })) } })
        }
        if ((m = q.match(/ FROM CaseHistory WHERE Field IN \('Owner',[^)]*\) AND CaseId IN \(([^)]*)\)/))) {
            const ids = m[1].split(',').map((s) => s.trim().replace(/'/g, ''))
            const rows = this.history.filter((h) => h.Field === 'Owner' && ids.includes(h.CaseId))
            return send({ status: 200, body: { totalSize: rows.length, done: true, records: rows.map((r) => pick({ row: r, fields: select })) } })
        }
        if (/^SELECT Id, CreatedDate, OwnerId FROM Case WHERE CreatedDate > /.test(q)) {
            const rows = this.cases.filter((c) => Date.parse(c.CreatedDate) > afterMs)
            return send({ status: 200, body: { totalSize: rows.length, done: true, records: rows.map((r) => pick({ row: r, fields: select })) } })
        }
        if ((m = q.match(/ FROM Case WHERE OwnerId = '([^']+)' AND CreatedDate > /))) {
            const owner = m[1]
            const rows = this.cases.filter((c) => c.OwnerId === owner && Date.parse(c.CreatedDate) > afterMs)
            return send({ status: 200, body: { totalSize: rows.length, done: true, records: rows.map((r) => pick({ row: r, fields: select })) } })
        }
        if ((m = q.match(/^SELECT FIELDS\(ALL\) FROM Case WHERE Id IN \(([^)]*)\)/))) {
            const ids = m[1].split(',').map((s) => s.trim().replace(/'/g, ''))
            const rows = this.cases.filter((c) => ids.includes(c.Id))
            return send({ status: 200, body: { totalSize: rows.length, done: true, records: rows } })
        }
        return send({ status: 400, body: [{ errorCode: 'MALFORMED_QUERY', message: `fake does not understand: ${q}` }] })
    }
}

let sf: FakeSalesforce

beforeEach(async () => {
    sf = new FakeSalesforce()
    await sf.start()
})

afterEach(async () => {
    await sf.stop()
})

function ctx() {
    const store = memoryStore()
    return () => pollingContext<typeof newCaseCreatedTrigger.props>({ store, propsValue: { caseQueueId: QUEUE }, instanceUrl: sf.url })
}

function seedBetweenPolls({ e, includeCreatedIntoQueueThenTaken }: { e: number, includeCreatedIntoQueueThenTaken: boolean }) {
    if (includeCreatedIntoQueueThenTaken) {
        sf.cases.push({ Id: '500A', CreatedDate: sfDate(e + 50), OwnerId: AGENT, Subject: 'A: created in queue, accepted' })
        sf.ownerChange({ caseId: '500A', at: e + 150, from: [QUEUE, QUEUE_NAME], to: [AGENT, 'Jane Agent'] })
    }
    sf.cases.push({ Id: '500B', CreatedDate: sfDate(e + 60), OwnerId: AGENT, Subject: 'B: moved into queue, accepted' })
    sf.ownerChange({ caseId: '500B', at: e + 100, from: [AGENT2, 'Joe Agent'], to: [QUEUE, QUEUE_NAME] })
    sf.ownerChange({ caseId: '500B', at: e + 200, from: [QUEUE, QUEUE_NAME], to: [AGENT, 'Jane Agent'] })
    sf.cases.push({ Id: '500C', CreatedDate: sfDate(e + 70), OwnerId: QUEUE, Subject: 'C: created in queue, waiting' })
    sf.cases.push({ Id: '500D', CreatedDate: sfDate(e - 3_600_000), OwnerId: AGENT, Subject: 'D: old queue case' })
    sf.ownerChange({ caseId: '500D', at: e + 120, from: [QUEUE, QUEUE_NAME], to: [AGENT, 'Jane Agent'] })
    sf.cases.push({ Id: '500E', CreatedDate: sfDate(e + 80), OwnerId: AGENT, Subject: 'E: never in queue' })
}

const ids = (out: unknown[]) => idsOf({ rows: out }).sort()

describe('C2000-n1 New Case in Queue: Case assigned to the queue at creation and taken before the next poll', () => {
    it('control: Cases moved into the queue (even if taken again) or still in it are emitted; others are not', async () => {
        const c = ctx()
        await trigger.onEnable(c())
        const e = Date.now()
        await sleep(400)
        seedBetweenPolls({ e, includeCreatedIntoQueueThenTaken: false })
        const out = await trigger.run(c())
        expect(ids(out)).toEqual(['500B', '500C'])
    })

    it('a Case put in the queue by an Assignment Rule and accepted before the next poll is emitted', async () => {
        const c = ctx()
        await trigger.onEnable(c())
        const e = Date.now()
        await sleep(400)
        seedBetweenPolls({ e, includeCreatedIntoQueueThenTaken: true })
        const out = await trigger.run(c())
        expect(ids(out)).toEqual(['500A', '500B', '500C'])
    })
})

type CaseRow = { Id: string, CreatedDate: string, OwnerId: string, Subject: string }

type HistoryRow = { CaseId: string, CreatedDate: string, Field: string, OldValue: string, NewValue: string }
