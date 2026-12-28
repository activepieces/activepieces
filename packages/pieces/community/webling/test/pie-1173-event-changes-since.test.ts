import { afterEach, describe, expect, it, vi } from 'vitest'
import { httpClient } from '@activepieces/pieces-common'
import { eventContext, eventTrigger, idsOf, jsonResponse, memoryStore } from './support'

const T0 = Date.UTC(2026, 9, 20, 9, 0, 0)
const MIN = 60_000

afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
})

describe("C0169 Webling 'New or Updated Event'", () => {
    it('asks Webling for changes since the last poll and emits the event changed after enable', async () => {
        vi.useFakeTimers({ toFake: ['Date'] })
        const events = [
            { id: '4431', type: 'calendarevent', meta: { lastmodified: new Date(Date.UTC(2025, 0, 10)).toISOString() }, properties: { title: 'Old AGM' }, parents: [235], revision: 10 },
            { id: '4434', type: 'calendarevent', meta: { lastmodified: new Date(T0 + 2 * MIN).toISOString() }, properties: { title: 'Training moved' }, parents: [235], revision: 12 },
        ]
        const changesRequests: string[] = []
        const replicateRequests: string[] = []
        vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req: { url: string }) => {
            const changes = /\/changes\/([0-9]+)$/.exec(req.url)
            if (changes) {
                changesRequests.push(changes[1])
                const sinceMs = Number(changes[1]) * 1000
                const ids = events.filter((e) => new Date(e.meta.lastmodified).getTime() >= sinceMs).map((e) => e.id)
                return jsonResponse({ body: { objects: { calendarevent: ids }, deleted: [], revision: 4758 } })
            }
            if (/\/replicate$/.test(req.url)) {
                return jsonResponse({ body: { revision: 11 } })
            }
            const replicate = /\/replicate\/([0-9]+)$/.exec(req.url)
            if (replicate) {
                replicateRequests.push(replicate[1])
                const ids = events.filter((e) => e.revision > Number(replicate[1])).map((e) => e.id)
                return jsonResponse({ body: { objects: { calendarevent: ids }, deleted: [], revision: 12 } })
            }
            const byId = /\/calendarevent\/([0-9,]*)\?/.exec(req.url)
            if (byId) {
                const wanted = byId[1].split(',').filter(Boolean)
                return jsonResponse({ body: events.filter((e) => wanted.includes(e.id)) })
            }
            throw new Error(`unexpected request ${req.url}`)
        })
        const ctx = eventContext({ store: memoryStore() })

        vi.setSystemTime(T0)
        await eventTrigger.onEnable(ctx)

        vi.setSystemTime(T0 + 5 * MIN)
        const emitted = idsOf({ items: await eventTrigger.run(ctx) })

        const observed = {
            changesSince: changesRequests.map((s) => new Date(Number(s) * 1000).toISOString()),
            replicateSince: replicateRequests,
            emitted,
        }
        expect(observed).toEqual({
            changesSince: [],
            replicateSince: ['11'],
            emitted: ['4434'],
        })
    })
})
