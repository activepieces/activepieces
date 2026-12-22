import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMockActionContext } from '../../../framework/src/lib/test'
import { AppConnectionType, AppConnectionValueForAuthProperty } from '@activepieces/pieces-framework'
import { googleTasksAuth } from '../src/lib/auth'
import { googleTasksGetTaskAction } from '../src/lib/actions/get-task'
import { googleTasksUpdateTaskAction } from '../src/lib/actions/update-task'
import { googleTasksCompleteTaskAction } from '../src/lib/actions/complete-task'
import { googleTasksDeleteTaskAction } from '../src/lib/actions/delete-task'
import { googleTasksMoveTaskAction } from '../src/lib/actions/move-task'
import { googleTasksCreateTaskAction } from '../src/lib/actions/create-task'
import { googleTasksAddNewTaskAction } from '../src/lib/actions/new-task'
import { googleTasksFindTasksAction } from '../src/lib/actions/find-tasks'
import { googleTasksClearCompletedTasksAction } from '../src/lib/actions/clear-completed-tasks'

const urls: string[] = []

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

const cases: { name: string, list: string, task: string, listPart: string, taskPart: string }[] = [
    { name: 'slash', list: 'l/1', task: 'x/y', listPart: 'l%2F1', taskPart: 'x%2Fy' },
    { name: 'question mark', list: 'l?1', task: 'x?y=1', listPart: 'l%3F1', taskPart: 'x%3Fy%3D1' },
    { name: 'hash', list: 'l#1', task: 'x#y', listPart: 'l%231', taskPart: 'x%23y' },
    { name: 'normal id', list: 'MTIzNDU2Nzg5', task: 'dGFzay0x_AB-c', listPart: 'MTIzNDU2Nzg5', taskPart: 'dGFzay0x_AB-c' },
]

async function runAction({ action, propsValue }: { action: { run: (ctx: never) => Promise<unknown> }, propsValue: Record<string, unknown> }): Promise<void> {
    await action.run({ ...createMockActionContext({ propsValue }), auth } as never)
}

describe('task list and task ids are URL-encoded in every request path', () => {
    beforeEach(() => {
        urls.length = 0
        vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
            urls.push(typeof input === 'string' || input instanceof URL ? String(input) : input.url)
            return new Response(JSON.stringify({ kind: 'tasks#task', id: 'r', title: 'r', status: 'needsAction', items: [] }), { status: 200, headers: { 'content-type': 'application/json' } })
        }))
    })
    afterEach(() => { vi.unstubAllGlobals() })

    it.each(cases)('task endpoints ($name)', async ({ list, task, listPart, taskPart }) => {
        const taskUrl = `https://tasks.googleapis.com/tasks/v1/lists/${listPart}/tasks/${taskPart}`
        await runAction({ action: googleTasksGetTaskAction, propsValue: { tasks_list: list, task_id: task } })
        await runAction({ action: googleTasksUpdateTaskAction, propsValue: { tasks_list: list, task_id: task, title: 'T' } })
        await runAction({ action: googleTasksCompleteTaskAction, propsValue: { tasks_list: list, task_id: task } })
        await runAction({ action: googleTasksDeleteTaskAction, propsValue: { tasks_list: list, task_id: task } })
        await runAction({ action: googleTasksMoveTaskAction, propsValue: { tasks_list: list, task_id: task } })
        expect(urls.map((u) => u.split('?')[0])).toEqual([taskUrl, taskUrl, taskUrl, taskUrl, `${taskUrl}/move`])
    })

    it.each(cases)('list endpoints ($name)', async ({ list, listPart }) => {
        const listUrl = `https://tasks.googleapis.com/tasks/v1/lists/${listPart}`
        await runAction({ action: googleTasksCreateTaskAction, propsValue: { tasks_list: list, title: 'T' } })
        await runAction({ action: googleTasksAddNewTaskAction, propsValue: { tasks_list: list, title: 'T', completed: false } })
        await runAction({ action: googleTasksFindTasksAction, propsValue: { tasks_list: list, show_completed: true, show_hidden: false } })
        await runAction({ action: googleTasksClearCompletedTasksAction, propsValue: { tasks_list: list } })
        expect(urls.map((u) => u.split('?')[0])).toEqual([`${listUrl}/tasks`, `${listUrl}/tasks`, `${listUrl}/tasks`, `${listUrl}/clear`])
    })
})
