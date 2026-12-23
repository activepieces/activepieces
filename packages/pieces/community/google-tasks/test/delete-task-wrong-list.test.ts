import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMockActionContext } from '../../../framework/src/lib/test'
import { AppConnectionType, AppConnectionValueForAuthProperty } from '@activepieces/pieces-framework'
import { googleTasksAuth } from '../src/lib/auth'
import { googleTasksDeleteTaskAction } from '../src/lib/actions/delete-task'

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

const lists = new Map<string, Set<string>>()
const requests: { method: string, path: string }[] = []
const vendor = { listGetStatus: 0 }

function reply({ status, body }: { status: number, body?: unknown }): Response {
    return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

function installFetch(): void {
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const url = new URL(typeof input === 'string' || input instanceof URL ? String(input) : input.url)
        const method = (init?.method ?? 'GET').toUpperCase()
        requests.push({ method, path: url.pathname })
        const taskMatch = /^\/tasks\/v1\/lists\/([^/]+)\/tasks\/([^/]+)$/.exec(url.pathname)
        if (method === 'DELETE' && taskMatch) {
            const tasks = lists.get(decodeURIComponent(taskMatch[1]))
            const id = decodeURIComponent(taskMatch[2])
            if (!tasks || !tasks.has(id)) return reply({ status: 404, body: { error: { code: 404, message: 'Not Found' } } })
            tasks.delete(id)
            return reply({ status: 204 })
        }
        const listMatch = /^\/tasks\/v1\/users\/@me\/lists\/([^/]+)$/.exec(url.pathname)
        if (method === 'GET' && listMatch) {
            if (vendor.listGetStatus !== 0) return reply({ status: vendor.listGetStatus, body: { error: { code: vendor.listGetStatus } } })
            const id = decodeURIComponent(listMatch[1])
            return lists.has(id)
                ? reply({ status: 200, body: { kind: 'tasks#taskList', id, title: 'List' } })
                : reply({ status: 404, body: { error: { code: 404, message: 'Not Found' } } })
        }
        throw new Error(`unexpected request ${method} ${url}`)
    }))
}

function runDelete({ list, task }: { list: string, task: string }) {
    return googleTasksDeleteTaskAction.run({
        ...createMockActionContext<typeof googleTasksDeleteTaskAction.props>({ propsValue: { tasks_list: list, task_id: task } }),
        auth,
    })
}

describe('Delete Task tells a wrong task list from an already deleted task', () => {
    beforeEach(() => {
        lists.clear(); requests.length = 0; vendor.listGetStatus = 0
        lists.set('list-1', new Set(['task-1']))
        lists.set('l/2', new Set())
        installFetch()
    })
    afterEach(() => { vi.unstubAllGlobals() })

    it('deletes a task without checking the list', async () => {
        expect(await runDelete({ list: 'list-1', task: 'task-1' })).toEqual({ deleted: true, alreadyAbsent: false })
        expect(requests).toEqual([{ method: 'DELETE', path: '/tasks/v1/lists/list-1/tasks/task-1' }])
    })

    it('succeeds twice on one task: the second call finds the list and reports the task already absent', async () => {
        expect(await runDelete({ list: 'list-1', task: 'task-1' })).toEqual({ deleted: true, alreadyAbsent: false })
        expect(await runDelete({ list: 'list-1', task: 'task-1' })).toEqual({ deleted: true, alreadyAbsent: true })
        expect(requests.at(-1)).toEqual({ method: 'GET', path: '/tasks/v1/users/@me/lists/list-1' })
    })

    it('fails with an error naming the list id when the task list does not exist', async () => {
        await expect(runDelete({ list: 'no-such-list', task: 'task-1' })).rejects.toThrow(
            'Task list "no-such-list" was not found in this Google account.',
        )
        expect(requests).toEqual([
            { method: 'DELETE', path: '/tasks/v1/lists/no-such-list/tasks/task-1' },
            { method: 'GET', path: '/tasks/v1/users/@me/lists/no-such-list' },
        ])
    })

    it('URL-encodes the list id in the list check', async () => {
        expect(await runDelete({ list: 'l/2', task: 'gone' })).toEqual({ deleted: true, alreadyAbsent: true })
        expect(requests.at(-1)).toEqual({ method: 'GET', path: '/tasks/v1/users/@me/lists/l%2F2' })
    })

    it('does not report success when the list check itself fails', async () => {
        vendor.listGetStatus = 503
        await expect(runDelete({ list: 'list-1', task: 'gone' })).rejects.toThrow()
    })
    it('trims a padded list id in the list check after a 404', async () => {
        lists.set('list-1', new Set())
        const out = await runDelete({ list: ' list-1\n', task: 'gone' })
        expect(out).toEqual({ deleted: true, alreadyAbsent: true })
        expect(requests).toEqual([
            { method: 'DELETE', path: '/tasks/v1/lists/list-1/tasks/gone' },
            { method: 'GET', path: '/tasks/v1/users/@me/lists/list-1' },
        ])
    })
})
