import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../src/index'
import { pollingTrigger } from './support/context'
import { newCaseCreatedTrigger as definition } from '../src/lib/trigger/new-case-in-queue'
import { advance, fakeSalesforce, hookContext, memoryStore, resetFakeSalesforce, sfDate, table } from './support/fake-salesforce'

const trigger = pollingTrigger(definition)

const QUEUE_18 = '00G5g000004XyZaEAK'
const QUEUE_15 = QUEUE_18.slice(0, 15)
const AGENT = '0055g00000AbCdEAAZ'
const propsValue = { caseQueueId: QUEUE_15 }

function now() {
    return sfDate({ ms: fakeSalesforce.clock })
}

function createCase({ id, owner }: { id: string, owner: string }) {
    table({ name: 'Case' }).push({ Id: id, OwnerId: owner, CreatedDate: now(), Subject: id })
}

function changeOwner({ id, from, to }: { id: string, from: string, to: string }) {
    const row = table({ name: 'Case' }).find((candidate) => candidate['Id'] === id)
    if (row) row['OwnerId'] = to
    table({ name: 'CaseHistory' }).push({ CaseId: id, CreatedDate: now(), Field: 'Owner', DataType: 'EntityId', OldValue: from, NewValue: to })
    table({ name: 'CaseHistory' }).push({ CaseId: id, CreatedDate: now(), Field: 'Owner', DataType: 'Text', OldValue: 'Old name', NewValue: 'New name' })
}

async function poll({ store }: { store: ReturnType<typeof memoryStore> }) {
    advance({ ms: 60_000 })
    return (await trigger.run(hookContext<Props>({ store, propsValue }))).map((row) => String(Reflect.get(Object(row), 'Id')))
}

async function enable() {
    const store = memoryStore()
    await trigger.onEnable(hookContext<Props>({ store, propsValue }))
    advance({ ms: 1000 })
    return store
}

beforeEach(() => {
    resetFakeSalesforce()
    table({ name: 'Case' })
    table({ name: 'CaseHistory' })
})

afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
})

