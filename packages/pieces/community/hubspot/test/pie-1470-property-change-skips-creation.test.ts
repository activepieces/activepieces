import { beforeEach, describe, expect, it, vi } from 'vitest'
import { hubspotTestKit } from './support/hubspot-test-kit'

type Rec = { id: string, created: number, modified: number, amount: string, history: { value: string, timestamp: number }[] }
type SearchRequest = { limit?: number, after?: string, properties?: string[], filterGroups?: { filters: { propertyName: string, operator: string, value?: string }[] }[] }
type ReadRequest = { inputs: { id: string }[], propertiesWithHistory?: string[] }

const portal = vi.hoisted((): { deals: Rec[] } => ({ deals: [] }))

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
                let rows = [...portal.deals]
                for (const group of req.filterGroups ?? []) for (const filter of group.filters) {
                    if (filter.operator === 'GT' && filter.propertyName === 'hs_lastmodifieddate') rows = rows.filter((rec) => rec.modified > Number(filter.value))
                }
                rows.sort((a, b) => a.modified - b.modified)
                return { total: rows.length, results: rows.map(project) }
            },
        },
        batchApi: {
            read: async (req: ReadRequest) => ({
                status: 'COMPLETE',
                results: req.inputs.flatMap((input) => {
                    const rec = portal.deals.find((candidate) => candidate.id === input.id)
                    if (!rec) return []
                    return [{ ...project(rec), propertiesWithHistory: { amount: rec.history.map((h) => ({ value: h.value, timestamp: new Date(h.timestamp).toISOString() })) } }]
                }),
            }),
        },
    }
    class Client {
        crm = { deals }
    }
    return { Client }
})

import { newDealPropertyChangeTrigger } from '../src/lib/triggers/new-deal-property-change'

describe('PIE-1470 property-change triggers ignore values set at creation', () => {
    beforeEach(() => {
        portal.deals = []
    })

    it('a deal created with amount does not fire; a later edit fires once; republish emits nothing', async () => {
        const store = hubspotTestKit.memoryStore()
        const ctx = hubspotTestKit.pollingContext({ store, propsValue: { propertyName: 'amount' } })
        await newDealPropertyChangeTrigger.onEnable(ctx)
        const enabledAt = hubspotTestKit.storedNumber({ store, key: 'lastPoll' })

        const created = enabledAt + 1000
        portal.deals.push({ id: 'd1', created, modified: created + 50, amount: '100', history: [{ value: '100', timestamp: created }] })
        expect(await newDealPropertyChangeTrigger.run(ctx)).toEqual([])

        const edited = created + 60_000
        portal.deals[0] = { ...portal.deals[0], modified: edited, amount: '200', history: [{ value: '200', timestamp: edited }, { value: '100', timestamp: created }] }
        expect(hubspotTestKit.ids({ events: await newDealPropertyChangeTrigger.run(ctx) })).toEqual(['d1'])
        expect(await newDealPropertyChangeTrigger.run(ctx)).toEqual([])

        const republished = hubspotTestKit.pollingContext({ store, propsValue: { propertyName: 'amount' }, isRepublish: true })
        await newDealPropertyChangeTrigger.onEnable(republished)
        expect(await newDealPropertyChangeTrigger.run(republished)).toEqual([])
    })

    it('a value changed less than a second after creation still fires', async () => {
        const store = hubspotTestKit.memoryStore()
        const ctx = hubspotTestKit.pollingContext({ store, propsValue: { propertyName: 'amount' } })
        await newDealPropertyChangeTrigger.onEnable(ctx)
        const enabledAt = hubspotTestKit.storedNumber({ store, key: 'lastPoll' })
        const created = enabledAt + 1000
        portal.deals.push({ id: 'd3', created, modified: created + 500, amount: '200', history: [{ value: '200', timestamp: created + 500 }, { value: '100', timestamp: created }] })
        expect(hubspotTestKit.ids({ events: await newDealPropertyChangeTrigger.run(ctx) })).toEqual(['d3'])
    })

    it('two creation entries with the same value do not fire', async () => {
        const store = hubspotTestKit.memoryStore()
        const ctx = hubspotTestKit.pollingContext({ store, propsValue: { propertyName: 'amount' } })
        await newDealPropertyChangeTrigger.onEnable(ctx)
        const enabledAt = hubspotTestKit.storedNumber({ store, key: 'lastPoll' })
        const created = enabledAt + 1000
        portal.deals.push({ id: 'd4', created, modified: created + 300, amount: '100', history: [{ value: '100', timestamp: created + 300 }, { value: '100', timestamp: created }] })
        expect(await newDealPropertyChangeTrigger.run(ctx)).toEqual([])
    })

    it('a deal created without amount and then given one fires', async () => {
        const store = hubspotTestKit.memoryStore()
        const ctx = hubspotTestKit.pollingContext({ store, propsValue: { propertyName: 'amount' } })
        await newDealPropertyChangeTrigger.onEnable(ctx)
        const enabledAt = hubspotTestKit.storedNumber({ store, key: 'lastPoll' })
        const set = enabledAt + 30_000
        portal.deals.push({ id: 'd2', created: enabledAt + 1000, modified: set, amount: '50', history: [{ value: '50', timestamp: set }] })
        expect(hubspotTestKit.ids({ events: await newDealPropertyChangeTrigger.run(ctx) })).toEqual(['d2'])
    })
})
