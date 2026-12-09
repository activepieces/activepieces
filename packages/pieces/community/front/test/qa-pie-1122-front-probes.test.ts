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
const vendor = { events: vendorEvents, calls: 0, clockSeconds: 1_800_000_000 }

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
            .sort((a, b) => (ascending ? a.seq - b.seq : b.seq - a.seq))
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

function createContext({ propsValue, isRepublish = false, store }: { propsValue: Record<string, unknown>, isRepublish?: boolean, store: ReturnType<typeof createStore> }) {
    return { auth: { type: 'SECRET_TEXT', secret_text: 'token' }, propsValue, store, isRepublish, files: { write: async () => 'url' }, setSchedule: () => undefined }
}

function ids({ events }: { events: unknown[] }): string[] {
    return events.map((e) => nameOf(e))
}

describe('QA probes: Front event poller', () => {
    beforeEach(() => {
        vendor.events = []
        vendor.calls = 0
        vendor.clockSeconds = 1_800_000_000
        installFakeFront()
    })
    afterEach(() => {
        vi.restoreAllMocks()
    })

    it('New Comment keeps moving when more than 300 comments on other conversations arrive before one on the selected conversation', async () => {
        const trigger: PollingTrigger = newComment
        const store = createStore()
        const propsValue = { conversation_id: 'cnv_mine' }
        addEvent({ id: 'baseline', type: 'comment', conversation: 'cnv_other' })
        await trigger.onEnable(createContext({ propsValue, store }))
        for (let i = 0; i < 320; i++) {
            addEvent({ id: `other_${i}`, type: 'comment', conversation: 'cnv_other' })
        }
        addEvent({ id: 'mine_after_burst', type: 'comment', conversation: 'cnv_mine' })
        const emitted: unknown[] = []
        for (let i = 0; i < 5; i++) {
            emitted.push(...(await trigger.run(createContext({ propsValue, store }))))
        }
        expect(ids({ events: emitted })).toEqual(['mine_after_burst'])
    })

    it('New Inbound Message does not lose events when more than 300 share one timestamp', async () => {
        const trigger: PollingTrigger = newInboundMessage
        const store = createStore()
        const propsValue = {}
        addEvent({ id: 'baseline' })
        await trigger.onEnable(createContext({ propsValue, store }))
        const at = vendor.clockSeconds + 10
        for (let i = 0; i < 310; i++) {
            addEvent({ id: `tie_${i}`, at })
        }
        const emitted: unknown[] = []
        for (let i = 0; i < 3; i++) {
            emitted.push(...(await trigger.run(createContext({ propsValue, store }))))
        }
        expect(new Set(ids({ events: emitted })).size).toBe(310)
    })

    it('turning the flow off and on again (not a republish) does not replay events from the off period', async () => {
        const trigger: PollingTrigger = newInboundMessage
        const store = createStore()
        const propsValue = {}
        await trigger.onEnable(createContext({ propsValue, store }))
        addEvent({ id: 'live' })
        expect(ids({ events: await trigger.run(createContext({ propsValue, store })) })).toEqual(['live'])
        addEvent({ id: 'while_off_1' })
        addEvent({ id: 'while_off_2' })
        await trigger.onEnable({ ...createContext({ propsValue, store }), isRepublish: undefined })
        addEvent({ id: 'after_on' })
        expect(ids({ events: await trigger.run(createContext({ propsValue, store })) })).toEqual(['after_on'])
    })
})

function nameOf(item: unknown): string {
    if (typeof item === 'object' && item !== null && 'name' in item && typeof item.name === 'string') {
        return item.name
    }
    throw new Error('event without name')
}
