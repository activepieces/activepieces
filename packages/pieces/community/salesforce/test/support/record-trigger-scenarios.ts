import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Store } from '@activepieces/pieces-framework'
import { idsOf } from './context'
import { advance, fakeSalesforce, memoryStore, resetFakeSalesforce, sfDate, table } from './fake-salesforce'

export function describeRecordTriggerBehaviour({ name, hooks, tableName, isNewTrigger, extraFields }: ScenarioParams) {
    let counter = 0

    function addRow({ at }: { at?: number }): string {
        counter += 1
        const id = `a0X${String(counter).padStart(12, '0')}`
        const stamp = sfDate({ ms: at ?? fakeSalesforce.clock })
        table({ name: tableName }).push({ Id: id, Name: `row ${counter}`, CreatedDate: stamp, LastModifiedDate: stamp, SystemModstamp: stamp, ...extraFields })
        return id
    }

    const ids = (out: unknown[]) => idsOf({ rows: out })

    async function enable() {
        const store = memoryStore()
        await hooks.onEnable({ store, isRepublish: false })
        advance({ ms: 1000 })
        return store
    }

    async function poll({ store }: { store: Store }) {
        advance({ ms: 60_000 })
        return ids(await hooks.run({ store }))
    }

    describe(`${name} behaviour`, () => {
        beforeEach(() => {
            counter = 0
            resetFakeSalesforce()
            table({ name: tableName })
        })
        afterEach(() => {
            vi.useRealTimers()
            vi.restoreAllMocks()
        })

        it('fires once per new row across polls and across a republish', async () => {
            addRow({})
            const store = await enable()
            expect(await poll({ store })).toEqual([])
            const first = addRow({})
            expect(await poll({ store })).toEqual([first])
            expect(await poll({ store })).toEqual([])
            await hooks.onEnable({ store, isRepublish: true })
            expect(await poll({ store })).toEqual([])
            const second = addRow({})
            expect(await poll({ store })).toEqual([second])
        })

        it('emits 450 rows once each when 250 share one second across a page edge', async () => {
            fakeSalesforce.batchSize = 200
            const store = await enable()
            const tieSecond = fakeSalesforce.clock + 5_000
            const added = [
                ...Array.from({ length: 100 }, (_, i) => addRow({ at: tieSecond - 4_000 + i })),
                ...Array.from({ length: 250 }, () => addRow({ at: tieSecond })),
                ...Array.from({ length: 100 }, (_, i) => addRow({ at: tieSecond + 2_000 + i * 10 })),
            ]
            const emitted = [...(await poll({ store })), ...(await poll({ store }))]
            expect(emitted).toHaveLength(added.length)
            expect(new Set(emitted)).toEqual(new Set(added))
        })

        it('holds back a row stamped in the current second until the next poll', async () => {
            const store = await enable()
            advance({ ms: 60_500 })
            const row = addRow({})
            expect(ids(await hooks.run({ store }))).toEqual([])
            expect(await poll({ store })).toEqual([row])
            expect(await poll({ store })).toEqual([])
        })

        it('caps one poll at 2,000 rows on a whole second and delivers the rest next poll', async () => {
            const store = await enable()
            const start = fakeSalesforce.clock
            const added = Array.from({ length: 2600 }, (_, i) => addRow({ at: start + Math.floor(i / 13) * 1000 }))
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
            advance({ ms: 3_600_000 })
            const first = ids(await hooks.run({ store }))
            expect(first.length).toBeLessThanOrEqual(2000)
            expect(first.length % 13).toBe(0)
            expect(warn).toHaveBeenCalled()
            const rest = await poll({ store })
            expect([...first, ...rest]).toEqual(added)
        })

        it('drains 5,000 rows that share one second across polls, once each, then polls normally', async () => {
            const store = await enable()
            const second = fakeSalesforce.clock + 5_000
            const added = Array.from({ length: 5_000 }, () => addRow({ at: second }))
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
            advance({ ms: 60_000 })
            const perPoll: string[][] = []
            for (let p = 0; p < 4; p++) {
                perPoll.push(await poll({ store }))
            }
            const emitted = perPoll.flat()
            expect(warn).toHaveBeenCalled()
            expect(perPoll.filter((ids) => ids.length > 0).length).toBeGreaterThan(1)
            expect(emitted).toHaveLength(added.length)
            expect(new Set(emitted)).toEqual(new Set(added))
            expect(await poll({ store })).toEqual([])
            const later = addRow({})
            expect(await poll({ store })).toEqual([later])
        }, 60_000)

        if (isNewTrigger) {
            it('does not fire when an existing row is edited', async () => {
                const id = addRow({})
                const store = await enable()
                const row = table({ name: tableName }).find((candidate) => candidate['Id'] === id)
                const stamp = sfDate({ ms: fakeSalesforce.clock })
                Object.assign(row ?? {}, { LastModifiedDate: stamp, SystemModstamp: stamp, Name: 'edited' })
                expect(await poll({ store })).toEqual([])
            })
        }

        it('fails the poll and keeps the cursor when page 2 returns a 500', async () => {
            fakeSalesforce.batchSize = 2
            const store = await enable()
            const before = await store.get<number>('lastPoll')
            addRow({})
            addRow({ at: fakeSalesforce.clock + 1000 })
            addRow({ at: fakeSalesforce.clock + 2000 })
            fakeSalesforce.pageRequests = 0
            fakeSalesforce.failOnPage = 2
            advance({ ms: 60_000 })
            await expect(hooks.run({ store })).rejects.toThrow()
            expect(await store.get<number>('lastPoll')).toBe(before)
            fakeSalesforce.failOnPage = undefined
            expect(await poll({ store })).toHaveLength(3)
        })

        it('test() returns the newest rows first', async () => {
            addRow({ at: fakeSalesforce.clock - 5000 })
            const newest = addRow({ at: fakeSalesforce.clock - 1000 })
            const sample = ids(await hooks.test({ store: memoryStore() }))
            expect(sample[0]).toBe(newest)
        })
    })
}

export type TriggerHooks = {
    onEnable: (params: { store: Store, isRepublish: boolean }) => Promise<unknown>
    run: (params: { store: Store }) => Promise<unknown[]>
    test: (params: { store: Store }) => Promise<unknown[]>
}

type ScenarioParams = {
    name: string
    hooks: TriggerHooks
    tableName: string
    isNewTrigger: boolean
    extraFields?: Record<string, unknown>
}
