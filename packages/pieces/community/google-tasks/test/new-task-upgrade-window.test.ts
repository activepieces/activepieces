import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMockActionContext, createMockPollingTriggerContext } from '../../../framework/src/lib/test'
import { AppConnectionType, AppConnectionValueForAuthProperty } from '@activepieces/pieces-framework'
import { googleTasksAuth } from '../src/lib/auth'

type FakeTask = { kind: 'tasks#task', id: string, title: string, status: 'needsAction' | 'completed', updated: string, notes?: string, due?: string, hidden?: boolean, assigned?: boolean }
const tasks: FakeTask[] = []
const calls: { method: string, url: URL, body: unknown }[] = []
const clock = { advancePerRequestMs: 0 }

function json({ body, status = 200 }: { body: unknown, status?: number }): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

function listTasks({ url }: { url: URL }): Response {
    const p = url.searchParams
    const maxResults = Math.min(Number(p.get('maxResults') ?? '20'), 100)
    const start = Number(p.get('pageToken') ?? '0')
    const visible = tasks.filter((t) =>
        (p.get('showCompleted') !== 'false' || t.status !== 'completed')
        && (p.get('showHidden') === 'true' || t.hidden !== true)
        && (p.get('showAssigned') === 'true' || t.assigned !== true)
        && (p.get('updatedMin') === null || Date.parse(t.updated) >= Date.parse(p.get('updatedMin') ?? '')))
    const page = visible.slice(start, start + maxResults)
    const next = start + maxResults < visible.length ? String(start + maxResults) : undefined
    return json({ body: { kind: 'tasks#tasks', etag: 'e', items: page.map((t) => ({ ...t })), ...(next ? { nextPageToken: next } : {}) } })
}

function patchTask({ id, body }: { id: string, body: Record<string, unknown> }): Response {
    const task = tasks.find((t) => t.id === id)
    if (!task) return json({ body: { error: { code: 404 } }, status: 404 })
    for (const [key, value] of Object.entries(body)) {
        if (value === null) Reflect.deleteProperty(task, key)
        else Reflect.set(task, key, value)
    }
    return json({ body: { ...task } })
}

function installFetch(): void {
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const url = new URL(typeof input === 'string' || input instanceof URL ? String(input) : input.url)
        const method = (init?.method ?? 'GET').toUpperCase()
        const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
        calls.push({ method, url, body })
        if (clock.advancePerRequestMs > 0) vi.setSystemTime(Date.now() + clock.advancePerRequestMs)
        const match = /^\/tasks\/v1\/lists\/([^/]+)\/tasks(?:\/([^/]+))?$/.exec(url.pathname)
        if (url.host === 'tasks.googleapis.com' && match) {
            if (method === 'GET' && !match[2]) return listTasks({ url })
            if (method === 'POST' && !match[2]) return json({ body: { ...body, id: 'created' } })
            if (method === 'PATCH' && match[2]) return patchTask({ id: decodeURIComponent(match[2]), body })
        }
        throw new Error(`unexpected request ${method} ${url}`)
    }))
}

const auth: AppConnectionValueForAuthProperty<typeof googleTasksAuth> = {
    type: AppConnectionType.OAUTH2,
    access_token: 'ya29.test',
    refresh_token: 'refresh',
    token_type: 'Bearer',
    client_id: 'client',
    client_secret: 'secret',
    redirect_url: 'https://example.com/redirect',
    claimed_at: 0,
    scope: 'https://www.googleapis.com/auth/tasks',
    token_url: 'https://oauth2.googleapis.com/token',
    props: {},
    data: {},
}

import { TriggerStrategy } from '@activepieces/pieces-framework'
import { newTaskTrigger } from '../src/lib/triggers/new-task'

const storeData = new Map<string, string>()
const T0 = Date.parse('2026-09-01T10:00:00.000Z')
const min = (n: number) => T0 + n * 60_000
const iso = (ms: number) => new Date(ms).toISOString()