describe('New Case in Queue behaviour (15-character queue id)', () => {
    it('fires once per queue entry across polls and across a republish', async () => {
        createCase({ id: '500000000000000OLD', owner: AGENT })
        const store = await enable()
        expect(await poll({ store })).toEqual([])
        changeOwner({ id: '500000000000000OLD', from: AGENT, to: QUEUE_18 })
        expect(await poll({ store })).toEqual(['500000000000000OLD'])
        expect(await poll({ store })).toEqual([])
        await trigger.onEnable(hookContext<Props>({ store, propsValue, isRepublish: true }))
        expect(await poll({ store })).toEqual([])
        createCase({ id: '500000000000000NEW', owner: QUEUE_18 })
        expect(await poll({ store })).toEqual(['500000000000000NEW'])
    })

    it('fires for a Case created in the queue and taken before the poll', async () => {
        const store = await enable()
        createCase({ id: '500000000000000TKN', owner: QUEUE_18 })
        advance({ ms: 2000 })
        changeOwner({ id: '500000000000000TKN', from: QUEUE_18, to: AGENT })
        expect(await poll({ store })).toEqual(['500000000000000TKN'])
        expect(await poll({ store })).toEqual([])
    })

    it('fires twice for a Case moved in, out and in again across two polls', async () => {
        createCase({ id: '500000000000000BCK', owner: AGENT })
        const store = await enable()
        changeOwner({ id: '500000000000000BCK', from: AGENT, to: QUEUE_18 })
        expect(await poll({ store })).toEqual(['500000000000000BCK'])
        changeOwner({ id: '500000000000000BCK', from: QUEUE_18, to: AGENT })
        advance({ ms: 2000 })
        changeOwner({ id: '500000000000000BCK', from: AGENT, to: QUEUE_18 })
        expect(await poll({ store })).toEqual(['500000000000000BCK'])
    })

    it('follows nextRecordsUrl pages of CaseHistory', async () => {
        fakeSalesforce.batchSize = 50
        const store = await enable()
        for (let i = 0; i < 120; i++) {
            const id = `5000000000000${String(i).padStart(5, '0')}`
            createCase({ id, owner: AGENT })
            changeOwner({ id, from: AGENT, to: i === 110 ? QUEUE_18 : '0055g00000ZzZzZAAZ' })
        }
        expect(await poll({ store })).toEqual(['500000000000000110'])
    })

    it('fails the poll and keeps the cursor when page 2 returns a 500', async () => {
        fakeSalesforce.batchSize = 2
        const store = await enable()
        const before = await store.get<number>('lastPoll')
        for (let i = 0; i < 3; i++) {
            const id = `50000000000000000${i}`
            createCase({ id, owner: AGENT })
            changeOwner({ id, from: AGENT, to: QUEUE_18 })
        }
        fakeSalesforce.pageRequests = 0
        fakeSalesforce.failOnPage = 2
        advance({ ms: 60_000 })
        await expect(trigger.run(hookContext<Props>({ store, propsValue }))).rejects.toThrow()
        expect(await store.get<number>('lastPoll')).toBe(before)
    })

    it('test() lists the Cases that most recently entered the queue', async () => {
        createCase({ id: '500000000000000OLD', owner: AGENT })
        advance({ ms: 5000 })
        changeOwner({ id: '500000000000000OLD', from: AGENT, to: QUEUE_18 })
        const sample = await trigger.test(hookContext<Props>({ store: memoryStore(), propsValue }))
        expect(sample.map((row) => Reflect.get(Object(row), 'Id'))).toEqual(['500000000000000OLD'])
    })

    it('reads 5,000 owner changes over several polls without throwing and delivers each queue entry once', async () => {
        const store = await enable()
        const start = fakeSalesforce.clock
        const intoQueue = [7, 2_600, 4_999]
        for (let i = 0; i < 5_000; i++) {
            const at = sfDate({ ms: start + Math.floor(i / 10) * 1000 })
            const id = `5000000000000${String(i).padStart(5, '0')}`
            const to = intoQueue.includes(i) ? QUEUE_18 : '0055g00000ZzZzZAAZ'
            table({ name: 'Case' }).push({ Id: id, OwnerId: to, CreatedDate: sfDate({ ms: start - 86_400_000 }), Subject: id })
            table({ name: 'CaseHistory' }).push({ CaseId: id, CreatedDate: at, Field: 'Owner', DataType: 'EntityId', OldValue: AGENT, NewValue: to })
        }
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        advance({ ms: 3_600_000 })
        const perPoll: string[][] = []
        for (let p = 0; p < 6; p++) {
            perPoll.push(await poll({ store }))
        }
        const emitted = perPoll.flat()
        expect(warn).toHaveBeenCalled()
        expect(perPoll.filter((ids) => ids.length > 0).length).toBeGreaterThan(1)
        expect(emitted).toEqual(intoQueue.map((i) => `5000000000000${String(i).padStart(5, '0')}`))
    })

    it('test() finds queue entries older than the newest 200 owner changes of the org', async () => {
        createCase({ id: '500000000000000OLD', owner: AGENT })
        changeOwner({ id: '500000000000000OLD', from: AGENT, to: QUEUE_18 })
        advance({ ms: 5000 })
        for (let i = 0; i < 300; i++) {
            table({ name: 'CaseHistory' }).push({ CaseId: `5000000000000${String(i).padStart(5, '0')}`, CreatedDate: now(), Field: 'Owner', DataType: 'EntityId', OldValue: AGENT, NewValue: '0055g00000ZzZzZAAZ' })
        }
        fakeSalesforce.batchSize = 200
        const sample = await trigger.test(hookContext<Props>({ store: memoryStore(), propsValue }))
        expect(sample.map((row) => Reflect.get(Object(row), 'Id'))).toEqual(['500000000000000OLD'])
    })

    it('drains 5,000 owner changes that share one second across polls, once each, then polls normally', async () => {
        const store = await enable()
        const at = sfDate({ ms: advance({ ms: 5_000 }) })
        const intoQueue = [1, 2_345, 4_998]
        for (let i = 0; i < 5_000; i++) {
            const id = `5000000000000${String(i).padStart(5, '0')}`
            const to = intoQueue.includes(i) ? QUEUE_18 : '0055g00000ZzZzZAAZ'
            table({ name: 'Case' }).push({ Id: id, OwnerId: to, CreatedDate: sfDate({ ms: fakeSalesforce.clock - 86_400_000 }), Subject: id })
            table({ name: 'CaseHistory' }).push({ Id: `017H${String(i).padStart(5, '0')}`, CaseId: id, CreatedDate: at, Field: 'Owner', DataType: 'EntityId', OldValue: AGENT, NewValue: to })
        }
        vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        const perPoll: string[][] = []
        for (let p = 0; p < 4; p++) {
            perPoll.push(await poll({ store }))
        }
        expect(perPoll.flat().sort()).toEqual(intoQueue.map((i) => `5000000000000${String(i).padStart(5, '0')}`))
        expect(perPoll.filter((ids) => ids.length > 0).length).toBeGreaterThan(1)
        createCase({ id: '500000000000000NXT', owner: QUEUE_18 })
        expect(await poll({ store })).toEqual(['500000000000000NXT'])
    }, 60_000)
})

type Props = typeof definition.props
