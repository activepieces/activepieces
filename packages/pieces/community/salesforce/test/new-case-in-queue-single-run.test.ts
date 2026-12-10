import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../src/index'
import { newCaseCreatedTrigger } from '../src/lib/trigger/new-case-in-queue'
import { idsOf, pollingTrigger } from './support/context'
import { advance, fakeSalesforce, hookContext, memoryStore, resetFakeSalesforce, sfDate, table } from './support/fake-salesforce'

const trigger = pollingTrigger(newCaseCreatedTrigger)

const QUEUE = '00G5g000004XyZaEAK'
const AGENT = '0055g00000AbCdEAAZ'
const OTHER = '0055g00000ZzZzZAAZ'
const WATCHED = '500000000000000WAT'

function createCase({ id, owner, ms }: { id: string, owner: string, ms: number }) {
    table({ name: 'Case' }).push({ Id: id, OwnerId: owner, CreatedDate: sfDate({ ms }), Subject: id })
}

function changeOwner({ id, from, to, ms, rowId }: { id: string, from: string, to: string, ms: number, rowId: string }) {
    const row = table({ name: 'Case' }).find((candidate) => candidate['Id'] === id)
    if (row) row['OwnerId'] = to
    table({ name: 'CaseHistory' }).push({ Id: rowId, CaseId: id, CreatedDate: sfDate({ ms }), Field: 'Owner', DataType: 'EntityId', OldValue: from, NewValue: to })
    table({ name: 'CaseHistory' }).push({ Id: `${rowId}T`, CaseId: id, CreatedDate: sfDate({ ms }), Field: 'Owner', DataType: 'Text', OldValue: 'Old name', NewValue: 'Queue name' })
}

async function setup() {
    const store = memoryStore()
    const ctx = () => hookContext<typeof newCaseCreatedTrigger.props>({ store, propsValue: { caseQueueId: QUEUE } })
    await trigger.onEnable(ctx())
    advance({ ms: 1000 })
    const runs: string[] = []
    const pollNow = async () => {
        runs.push(...idsOf({ rows: await trigger.run(ctx()) }))
    }
    const pollLater = async ({ polls }: { polls: number }) => {
        for (let p = 0; p < polls; p++) {
            advance({ ms: 60_000 })
            await pollNow()
        }
    }
    return { runs, pollNow, pollLater }
}

function runsOf({ runs, id }: { runs: string[], id: string }): number {
    return runs.filter((run) => run === id).length
}

beforeEach(() => {
    resetFakeSalesforce()
    table({ name: 'Case' })
    table({ name: 'CaseHistory' })
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})

afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
})

