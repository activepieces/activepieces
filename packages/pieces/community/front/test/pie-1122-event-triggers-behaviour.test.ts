import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { newInboundMessage } from '../src/lib/triggers/new-inbound-message'
import { newOutboundMessage } from '../src/lib/triggers/new-outbound-message'
import { newComment } from '../src/lib/triggers/new-comment'
import { newTagAddedToMessage } from '../src/lib/triggers/new-tag-added-to-message'

type FakeEvent = { id: string, name: string, seq: number, type: string, emitted_at: number, conversation: { id: string } }

type PollingTrigger = {
    onEnable: (ctx: unknown) => Promise<unknown>
    run: (ctx: unknown) => Promise<unknown[]>
    test: (ctx: unknown) => Promise<unknown[]>
}

const vendorEvents: FakeEvent[] = []
const vendor = { events: vendorEvents, calls: 0, clockSeconds: 1_800_000_000, scrambled: false }

function addEvent({ id, type = 'inbound', conversation = 'cnv_1', at }: { id: string, type?: string, conversation?: string, at?: number }) {
    vendor.clockSeconds += 1
    const seq = vendor.events.length + 1
    vendor.events.push({ id: `evt_${seq.toString(36)}`, name: id, seq, type, emitted_at: at ?? vendor.clockSeconds, conversation: { id: conversation } })
}

function installFakeFront() {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request) => {
        vendor.calls += 1
        const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
        const url = new URL(href)
        const limit = Math.min(Number(url.searchParams.get('limit') ?? '15'), 15)
        const types = url.searchParams.getAll('q[types]')
        const after = url.searchParams.get('q[after]')
        const ascending = url.searchParams.get('sort_order') === 'asc'
        const offset = Number(url.searchParams.get('page_token') ?? '0')
        const matching = vendor.events
            .filter((e) => types.length === 0 || types.includes(e.type))
            .filter((e) => after === null || e.emitted_at > Number(after))
            .sort((a, b) => (vendor.scrambled ? ((a.seq * 7919) % 97) - ((b.seq * 7919) % 97) || a.seq - b.seq : ascending ? a.seq - b.seq : b.seq - a.seq))
        const page = matching.slice(offset, offset + limit)
        const nextUrl = new URL(url.href)
        nextUrl.searchParams.set('page_token', String(offset + limit))
        const next = offset + limit < matching.length ? nextUrl.href : null
        return new Response(JSON.stringify({ _pagination: { next }, _results: page }), { status: 200, headers: { 'content-type': 'application/json' } })
    })
}

function createStore() {
    const data = new Map<string, unknown>()
    return {
        put: async <T>(key: string, value: T) => {
            data.set(key, JSON.parse(JSON.stringify(value)))
            return value
        },
        get: async (key: string): Promise<unknown> => (data.has(key) ? data.get(key) : null),
        delete: async (key: string) => {
            data.delete(key)
        },
    }
}

function createContext({ propsValue, isRepublish, store }: { propsValue: Record<string, unknown>, isRepublish?: boolean, store: ReturnType<typeof createStore> }) {
    return { auth: { type: 'SECRET_TEXT', secret_text: 'token' }, propsValue, store, isRepublish, files: { write: async () => 'url' }, setSchedule: () => undefined }
}

function ids(items: unknown[]): string[] {
    return items.map((item) => nameOf(item))
}