function ctx({ runOn, isRepublish = false }: { runOn: string, isRepublish?: boolean }) {
    return {
        ...createMockPollingTriggerContext<typeof newTaskTrigger.props>({ propsValue: { tasks_list: 'list-1', run_on: runOn, info: undefined } }),
        isRepublish,
        store: {
            put: async <T>(k: string, v: T) => { storeData.set(k, JSON.stringify(v)); return v },
            get: async <T>(k: string): Promise<T | null> => {
                const raw = storeData.get(k)
                return raw === undefined ? null : JSON.parse(raw)
            },
            delete: async (k: string) => { storeData.delete(k) },
        },
        auth,
        files: createMockActionContext({ propsValue: {} }).files,
    }
}

function pollingTrigger() {
    if (newTaskTrigger.type !== TriggerStrategy.POLLING) throw new Error('expected a polling trigger')
    return newTaskTrigger
}
const trigger = pollingTrigger()
const ids = (events: unknown[]) => events.map((e) => (typeof e === 'object' && e !== null ? String(Reflect.get(e, 'id')) : ''))

function simulatePreUpgradeState({ cursorMs }: { cursorMs: number }): void {
    const stored = JSON.parse(storeData.get('new_task_state') ?? '{}')
    Reflect.deleteProperty(stored, 'assignedSeen')
    stored.seen = ''
    stored.cursorMs = cursorMs
    storeData.set('new_task_state', JSON.stringify(stored))
}

describe('New Task after upgrading from a version that did not see assigned tasks', () => {
    beforeEach(() => {
        storeData.clear(); tasks.length = 0; calls.length = 0; clock.advancePerRequestMs = 0; installFetch()
        vi.useFakeTimers({ toFake: ['Date'] })
    })
    afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

    it('marks assigned tasks listed at the upgrade as seen, fires an assigned task added after the upgrade once, then never again', async () => {
        tasks.push({ kind: 'tasks#task', id: 'A', title: 'Old from Doc', status: 'needsAction', assigned: true, updated: iso(min(-60)) })
        vi.setSystemTime(min(-90))
        await trigger.onEnable(ctx({ runOn: 'new_only' }))
        simulatePreUpgradeState({ cursorMs: T0 })
        tasks.unshift({ kind: 'tasks#task', id: 'B', title: 'From Chat', status: 'needsAction', assigned: true, updated: new Date(T0 + 30_000).toISOString() })
        vi.setSystemTime(min(5))
        expect(await trigger.run(ctx({ runOn: 'new_only' }))).toEqual([])
        const upgraded = JSON.parse(storeData.get('new_task_state') ?? '{}')
        expect(upgraded.assignedSeen).toBe(true)
        expect(upgraded.pending).toBeNull()
        tasks.unshift({ kind: 'tasks#task', id: 'C', title: 'From a Doc', status: 'needsAction', assigned: true, updated: iso(min(7)) })
        vi.setSystemTime(min(10))
        expect(ids(await trigger.run(ctx({ runOn: 'new_only' })))).toEqual(['C'])
        vi.setSystemTime(min(15))
        expect(await trigger.run(ctx({ runOn: 'new_only' }))).toEqual([])
        vi.setSystemTime(min(20))
        expect(await trigger.run(ctx({ runOn: 'new_only' }))).toEqual([])
        const lists = calls.filter((c) => c.method === 'GET')
        expect(lists.filter((c) => c.url.searchParams.get('showAssigned') !== 'true').map((c) => c.url.searchParams.get('updatedMin'))).toEqual([iso(T0 - 60_000)])
    })

    it('a task already emitted never re-emits after later edits', async () => {
        vi.setSystemTime(min(0))
        await trigger.onEnable(ctx({ runOn: 'new_only' }))
        tasks.unshift({ kind: 'tasks#task', id: 'C', title: 'New', status: 'needsAction', assigned: true, updated: iso(min(2)) })
        vi.setSystemTime(min(5))
        expect(ids(await trigger.run(ctx({ runOn: 'new_only' })))).toEqual(['C'])
        for (const step of [1, 2, 3]) {
            tasks[0].title = `New (edit ${step})`
            tasks[0].updated = iso(min(5 + step * 5 - 1))
            vi.setSystemTime(min(5 + step * 5))
            expect(await trigger.run(ctx({ runOn: 'new_only' }))).toEqual([])
        }
        tasks[0].status = 'completed'
        tasks[0].updated = iso(min(24))
        vi.setSystemTime(min(25))
        expect(await trigger.run(ctx({ runOn: 'new_only' }))).toEqual([])
    })
    it.each([
        { runOn: 'new_only', firstPoll: [], secondPoll: [] },
        { runOn: 'new_and_edited', firstPoll: ['OLD-EDITED'], secondPoll: [] },
    ])('an old assigned task edited inside the upgrade gap fires only as an edit, an unedited one never fires ($runOn)', async ({ runOn, firstPoll, secondPoll }) => {
        tasks.push({ kind: 'tasks#task', id: 'OLD-EDITED', title: 'Old assigned', status: 'needsAction', assigned: true, updated: iso(min(-60 * 24 * 30)) })
        tasks.push({ kind: 'tasks#task', id: 'OLD-UNTOUCHED', title: 'Old assigned 2', status: 'needsAction', assigned: true, updated: iso(min(-60 * 24 * 30)) })
        vi.setSystemTime(min(-90))
        await trigger.onEnable(ctx({ runOn }))
        simulatePreUpgradeState({ cursorMs: T0 })
        tasks[0].title = 'Old assigned (edited)'
        tasks[0].updated = new Date(T0 + 30_000).toISOString()
        vi.setSystemTime(min(5))
        expect(ids(await trigger.run(ctx({ runOn })))).toEqual(firstPoll)
        vi.setSystemTime(min(10))
        expect(ids(await trigger.run(ctx({ runOn })))).toEqual(secondPoll)
        for (const step of [15, 20, 25]) {
            vi.setSystemTime(min(step))
            expect(await trigger.run(ctx({ runOn }))).toEqual([])
        }
    })
})

