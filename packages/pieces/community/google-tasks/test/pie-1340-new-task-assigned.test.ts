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

function ctx({ runOn, includeAssigned, isRepublish }: { runOn: string, includeAssigned: boolean | 'missing', isRepublish?: boolean }) {
    const propsValue = { tasks_list: 'list-1', run_on: runOn, include_assigned: includeAssigned === true, info: undefined }
    if (includeAssigned === 'missing') Reflect.deleteProperty(propsValue, 'include_assigned')
    return {
        ...createMockPollingTriggerContext<typeof newTaskTrigger.props>({ propsValue }),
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

const listGets = () => calls.filter((c) => c.method === 'GET')
const plain = ({ id, at }: { id: string, at: number }): FakeTask => ({ kind: 'tasks#task', id, title: id, status: 'needsAction', updated: iso(at) })
const assignedTask = ({ id, at }: { id: string, at: number }): FakeTask => ({ ...plain({ id, at }), assigned: true })

describe('PIE-1340 New Task with Include tasks assigned from Docs or Chat', () => {
    beforeEach(() => {
        storeData.clear(); tasks.length = 0; calls.length = 0; installFetch()
        vi.useFakeTimers({ toFake: ['Date'] })
        tasks.push({ kind: 'tasks#task', id: 'old-assigned', title: 'Old from Doc', status: 'needsAction', assigned: true, updated: '2026-08-01T09:00:00.000Z' })
        tasks.push({ kind: 'tasks#task', id: 'old-plain', title: 'Old own', status: 'needsAction', updated: '2026-08-01T09:00:00.000Z' })
    })
    afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

    it('is off unless ticked, also for new steps', () => {
        expect(newTaskTrigger.props.include_assigned.defaultValue).toBe(false)
        expect(newTaskTrigger.props.include_assigned.required).toBe(false)
    })

    it.each(['new_only', 'new_and_edited'])('a saved step without the key never asks for assigned tasks and keeps firing plain tasks once (Run on = %s)', async (runOn) => {
        vi.setSystemTime(min(0))
        await trigger.onEnable(ctx({ runOn, includeAssigned: 'missing' }))
        vi.setSystemTime(min(5))
        expect(await trigger.run(ctx({ runOn, includeAssigned: 'missing' }))).toEqual([])
        tasks.unshift(assignedTask({ id: 'new-assigned', at: min(6) }))
        tasks.unshift(plain({ id: 'new-plain', at: min(7) }))
        vi.setSystemTime(min(10))
        expect(ids(await trigger.run(ctx({ runOn, includeAssigned: 'missing' })))).toEqual(['new-plain'])
        vi.setSystemTime(min(15))
        expect(await trigger.run(ctx({ runOn, includeAssigned: 'missing' }))).toEqual([])
        expect(ids(await trigger.test(ctx({ runOn, includeAssigned: 'missing' })))).toEqual(['new-plain', 'old-plain'])
        expect(listGets().length).toBeGreaterThan(0)
        expect(listGets().every((c) => c.url.searchParams.get('showAssigned') === null)).toBe(true)
    })

    it.each(['new_only', 'new_and_edited'])('with the box ticked, fires once for a newly assigned task (Run on = %s)', async (runOn) => {
        vi.setSystemTime(min(0))
        await trigger.onEnable(ctx({ runOn, includeAssigned: true }))
        vi.setSystemTime(min(5))
        expect(await trigger.run(ctx({ runOn, includeAssigned: true }))).toEqual([])
        tasks.unshift(assignedTask({ id: 'new-assigned', at: min(6) }))
        vi.setSystemTime(min(10))
        expect(ids(await trigger.run(ctx({ runOn, includeAssigned: true })))).toEqual(['new-assigned'])
        vi.setSystemTime(min(15))
        expect(await trigger.run(ctx({ runOn, includeAssigned: true }))).toEqual([])
        expect(listGets().every((c) => c.url.searchParams.get('showAssigned') === 'true')).toBe(true)
    })

    it('with the box ticked, an assigned task that existed at enable does not fire when edited (Run on = new_only)', async () => {
        vi.setSystemTime(min(0))
        await trigger.onEnable(ctx({ runOn: 'new_only', includeAssigned: true }))
        tasks[0].title = 'Old from Doc (edited)'
        tasks[0].updated = iso(min(3))
        vi.setSystemTime(min(5))
        expect(await trigger.run(ctx({ runOn: 'new_only', includeAssigned: true }))).toEqual([])
    })

    it('with the box ticked, the test sample includes assigned tasks', async () => {
        vi.setSystemTime(min(0))
        expect(ids(await trigger.test(ctx({ runOn: 'new_only', includeAssigned: true })))).toEqual(['old-assigned', 'old-plain'])
    })

    it.each(['new_only', 'new_and_edited'])('ticking the box on a saved flow re-baselines: tasks existing at re-enable never fire, a new assigned task fires once (Run on = %s)', async (runOn) => {
        vi.setSystemTime(min(0))
        await trigger.onEnable(ctx({ runOn, includeAssigned: 'missing' }))
        vi.setSystemTime(min(5))
        expect(await trigger.run(ctx({ runOn, includeAssigned: 'missing' }))).toEqual([])
        tasks.unshift(assignedTask({ id: 'assigned-before-tick', at: min(6) }))
        vi.setSystemTime(min(10))
        expect(await trigger.run(ctx({ runOn, includeAssigned: 'missing' }))).toEqual([])
        vi.setSystemTime(min(12))
        await trigger.onEnable(ctx({ runOn, includeAssigned: true, isRepublish: false }))
        vi.setSystemTime(min(15))
        expect(await trigger.run(ctx({ runOn, includeAssigned: true }))).toEqual([])
        tasks.unshift(assignedTask({ id: 'assigned-after-tick', at: min(16) }))
        vi.setSystemTime(min(20))
        expect(ids(await trigger.run(ctx({ runOn, includeAssigned: true })))).toEqual(['assigned-after-tick'])
        vi.setSystemTime(min(25))
        expect(await trigger.run(ctx({ runOn, includeAssigned: true }))).toEqual([])
        vi.setSystemTime(min(30))
        expect(await trigger.run(ctx({ runOn, includeAssigned: true }))).toEqual([])
    })

    it('ticking the box on a saved flow: tasks existing at re-enable do not fire when edited later (Run on = new_only)', async () => {
        vi.setSystemTime(min(0))
        await trigger.onEnable(ctx({ runOn: 'new_only', includeAssigned: 'missing' }))
        vi.setSystemTime(min(12))
        await trigger.onEnable(ctx({ runOn: 'new_only', includeAssigned: true, isRepublish: false }))
        tasks[0].title = 'Old from Doc (edited)'
        tasks[0].updated = iso(min(13))
        tasks[1].title = 'Old own (edited)'
        tasks[1].updated = iso(min(13))
        vi.setSystemTime(min(15))
        expect(await trigger.run(ctx({ runOn: 'new_only', includeAssigned: true }))).toEqual([])
    })

    it('unticking the box re-baselines without assigned tasks and stops firing for them', async () => {
        vi.setSystemTime(min(0))
        await trigger.onEnable(ctx({ runOn: 'new_only', includeAssigned: true }))
        vi.setSystemTime(min(5))
        await trigger.onEnable(ctx({ runOn: 'new_only', includeAssigned: false, isRepublish: false }))
        calls.length = 0
        tasks.unshift(assignedTask({ id: 'new-assigned', at: min(6) }))
        tasks.unshift(plain({ id: 'new-plain', at: min(7) }))
        vi.setSystemTime(min(10))
        expect(ids(await trigger.run(ctx({ runOn: 'new_only', includeAssigned: false })))).toEqual(['new-plain'])
        expect(listGets().every((c) => c.url.searchParams.get('showAssigned') === null)).toBe(true)
    })

    it('a same-input republish of a state saved by the previous version keeps its state and fires the task added in between', async () => {
        vi.setSystemTime(min(0))
        await trigger.onEnable(ctx({ runOn: 'new_only', includeAssigned: 'missing' }))
        const stored = JSON.parse(storeData.get('new_task_state') ?? '{}')
        Reflect.deleteProperty(stored, 'assigned')
        storeData.set('new_task_state', JSON.stringify(stored))
        tasks.unshift(plain({ id: 'between', at: min(3) }))
        vi.setSystemTime(min(4))
        calls.length = 0
        await trigger.onEnable(ctx({ runOn: 'new_only', includeAssigned: 'missing', isRepublish: true }))
        expect(calls).toEqual([])
        vi.setSystemTime(min(5))
        expect(ids(await trigger.run(ctx({ runOn: 'new_only', includeAssigned: 'missing' })))).toEqual(['between'])
    })

    it('a poll that sees the box ticked without a re-enable re-baselines quietly, then fires new assigned tasks once', async () => {
        vi.setSystemTime(min(0))
        await trigger.onEnable(ctx({ runOn: 'new_only', includeAssigned: 'missing' }))
        vi.setSystemTime(min(5))
        expect(await trigger.run(ctx({ runOn: 'new_only', includeAssigned: true }))).toEqual([])
        tasks.unshift(assignedTask({ id: 'new-assigned', at: min(6) }))
        vi.setSystemTime(min(10))
        expect(ids(await trigger.run(ctx({ runOn: 'new_only', includeAssigned: true })))).toEqual(['new-assigned'])
        vi.setSystemTime(min(15))
        expect(await trigger.run(ctx({ runOn: 'new_only', includeAssigned: true }))).toEqual([])
    })
})
