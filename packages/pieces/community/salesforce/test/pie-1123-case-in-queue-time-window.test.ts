import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../src/index'
import { newCaseCreatedTrigger } from '../src/lib/trigger/new-case-in-queue'
import { idsOf, memoryStore, pollingContext, pollingTrigger } from './support/context'

const trigger = pollingTrigger(newCaseCreatedTrigger)

const QUEUE = '00G5g000004XyZaEAK'
const AGENT = '0055g00000AbCdEAAZ'

const org: { cases: Row[], history: Row[] } = {
    cases: [],
    history: [],
}

const T = (hhmmss: string) => `2026-10-01T${hhmmss}Z`
const sfDate = (iso: string) => new Date(iso).toISOString().replace('Z', '+0000')

function inWindow({ q, value }: { q: string, value: string }): boolean {
    const after = /CreatedDate > (\S+)/.exec(q)
    const before = /CreatedDate < (\S+)/.exec(q)
    const ms = Date.parse(value)
    return (!after || ms > Date.parse(after[1])) && (!before || ms < Date.parse(before[1]))
}

function answer({ q }: { q: string }): Row[] {
    if (/FROM CaseHistory/.test(q)) {
        return org.history.filter((row) => inWindow({ q, value: row.CreatedDate }))
    }
    if (/FROM Case WHERE CreatedDate > /.test(q)) {
        return org.cases.filter((row) => inWindow({ q, value: row.CreatedDate }))
    }
    const owner = /FROM Case WHERE OwnerId = '([^']+)'/.exec(q)
    if (owner) {
        return org.cases.filter((row) => row.OwnerId === owner[1] && inWindow({ q, value: row.CreatedDate }))
    }
    const ids = /FROM Case WHERE Id IN \(([^)]*)\)/.exec(q)
    if (ids) {
        const wanted = ids[1].split(',').map((id) => id.replace(/'/g, ''))
        return org.cases.filter((row) => wanted.includes(row.Id))
    }
    throw new Error(`unexpected query ${q}`)
}

beforeEach(() => {
    org.cases = []
    org.history = []
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
        const url = new URL(input instanceof Request ? input.url : String(input))
        const records = answer({ q: url.searchParams.get('q') ?? '' })
        return new Response(JSON.stringify({ totalSize: records.length, done: true, records }), { status: 200, headers: { 'content-type': 'application/json' } })
    }))
})

afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
})

describe('New Case in Queue: one time window for the history and direct queries', () => {
    it('emits an owner change that commits after a newer Case created in the queue was already visible', async () => {
        const store = memoryStore()
        const ctx = () => pollingContext<typeof newCaseCreatedTrigger.props>({ store, propsValue: { caseQueueId: QUEUE } })
        vi.setSystemTime(new Date(T('10:00:00.250')))
        await trigger.onEnable(ctx())

        org.cases.push({ Id: '5005g00000DIRECT1', OwnerId: QUEUE, CreatedDate: sfDate(T('10:05:00')) })
        org.cases.push({ Id: '5005g00000MOVED01', OwnerId: QUEUE, CreatedDate: sfDate(T('09:00:00')) })

        const emitted: string[] = []
        vi.setSystemTime(new Date(T('10:05:00.600')))
        emitted.push(...idsOf({ rows: await trigger.run(ctx()) }))

        org.history.push({ CaseId: '5005g00000MOVED01', CreatedDate: sfDate(T('10:05:00')), Field: 'Owner', OldValue: AGENT, NewValue: QUEUE })

        for (const at of ['10:10:00.100', '10:15:00.100']) {
            vi.setSystemTime(new Date(T(at)))
            emitted.push(...idsOf({ rows: await trigger.run(ctx()) }))
        }

        expect(emitted.sort()).toEqual(['5005g00000DIRECT1', '5005g00000MOVED01'])
    })
})

type Row = Record<string, string>
