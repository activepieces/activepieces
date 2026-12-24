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
    { name: 'mapped id with surrounding whitespace', list: ' MTIzNDU2Nzg5\t', task: 'dGFzay0x_AB-c \n', listPart: 'MTIzNDU2Nzg5', taskPart: 'dGFzay0x_AB-c' },
]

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
        await googleTasksGetTaskAction.run({ ...createMockActionContext<typeof googleTasksGetTaskAction.props>({ propsValue: { tasks_list: list, task_id: task } }), auth })
        await googleTasksUpdateTaskAction.run({ ...createMockActionContext<typeof googleTasksUpdateTaskAction.props>({ propsValue: { tasks_list: list, task_id: task, title: 'T' } }), auth })
        await googleTasksCompleteTaskAction.run({ ...createMockActionContext<typeof googleTasksCompleteTaskAction.props>({ propsValue: { tasks_list: list, task_id: task } }), auth })
        await googleTasksDeleteTaskAction.run({ ...createMockActionContext<typeof googleTasksDeleteTaskAction.props>({ propsValue: { tasks_list: list, task_id: task } }), auth })
        await googleTasksMoveTaskAction.run({ ...createMockActionContext<typeof googleTasksMoveTaskAction.props>({ propsValue: { tasks_list: list, task_id: task } }), auth })
        expect(urls.map((u) => u.split('?')[0])).toEqual([taskUrl, taskUrl, taskUrl, taskUrl, `${taskUrl}/move`])
    })

    it.each(cases)('list endpoints ($name)', async ({ list, listPart }) => {
        const listUrl = `https://tasks.googleapis.com/tasks/v1/lists/${listPart}`
        await googleTasksCreateTaskAction.run({ ...createMockActionContext<typeof googleTasksCreateTaskAction.props>({ propsValue: { tasks_list: list, title: 'T' } }), auth })
        await googleTasksAddNewTaskAction.run({ ...createMockActionContext<typeof googleTasksAddNewTaskAction.props>({ propsValue: { tasks_list: list, title: 'T', completed: false } }), auth })
        await googleTasksFindTasksAction.run({ ...createMockActionContext<typeof googleTasksFindTasksAction.props>({ propsValue: { tasks_list: list, show_completed: true, show_hidden: false } }), auth })
        await googleTasksClearCompletedTasksAction.run({ ...createMockActionContext<typeof googleTasksClearCompletedTasksAction.props>({ propsValue: { tasks_list: list } }), auth })
        expect(urls.map((u) => u.split('?')[0])).toEqual([`${listUrl}/tasks`, `${listUrl}/tasks`, `${listUrl}/tasks`, `${listUrl}/clear`])
    })
    it('trims parent, previous and destination ids sent as query values', async () => {
        await googleTasksCreateTaskAction.run({ ...createMockActionContext<typeof googleTasksCreateTaskAction.props>({ propsValue: { tasks_list: 'l1', title: 'T', parent_task_id: ' p1\n', previous_task_id: 'v1 ' } }), auth })
        await googleTasksMoveTaskAction.run({ ...createMockActionContext<typeof googleTasksMoveTaskAction.props>({ propsValue: { tasks_list: 'l1', task_id: 't1', parent_task_id: '\tp2', previous_task_id: 'v2\n', destination_tasklist_id: ' l2 ' } }), auth })
        await googleTasksCreateTaskAction.run({ ...createMockActionContext<typeof googleTasksCreateTaskAction.props>({ propsValue: { tasks_list: 'l1', title: 'T', parent_task_id: '  ' } }), auth })
        const queries = urls.map((u) => Object.fromEntries(new URL(u).searchParams))
        expect(queries).toEqual([
            { parent: 'p1', previous: 'v1' },
            { parent: 'p2', previous: 'v2', destinationTasklist: 'l2' },
            {},
        ])
    })
})
