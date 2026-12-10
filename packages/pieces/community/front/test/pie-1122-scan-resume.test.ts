import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { newInboundMessage } from '../src/lib/triggers/new-inbound-message'

type PollingTrigger = {
    onEnable: (ctx: unknown) => Promise<unknown>
    run: (ctx: unknown) => Promise<unknown[]>
}

const trigger: PollingTrigger = newInboundMessage

type FakeEvent = { id: string, type: string, emitted_at: number, conversation: { id: string } }

const vendor: { events: FakeEvent[], visible: number, calls: number, nextHost: string | null, msPerCall: number, failOnCall: number | null, creationOrder: boolean, failLinks: boolean } = { events: [], visible: 0, calls: 0, nextHost: null, msPerCall: 0, failOnCall: null, creationOrder: false, failLinks: false }
let clockMs = 0

function installFakeFront() {
    vi.spyOn(Date, 'now').mockImplementation(() => clockMs)
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request) => {
        vendor.calls += 1
        clockMs += vendor.msPerCall
        const isLink = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url).searchParams.has('page_token')
        if (vendor.failOnCall === vendor.calls || (vendor.failLinks && isLink)) {
            return new Response(JSON.stringify({ _error: { status: 429, title: 'Too Many Requests' } }), { status: 429, headers: { 'content-type': 'application/json' } })
        }
        const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
        const url = new URL(href)
        const limit = Math.min(Number(url.searchParams.get('limit') ?? '15'), 15)
        const after = url.searchParams.get('q[after]')
        const before = url.searchParams.get('q[before]')
        const offset = Number(url.searchParams.get('page_token') ?? '0')
        const matching = vendor.events.slice(0, vendor.visible)
            .filter((e) => after === null || e.emitted_at > Number(after))
            .filter((e) => before === null || e.emitted_at < Number(before))
            .sort((a, b) => (vendor.creationOrder ? vendor.events.indexOf(b) - vendor.events.indexOf(a) : b.emitted_at - a.emitted_at))
        const page = matching.slice(offset, offset + limit)
        const nextUrl = new URL(vendor.nextHost ?? url.href)
        nextUrl.search = url.search
        nextUrl.searchParams.set('page_token', String(offset + limit))
        const next = offset + limit < matching.length ? nextUrl.href : null
        return new Response(JSON.stringify({ _pagination: { next }, _results: page }), { status: 200, headers: { 'content-type': 'application/json' } })
    })
}

