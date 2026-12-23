import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMockActionContext, createMockPollingTriggerContext } from '../../../framework/src/lib/test'
import { AppConnectionType, AppConnectionValueForAuthProperty, TriggerStrategy } from '@activepieces/pieces-framework'
import { googleTasksAuth } from '../src/lib/auth'
import { newTaskTrigger } from '../src/lib/triggers/new-task'

type FakeTask = { kind: 'tasks#task', id: string, title: string, status: 'needsAction', updated: string, assigned?: boolean }

const lists = new Map<string, FakeTask[]>()
const calls: URL[] = []
const storeData = new Map<string, string>()
const T0 = Date.parse('2026-09-01T10:00:00.000Z')
const min = (n: number) => T0 + n * 60_000
const iso = (ms: number) => new Date(ms).toISOString()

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

function tasksOf({ list }: { list: string }): FakeTask[] {
    const existing = lists.get(list)
    if (existing) return existing
    const created: FakeTask[] = []
    lists.set(list, created)
    return created
}

function addTask({ id, at, list = 'list-1', assigned = false }: { id: string, at: number, list?: string, assigned?: boolean }): void {
    tasksOf({ list }).unshift({ kind: 'tasks#task', id, title: id, status: 'needsAction', updated: iso(at), ...(assigned ? { assigned } : {}) })
}

function installFetch(): void {
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
        const url = new URL(typeof input === 'string' || input instanceof URL ? String(input) : input.url)
        calls.push(url)
        const match = /^\/tasks\/v1\/lists\/([^/]+)\/tasks$/.exec(url.pathname)
        if (url.host !== 'tasks.googleapis.com' || !match) throw new Error(`unexpected request ${url}`)
        const p = url.searchParams
        const maxResults = Math.min(Number(p.get('maxResults') ?? '20'), 100)
        const start = Number(p.get('pageToken') ?? '0')
        const updatedMin = p.get('updatedMin')
        const visible = tasksOf({ list: decodeURIComponent(match[1]) }).filter((t) =>
            (p.get('showAssigned') === 'true' || t.assigned !== true)
            && (updatedMin === null || Date.parse(t.updated) >= Date.parse(updatedMin)))
        const page = visible.slice(start, start + maxResults)
        const next = start + maxResults < visible.length ? String(start + maxResults) : undefined
        return new Response(
            JSON.stringify({ kind: 'tasks#tasks', etag: 'e', items: page.map((t) => ({ ...t })), ...(next ? { nextPageToken: next } : {}) }),
            { status: 200, headers: { 'content-type': 'application/json' } },
        )
    }))
}

