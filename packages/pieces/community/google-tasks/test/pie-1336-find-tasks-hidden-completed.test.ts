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

import { googleTasksFindTasksAction } from '../src/lib/actions/find-tasks'

async function find({ showCompleted, showHidden }: { showCompleted?: boolean, showHidden?: boolean }) {
    return googleTasksFindTasksAction.run({
        ...createMockActionContext<typeof googleTasksFindTasksAction.props>({ propsValue: { tasks_list: 'list-1', show_completed: showCompleted, show_hidden: showHidden } }),
        auth,
    })
}

const ids = (result: { tasks: { id?: string }[] }) => result.tasks.map((t) => t.id).sort()

describe('PIE-1336 Find Tasks misses tasks completed in the Google apps', () => {
    beforeEach(() => {
        tasks.length = 0; calls.length = 0; installFetch()
        tasks.push({ kind: 'tasks#task', id: 'open', title: 'Open', status: 'needsAction', updated: '2026-09-01T10:00:00.000Z' })
        tasks.push({ kind: 'tasks#task', id: 'done-in-app', title: 'Done in app', status: 'completed', hidden: true, updated: '2026-09-01T10:00:00.000Z' })
    })
    afterEach(() => { vi.unstubAllGlobals() })

    it('returns a task completed in the Google Tasks app with the default props', async () => {
        expect(ids(await find({ showCompleted: true, showHidden: false }))).toEqual(['done-in-app', 'open'])
    })

    it('does not return hidden completed tasks when Show Completed is off', async () => {
        expect(ids(await find({ showCompleted: false, showHidden: false }))).toEqual(['open'])
    })
})

describe('PIE-1340 class: Find Tasks misses tasks assigned to the user', () => {
    beforeEach(() => {
        tasks.length = 0; calls.length = 0; installFetch()
        tasks.push({ kind: 'tasks#task', id: 'assigned', title: 'From a Doc', status: 'needsAction', assigned: true, updated: '2026-09-01T10:00:00.000Z' })
    })
    afterEach(() => { vi.unstubAllGlobals() })

    it('returns a task assigned from Google Docs or Chat', async () => {
        expect(ids(await find({}))).toEqual(['assigned'])
    })
})
