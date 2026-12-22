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
        ...createMockPollingTriggerContext<typeof newTaskTrigger.props>({ propsValue: { tasks_list: 'list-1', run_on: runOn, include_assigned: true, info: undefined } }),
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
import { googleTasksFindTasksAction } from '../src/lib/actions/find-tasks'
import { googleTasksUpdateTaskAction } from '../src/lib/actions/update-task'

function seed({ count, extra }: { count: number, extra?: Partial<FakeTask> }): void {
    for (let i = 0; i < count; i++) {
        tasks.push({ kind: 'tasks#task', id: `t-${tasks.length}`, title: `Task ${tasks.length}`, status: 'needsAction', updated: '2026-08-01T10:00:00.000Z', ...extra })
    }
}

async function find(props: { max_results?: number, page_token?: string, show_completed?: boolean, show_hidden?: boolean, tasks_list?: string }) {
    return googleTasksFindTasksAction.run({
        ...createMockActionContext<typeof googleTasksFindTasksAction.props>({ propsValue: { tasks_list: 'list-1', show_completed: true, show_hidden: false, ...props } }),
        auth,
    })
}

async function update(props: { tasks_list?: string, task_id?: string, title?: string, notes?: string, due?: string, status?: string, clear_notes?: boolean, clear_due?: boolean }) {
    return googleTasksUpdateTaskAction.run({
        ...createMockActionContext<typeof googleTasksUpdateTaskAction.props>({ propsValue: { tasks_list: 'list-1', task_id: 't-0', ...props } }),
        auth,
    })
}

describe('QA probes: Find Tasks paging', () => {
    beforeEach(() => { tasks.length = 0; calls.length = 0; storeData.clear(); installFetch() })
    afterEach(() => { vi.unstubAllGlobals() })

    it('max_results 150 on 250 tasks: 150 back, truncated, token resumes without overlap or gap', async () => {
        seed({ count: 250 })
        const first = await find({ max_results: 150 })
        expect(first.count).toBe(150)
        expect(first.truncated).toBe(true)
        expect(first.next_page_token).toBe('150')
        expect(calls.map((c) => c.url.searchParams.get('maxResults'))).toEqual(['100', '50'])
        const second = await find({ max_results: 1000, page_token: first.next_page_token })
        expect(second.count).toBe(100)
        expect(second.truncated).toBe(false)
        expect(second.next_page_token).toBe('#END')
        const all = [...first.tasks, ...second.tasks].map((t) => t.id)
        expect(new Set(all).size).toBe(250)
    })

    it('max_results equal to list size is not truncated', async () => {
        seed({ count: 100 })
        const r = await find({ max_results: 100 })
        expect(r.count).toBe(100)
        expect(r.truncated).toBe(false)
    })

    it('empty list: count 0, truncated false, #END token', async () => {
        const r = await find({})
        expect(r).toEqual({ tasks: [], count: 0, truncated: false, next_page_token: '#END' })
    })

    it('max_results 0, negative and 5000 fall back to the 1000 cap', async () => {
        seed({ count: 1100 })
        for (const m of [0, -3, 5000]) {
            const r = await find({ max_results: m })
            expect(r.count).toBe(1000)
            expect(r.truncated).toBe(true)
        }
    })

    it('fractional max_results is floored', async () => {
        seed({ count: 10 })
        expect((await find({ max_results: 2.7 })).count).toBe(2)
    })

    it('missing items key returns empty without crashing', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => json({ body: { kind: 'tasks#tasks' } })))
        expect(await find({})).toEqual({ tasks: [], count: 0, truncated: false, next_page_token: '#END' })
    })

    it('API error propagates', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => json({ body: { error: { code: 401, message: 'Invalid Credentials' } }, status: 401 })))
        await expect(find({})).rejects.toBeTruthy()
    })

    it('show_completed false + show_hidden true sends showHidden=true and showCompleted=false', async () => {
        seed({ count: 1, extra: { hidden: true } })
        seed({ count: 1, extra: { status: 'completed' } })
        const r = await find({ show_completed: false, show_hidden: true })
        const p = calls[0].url.searchParams
        expect(p.get('showCompleted')).toBe('false')
        expect(p.get('showHidden')).toBe('true')
        expect(p.get('showAssigned')).toBe('true')
        expect(r.tasks.map((t) => t.id)).toEqual(['t-0'])
    })

    it('show_completed false + show_hidden false sends showHidden=false', async () => {
        await find({ show_completed: false, show_hidden: false })
        expect(calls[0].url.searchParams.get('showHidden')).toBe('false')
    })

    it('list id is URL-encoded', async () => {
        await find({ tasks_list: 'a/b?c#d' })
        expect(calls[0].url.pathname).toBe('/tasks/v1/lists/a%2Fb%3Fc%23d/tasks')
    })

    it('run output keys are all declared in outputSchema', () => {
        const keys = (googleTasksFindTasksAction.outputSchema?.fields ?? []).map((f) => f.key)
        expect(keys).toEqual(expect.arrayContaining(['tasks', 'count', 'truncated', 'next_page_token']))
    })
})