describe('New Task upgrade baseline marks tasks listed at the upgrade as seen', () => {
    beforeEach(() => {
        storeData.clear(); tasks.length = 0; calls.length = 0; clock.advancePerRequestMs = 0; installFetch()
        vi.useFakeTimers({ toFake: ['Date'] })
    })
    afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

    const DAY = 24 * 60 * 60_000
    const poll = async ({ at }: { at: number }) => {
        vi.setSystemTime(at)
        return ids(await trigger.run(ctx({ runOn: 'new_only' })))
    }

    it.each([
        ['completed', { status: 'completed' as const }],
        ['renamed', { title: 'Old from Doc (renamed)' }],
    ])('idle state on a quiet list: an old assigned task %s long after the last change never fires', async (_label, edit) => {
        tasks.push({ kind: 'tasks#task', id: 'P', title: 'Plain', status: 'needsAction', updated: iso(T0 - 30 * DAY) })
        tasks.push({ kind: 'tasks#task', id: 'A', title: 'Old from Doc', status: 'needsAction', assigned: true, updated: iso(T0 - 365 * DAY) })
        vi.setSystemTime(T0)
        await trigger.onEnable(ctx({ runOn: 'new_only' }))
        simulatePreUpgradeState({ cursorMs: T0 })
        Object.assign(tasks[1], edit, { updated: iso(T0 + 10 * DAY) })
        const emitted: string[] = []
        for (let step = 0; step < 5; step++) emitted.push(...await poll({ at: T0 + 20 * DAY + step * 300_000 }))
        expect(emitted).toEqual([])
    })

    it('upgrade during the first baseline: old tasks never fire, tasks added after the upgrade fire exactly once', async () => {
        for (let i = 0; i < 350; i++) {
            tasks.push({ kind: 'tasks#task', id: `old${i}`, title: `Old ${i}`, status: 'needsAction', assigned: i % 3 === 0, updated: iso(T0 - DAY + i) })
        }
        vi.setSystemTime(T0)
        clock.advancePerRequestMs = 100_000
        await trigger.onEnable(ctx({ runOn: 'new_only' }))
        const stored = JSON.parse(storeData.get('new_task_state') ?? '{}')
        expect(stored.pending.seenUntilMs).toBeNull()
        Reflect.deleteProperty(stored, 'assignedSeen')
        stored.seen = ''
        storeData.set('new_task_state', JSON.stringify(stored))
        clock.advancePerRequestMs = 15_000
        expect(await poll({ at: min(10) })).toEqual([])
        const upgraded = JSON.parse(storeData.get('new_task_state') ?? '{}')
        expect(upgraded.assignedSeen).toBe(true)
        expect(upgraded.pending.seenUntilMs).toBe(min(10))
        tasks.unshift({ kind: 'tasks#task', id: 'late-assigned', title: 'From a Doc', status: 'needsAction', assigned: true, updated: iso(min(12)) })
        expect(await poll({ at: min(15) })).toEqual([])
        expect(JSON.parse(storeData.get('new_task_state') ?? '{}').pending).toBeNull()
        tasks.unshift({ kind: 'tasks#task', id: 'late-plain', title: 'New', status: 'needsAction', updated: iso(min(17)) })
        expect(await poll({ at: min(20) })).toEqual(['late-plain', 'late-assigned'])
        tasks[0].title = 'New (edited)'
        tasks[0].updated = iso(min(21))
        tasks[5].status = 'completed'
        tasks[5].updated = iso(min(22))
        const later: string[] = []
        for (const step of [25, 30, 35]) later.push(...await poll({ at: min(step) }))
        expect(later).toEqual([])
    })

    it('upgrade during a scan: the old scan finishes without assigned tasks and fires a plain task from its window, old assigned tasks never fire, a task added after the upgrade fires once', async () => {
        tasks.push({ kind: 'tasks#task', id: 'O', title: 'Old from Doc', status: 'needsAction', assigned: true, updated: iso(T0 - 30 * DAY) })
        tasks.push({ kind: 'tasks#task', id: 'P', title: 'Plain', status: 'needsAction', updated: iso(T0 - 30 * DAY) })
        vi.setSystemTime(T0)
        await trigger.onEnable(ctx({ runOn: 'new_only' }))
        simulatePreUpgradeState({ cursorMs: T0 })
        const stored = JSON.parse(storeData.get('new_task_state') ?? '{}')
        stored.scan = { pageToken: '0', windowMinMs: T0 - 60_000, startedAtMs: min(4), maxUpdatedMs: T0 }
        storeData.set('new_task_state', JSON.stringify(stored))
        tasks.unshift({ kind: 'tasks#task', id: 'gap-plain', title: 'Plain in the gap', status: 'needsAction', updated: iso(min(2)) })
        tasks[1].title = 'Old from Doc (edited)'
        tasks[1].updated = iso(min(3))
        calls.length = 0
        expect(await poll({ at: min(5) })).toEqual(['gap-plain'])
        expect(calls[0].url.searchParams.get('pageToken')).toBe('0')
        expect(calls[0].url.searchParams.get('showAssigned')).toBeNull()
        tasks.unshift({ kind: 'tasks#task', id: 'after', title: 'From Chat', status: 'needsAction', assigned: true, updated: iso(min(6)) })
        expect(await poll({ at: min(10) })).toEqual(['after'])
        tasks[2].updated = iso(min(11))
        const later: string[] = []
        for (const step of [15, 20, 25]) later.push(...await poll({ at: min(step) }))
        expect(later).toEqual([])
    })

    it('a plain task added between the last poll and the upgrade, and one added right after it, each fire once', async () => {
        tasks.push({ kind: 'tasks#task', id: 'O', title: 'Old from Doc', status: 'needsAction', assigned: true, updated: iso(T0 - 30 * DAY) })
        vi.setSystemTime(T0)
        await trigger.onEnable(ctx({ runOn: 'new_only' }))
        simulatePreUpgradeState({ cursorMs: T0 })
        tasks.unshift({ kind: 'tasks#task', id: 'before-upgrade', title: 'New 1', status: 'needsAction', updated: iso(min(3)) })
        expect(await poll({ at: min(5) })).toEqual(['before-upgrade'])
        tasks.unshift({ kind: 'tasks#task', id: 'after-upgrade', title: 'New 2', status: 'needsAction', updated: iso(min(6)) })
        expect(await poll({ at: min(10) })).toEqual(['after-upgrade'])
        const later: string[] = []
        for (const step of [15, 20, 25]) later.push(...await poll({ at: min(step) }))
        expect(later).toEqual([])
    })
})
