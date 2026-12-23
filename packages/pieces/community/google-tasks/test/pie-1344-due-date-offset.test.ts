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

import { dateTimeProcessor } from '../../../../server/engine/src/lib/variables/processors/date-time'
import { googleTasksCreateTaskAction } from '../src/lib/actions/create-task'
import { googleTasksUpdateTaskAction } from '../src/lib/actions/update-task'
import { googleTasksAddNewTaskAction } from '../src/lib/actions/new-task'

function engineValue({ input }: { input: string }): string {
    const value = dateTimeProcessor(googleTasksCreateTaskAction.props.due_date, input)
    if (typeof value !== 'string') throw new Error('processor returned nothing')
    return value
}

async function createWithDue({ due }: { due: string }): Promise<unknown> {
    tasks.length = 0; calls.length = 0
    await googleTasksCreateTaskAction.run({
        ...createMockActionContext<typeof googleTasksCreateTaskAction.props>({ propsValue: { tasks_list: 'list-1', title: 'Dentist', due_date: due } }),
        auth,
    })
    return calls.find((c) => c.method === 'POST')?.body
}

describe('PIE-1344 due date is one day off', () => {
    beforeEach(() => { installFetch() })
    afterEach(() => { vi.unstubAllGlobals() })

    it('platform: the engine turns a local midnight into the previous UTC day before the piece runs', () => {
        expect(engineValue({ input: '2026-10-15T00:00:00+02:00' })).toBe('2026-10-14T22:00:00.000Z')
    })

    it('a plain date reaches the piece unchanged and is kept as that day', async () => {
        const due = engineValue({ input: '2026-10-15' })
        expect(due).toBe('2026-10-15T00:00:00.000Z')
        expect(await createWithDue({ due })).toMatchObject({ due: '2026-10-15T00:00:00Z' })
    })

    it('the piece keeps the UTC day it receives, independent of the worker time zone', async () => {
        expect(await createWithDue({ due: '2026-10-14T22:00:00.000Z' })).toMatchObject({ due: '2026-10-14T00:00:00Z' })
    })

    it('every due-date prop tells the user the date is taken in UTC and to enter a plain date', () => {
        const descriptions = [
            googleTasksCreateTaskAction.props.due_date.description,
            googleTasksUpdateTaskAction.props.due.description,
            googleTasksAddNewTaskAction.props.due.description,
        ]
        for (const description of descriptions) {
            expect(description).toMatch(/UTC/)
            expect(description).toMatch(/2026-10-15/)
        }
    })
})