describe('QA probes: Update Task', () => {
    beforeEach(() => {
        tasks.length = 0; calls.length = 0; installFetch()
        tasks.push({ kind: 'tasks#task', id: 't-0', title: 'T', status: 'needsAction', notes: 'n', due: '2026-10-15T00:00:00.000Z', updated: '2026-08-01T10:00:00.000Z' })
    })
    afterEach(() => { vi.unstubAllGlobals() })

    it('only title set: PATCH body has only title', async () => {
        await update({ title: 'X', clear_notes: false, clear_due: false })
        expect(calls[0].body).toEqual({ title: 'X' })
    })

    it('clear both: body has notes and due null and task loses both', async () => {
        const r = await update({ clear_notes: true, clear_due: true })
        expect(calls[0].body).toEqual({ notes: null, due: null })
        expect(r).not.toHaveProperty('notes')
        expect(r).not.toHaveProperty('due')
    })

    it('value + clear conflict throws before any request', async () => {
        await expect(update({ notes: 'x', clear_notes: true })).rejects.toThrow(/Clear Notes/)
        await expect(update({ due: '2026-10-15', clear_due: true })).rejects.toThrow(/Remove Due Date/)
        expect(calls).toHaveLength(0)
    })

    it('clear box with empty-string value is not a conflict', async () => {
        await update({ notes: '', clear_notes: true, due: '', clear_due: true })
        expect(calls[0].body).toEqual({ notes: null, due: null })
    })

    it('ids are URL-encoded', async () => {
        tasks[0].id = 'x/y'
        await update({ tasks_list: 'l/1', task_id: 'x/y', title: 'Z' })
        expect(calls[0].url.pathname).toBe('/tasks/v1/lists/l%2F1/tasks/x%2Fy')
    })

    it('status labels and case variants are accepted', async () => {
        await update({ status: 'Completed' })
        await update({ status: 'Needs Action' })
        await update({ status: 'NEEDS_ACTION' })
        await update({ title: 'B', status: '   ' })
        expect(calls.map((c) => c.body)).toEqual([{ status: 'completed' }, { status: 'needsAction' }, { status: 'needsAction' }, { title: 'B' }])
    })

    it('unknown status is ignored and the other fields are still patched', async () => {
        await update({ title: 'A', notes: 'n', status: 'bogus' })
        expect(calls).toHaveLength(1)
        expect(calls[0].method).toBe('PATCH')
        expect(calls[0].body).toEqual({ title: 'A', notes: 'n' })
        expect(tasks[0].status).toBe('needsAction')
    })

    it('non-string status values are ignored without crashing', async () => {
        for (const status of [true, false, 7, 0, { a: 1 }, ['completed']]) {
            await googleTasksUpdateTaskAction.run({
                ...createMockActionContext({ propsValue: { tasks_list: 'list-1', task_id: 't-0', title: 'T', status: JSON.parse(JSON.stringify(status)) } }),
                auth,
            })
        }
        expect(calls.map((c) => c.body)).toEqual(Array(6).fill({ title: 'T' }))
    })

    it('valid status still applies alongside an unknown-free patch', async () => {
        await update({ title: 'C', status: 'completed' })
        expect(calls[0].body).toEqual({ title: 'C', status: 'completed' })
    })
})

describe('QA probes: New Task multi-poll with showAssigned', () => {
    beforeEach(() => {
        storeData.clear(); tasks.length = 0; calls.length = 0; installFetch()
        vi.useFakeTimers({ toFake: ['Date'] })
        tasks.push({ kind: 'tasks#task', id: 'old-assigned', title: 'Old', status: 'needsAction', assigned: true, updated: '2026-08-01T09:00:00.000Z' })
        tasks.push({ kind: 'tasks#task', id: 'old-own', title: 'Own', status: 'needsAction', updated: '2026-08-01T09:00:00.000Z' })
    })
    afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

    it.each(['new_only', 'new_and_edited'])('enable, nothing, new assigned once, nothing, republish nothing (%s)', async (runOn) => {
        vi.setSystemTime(min(0))
        await trigger.onEnable(ctx({ runOn }))
        vi.setSystemTime(min(5))
        expect(await trigger.run(ctx({ runOn }))).toEqual([])
        tasks.unshift({ kind: 'tasks#task', id: 'new-assigned', title: 'New', status: 'needsAction', assigned: true, updated: iso(min(6)) })
        vi.setSystemTime(min(10))
        expect(ids(await trigger.run(ctx({ runOn })))).toEqual(['new-assigned'])
        vi.setSystemTime(min(15))
        expect(await trigger.run(ctx({ runOn }))).toEqual([])
        vi.setSystemTime(min(20))
        await trigger.onEnable(ctx({ runOn, isRepublish: true }))
        vi.setSystemTime(min(25))
        expect(await trigger.run(ctx({ runOn }))).toEqual([])
        expect(calls.filter((c) => c.method === 'GET').every((c) => c.url.searchParams.get('showAssigned') === 'true')).toBe(true)
    })
})
