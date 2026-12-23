import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMockActionContext } from '../../../framework/src/lib/test'
import { AppConnectionType, AppConnectionValueForAuthProperty } from '@activepieces/pieces-framework'
import { googleTasksAuth } from '../src/lib/auth'
import { googleTasksFindTasksAction } from '../src/lib/actions/find-tasks'

type FakeTask = { kind: 'tasks#task', id: string, title: string, status: 'needsAction', updated: string }
const tasks: FakeTask[] = []
const calls: URL[] = []
const fake: { emptyPagesBefore: number, msPerRequest: number, timeoutOnToken?: string, failOnToken?: { token: string, status: number } } = { emptyPagesBefore: 0, msPerRequest: 0 }

function json({ body }: { body: unknown }): Response {
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
}

function listTasks({ url }: { url: URL }): Response {
    const token = url.searchParams.get('pageToken') ?? 'e0'
    const empty = /^e(\d+)$/.exec(token)
    if (empty && Number(empty[1]) < fake.emptyPagesBefore) {
        return json({ body: { kind: 'tasks#tasks', items: [], nextPageToken: `e${Number(empty[1]) + 1}` } })
    }
    const start = empty ? 0 : Number(token)
    const maxResults = Math.min(Number(url.searchParams.get('maxResults') ?? '20'), 100)
    const page = tasks.slice(start, start + maxResults)
    const next = start + maxResults < tasks.length ? String(start + maxResults) : undefined
    return json({ body: { kind: 'tasks#tasks', items: page, ...(next ? { nextPageToken: next } : {}) } })
}

