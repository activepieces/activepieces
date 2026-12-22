import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMockActionContext, createMockPollingTriggerContext } from '../../../framework/src/lib/test'
import { AppConnectionType, AppConnectionValueForAuthProperty } from '@activepieces/pieces-framework'
import { googleTasksAuth } from '../src/lib/auth'

type FakeTask = { kind: 'tasks#task', id: string, title: string, status: 'needsAction' | 'completed', updated: string, notes?: string, due?: string, hidden?: boolean, assigned?: boolean }
const tasks: FakeTask[] = []
const calls: { method: string, url: URL, body: unknown }[] = []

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

describe('PIE-1340 New Task never fires for tasks assigned to the user', () => {
    beforeEach(() => {
        storeData.clear(); tasks.length = 0; calls.length = 0; installFetch()
        vi.useFakeTimers({ toFake: ['Date'] })
        tasks.push({ kind: 'tasks#task', id: 'old-assigned', title: 'Old from Doc', status: 'needsAction', assigned: true, updated: '2026-08-01T09:00:00.000Z' })
    })
    afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

    it.each(['new_only', 'new_and_edited'])('fires once for a newly assigned task (Run on = %s)', async (runOn) => {
        vi.setSystemTime(min(0))
        await trigger.onEnable(ctx({ runOn }))
        vi.setSystemTime(min(5))
        expect(await trigger.run(ctx({ runOn }))).toEqual([])
        tasks.unshift({ kind: 'tasks#task', id: 'new-assigned', title: 'From a Doc', status: 'needsAction', assigned: true, updated: iso(min(6)) })
        vi.setSystemTime(min(10))
        expect(ids(await trigger.run(ctx({ runOn })))).toEqual(['new-assigned'])
        vi.setSystemTime(min(15))
        expect(await trigger.run(ctx({ runOn }))).toEqual([])
    })

    it('does not fire for an assigned task that existed at enable when it is edited (Run on = new_only)', async () => {
        vi.setSystemTime(min(0))
        await trigger.onEnable(ctx({ runOn: 'new_only' }))
        tasks[0].title = 'Old from Doc (edited)'
        tasks[0].updated = iso(min(3))
        vi.setSystemTime(min(5))
        expect(await trigger.run(ctx({ runOn: 'new_only' }))).toEqual([])
    })

    it('after an upgrade, an assigned task that existed before does not fire when edited, and a new task still fires (Run on = new_only)', async () => {
        vi.setSystemTime(min(0))
        await trigger.onEnable(ctx({ runOn: 'new_only' }))
        const stored = JSON.parse(storeData.get('new_task_state') ?? '{}')
        Reflect.deleteProperty(stored, 'assignedSeen')
        stored.seen = ''
        storeData.set('new_task_state', JSON.stringify(stored))
        vi.setSystemTime(min(2))
        await trigger.onEnable(ctx({ runOn: 'new_only', isRepublish: true }))
        tasks.unshift({ kind: 'tasks#task', id: 'new-plain', title: 'New', status: 'needsAction', updated: iso(min(6)) })
        vi.setSystemTime(min(7))
        expect(await trigger.run(ctx({ runOn: 'new_only' }))).toEqual([])
        tasks[1].title = 'Old from Doc (edited)'
        tasks[1].updated = iso(min(8))
        vi.setSystemTime(min(10))
        expect(ids(await trigger.run(ctx({ runOn: 'new_only' })))).toEqual(['new-plain'])
        vi.setSystemTime(min(15))
        expect(await trigger.run(ctx({ runOn: 'new_only' }))).toEqual([])
    })

    it.each([
        ['a scan in progress', { scan: { pageToken: '1', windowMinMs: 0, startedAtMs: 0, maxUpdatedMs: 0 } }],
        ['a baseline in progress', { pending: { pageToken: '1', startedAtMs: 0, seenUntilMs: null } }],
    ])('after an upgrade with %s, an old assigned task does not fire when edited (Run on = new_only)', async (_label, extra) => {
        vi.setSystemTime(min(0))
        await trigger.onEnable(ctx({ runOn: 'new_only' }))
        const stored = { ...JSON.parse(storeData.get('new_task_state') ?? '{}'), ...extra, seen: '' }
        stored.cursorMs = min(4)
        Reflect.deleteProperty(stored, 'assignedSeen')
        storeData.set('new_task_state', JSON.stringify(stored))
        tasks[0].title = 'Old from Doc (edited)'
        tasks[0].updated = iso(min(3))
        vi.setSystemTime(min(5))
        expect(await trigger.run(ctx({ runOn: 'new_only' }))).toEqual([])
        tasks[0].title = 'Old from Doc (edited again)'
        tasks[0].updated = iso(min(7))
        vi.setSystemTime(min(10))
        expect(await trigger.run(ctx({ runOn: 'new_only' }))).toEqual([])
        tasks.unshift({ kind: 'tasks#task', id: 'new-plain', title: 'New', status: 'needsAction', updated: iso(min(11)) })
        vi.setSystemTime(min(15))
        expect(ids(await trigger.run(ctx({ runOn: 'new_only' })))).toEqual(['new-plain'])
    })

    it('the test sample includes assigned tasks', async () => {
        vi.setSystemTime(min(0))
        expect(ids(await trigger.test(ctx({ runOn: 'new_only' })))).toEqual(['old-assigned'])
    })

    it('every list request asks for assigned tasks', async () => {
        vi.setSystemTime(min(0))
        await trigger.onEnable(ctx({ runOn: 'new_only' }))
        await trigger.onEnable(ctx({ runOn: 'new_and_edited' }))
        vi.setSystemTime(min(5))
        await trigger.run(ctx({ runOn: 'new_and_edited' }))
        const lists = calls.filter((c) => c.method === 'GET')
        expect(lists.length).toBeGreaterThan(0)
        expect(lists.every((c) => c.url.searchParams.get('showAssigned') === 'true')).toBe(true)
    })
})
