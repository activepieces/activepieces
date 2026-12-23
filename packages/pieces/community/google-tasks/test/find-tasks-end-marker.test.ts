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

function seed({ count, extra }: { count: number, extra?: Partial<FakeTask> }): void {
    for (let i = 0; i < count; i++) {
        tasks.push({ kind: 'tasks#task', id: `t-${tasks.length}`, title: `Task ${tasks.length}`, status: 'needsAction', updated: '2026-09-01T10:00:00.000Z', ...extra })
    }
}
import { googleTasksFindTasksAction } from '../src/lib/actions/find-tasks'
import { propsProcessor } from '../../../../server/engine/src/lib/variables/props-processor'

async function find({ pageToken, maxResults }: { pageToken?: string, maxResults?: number }) {
    return googleTasksFindTasksAction.run({
        ...createMockActionContext<typeof googleTasksFindTasksAction.props>({ propsValue: { tasks_list: 'list-1', show_completed: true, show_hidden: false, max_results: maxResults, page_token: pageToken } }),
        auth,
    })
}

describe('Find Tasks end-of-results marker', () => {
    beforeEach(() => { tasks.length = 0; calls.length = 0; installFetch() })
    afterEach(() => { vi.unstubAllGlobals() })

    it('walks the whole lifecycle: first page, last page gives #END, #END gives nothing without a request', async () => {
        seed({ count: 250 })
        const first = await find({ maxResults: 100 })
        expect(first.count).toBe(100)
        expect(first.truncated).toBe(true)
        expect(first.next_page_token).toBe('100')

        const second = await find({ maxResults: 100, pageToken: first.next_page_token })
        expect(second.tasks[0].id).toBe('t-100')
        expect(second.truncated).toBe(true)

        const last = await find({ maxResults: 100, pageToken: second.next_page_token })
        expect(last.count).toBe(50)
        expect(last.tasks[49].id).toBe('t-249')
        expect(last.truncated).toBe(false)
        expect(last.next_page_token).toBe('#END')

        const before = calls.length
        const after = await find({ maxResults: 100, pageToken: last.next_page_token })
        expect(after).toEqual({ tasks: [], count: 0, truncated: false, next_page_token: '#END' })
        expect(calls.length).toBe(before)

        const ids = [...first.tasks, ...second.tasks, ...last.tasks].map((t) => t.id)
        expect(new Set(ids).size).toBe(250)
    })

    it('a padded #END is still the marker', async () => {
        const result = await find({ pageToken: '  #END ' })
        expect(result.count).toBe(0)
        expect(calls).toHaveLength(0)
    })

    it.each([undefined, '', '   '])('a blank page token (%j) starts from page 1', async (pageToken) => {
        seed({ count: 30 })
        const result = await find({ pageToken })
        expect(result.tasks[0].id).toBe('t-0')
        expect(calls[0].url.searchParams.has('pageToken')).toBe(false)
    })

    it('with Max Results empty the single page ends with #END', async () => {
        seed({ count: 150 })
        const result = await find({})
        expect(result.count).toBe(150)
        expect(result.truncated).toBe(false)
        expect(result.next_page_token).toBe('#END')
    })

    it('an empty list returns #END', async () => {
        const result = await find({})
        expect(result).toEqual({ tasks: [], count: 0, truncated: false, next_page_token: '#END' })
    })

    it('#END cannot be a Google page token: it has a character outside base64url', () => {
        expect(/^[A-Za-z0-9_\-=]+$/.test('#END')).toBe(false)
    })
})

describe('engine pin: an empty optional Page Token reaches run() as undefined', () => {
    it.each([undefined, null, ''])('resolved value %j becomes undefined with no validation error', async (resolved) => {
        const { processedInput, errors } = await propsProcessor.applyProcessorsAndValidators(
            { tasks_list: 'list-1', page_token: resolved },
            googleTasksFindTasksAction.props,
            undefined,
            false,
            {},
        )
        expect(processedInput['page_token']).toBeUndefined()
        expect(errors).toEqual({})
    })
})