function installFetch(): void {
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
        const url = new URL(typeof input === 'string' || input instanceof URL ? String(input) : input.url)
        calls.push(url)
        vi.setSystemTime(Date.now() + fake.msPerRequest)
        if (fake.timeoutOnToken !== undefined && (url.searchParams.get('pageToken') ?? '') === fake.timeoutOnToken) {
            throw new DOMException('This operation was aborted', 'AbortError')
        }
        if (fake.failOnToken !== undefined && (url.searchParams.get('pageToken') ?? '') === fake.failOnToken.token) {
            return new Response(JSON.stringify({ error: { code: fake.failOnToken.status, message: 'Backend Error' } }), { status: fake.failOnToken.status, headers: { 'content-type': 'application/json' } })
        }
        if (url.host === 'tasks.googleapis.com' && /^\/tasks\/v1\/lists\/[^/]+\/tasks$/.test(url.pathname)) {
            return listTasks({ url })
        }
        throw new Error(`unexpected request ${url}`)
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

function seed({ count }: { count: number }): void {
    for (let i = 0; i < count; i++) {
        tasks.push({ kind: 'tasks#task', id: `t-${tasks.length}`, title: `Task ${tasks.length}`, status: 'needsAction', updated: '2026-09-01T10:00:00.000Z' })
    }
}

async function find({ maxResults, pageToken }: { maxResults?: number, pageToken?: string }) {
    return googleTasksFindTasksAction.run({
        ...createMockActionContext<typeof googleTasksFindTasksAction.props>({ propsValue: { tasks_list: 'list-1', show_completed: true, show_hidden: false, max_results: maxResults, page_token: pageToken } }),
        auth,
    })
}

async function pageToEnd({ maxResults }: { maxResults?: number }) {
    const results = []
    let pageToken: string | undefined = undefined
    for (let i = 0; i < 100; i++) {
        const result = await find({ maxResults, pageToken })
        results.push(result)
        if (result.next_page_token === '#END') return results
        pageToken = result.next_page_token
    }
    throw new Error('never reached #END')
}

describe('Find Tasks stops paging at a page cap and a time budget', () => {
    beforeEach(() => {
        tasks.length = 0; calls.length = 0; fake.emptyPagesBefore = 0; fake.msPerRequest = 0; fake.timeoutOnToken = undefined; fake.failOnToken = undefined
        installFetch()
        vi.useFakeTimers({ toFake: ['Date'] })
        vi.setSystemTime(Date.parse('2026-12-22T10:00:00.000Z'))
    })
    afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

    it('empty pages that keep a token (the 301-request probe) stop at 20 requests with a real token, and paging on reaches every task once', async () => {
        fake.emptyPagesBefore = 300
        seed({ count: 30 })
        const first = await find({ maxResults: 25 })
        expect(calls).toHaveLength(20)
        expect(first).toEqual({ tasks: [], count: 0, truncated: true, next_page_token: 'e20' })
        calls.length = 0
        const pages = await pageToEnd({ maxResults: 25 })
        expect(pages).toHaveLength(17)
        expect(calls).toHaveLength(15 * 20 + 2)
        expect(pages.every((page, i) => page.truncated === (i < pages.length - 1))).toBe(true)
        expect(pages.flatMap((page) => page.tasks.map((t) => t.id))).toEqual(tasks.map((t) => t.id))
        expect(pages.at(-1)?.next_page_token).toBe('#END')
    })

    it('a list slower than the 120 s budget returns what it read with truncated true and a real token, and the next call picks up there', async () => {
        fake.msPerRequest = 50_000
        seed({ count: 450 })
        const first = await find({})
        expect(calls).toHaveLength(3)
        expect(first.count).toBe(300)
        expect(first.truncated).toBe(true)
        expect(first.next_page_token).toBe('300')
        const second = await find({ pageToken: first.next_page_token })
        expect(second.tasks.map((t) => t.id)).toEqual(tasks.slice(300).map((t) => t.id))
        expect(second).toMatchObject({ count: 150, truncated: false, next_page_token: '#END' })
    })

    it('always reads the first page, even when that request alone takes longer than the budget', async () => {
        fake.msPerRequest = 200_000
        seed({ count: 150 })
        const first = await find({})
        expect(calls).toHaveLength(1)
        expect(first).toMatchObject({ count: 100, truncated: true, next_page_token: '100' })
    })

    it('never reports #END when it stops early', async () => {
        fake.emptyPagesBefore = 40
        seed({ count: 5 })
        const first = await find({})
        expect(first.truncated).toBe(true)
        expect(first.next_page_token).not.toBe('#END')
        expect(first.next_page_token).toBe('e20')
    })

    it('a later page that times out returns the pages read with truncated true and its token, and the next call reads on', async () => {
        seed({ count: 250 })
        fake.timeoutOnToken = '200'
        const first = await find({})
        expect(first).toMatchObject({ count: 200, truncated: true, next_page_token: '200' })
        expect(first.tasks.map((t) => t.id)).toEqual(tasks.slice(0, 200).map((t) => t.id))
        fake.timeoutOnToken = undefined
        const second = await find({ pageToken: first.next_page_token })
        expect(second.tasks.map((t) => t.id)).toEqual(tasks.slice(200).map((t) => t.id))
        expect(second).toMatchObject({ count: 50, truncated: false, next_page_token: '#END' })
    })

    it('a first page that times out fails with a message that names Google Tasks and the wait', async () => {
        seed({ count: 10 })
        fake.timeoutOnToken = ''
        await expect(find({})).rejects.toThrow('Google Tasks did not answer within 20 seconds. Try again.')
    })

    it.each([401, 503])('a later page that answers %s still fails the run, with no truncated page', async (status) => {
        seed({ count: 250 })
        fake.failOnToken = { token: '200', status }
        await expect(find({})).rejects.toMatchObject({ response: { status } })
    })

    it.each([0, -5, 0.5])('Max Results %s behaves like an empty Max Results', async (maxResults) => {
        seed({ count: 120 })
        const empty = await find({})
        const result = await find({ maxResults })
        expect(result).toEqual(empty)
        expect(result).toMatchObject({ count: 120, truncated: false, next_page_token: '#END' })
    })
})