describe('New Case in Queue runs once per Case that enters the queue', () => {
    it('a Case moved into the queue in the second the poll runs', async () => {
        const { runs, pollNow, pollLater } = await setup()
        createCase({ id: WATCHED, owner: AGENT, ms: fakeSalesforce.clock })
        const pollSecond = advance({ ms: 60_000 })
        changeOwner({ id: WATCHED, from: AGENT, to: QUEUE, ms: pollSecond, rowId: '017000000000000001' })
        advance({ ms: 500 })
        await pollNow()
        await pollLater({ polls: 3 })
        expect(runsOf({ runs, id: WATCHED })).toBe(1)
    })

    it('a Case moved into the queue after the point where the history scan was cut', async () => {
        const { runs, pollLater } = await setup()
        const start = fakeSalesforce.clock + 1_000
        for (let i = 0; i < 2_500; i++) {
            const id = `5000000000000${String(i).padStart(5, '0')}`
            createCase({ id, owner: AGENT, ms: start - 86_400_000 })
            changeOwner({ id, from: AGENT, to: OTHER, ms: start + Math.floor(i / 10) * 1000, rowId: `017H${String(i).padStart(14, '0')}` })
        }
        createCase({ id: WATCHED, owner: AGENT, ms: start + 5_000 })
        changeOwner({ id: WATCHED, from: AGENT, to: QUEUE, ms: start + 240_000, rowId: '017000000000000002' })
        advance({ ms: 3_600_000 })
        await pollLater({ polls: 4 })
        expect(runsOf({ runs, id: WATCHED })).toBe(1)
    })

    it('a Case created directly in the queue', async () => {
        const { runs, pollLater } = await setup()
        createCase({ id: WATCHED, owner: QUEUE, ms: fakeSalesforce.clock })
        await pollLater({ polls: 3 })
        expect(runsOf({ runs, id: WATCHED })).toBe(1)
    })

    it('a Case created in the queue and taken before the poll', async () => {
        const { runs, pollLater } = await setup()
        createCase({ id: WATCHED, owner: QUEUE, ms: fakeSalesforce.clock })
        changeOwner({ id: WATCHED, from: QUEUE, to: AGENT, ms: fakeSalesforce.clock + 2_000, rowId: '017000000000000003' })
        advance({ ms: 3_000 })
        await pollLater({ polls: 3 })
        expect(runsOf({ runs, id: WATCHED })).toBe(1)
    })

    it('a Case created in the queue, then taken and returned after the poll bound, runs once per entry', async () => {
        const { runs, pollNow, pollLater } = await setup()
        createCase({ id: WATCHED, owner: QUEUE, ms: fakeSalesforce.clock })
        const pollSecond = advance({ ms: 60_000 })
        changeOwner({ id: WATCHED, from: QUEUE, to: AGENT, ms: pollSecond, rowId: '017000000000000004' })
        changeOwner({ id: WATCHED, from: AGENT, to: QUEUE, ms: pollSecond, rowId: '017000000000000005' })
        advance({ ms: 500 })
        await pollNow()
        expect(runsOf({ runs, id: WATCHED })).toBe(1)
        await pollLater({ polls: 3 })
        expect(runsOf({ runs, id: WATCHED })).toBe(2)
    })

    it('keeps the creation entry when the tied owner rows of one second come back in reverse order', async () => {
        const { runs, pollNow, pollLater } = await setup()
        createCase({ id: WATCHED, owner: QUEUE, ms: fakeSalesforce.clock })
        const pollSecond = advance({ ms: 60_000 })
        changeOwner({ id: WATCHED, from: AGENT, to: QUEUE, ms: pollSecond, rowId: '017000000000000007' })
        changeOwner({ id: WATCHED, from: QUEUE, to: AGENT, ms: pollSecond, rowId: '017000000000000006' })
        const watched = table({ name: 'Case' }).find((row) => row['Id'] === WATCHED)
        if (watched) watched['OwnerId'] = QUEUE
        advance({ ms: 500 })
        await pollNow()
        expect(runsOf({ runs, id: WATCHED })).toBe(1)
        await pollLater({ polls: 3 })
        expect(runsOf({ runs, id: WATCHED })).toBe(2)
    })

    it('a Case put in the queue at creation and taken right at the point where the history scan was cut', async () => {
        const { runs, pollLater } = await setup()
        const start = fakeSalesforce.clock + 1_000
        for (let i = 0; i < 2_500; i++) {
            const id = `5000000000000${String(i).padStart(5, '0')}`
            createCase({ id, owner: AGENT, ms: start - 86_400_000 })
            changeOwner({ id, from: AGENT, to: OTHER, ms: start + Math.floor(i / 10) * 1000, rowId: `017H${String(i).padStart(14, '0')}` })
        }
        const cutSecond = start + 199_000
        createCase({ id: WATCHED, owner: QUEUE, ms: cutSecond - 5_000 })
        changeOwner({ id: WATCHED, from: QUEUE, to: AGENT, ms: cutSecond, rowId: '017000000000000008' })
        advance({ ms: 3_600_000 })
        await pollLater({ polls: 4 })
        expect(runsOf({ runs, id: WATCHED })).toBe(1)
    })

    it('a Case emitted while still in the queue does not run again when it is taken later', async () => {
        const { runs, pollLater } = await setup()
        createCase({ id: WATCHED, owner: QUEUE, ms: fakeSalesforce.clock })
        await pollLater({ polls: 1 })
        expect(runsOf({ runs, id: WATCHED })).toBe(1)
        changeOwner({ id: WATCHED, from: QUEUE, to: AGENT, ms: fakeSalesforce.clock + 1_000, rowId: '017000000000000009' })
        await pollLater({ polls: 3 })
        expect(runsOf({ runs, id: WATCHED })).toBe(1)
    })

    it.each([
        ['ahead of', 2_000],
        ['behind', -2_000],
    ])('a Case taken in the second the direct scan runs, with the worker clock %s Salesforce, runs once', async (_label, skewMs) => {
        const { runs, pollNow, pollLater } = await setup()
        const created = fakeSalesforce.clock
        createCase({ id: WATCHED, owner: QUEUE, ms: created })
        const pollAt = advance({ ms: 60_500 })
        changeOwner({ id: WATCHED, from: QUEUE, to: AGENT, ms: Math.max(created + 1_000, pollAt - skewMs), rowId: '017000000000000010' })
        await pollNow()
        await pollLater({ polls: 3 })
        expect(runsOf({ runs, id: WATCHED })).toBe(1)
    })
})