describe('Front event triggers across several polls', () => {
    beforeEach(() => {
        vendor.events = []
        vendor.calls = 0
        vendor.clockSeconds = 1_800_000_000
        vendor.scrambled = false
        installFakeFront()
    })
    afterEach(() => {
        vi.restoreAllMocks()
    })

    it('fires each event once over enable, polls, republish and more polls', async () => {
        addEvent({ id: 'old_1' })
        addEvent({ id: 'old_2' })
        const store = createStore()
        const trigger: PollingTrigger = newInboundMessage
        await trigger.onEnable(createContext({ propsValue: {}, store }))
        expect(await trigger.run(createContext({ propsValue: {}, store }))).toEqual([])
        addEvent({ id: 'a' })
        expect(ids(await trigger.run(createContext({ propsValue: {}, store })))).toEqual(['a'])
        expect(await trigger.run(createContext({ propsValue: {}, store }))).toEqual([])
        addEvent({ id: 'b' })
        await trigger.onEnable(createContext({ propsValue: {}, store, isRepublish: true }))
        expect(ids(await trigger.run(createContext({ propsValue: {}, store })))).toEqual(['b'])
    })

    it('tolerates a worker clock up to the late-arrival window ahead of Front', async () => {
        vi.spyOn(Date, 'now').mockReturnValue(vendor.clockSeconds * 1000 + 60 * 60 * 1000)
        addEvent({ id: 'old' })
        const store = createStore()
        const trigger: PollingTrigger = newInboundMessage
        await trigger.onEnable(createContext({ propsValue: {}, store }))
        addEvent({ id: 'fresh' })
        expect(ids(await trigger.run(createContext({ propsValue: {}, store })))).toEqual(['fresh'])
    })

    it('pages a burst past the per-poll cap and delivers the rest on the next poll, oldest first', async () => {
        const store = createStore()
        const trigger: PollingTrigger = newInboundMessage
        await trigger.onEnable(createContext({ propsValue: {}, store }))
        const burst = Array.from({ length: 320 }, (_, i) => `e${String(i).padStart(3, '0')}`)
        burst.forEach((id) => addEvent({ id }))
        const first = ids(await trigger.run(createContext({ propsValue: {}, store })))
        const second = ids(await trigger.run(createContext({ propsValue: {}, store })))
        const third = ids(await trigger.run(createContext({ propsValue: {}, store })))
        expect(first.length).toBe(300)
        expect(first[0]).toBe('e000')
        expect([...first, ...second]).toEqual(burst)
        expect(third).toEqual([])
    })

    it('delivers every event of a tie group split by the cap exactly once', async () => {
        const store = createStore()
        const trigger: PollingTrigger = newInboundMessage
        await trigger.onEnable(createContext({ propsValue: {}, store }))
        const base = vendor.clockSeconds + 10
        Array.from({ length: 299 }, (_, i) => addEvent({ id: `e${i}`, at: base + i }))
        Array.from({ length: 5 }, (_, i) => addEvent({ id: `tie${i}`, at: base + 1000 }))
        const first = ids(await trigger.run(createContext({ propsValue: {}, store })))
        const second = ids(await trigger.run(createContext({ propsValue: {}, store })))
        expect(first.length).toBe(300)
        expect([...first, ...second].filter((id) => id.startsWith('tie')).sort()).toEqual(['tie0', 'tie1', 'tie2', 'tie3', 'tie4'])
        expect(new Set([...first, ...second]).size).toBe(304)
    })

    it('handles sub-second ties and fractional timestamps', async () => {
        const store = createStore()
        const trigger: PollingTrigger = newInboundMessage
        await trigger.onEnable(createContext({ propsValue: {}, store }))
        addEvent({ id: 'x', at: vendor.clockSeconds + 0.123 })
        addEvent({ id: 'y', at: vendor.clockSeconds + 0.456 })
        expect(ids(await trigger.run(createContext({ propsValue: {}, store })))).toEqual(['x', 'y'])
        expect(await trigger.run(createContext({ propsValue: {}, store }))).toEqual([])
    })

    it('New Outbound Message fires for replies as well as new outbound messages', async () => {
        const store = createStore()
        const trigger: PollingTrigger = newOutboundMessage
        await trigger.onEnable(createContext({ propsValue: {}, store }))
        addEvent({ id: 'sent', type: 'outbound' })
        addEvent({ id: 'reply', type: 'out_reply' })
        addEvent({ id: 'in', type: 'inbound' })
        expect(ids(await trigger.run(createContext({ propsValue: {}, store })))).toEqual(['sent', 'reply'])
    })

    it.each([
        ['New Comment', newComment, 'comment'],
        ['New Tag Added', newTagAddedToMessage, 'tag'],
    ])('%s pages past other conversations and only fires for the selected one', async (_name, trigger: PollingTrigger, type) => {
        const store = createStore()
        const propsValue = { conversation_id: 'cnv_mine' }
        await trigger.onEnable(createContext({ propsValue, store }))
        Array.from({ length: 40 }, (_, i) => addEvent({ id: `other${i}`, type, conversation: 'cnv_other' }))
        addEvent({ id: 'mine_1', type, conversation: 'cnv_mine' })
        Array.from({ length: 40 }, (_, i) => addEvent({ id: `other_b${i}`, type, conversation: 'cnv_other' }))
        addEvent({ id: 'mine_2', type, conversation: 'cnv_mine' })
        expect(ids(await trigger.run(createContext({ propsValue, store })))).toEqual(['mine_1', 'mine_2'])
        expect(await trigger.run(createContext({ propsValue, store }))).toEqual([])
        expect(ids(await trigger.test(createContext({ propsValue, store })))).toEqual(['mine_2', 'mine_1'])
    })

    it('keeps the cursor on a same-settings republish and resets it when the props change', async () => {
        const store = createStore()
        const trigger: PollingTrigger = newComment
        await trigger.onEnable(createContext({ propsValue: { conversation_id: 'cnv_a' }, store }))
        addEvent({ id: 'a1', type: 'comment', conversation: 'cnv_a' })
        await trigger.onEnable(createContext({ propsValue: { conversation_id: 'cnv_a' }, store, isRepublish: true }))
        expect(ids(await trigger.run(createContext({ propsValue: { conversation_id: 'cnv_a' }, store })))).toEqual(['a1'])
        addEvent({ id: 'b_old', type: 'comment', conversation: 'cnv_b' })
        await trigger.onEnable(createContext({ propsValue: { conversation_id: 'cnv_b' }, store, isRepublish: false }))
        addEvent({ id: 'b_new', type: 'comment', conversation: 'cnv_b' })
        expect(ids(await trigger.run(createContext({ propsValue: { conversation_id: 'cnv_b' }, store })))).toEqual(['b_new'])
    })

    it('a flow off and on (isRepublish undefined) re-baselines from the newest event and replays nothing from the off period', async () => {
        const store = createStore()
        const trigger: PollingTrigger & { onDisable: (ctx: unknown) => Promise<unknown> } = newInboundMessage
        await trigger.onEnable(createContext({ propsValue: {}, store }))
        addEvent({ id: 'before_off' })
        expect(ids(await trigger.run(createContext({ propsValue: {}, store })))).toEqual(['before_off'])
        await trigger.onDisable(createContext({ propsValue: {}, store }))
        expect(await store.get('cursor_v2')).not.toBeNull()
        addEvent({ id: 'while_off' })
        await trigger.onEnable(createContext({ propsValue: {}, store }))
        addEvent({ id: 'after_on' })
        expect(ids(await trigger.run(createContext({ propsValue: {}, store })))).toEqual(['after_on'])
    })

    it('a republish with changed trigger input (isRepublish false) re-baselines and replays nothing', async () => {
        const store = createStore()
        const trigger: PollingTrigger & { onDisable: (ctx: unknown) => Promise<unknown> } = newInboundMessage
        await trigger.onEnable(createContext({ propsValue: {}, store }))
        addEvent({ id: 'during_republish' })
        await trigger.onDisable(createContext({ propsValue: {}, store, isRepublish: false }))
        await trigger.onEnable(createContext({ propsValue: {}, store, isRepublish: false }))
        addEvent({ id: 'after_republish' })
        expect(ids(await trigger.run(createContext({ propsValue: {}, store })))).toEqual(['after_republish'])
    })

    it('a republish with the same settings (isRepublish true) keeps the cursor and its state survives onDisable', async () => {
        const store = createStore()
        const trigger: PollingTrigger & { onDisable: (ctx: unknown) => Promise<unknown> } = newInboundMessage
        await trigger.onEnable(createContext({ propsValue: {}, store }))
        addEvent({ id: 'during_republish' })
        await trigger.onDisable(createContext({ propsValue: {}, store, isRepublish: true }))
        await trigger.onEnable(createContext({ propsValue: {}, store, isRepublish: true }))
        expect(ids(await trigger.run(createContext({ propsValue: {}, store })))).toEqual(['during_republish'])
    })

    it('a mailbox import after enable (old emitted_at, new events) neither fires nor moves the baseline back', async () => {
        vi.spyOn(Date, 'now').mockReturnValue(vendor.clockSeconds * 1000)
        addEvent({ id: 'live_before' })
        const store = createStore()
        const trigger: PollingTrigger = newInboundMessage
        await trigger.onEnable(createContext({ propsValue: {}, store }))
        const weeksAgo = vendor.clockSeconds - 30 * 24 * 3600
        Array.from({ length: 40 }, (_, i) => addEvent({ id: `imported_${i}`, at: weeksAgo + i }))
        addEvent({ id: 'live_after' })
        expect(ids(await trigger.run(createContext({ propsValue: {}, store })))).toEqual(['live_after'])
        Array.from({ length: 40 }, (_, i) => addEvent({ id: `imported_more_${i}`, at: weeksAgo + 100 + i }))
        expect(await trigger.run(createContext({ propsValue: {}, store }))).toEqual([])
        expect(ids(await trigger.test(createContext({ propsValue: {}, store }))).every((id) => !id.startsWith('imported'))).toBe(true)
    })

    it('fires events Front records late with an emitted_at behind the last delivered one, each once', async () => {
        vi.spyOn(Date, 'now').mockReturnValue(vendor.clockSeconds * 1000)
        const store = createStore()
        const trigger: PollingTrigger = newInboundMessage
        await trigger.onEnable(createContext({ propsValue: {}, store }))
        const base = vendor.clockSeconds
        const order = [5, 1, 9, 0, 7, 3, 8, 2, 6, 4]
        order.slice(0, 5).forEach((i) => addEvent({ id: `w${i}`, at: base + i }))
        const first = ids(await trigger.run(createContext({ propsValue: {}, store })))
        order.slice(5).forEach((i) => addEvent({ id: `w${i}`, at: base + i }))
        const second = ids(await trigger.run(createContext({ propsValue: {}, store })))
        const third = ids(await trigger.run(createContext({ propsValue: {}, store })))
        expect([...first, ...second].sort()).toEqual(order.map((i) => `w${i}`).sort())
        expect(third).toEqual([])
    })

    it('pages that are not in id order and mix in delivered events still fire every new event once', async () => {
        vi.spyOn(Date, 'now').mockReturnValue(vendor.clockSeconds * 1000)
        vendor.scrambled = true
        const store = createStore()
        const trigger: PollingTrigger = newInboundMessage
        Array.from({ length: 20 }, (_, i) => addEvent({ id: `seen${i}` }))
        await trigger.onEnable(createContext({ propsValue: {}, store }))
        const first = Array.from({ length: 25 }, (_, i) => `a${i}`)
        first.forEach((id) => addEvent({ id }))
        const polledFirst = ids(await trigger.run(createContext({ propsValue: {}, store })))
        const second = Array.from({ length: 25 }, (_, i) => `b${i}`)
        second.forEach((id) => addEvent({ id }))
        const polledSecond = ids(await trigger.run(createContext({ propsValue: {}, store })))
        expect([...polledFirst].sort()).toEqual([...first].sort())
        expect([...polledSecond].sort()).toEqual([...second].sort())
        expect(await trigger.run(createContext({ propsValue: {}, store }))).toEqual([])
    })

    it('a 45-event burst returned in shuffled order fires 45 times, once each', async () => {
        vi.spyOn(Date, 'now').mockReturnValue(vendor.clockSeconds * 1000)
        vendor.scrambled = true
        const store = createStore()
        const trigger: PollingTrigger = newInboundMessage
        await trigger.onEnable(createContext({ propsValue: {}, store }))
        const base = vendor.clockSeconds
        const burst = Array.from({ length: 45 }, (_, i) => `w${i}`)
        burst.forEach((id, i) => addEvent({ id, at: base + ((i * 17) % 45) }))
        const emitted = [
            ...ids(await trigger.run(createContext({ propsValue: {}, store }))),
            ...ids(await trigger.run(createContext({ propsValue: {}, store }))),
        ]
        expect(emitted.length).toBe(45)
        expect([...emitted].sort()).toEqual([...burst].sort())
    })

    it('test() returns the newest matching events first', async () => {
        addEvent({ id: 'one' })
        addEvent({ id: 'two' })
        const trigger: PollingTrigger = newInboundMessage
        expect(ids(await trigger.test(createContext({ propsValue: {}, store: createStore() })))).toEqual(['two', 'one'])
    })
})

function nameOf(item: unknown): string {
    if (typeof item === 'object' && item !== null && 'name' in item && typeof item.name === 'string') {
        return item.name
    }
    throw new Error('event without name')
}