function createStore() {
    const data = new Map<string, unknown>()
    return {
        data,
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

const auth = { type: 'SECRET_TEXT', secret_text: 'token' }

function ctx(store: ReturnType<typeof createStore>) {
    return { auth, propsValue: {}, store, files: { write: async () => 'url' }, setSchedule: () => undefined }
}

function idOf(item: unknown): string {
    return typeof item === 'object' && item !== null && 'id' in item && typeof item.id === 'string' ? item.id : ''
}

function rawCursor(store: ReturnType<typeof createStore>): Record<string, unknown> {
    const value = store.data.get('cursor_v2')
    return typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {}
}

function cursorOf(store: ReturnType<typeof createStore>): { floorMs: number, deliveredCount: number, hasNew: boolean } {
    const value = store.data.get('cursor_v2')
    if (typeof value !== 'object' || value === null || !('floorMs' in value) || !('delivered' in value) || typeof value.floorMs !== 'number' || typeof value.delivered !== 'object' || value.delivered === null) {
        return { floorMs: Number.NaN, deliveredCount: 0, hasNew: false }
    }
    return { floorMs: value.floorMs, deliveredCount: Object.keys(value.delivered).length, hasNew: 'evt_new' in value.delivered }
}

function seed({ count, startSeconds, stepSeconds }: { count: number, startSeconds: number, stepSeconds: number }) {
    vendor.events = Array.from({ length: count }, (_, i) => ({ id: `evt_${i}`, type: 'inbound', emitted_at: startSeconds + i * stepSeconds, conversation: { id: 'cnv' } }))
}

async function pollMany({ store, times }: { store: ReturnType<typeof createStore>, times: number }): Promise<string[]> {
    const seen: string[] = []
    for (let i = 0; i < times; i++) {
        const events = await trigger.run(ctx(store))
        seen.push(...events.map(idOf))
    }
    return seen
}

describe('Front event poller resumes incomplete scans without losing events', () => {
    beforeEach(() => {
        clockMs = 1_800_000_000_000
        vendor.events = []
        vendor.visible = 0
        vendor.calls = 0
        vendor.nextHost = null
        vendor.msPerCall = 0
        vendor.failOnCall = null
        vendor.creationOrder = false
        vendor.failLinks = false
        installFakeFront()
    })
    afterEach(() => {
        vi.restoreAllMocks()
    })

    it('delivers all 1600 events of a busy window exactly once when the page cap stops the scan', async () => {
        seed({ count: 1600, startSeconds: clockMs / 1000 - 3600, stepSeconds: 2 })
        const store = createStore()
        await trigger.onEnable(ctx(store))
        vendor.visible = 1600
        const seen = await pollMany({ store, times: 20 })
        expect(seen.length).toBe(1600)
        expect(new Set(seen).size).toBe(1600)
    })

    it('delivers all 6600 events once while a resume holds more than 5000 delivered ids', async () => {
        seed({ count: 6600, startSeconds: clockMs / 1000 - 6600, stepSeconds: 1 })
        const store = createStore()
        await trigger.onEnable(ctx(store))
        vendor.visible = 6600
        const seen = await pollMany({ store, times: 200 })
        expect(new Set(seen).size).toBe(6600)
        expect(seen.length).toBe(6600)
    }, 60000)

    it('keeps delivering events that arrive while a resume is pending', async () => {
        seed({ count: 1700, startSeconds: clockMs / 1000 - 3600, stepSeconds: 2 })
        const store = createStore()
        await trigger.onEnable(ctx(store))
        vendor.visible = 1600
        const first = await pollMany({ store, times: 7 })
        vendor.visible = 1700
        const rest = await pollMany({ store, times: 20 })
        const seen = [...first, ...rest]
        expect(seen.length).toBe(1700)
        expect(new Set(seen).size).toBe(1700)
    })

    it('resumes losslessly when the poll deadline stops the scan', async () => {
        seed({ count: 400, startSeconds: clockMs / 1000 - 3600, stepSeconds: 5 })
        const store = createStore()
        await trigger.onEnable(ctx(store))
        vendor.visible = 400
        vendor.msPerCall = 5000
        const seen = await pollMany({ store, times: 60 })
        expect(seen.length).toBe(400)
        expect(new Set(seen).size).toBe(400)
    })

    it('caps each request timeout at the remaining poll budget', async () => {
        seed({ count: 30, startSeconds: clockMs / 1000 - 600, stepSeconds: 5 })
        const store = createStore()
        await trigger.onEnable(ctx(store))
        vendor.visible = 30
        vendor.msPerCall = 39500
        const first = await trigger.run(ctx(store))
        expect(vendor.calls).toBe(2)
        expect(first.length).toBe(15)
        const seen = [...first.map(idOf), ...(await pollMany({ store, times: 4 }))]
        expect(new Set(seen).size).toBe(30)
        expect(seen.length).toBe(30)
    })

    it('migrates the legacy lastPoll cursor and delivers the events after it', async () => {
        seed({ count: 5, startSeconds: clockMs / 1000 - 600, stepSeconds: 60 })
        vendor.visible = 5
        const store = createStore()
        await store.put('lastPoll', (clockMs / 1000 - 600 + 90) * 1000)
        const seen = await pollMany({ store, times: 2 })
        expect(seen).toEqual(['evt_2', 'evt_3', 'evt_4'])
        expect(store.data.has('lastPoll')).toBe(false)
        expect(store.data.has('cursor_v2')).toBe(true)
    })

    it('prunes the delivered ids past 5000 and raises the floor to the pruned boundary', async () => {
        const store = createStore()
        const baseMs = clockMs - 3_600_000
        const delivered = Object.fromEntries(Array.from({ length: 5100 }, (_, i) => [`old_${i}`, baseMs + i]))
        await store.put('cursor_v2', { propsKey: JSON.stringify({ types: ['inbound'], inboxId: null, conversationId: null }), floorMs: baseMs - 1, delivered })
        vendor.events = [{ id: 'evt_new', type: 'inbound', emitted_at: clockMs / 1000, conversation: { id: 'cnv' } }]
        vendor.visible = 1
        const seen = await pollMany({ store, times: 1 })
        expect(seen).toEqual(['evt_new'])
        const cursor = cursorOf(store)
        expect(cursor.deliveredCount).toBe(5000)
        expect(cursor.hasNew).toBe(true)
        expect(cursor.floorMs).toBeGreaterThan(baseMs - 1)
    })

    it('follows a next-page link on the company Front API host', async () => {
        seed({ count: 30, startSeconds: clockMs / 1000 - 600, stepSeconds: 5 })
        const store = createStore()
        await trigger.onEnable(ctx(store))
        vendor.visible = 30
        vendor.nextHost = 'https://acme.api.frontapp.com/events'
        await expect(trigger.run(ctx(store))).resolves.toBeDefined()
    })

    it('refuses a next-page link on a look-alike host', async () => {
        seed({ count: 30, startSeconds: clockMs / 1000 - 600, stepSeconds: 5 })
        const store = createStore()
        await trigger.onEnable(ctx(store))
        vendor.visible = 30
        vendor.nextHost = 'https://evil.api.frontapp.com.example.com/events'
        await expect(trigger.run(ctx(store))).rejects.toThrow('outside the Front API')
    })

    it('refuses to follow a next-page link outside the Front API', async () => {
        seed({ count: 30, startSeconds: clockMs / 1000 - 600, stepSeconds: 5 })
        const store = createStore()
        await trigger.onEnable(ctx(store))
        vendor.visible = 30
        vendor.nextHost = 'https://evil.example.com/events'
        await expect(trigger.run(ctx(store))).rejects.toThrow('outside the Front API')
        expect(vendor.calls).toBe(2)
    })

    it('keeps a held state at the 15000-id cap under the 512 KiB store limit', async () => {
        const store = createStore()
        const baseMs = clockMs - 3_600_000
        const delivered = Object.fromEntries(Array.from({ length: 16000 }, (_, i) => [`evt_${(1_000_000_000 + i).toString(36)}`, baseMs + i]))
        await store.put('cursor_v2', { propsKey: JSON.stringify({ types: ['inbound'], inboxId: null, conversationId: null }), floorMs: baseMs - 100_000, delivered, resumeBeforeMs: baseMs - 10, caughtUp: false })
        vendor.events = Array.from({ length: 301 }, (_, i) => ({ id: `gap_${i}`, type: 'inbound', emitted_at: (baseMs - 50_000 + i) / 1000, conversation: { id: 'cnv' } }))
        vendor.visible = 301
        const seen = await pollMany({ store, times: 1 })
        expect(seen.length).toBe(300)
        const cursor = cursorOf(store)
        expect(cursor.deliveredCount).toBe(15000)
        expect(JSON.stringify(store.data.get('cursor_v2')).length).toBeLessThan(512 * 1024)
    })

    it('saves progress when a later page fails with 429 and finishes on the next poll', async () => {
        seed({ count: 60, startSeconds: clockMs / 1000 - 600, stepSeconds: 5 })
        const store = createStore()
        await trigger.onEnable(ctx(store))
        vendor.visible = 60
        vendor.calls = 0
        vendor.failOnCall = 3
        const first = (await trigger.run(ctx(store))).map(idOf)
        expect(first.length).toBe(30)
        expect(typeof rawCursor(store)['resumeBeforeMs']).toBe('number')
        vendor.failOnCall = null
        const rest = await pollMany({ store, times: 3 })
        const seen = [...first, ...rest]
        expect(seen.length).toBe(60)
        expect(new Set(seen).size).toBe(60)
    })

    it('reads only the new pages in steady state at 15 events a minute', async () => {
        seed({ count: 300, startSeconds: clockMs / 1000 - 2400, stepSeconds: 8 })
        vendor.visible = 300
        const store = createStore()
        await trigger.onEnable(ctx(store))
        const seen: string[] = []
        for (let minute = 0; minute < 10; minute++) {
            clockMs += 60_000
            for (let i = 0; i < 15; i++) {
                vendor.events.push({ id: `live_${minute}_${i}`, type: 'inbound', emitted_at: (clockMs - 60_000 + i * 4000) / 1000, conversation: { id: 'cnv' } })
            }
            vendor.visible = vendor.events.length
            vendor.calls = 0
            seen.push(...(await trigger.run(ctx(store))).map(idOf))
            expect(vendor.calls).toBeLessThanOrEqual(5)
        }
        expect(seen.length).toBe(150)
        expect(new Set(seen).size).toBe(150)
    })

    it('migrates a state without caughtUp with one full scan, then reads only new pages', async () => {
        seed({ count: 300, startSeconds: clockMs / 1000 - 2400, stepSeconds: 8 })
        vendor.visible = 300
        const delivered = Object.fromEntries(vendor.events.map((e) => [e.id, Math.round(e.emitted_at * 1000)]))
        const store = createStore()
        await store.put('cursor_v2', { propsKey: JSON.stringify({ types: ['inbound'], inboxId: null, conversationId: null }), floorMs: clockMs - 7_200_000, delivered })
        vendor.events.push({ id: 'live_a', type: 'inbound', emitted_at: clockMs / 1000, conversation: { id: 'cnv' } })
        vendor.visible = vendor.events.length
        vendor.calls = 0
        expect((await trigger.run(ctx(store))).map(idOf)).toEqual(['live_a'])
        expect(vendor.calls).toBeGreaterThan(5)
        expect(rawCursor(store)['caughtUp']).toBe(true)
        clockMs += 60_000
        vendor.events.push({ id: 'live_b', type: 'inbound', emitted_at: clockMs / 1000, conversation: { id: 'cnv' } })
        vendor.visible = vendor.events.length
        vendor.calls = 0
        expect((await trigger.run(ctx(store))).map(idOf)).toEqual(['live_b'])
        expect(vendor.calls).toBeLessThanOrEqual(2)
    })

    it('does a full scan after a resume so an earlier-created event above the resume bound still fires once', async () => {
        vendor.creationOrder = true
        const store = createStore()
        await trigger.onEnable(ctx(store))
        const nowSeconds = clockMs / 1000
        vendor.events = [{ id: 'early_created', type: 'inbound', emitted_at: nowSeconds - 10, conversation: { id: 'cnv' } }]
        for (let i = 0; i < 30; i++) {
            vendor.events.push({ id: `late_ingested_${i}`, type: 'inbound', emitted_at: nowSeconds - 1000 + i, conversation: { id: 'cnv' } })
        }
        vendor.visible = vendor.events.length
        vendor.calls = 0
        vendor.failOnCall = 3
        const first = (await trigger.run(ctx(store))).map(idOf)
        expect(first.length).toBe(30)
        expect(first).not.toContain('early_created')
        expect(typeof rawCursor(store)['resumeBeforeMs']).toBe('number')
        vendor.failOnCall = null
        const rest = await pollMany({ store, times: 4 })
        const seen = [...first, ...rest]
        expect(seen.filter((id) => id === 'early_created').length).toBe(1)
        expect(seen.length).toBe(31)
        expect(new Set(seen).size).toBe(31)
    })

    for (const lateCount of [450, 700]) {
        it(`delivers an earlier-created event behind ${lateCount} later-created older-emitted events once (creation order)`, async () => {
            vendor.creationOrder = true
            const store = createStore()
            await trigger.onEnable(ctx(store))
            const nowSeconds = clockMs / 1000
            vendor.events = [{ id: 'early_created', type: 'inbound', emitted_at: nowSeconds - 10, conversation: { id: 'cnv' } }]
            for (let i = 0; i < lateCount; i++) {
                vendor.events.push({ id: `late_ingested_${i}`, type: 'inbound', emitted_at: nowSeconds - 5000 + i, conversation: { id: 'cnv' } })
            }
            vendor.visible = vendor.events.length
            const seen: string[] = []
            for (let i = 0; i < 12; i++) {
                clockMs += 60_000
                seen.push(...(await trigger.run(ctx(store))).map(idOf))
            }
            expect(seen.filter((id) => id === 'early_created').length).toBe(1)
            expect(seen.length).toBe(lateCount + 1)
            expect(new Set(seen).size).toBe(lateCount + 1)
            expect(rawCursor(store)['resumeNextUrl']).toBeUndefined()
        })
    }

    for (const creationOrder of [false, true]) {
        it(`does not replay 600 existing events that share one emitted_at when enabling, and fires a new one once (${creationOrder ? 'creation order' : 'emitted_at order'})`, async () => {
            vendor.creationOrder = creationOrder
            const nowSeconds = clockMs / 1000
            vendor.events = Array.from({ length: 600 }, (_, i) => ({ id: `old_${i}`, type: 'inbound', emitted_at: nowSeconds - 60, conversation: { id: 'cnv' } }))
            vendor.visible = 600
            const store = createStore()
            await trigger.onEnable(ctx(store))
            expect(typeof rawCursor(store)['baselineNextUrl']).toBe('string')
            const seen: string[] = []
            for (let i = 0; i < 3; i++) {
                clockMs += 60_000
                seen.push(...(await trigger.run(ctx(store))).map(idOf))
            }
            vendor.events.push({ id: 'evt_new', type: 'inbound', emitted_at: clockMs / 1000, conversation: { id: 'cnv' } })
            vendor.visible = vendor.events.length
            for (let i = 0; i < 6; i++) {
                clockMs += 5 * 60_000
                seen.push(...(await trigger.run(ctx(store))).map(idOf))
            }
            expect(seen).toEqual(['evt_new'])
            expect(rawCursor(store)['baselineNextUrl']).toBeUndefined()
        })
    }

    for (const failingPolls of [1, 3, 8]) {
        it(`keeps the unfinished first scan after its next-page link fails on ${failingPolls} poll(s), and replays no existing event`, async () => {
            const nowSeconds = clockMs / 1000
            vendor.events = Array.from({ length: 900 }, (_, i) => ({ id: `old_${i}`, type: 'inbound', emitted_at: nowSeconds - 60, conversation: { id: 'cnv' } }))
            vendor.visible = 900
            const store = createStore()
            await trigger.onEnable(ctx(store))
            expect(typeof rawCursor(store)['baselineNextUrl']).toBe('string')
            const seen: string[] = []
            vendor.failLinks = true
            for (let i = 0; i < failingPolls; i++) {
                clockMs += 60_000
                seen.push(...(await trigger.run(ctx(store))).map(idOf))
            }
            vendor.failLinks = false
            clockMs += 60_000
            vendor.events.push({ id: 'evt_new', type: 'inbound', emitted_at: clockMs / 1000, conversation: { id: 'cnv' } })
            vendor.visible = vendor.events.length
            for (let i = 0; i < 8; i++) {
                clockMs += 5 * 60_000
                seen.push(...(await trigger.run(ctx(store))).map(idOf))
            }
            expect(seen).toEqual(['evt_new'])
            expect(rawCursor(store)['baselineNextUrl']).toBeUndefined()
        })
    }

    for (const creationOrder of [false, true]) {
        it(`still fires an event Front lists late with an emitted_at before enabling, after the first scan's link failed 8 times (${creationOrder ? 'creation order' : 'emitted_at order'})`, async () => {
            vendor.creationOrder = creationOrder
            const enableSeconds = clockMs / 1000
            vendor.events = Array.from({ length: 900 }, (_, i) => ({ id: `old_${i}`, type: 'inbound', emitted_at: enableSeconds - 60, conversation: { id: 'cnv' } }))
            vendor.visible = 900
            const store = createStore()
            await trigger.onEnable(ctx(store))
            const seen: string[] = []
            vendor.failLinks = true
            for (let i = 0; i < 8; i++) {
                clockMs += 60_000
                seen.push(...(await trigger.run(ctx(store))).map(idOf))
            }
            vendor.failLinks = false
            vendor.events.push({ id: 'late', type: 'inbound', emitted_at: enableSeconds - 30, conversation: { id: 'cnv' } })
            vendor.visible = vendor.events.length
            for (let i = 0; i < 8; i++) {
                clockMs += 5 * 60_000
                seen.push(...(await trigger.run(ctx(store))).map(idOf))
            }
            expect(seen).toEqual(['late'])
            expect(rawCursor(store)['baselineNextUrl']).toBeUndefined()
        })
    }

    for (const creationOrder of [false, true]) {
        it(`fires a late event behind a page of seen new events when the first scan restarts after 5 link failures (${creationOrder ? 'creation order' : 'emitted_at order'})`, async () => {
            vendor.creationOrder = creationOrder
            const enableSeconds = clockMs / 1000
            vendor.events = Array.from({ length: 900 }, (_, i) => ({ id: `old_${i}`, type: 'inbound', emitted_at: enableSeconds - 60, conversation: { id: 'cnv' } }))
            vendor.visible = 900
            const store = createStore()
            await trigger.onEnable(ctx(store))
            clockMs += 60_000
            for (let i = 0; i < 20; i++) {
                vendor.events.push({ id: `new_${i}`, type: 'inbound', emitted_at: clockMs / 1000 + i, conversation: { id: 'cnv' } })
            }
            vendor.visible = vendor.events.length
            const seen: string[] = (await trigger.run(ctx(store))).map(idOf)
            expect(seen.length).toBe(20)
            expect(typeof rawCursor(store)['baselineNextUrl']).toBe('string')
            vendor.failLinks = true
            if (creationOrder) {
                vendor.events.splice(900, 0, { id: 'late', type: 'inbound', emitted_at: enableSeconds - 30, conversation: { id: 'cnv' } })
            }
            else {
                vendor.events.push({ id: 'late', type: 'inbound', emitted_at: enableSeconds - 30, conversation: { id: 'cnv' } })
            }
            vendor.visible = vendor.events.length
            for (let i = 0; i < 7; i++) {
                clockMs += 60_000
                seen.push(...(await trigger.run(ctx(store))).map(idOf))
            }
            vendor.failLinks = false
            for (let i = 0; i < 10; i++) {
                clockMs += 5 * 60_000
                seen.push(...(await trigger.run(ctx(store))).map(idOf))
            }
            expect(seen.filter((id) => id === 'late').length).toBe(1)
            expect(seen.filter((id) => id.startsWith('old_'))).toEqual([])
            expect(seen.length).toBe(21)
            expect(rawCursor(store)['baselineNextUrl']).toBeUndefined()
        })
    }

    it('fires no existing event when an earlier-created one with a newer emitted_at sits behind 450 others and the first scan link fails 7 times', async () => {
        vendor.creationOrder = true
        const enableSeconds = clockMs / 1000
        vendor.events = [{ id: 'old_newer_emitted', type: 'inbound', emitted_at: enableSeconds - 10, conversation: { id: 'cnv' } }]
        for (let i = 0; i < 450; i++) {
            vendor.events.push({ id: `old_${i}`, type: 'inbound', emitted_at: enableSeconds - 60, conversation: { id: 'cnv' } })
        }
        vendor.visible = vendor.events.length
        const store = createStore()
        await trigger.onEnable(ctx(store))
        expect(typeof rawCursor(store)['baselineNextUrl']).toBe('string')
        const seen: string[] = []
        vendor.failLinks = true
        for (let i = 0; i < 7; i++) {
            clockMs += 60_000
            seen.push(...(await trigger.run(ctx(store))).map(idOf))
        }
        vendor.failLinks = false
        clockMs += 60_000
        vendor.events.push({ id: 'evt_new', type: 'inbound', emitted_at: clockMs / 1000, conversation: { id: 'cnv' } })
        vendor.visible = vendor.events.length
        for (let i = 0; i < 8; i++) {
            clockMs += 5 * 60_000
            seen.push(...(await trigger.run(ctx(store))).map(idOf))
        }
        expect(seen).toEqual(['evt_new'])
        expect(rawCursor(store)['baselineNextUrl']).toBeUndefined()
    })

    it('does not fire an imported event emitted 3 hours ago after a quiet day, and still fires a new one once', async () => {
        const store = createStore()
        vendor.events = [{ id: 'first', type: 'inbound', emitted_at: clockMs / 1000 + 1, conversation: { id: 'cnv' } }]
        await trigger.onEnable(ctx(store))
        clockMs += 60_000
        vendor.visible = 1
        const seen: string[] = (await trigger.run(ctx(store))).map(idOf)
        for (let i = 0; i < 24 * 4; i++) {
            clockMs += 15 * 60_000
            seen.push(...(await trigger.run(ctx(store))).map(idOf))
        }
        vendor.events.push({ id: 'imported', type: 'inbound', emitted_at: clockMs / 1000 - 3 * 3600, conversation: { id: 'cnv' } })
        clockMs += 60_000
        vendor.events.push({ id: 'evt_new', type: 'inbound', emitted_at: clockMs / 1000, conversation: { id: 'cnv' } })
        vendor.visible = vendor.events.length
        for (let i = 0; i < 6; i++) {
            clockMs += 5 * 60_000
            seen.push(...(await trigger.run(ctx(store))).map(idOf))
        }
        expect(seen).toEqual(['first', 'evt_new'])
    })

    it('still delivers a pending backlog of 1600 events once when polls are 30 minutes apart', async () => {
        seed({ count: 1600, startSeconds: clockMs / 1000 - 3600, stepSeconds: 2 })
        const store = createStore()
        await trigger.onEnable(ctx(store))
        vendor.visible = 1600
        const seen: string[] = []
        for (let i = 0; i < 20; i++) {
            clockMs += 30 * 60_000
            seen.push(...(await trigger.run(ctx(store))).map(idOf))
        }
        expect(seen.length).toBe(1600)
        expect(new Set(seen).size).toBe(1600)
    })

    it('fires a new event that arrives while the first scan is still running, and no existing ones', async () => {
        const nowSeconds = clockMs / 1000
        vendor.events = Array.from({ length: 900 }, (_, i) => ({ id: `old_${i}`, type: 'inbound', emitted_at: nowSeconds - 60, conversation: { id: 'cnv' } }))
        vendor.visible = 900
        const store = createStore()
        await trigger.onEnable(ctx(store))
        clockMs += 1000
        vendor.events.push({ id: 'evt_new', type: 'inbound', emitted_at: clockMs / 1000, conversation: { id: 'cnv' } })
        vendor.visible = vendor.events.length
        const first = (await trigger.run(ctx(store))).map(idOf)
        expect(first).toEqual(['evt_new'])
        expect(typeof rawCursor(store)['baselineNextUrl']).toBe('string')
        const rest = await pollMany({ store, times: 6 })
        expect(rest).toEqual([])
    })

    it('falls back to the timestamp bound when the saved next-page link fails', async () => {
        vendor.creationOrder = false
        const store = createStore()
        await trigger.onEnable(ctx(store))
        const nowSeconds = clockMs / 1000
        seed({ count: 600, startSeconds: nowSeconds - 3000, stepSeconds: 1 })
        vendor.visible = vendor.events.length
        const first: string[] = []
        for (let i = 0; i < 5 && typeof rawCursor(store)['resumeNextUrl'] !== 'string'; i++) {
            first.push(...(await trigger.run(ctx(store))).map(idOf))
        }
        expect(typeof rawCursor(store)['resumeNextUrl']).toBe('string')
        vendor.calls = 0
        vendor.failOnCall = 1
        const seen = [...first, ...(await pollMany({ store, times: 1 }))]
        vendor.failOnCall = null
        seen.push(...(await pollMany({ store, times: 6 })))
        expect(seen.length).toBe(600)
        expect(new Set(seen).size).toBe(600)
    })

    for (const creationOrder of [false, true]) {
        const ordering = creationOrder ? 'creation order' : 'emitted_at order'
        it(`delivers a late event with an old emitted_at once within one full-scan interval (${ordering})`, async () => {
            vendor.creationOrder = creationOrder
            const nowSeconds = clockMs / 1000
            vendor.events = Array.from({ length: 20 }, (_, i) => ({ id: `e${i}`, type: 'inbound', emitted_at: nowSeconds - 600 + i * 10, conversation: { id: 'cnv' } }))
            vendor.visible = 20
            const store = createStore()
            await trigger.onEnable(ctx(store))
            await trigger.run(ctx(store))
            vendor.events.push({ id: 'late', type: 'inbound', emitted_at: nowSeconds - 589.5, conversation: { id: 'cnv' } })
            vendor.visible = vendor.events.length
            const seen: string[] = []
            let deliveredAtPoll = -1
            for (let i = 0; i < 30; i++) {
                clockMs += 5 * 60 * 1000
                const ids = (await trigger.run(ctx(store))).map(idOf)
                if (ids.includes('late') && deliveredAtPoll === -1) {
                    deliveredAtPoll = i
                }
                seen.push(...ids)
            }
            expect(seen).toEqual(['late'])
            expect(deliveredAtPoll).toBeLessThanOrEqual(2)
        })

        it(`does not raise the floor past a late event behind an all-seen page (${ordering})`, async () => {
            vendor.creationOrder = creationOrder
            const nowSeconds = clockMs / 1000
            vendor.events = Array.from({ length: 45 }, (_, i) => ({ id: `old_${i}`, type: 'inbound', emitted_at: nowSeconds - 3000 + i * 10, conversation: { id: 'cnv' } }))
            vendor.visible = 0
            const store = createStore()
            await trigger.onEnable(ctx(store))
            vendor.visible = 45
            expect((await trigger.run(ctx(store))).length).toBe(45)
            const floorBefore = cursorOf(store).floorMs
            vendor.events.push({ id: 'late', type: 'inbound', emitted_at: nowSeconds - 3005, conversation: { id: 'cnv' } })
            for (let i = 0; i < 15; i++) {
                vendor.events.push({ id: `new_${i}`, type: 'inbound', emitted_at: nowSeconds + i, conversation: { id: 'cnv' } })
            }
            vendor.visible = vendor.events.length
            clockMs += 60_000
            const firstPoll = (await trigger.run(ctx(store))).map(idOf)
            expect(firstPoll.filter((id) => id.startsWith('new_')).length).toBe(15)
            if (!firstPoll.includes('late')) {
                expect(cursorOf(store).floorMs).toBe(floorBefore)
            }
            const seen = [...firstPoll]
            for (let i = 0; i < 4; i++) {
                clockMs += 5 * 60 * 1000
                seen.push(...(await trigger.run(ctx(store))).map(idOf))
            }
            expect(seen.filter((id) => id === 'late').length).toBe(1)
            expect(new Set(seen).size).toBe(seen.length)
        })
    }

    it('starts a run every poll at 100 events a poll while forced full scans are cut short', async () => {
        seed({ count: 500, startSeconds: clockMs / 1000 - 3000, stepSeconds: 5 })
        vendor.visible = 500
        const store = createStore()
        await trigger.onEnable(ctx(store))
        const added: string[] = []
        const seen: string[] = []
        for (let poll = 0; poll < 40; poll++) {
            clockMs += 60_000
            for (let i = 0; i < 100; i++) {
                const id = `steady_${poll}_${i}`
                added.push(id)
                vendor.events.push({ id, type: 'inbound', emitted_at: (clockMs - 60_000 + i * 600) / 1000, conversation: { id: 'cnv' } })
            }
            vendor.visible = vendor.events.length
            const ids = (await trigger.run(ctx(store))).map(idOf)
            expect(ids.length).toBeGreaterThan(0)
            seen.push(...ids)
        }
        for (let poll = 0; poll < 40; poll++) {
            clockMs += 60_000
            seen.push(...(await trigger.run(ctx(store))).map(idOf))
        }
        expect(new Set(seen).size).toBe(seen.length)
        expect(seen.filter((id) => id.startsWith('steady_')).length).toBe(added.length)
    }, 60000)

    it('caps a legacy lastPoll floor at two hours back', async () => {
        const nowSeconds = clockMs / 1000
        vendor.events = [
            { id: 'imported_old', type: 'inbound', emitted_at: nowSeconds - 10 * 86400, conversation: { id: 'cnv' } },
            { id: 'recent', type: 'inbound', emitted_at: nowSeconds - 3600, conversation: { id: 'cnv' } },
        ]
        vendor.visible = 2
        const store = createStore()
        await store.put('lastPoll', clockMs - 30 * 86400 * 1000)
        expect(await pollMany({ store, times: 2 })).toEqual(['recent'])
    })

    it('keeps the 15000 cap after a resume chain ends so a waiting event above the bound is not pruned past', async () => {
        const baseMs = clockMs - 3_600_000
        const delivered: Record<string, number> = {}
        vendor.events = [{ id: 'early_created', type: 'inbound', emitted_at: (baseMs + 500) / 1000, conversation: { id: 'cnv' } }]
        for (let i = 0; i < 5200; i++) {
            const epochMs = baseMs + 1000 + i * 100
            delivered[`seen_${i}`] = epochMs
            vendor.events.push({ id: `seen_${i}`, type: 'inbound', emitted_at: epochMs / 1000, conversation: { id: 'cnv' } })
        }
        vendor.visible = vendor.events.length
        const store = createStore()
        await store.put('cursor_v2', { propsKey: JSON.stringify({ types: ['inbound'], inboxId: null, conversationId: null }), floorMs: baseMs - 1000, delivered, caughtUp: false, resumeBeforeMs: baseMs, chainFullScanMs: clockMs })
        const seen: string[] = []
        for (let i = 0; i < 60; i++) {
            seen.push(...(await trigger.run(ctx(store))).map(idOf))
            clockMs += 16 * 60 * 1000
        }
        expect(seen).toEqual(['early_created'])
    }, 60000)
})