function ctx({ runOn, includeAssigned, isRepublish, list = 'list-1' }: { runOn: string, includeAssigned: boolean | 'missing', isRepublish?: boolean, list?: string }) {
    const propsValue = { tasks_list: list, run_on: runOn, include_assigned: includeAssigned === true, info: undefined }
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

function stripToMainShape(): void {
    const stored = JSON.parse(storeData.get('new_task_state') ?? '{}')
    Reflect.deleteProperty(stored, 'assigned')
    storeData.set('new_task_state', JSON.stringify(stored))
}

const trigger = pollingTrigger()
const ids = (events: unknown[]) => events.map((e) => (typeof e === 'object' && e !== null ? String(Reflect.get(e, 'id')) : ''))
const modes = ['new_only', 'new_and_edited']

describe('New Task keeps its state when an upgrade republish only adds an unticked Include assigned box', () => {
    beforeEach(() => {
        storeData.clear(); lists.clear(); calls.length = 0; installFetch()
        vi.useFakeTimers({ toFake: ['Date'] })
        addTask({ id: 'old-plain', at: Date.parse('2026-08-01T09:00:00.000Z') })
        addTask({ id: 'old-assigned', at: Date.parse('2026-08-01T09:00:00.000Z'), assigned: true })
        addTask({ id: 'other-old', at: Date.parse('2026-08-01T09:00:00.000Z'), list: 'list-2' })
    })
    afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

    it.each(modes)('a 0.8.7 state with no assigned key survives the upgrade republish and the gap task fires once (Run on = %s)', async (runOn) => {
        vi.setSystemTime(min(0))
        await trigger.onEnable(ctx({ runOn, includeAssigned: 'missing' }))
        stripToMainShape()
        vi.setSystemTime(min(5))
        expect(await trigger.run(ctx({ runOn, includeAssigned: 'missing' }))).toEqual([])
        stripToMainShape()
        addTask({ id: 'gap', at: min(6) })
        vi.setSystemTime(min(8))
        calls.length = 0
        await trigger.onEnable(ctx({ runOn, includeAssigned: false, isRepublish: false }))
        expect(calls).toEqual([])
        vi.setSystemTime(min(10))
        expect(ids(await trigger.run(ctx({ runOn, includeAssigned: false })))).toEqual(['gap'])
        vi.setSystemTime(min(15))
        expect(await trigger.run(ctx({ runOn, includeAssigned: false }))).toEqual([])
        vi.setSystemTime(min(20))
        expect(await trigger.run(ctx({ runOn, includeAssigned: false }))).toEqual([])
    })

    it.each(modes)('a state saved by this version with the key unset survives a changed-input republish that leaves the box off (Run on = %s)', async (runOn) => {
        vi.setSystemTime(min(0))
        await trigger.onEnable(ctx({ runOn, includeAssigned: 'missing' }))
        vi.setSystemTime(min(5))
        expect(await trigger.run(ctx({ runOn, includeAssigned: 'missing' }))).toEqual([])
        addTask({ id: 'gap', at: min(6) })
        vi.setSystemTime(min(8))
        await trigger.onEnable(ctx({ runOn, includeAssigned: false, isRepublish: false }))
        vi.setSystemTime(min(10))
        expect(ids(await trigger.run(ctx({ runOn, includeAssigned: false })))).toEqual(['gap'])
        vi.setSystemTime(min(15))
        expect(await trigger.run(ctx({ runOn, includeAssigned: false }))).toEqual([])
    })

    it.each(modes)('ticking the box re-baselines: tasks from before never fire, a new assigned task fires once (Run on = %s)', async (runOn) => {
        vi.setSystemTime(min(0))
        await trigger.onEnable(ctx({ runOn, includeAssigned: 'missing' }))
        stripToMainShape()
        vi.setSystemTime(min(5))
        expect(await trigger.run(ctx({ runOn, includeAssigned: 'missing' }))).toEqual([])
        addTask({ id: 'assigned-before-tick', at: min(6), assigned: true })
        vi.setSystemTime(min(8))
        calls.length = 0
        await trigger.onEnable(ctx({ runOn, includeAssigned: true, isRepublish: false }))
        vi.setSystemTime(min(10))
        expect(await trigger.run(ctx({ runOn, includeAssigned: true }))).toEqual([])
        addTask({ id: 'assigned-after-tick', at: min(11), assigned: true })
        vi.setSystemTime(min(15))
        expect(ids(await trigger.run(ctx({ runOn, includeAssigned: true })))).toEqual(['assigned-after-tick'])
        vi.setSystemTime(min(20))
        expect(await trigger.run(ctx({ runOn, includeAssigned: true }))).toEqual([])
        expect(calls.length).toBeGreaterThan(0)
        expect(calls.every((c) => c.searchParams.get('showAssigned') === 'true')).toBe(true)
    })

    it.each(modes)('changing the list re-baselines on the new list: its old tasks never fire, a new one fires once (Run on = %s)', async (runOn) => {
        vi.setSystemTime(min(0))
        await trigger.onEnable(ctx({ runOn, includeAssigned: false }))
        vi.setSystemTime(min(5))
        expect(await trigger.run(ctx({ runOn, includeAssigned: false }))).toEqual([])
        addTask({ id: 'list-1-gap', at: min(6) })
        vi.setSystemTime(min(8))
        await trigger.onEnable(ctx({ runOn, includeAssigned: false, isRepublish: false, list: 'list-2' }))
        vi.setSystemTime(min(10))
        expect(await trigger.run(ctx({ runOn, includeAssigned: false, list: 'list-2' }))).toEqual([])
        addTask({ id: 'list-2-new', at: min(11), list: 'list-2' })
        vi.setSystemTime(min(15))
        expect(ids(await trigger.run(ctx({ runOn, includeAssigned: false, list: 'list-2' })))).toEqual(['list-2-new'])
        vi.setSystemTime(min(20))
        expect(await trigger.run(ctx({ runOn, includeAssigned: false, list: 'list-2' }))).toEqual([])
    })

    it('changing Run on re-baselines: a task added before the change does not fire in the new mode', async () => {
        vi.setSystemTime(min(0))
        await trigger.onEnable(ctx({ runOn: 'new_and_edited', includeAssigned: false }))
        vi.setSystemTime(min(5))
        expect(await trigger.run(ctx({ runOn: 'new_and_edited', includeAssigned: false }))).toEqual([])
        addTask({ id: 'before-switch', at: min(6) })
        vi.setSystemTime(min(8))
        await trigger.onEnable(ctx({ runOn: 'new_only', includeAssigned: false, isRepublish: false }))
        vi.setSystemTime(min(10))
        expect(await trigger.run(ctx({ runOn: 'new_only', includeAssigned: false }))).toEqual([])
        addTask({ id: 'after-switch', at: min(11) })
        vi.setSystemTime(min(15))
        expect(ids(await trigger.run(ctx({ runOn: 'new_only', includeAssigned: false })))).toEqual(['after-switch'])
    })

    it.each(modes)('publishing a turned-off flow starts from now: a task added while off never fires (Run on = %s)', async (runOn) => {
        vi.setSystemTime(min(0))
        await trigger.onEnable(ctx({ runOn, includeAssigned: false }))
        vi.setSystemTime(min(5))
        expect(await trigger.run(ctx({ runOn, includeAssigned: false }))).toEqual([])
        vi.setSystemTime(min(6))
        await trigger.onDisable(ctx({ runOn, includeAssigned: false }))
        addTask({ id: 'while-off', at: min(7) })
        vi.setSystemTime(min(30))
        await trigger.onEnable(ctx({ runOn, includeAssigned: false, isRepublish: false }))
        vi.setSystemTime(min(31))
        expect(await trigger.run(ctx({ runOn, includeAssigned: false }))).toEqual([])
        addTask({ id: 'after-publish', at: min(32) })
        vi.setSystemTime(min(35))
        expect(ids(await trigger.run(ctx({ runOn, includeAssigned: false })))).toEqual(['after-publish'])
        vi.setSystemTime(min(40))
        expect(await trigger.run(ctx({ runOn, includeAssigned: false }))).toEqual([])
    })

    it('a publish that fails after the flow was turned off still starts from now on the next try', async () => {
        vi.setSystemTime(min(0))
        await trigger.onEnable(ctx({ runOn: 'new_only', includeAssigned: false }))
        vi.setSystemTime(min(5))
        expect(await trigger.run(ctx({ runOn: 'new_only', includeAssigned: false }))).toEqual([])
        await trigger.onDisable(ctx({ runOn: 'new_only', includeAssigned: false }))
        addTask({ id: 'while-off', at: min(7) })
        vi.setSystemTime(min(30))
        vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { code: 401, message: 'Invalid Credentials' } }), { status: 401, headers: { 'content-type': 'application/json' } })))
        await expect(trigger.onEnable(ctx({ runOn: 'new_only', includeAssigned: true, isRepublish: false }))).rejects.toThrow()
        installFetch()
        vi.setSystemTime(min(31))
        await trigger.onEnable(ctx({ runOn: 'new_only', includeAssigned: false, isRepublish: false }))
        vi.setSystemTime(min(32))
        expect(await trigger.run(ctx({ runOn: 'new_only', includeAssigned: false }))).toEqual([])
        addTask({ id: 'after-publish', at: min(33) })
        vi.setSystemTime(min(35))
        expect(ids(await trigger.run(ctx({ runOn: 'new_only', includeAssigned: false })))).toEqual(['after-publish'])
    })

    it.each(modes)('a changed-input republish of a live flow disables with isRepublish false and keeps the state (Run on = %s)', async (runOn) => {
        vi.setSystemTime(min(0))
        await trigger.onEnable(ctx({ runOn, includeAssigned: 'missing' }))
        vi.setSystemTime(min(5))
        expect(await trigger.run(ctx({ runOn, includeAssigned: 'missing' }))).toEqual([])
        addTask({ id: 'gap', at: min(6) })
        vi.setSystemTime(min(8))
        await trigger.onDisable(ctx({ runOn, includeAssigned: 'missing', isRepublish: false }))
        calls.length = 0
        await trigger.onEnable(ctx({ runOn, includeAssigned: false, isRepublish: false }))
        expect(calls).toEqual([])
        vi.setSystemTime(min(10))
        expect(ids(await trigger.run(ctx({ runOn, includeAssigned: false })))).toEqual(['gap'])
        vi.setSystemTime(min(15))
        expect(await trigger.run(ctx({ runOn, includeAssigned: false }))).toEqual([])
    })

    it.each(modes)('a flow published as disabled and published enabled later starts from now (Run on = %s)', async (runOn) => {
        vi.setSystemTime(min(0))
        await trigger.onEnable(ctx({ runOn, includeAssigned: false }))
        vi.setSystemTime(min(5))
        expect(await trigger.run(ctx({ runOn, includeAssigned: false }))).toEqual([])
        vi.setSystemTime(min(6))
        await trigger.onDisable(ctx({ runOn, includeAssigned: false, isRepublish: false }))
        addTask({ id: 'while-disabled', at: min(7) })
        vi.setSystemTime(min(60))
        await trigger.onEnable(ctx({ runOn, includeAssigned: false, isRepublish: false }))
        vi.setSystemTime(min(61))
        expect(await trigger.run(ctx({ runOn, includeAssigned: false }))).toEqual([])
        addTask({ id: 'after-publish', at: min(62) })
        vi.setSystemTime(min(65))
        expect(ids(await trigger.run(ctx({ runOn, includeAssigned: false })))).toEqual(['after-publish'])
    })

    it.each(modes)('turning the flow off and on still starts from now (Run on = %s)', async (runOn) => {
        vi.setSystemTime(min(0))
        await trigger.onEnable(ctx({ runOn, includeAssigned: false }))
        vi.setSystemTime(min(5))
        expect(await trigger.run(ctx({ runOn, includeAssigned: false }))).toEqual([])
        addTask({ id: 'while-off', at: min(6) })
        vi.setSystemTime(min(8))
        await trigger.onDisable(ctx({ runOn, includeAssigned: false }))
        await trigger.onEnable(ctx({ runOn, includeAssigned: false }))
        vi.setSystemTime(min(10))
        expect(await trigger.run(ctx({ runOn, includeAssigned: false }))).toEqual([])
    })
})
