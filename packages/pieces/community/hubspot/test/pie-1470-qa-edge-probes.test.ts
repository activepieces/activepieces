import { beforeEach, describe, expect, it, vi } from 'vitest'
import { hubspotTestKit } from './support/hubspot-test-kit'

type Rec = { id: string, created: number, modified: number, amount: string, history: { value: string, timestamp: number }[] }
type SearchRequest = { filterGroups?: { filters: { propertyName: string, operator: string, value?: string }[] }[] }
type ReadRequest = { inputs: { id: string }[] }

const portal = vi.hoisted((): { deals: Rec[], searches: number, reads: number } => ({ deals: [], searches: 0, reads: 0 }))

vi.mock('@hubspot/api-client', () => {
    const project = (rec: Rec) => ({
        id: rec.id,
        properties: { hs_object_id: rec.id, amount: rec.amount, createdate: new Date(rec.created).toISOString(), hs_lastmodifieddate: new Date(rec.modified).toISOString() },
        createdAt: new Date(rec.created).toISOString(),
        updatedAt: new Date(rec.modified).toISOString(),
        archived: false,
    })
    const deals = {
        searchApi: {
            doSearch: async (req: SearchRequest) => {
                portal.searches++
                let rows = [...portal.deals]
                for (const group of req.filterGroups ?? []) for (const filter of group.filters) {
                    if (filter.operator === 'GT' && filter.propertyName === 'hs_lastmodifieddate') rows = rows.filter((rec) => rec.modified > Number(filter.value))
                }
                rows.sort((a, b) => a.modified - b.modified)
                return { total: rows.length, results: rows.map(project) }
            },
        },
        batchApi: {
            read: async (req: ReadRequest) => {
                portal.reads++
                return {
                    status: 'COMPLETE',
                    results: req.inputs.flatMap((input) => {
                        const rec = portal.deals.find((candidate) => candidate.id === input.id)
                        if (!rec) return []
                        return [{ ...project(rec), propertiesWithHistory: { amount: rec.history.map((h) => ({ value: h.value, timestamp: new Date(h.timestamp).toISOString() })) } }]
                    }),
                }
            },
        },
    }
    class Client {
        crm = { deals }
    }
    return { Client }
})

import { newDealPropertyChangeTrigger } from '../src/lib/triggers/new-deal-property-change'

async function enabled() {
    const store = hubspotTestKit.memoryStore()
    const ctx = hubspotTestKit.pollingContext({ store, propsValue: { propertyName: 'amount' } })
    await newDealPropertyChangeTrigger.onEnable(ctx)
    return { ctx, store, enabledAt: hubspotTestKit.storedNumber({ store, key: 'lastPoll' }) }
}

describe('QA PIE-1470 edges', () => {
    beforeEach(() => { portal.deals = []; portal.searches = 0; portal.reads = 0 })

    it('created with value, other field edited later: no fire across several polls', async () => {
        const { ctx, enabledAt } = await enabled()
        const created = enabledAt + 1000
        portal.deals.push({ id: 'd1', created, modified: created, amount: '100', history: [{ value: '100', timestamp: created }] })
        expect(await newDealPropertyChangeTrigger.run(ctx)).toEqual([])
        portal.deals[0].modified = created + 120_000
        expect(await newDealPropertyChangeTrigger.run(ctx)).toEqual([])
        expect(await newDealPropertyChangeTrigger.run(ctx)).toEqual([])
    })

    it('history timestamp 800 ms after createdate (workflow lag) is treated as creation', async () => {
        const { ctx, enabledAt } = await enabled()
        const created = enabledAt + 1000
        portal.deals.push({ id: 'd1', created, modified: created + 800, amount: '1', history: [{ value: '1', timestamp: created + 800 }] })
        expect(await newDealPropertyChangeTrigger.run(ctx)).toEqual([])
    })

    it('edit 2 s after creation fires once; two edits between polls fire once', async () => {
        const { ctx, enabledAt } = await enabled()
        const created = enabledAt + 1000
        portal.deals.push({ id: 'd1', created, modified: created + 2000, amount: '2', history: [{ value: '2', timestamp: created + 2000 }, { value: '1', timestamp: created }] })
        expect(hubspotTestKit.ids({ events: await newDealPropertyChangeTrigger.run(ctx) })).toEqual(['d1'])
        portal.deals[0] = { ...portal.deals[0], modified: created + 60_000, amount: '4', history: [{ value: '4', timestamp: created + 60_000 }, { value: '3', timestamp: created + 30_000 }, ...portal.deals[0].history] }
        expect(hubspotTestKit.ids({ events: await newDealPropertyChangeTrigger.run(ctx) })).toEqual(['d1'])
        expect(await newDealPropertyChangeTrigger.run(ctx)).toEqual([])
    })

    it('mixed batch: created-with-value skipped, edited record fires', async () => {
        const { ctx, enabledAt } = await enabled()
        const t = enabledAt + 1000
        portal.deals.push({ id: 'new', created: t, modified: t, amount: '1', history: [{ value: '1', timestamp: t }] })
        portal.deals.push({ id: 'old', created: enabledAt - 86_400_000, modified: t + 10, amount: '9', history: [{ value: '9', timestamp: t + 10 }, { value: '8', timestamp: enabledAt - 86_400_000 }] })
        expect(hubspotTestKit.ids({ events: await newDealPropertyChangeTrigger.run(ctx) })).toEqual(['old'])
    })

    it('polling cost: one search + one batch read per poll (no extra calls for creation check)', async () => {
        const { ctx, enabledAt } = await enabled()
        const t = enabledAt + 1000
        for (let i = 0; i < 5; i++) portal.deals.push({ id: `d${i}`, created: t, modified: t + i, amount: '1', history: [{ value: '1', timestamp: t }] })
        portal.searches = 0; portal.reads = 0
        await newDealPropertyChangeTrigger.run(ctx)
        expect({ searches: portal.searches, reads: portal.reads }).toEqual({ searches: 1, reads: 1 })
    })
})
