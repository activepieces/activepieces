import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMockActionContext } from '../../../framework/src/lib/test'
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

import { googleTasksUpdateTaskAction } from '../src/lib/actions/update-task'

type UpdateProps = Parameters<typeof createMockActionContext<typeof googleTasksUpdateTaskAction.props>>[0]['propsValue']

async function update({ propsValue }: { propsValue: Partial<UpdateProps> }) {
    return googleTasksUpdateTaskAction.run({
        ...createMockActionContext<typeof googleTasksUpdateTaskAction.props>({ propsValue: { tasks_list: 'list-1', task_id: 'task/1', ...propsValue } }),
        auth,
    })
}

describe('PIE-1352 Update Task cannot clear notes or the due date', () => {
    beforeEach(() => {
        tasks.length = 0; calls.length = 0; installFetch()
        tasks.push({ kind: 'tasks#task', id: 'task/1', title: 'Pay rent', status: 'needsAction', notes: 'old notes', due: '2026-10-15T00:00:00.000Z', updated: '2026-09-01T10:00:00.000Z' })
    })
    afterEach(() => { vi.unstubAllGlobals() })

    it('clears the notes and the due date', async () => {
        const result = await update({ propsValue: { clear_notes: true, clear_due: true } })
        const patch = calls.find((c) => c.method === 'PATCH')
        expect(patch?.body).toEqual({ notes: null, due: null })
        expect(patch?.url.pathname).toBe('/tasks/v1/lists/list-1/tasks/task%2F1')
        expect(result).not.toHaveProperty('notes')
        expect(result).not.toHaveProperty('due')
    })

    it('leaves notes and due alone when the clear boxes are off and the fields are empty', async () => {
        await update({ propsValue: { title: 'Pay rent today', clear_notes: false, clear_due: false } })
        expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ title: 'Pay rent today' })
    })

    it('keeps the notes when Notes is an empty string and Clear Notes is off', async () => {
        await update({ propsValue: { notes: '', clear_notes: false } })
        expect(calls.find((c) => c.method === 'PATCH')?.body).not.toHaveProperty('notes')
    })

    it('rejects a new value together with its clear box', async () => {
        await expect(update({ propsValue: { notes: 'new', clear_notes: true } })).rejects.toThrow(/Clear Notes/)
        await expect(update({ propsValue: { due: '2026-11-01', clear_due: true } })).rejects.toThrow(/Remove Due Date/)
        expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(0)
    })
})
