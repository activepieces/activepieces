/// <reference types="vitest/globals" />

import { newInboundMessage } from '../src/lib/triggers/new-inbound-message'

type FrontEvent = { id: string, name: string, seq: number, type: string, emitted_at: number, target: { _meta: { type: string }, data: { id: string } } }

type PollingTrigger = {
    onEnable: (ctx: unknown) => Promise<unknown>
    run: (ctx: unknown) => Promise<unknown[]>
}

function persistentStore() {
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

function pollingContext({ propsValue, store }: { propsValue: Record<string, unknown>, store: ReturnType<typeof persistentStore> }) {
    return {
        auth: { type: 'SECRET_TEXT', secret_text: 'front-token' },
        propsValue,
        store,
        files: { write: async () => 'file-url' },
        server: { apiUrl: 'http://localhost:3000/', publicUrl: 'http://localhost:4200/', token: 'engine-token' },
        project: { id: 'project-id', externalId: async () => undefined },
        webhookUrl: 'http://localhost:3000/v1/webhooks/flow-id',
        setSchedule: () => undefined,
    }
}

function installFakeFront(events: FrontEvent[]) {
    return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request) => {
        const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
        const url = new URL(href)
        if (url.origin !== 'https://api2.frontapp.com' || url.pathname !== '/events') {
            return new Response(JSON.stringify({ _error: { status: 404 } }), { status: 404, headers: { 'content-type': 'application/json' } })
        }
        const limit = Math.min(Number(url.searchParams.get('limit') ?? '15'), 15)
        const types = url.searchParams.getAll('q[types]')
        const after = url.searchParams.get('q[after]')
        const ascending = url.searchParams.get('sort_order') === 'asc'
        const offset = Number(url.searchParams.get('page_token') ?? '0')
        const matching = events
            .filter((e) => types.length === 0 || types.includes(e.type))
            .filter((e) => after === null || e.emitted_at > Number(after))
            .sort((a, b) => (ascending ? a.seq - b.seq : b.seq - a.seq))
        const page = matching.slice(offset, offset + limit)
        let next: string | null = null
        if (offset + limit < matching.length) {
            const nextUrl = new URL(url.href)
            nextUrl.searchParams.set('page_token', String(offset + limit))
            next = nextUrl.href
        }
        return new Response(JSON.stringify({ _pagination: { next }, _results: page }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
        })
    })
}

let sequence = 0

function inbound({ id, emittedAtSeconds }: { id: string, emittedAtSeconds: number }): FrontEvent {
    sequence += 1
    return { id: `evt_${sequence.toString(36)}`, name: id, seq: sequence, type: 'inbound', emitted_at: emittedAtSeconds, target: { _meta: { type: 'message' }, data: { id: 'msg_' + id } } }
}

async function frontScenario(burst: number) {
    const events: FrontEvent[] = []
    const enabledAtSeconds = Date.now() / 1000
    for (let i = 0; i < 30; i++) {
        events.push(inbound({ id: `evt_old_${i}`, emittedAtSeconds: enabledAtSeconds - 3600 + i }))
    }
    const spy = installFakeFront(events)
    try {
        const newIds: string[] = []
        const ctx = pollingContext({ propsValue: { inbox_id: undefined }, store: persistentStore() })
        const trigger: PollingTrigger = newInboundMessage
        await trigger.onEnable(ctx)
        const base = Math.ceil(Date.now() / 1000) + 1
        for (let i = 0; i < burst; i++) {
            const id = `evt_new_${i}`
            newIds.push(id)
            events.push(inbound({ id, emittedAtSeconds: base + i * 2 }))
        }
        const emitted: unknown[] = []
        for (let i = 0; i < 2; i++) {
            emitted.push(...(await trigger.run(ctx)))
        }
        return { newIds, emittedIds: emitted.map((e) => nameOf(e)) }
    }
    finally {
        spy.mockRestore()
    }
}

describe('PIE-1122 Front "New Inbound Message" burst larger than one page', () => {
    test('every inbound message that arrives between two polls starts exactly one run when 20 arrive at once', async () => {
        const { newIds, emittedIds } = await frontScenario(20)
        expect([...emittedIds].sort()).toEqual([...newIds].sort())
    })

    test('control: a burst that fits in one page (10 messages) is delivered completely', async () => {
        const { newIds, emittedIds } = await frontScenario(10)
        expect([...emittedIds].sort()).toEqual([...newIds].sort())
    })
})

function nameOf(item: unknown): string {
    if (typeof item === 'object' && item !== null && 'name' in item && typeof item.name === 'string') {
        return item.name
    }
    throw new Error('event without name')
}
