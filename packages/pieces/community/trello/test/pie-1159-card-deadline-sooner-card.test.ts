import { afterEach, describe, expect, it, vi } from 'vitest'
import { httpClient } from '@activepieces/pieces-common'
import { AppConnectionType, TriggerStrategy } from '@activepieces/pieces-framework'
import '../src'
import { deadlineTrigger as importedTrigger } from '../src/lib/triggers/deadline'

const T0 = Date.UTC(2026, 9, 20, 9, 0, 0)
const MIN = 60_000
const HOUR = 60 * MIN

type PollingTrigger = Extract<typeof importedTrigger, { type: TriggerStrategy.POLLING }>
type PollingContext = Parameters<PollingTrigger['run']>[0]

function pollingTrigger(): PollingTrigger {
  if (importedTrigger.type === TriggerStrategy.POLLING) {
    return importedTrigger
  }
  throw new Error('deadline must be a polling trigger')
}

const deadlineTrigger = pollingTrigger()

function isShape<T>(value: unknown): value is T {
    return value !== undefined
}

function idOf(value: unknown): string {
    return typeof value === 'object' && value !== null && 'id' in value && typeof value.id === 'string' ? value.id : ''
}

function makeContext(): PollingContext {
    const data = new Map<string, string>()
    return {
        auth: { type: AppConnectionType.BASIC_AUTH, username: 'api-key', password: 'token' },
        propsValue: { board_id: 'board1', list_id_opt: undefined, time_before_due: 24, time_unit: 'hours' },
        store: {
            put: async <T>(k: string, v: T) => { data.set(k, JSON.stringify(v)); return v },
            get: async <T>(k: string): Promise<T | null> => {
                const raw = data.get(k)
                if (raw === undefined) {
                    return null
                }
                const parsed: unknown = JSON.parse(raw)
                return isShape<T>(parsed) ? parsed : null
            },
            delete: async (k: string) => { data.delete(k) },
        },
        flows: {
            list: async () => ({ data: [], next: null, previous: null }),
            current: { id: 'test-flow-id', version: { id: 'test-flow-version-id' } },
        },
        step: { name: 'test-step' },
        project: { id: 'test-project-id', externalId: async () => undefined },
        connections: { get: async () => null },
        server: { apiUrl: 'http://localhost:3000', publicUrl: 'http://localhost:4200', token: 'test-token' },
        setSchedule: () => undefined,
        files: { write: async () => 'https://files.test/x', upload: async () => ({ id: 'x', url: 'https://files.test/x' }) },
    }
}

afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
})

describe('C0168 Trello Card Deadline', () => {
    it('fires for a new card due sooner than a card already reported', async () => {
        vi.useFakeTimers({ toFake: ['Date'] })
        const cards: { id: string, name: string, due: string, dueComplete: boolean }[] = []
        vi.spyOn(httpClient, 'sendRequest').mockImplementation(async () => {
            const response = { status: 200, headers: {}, body: cards.map((c) => ({ ...c })) }
            if (!isShape<Awaited<ReturnType<typeof httpClient.sendRequest>>>(response)) {
                throw new Error('unreachable')
            }
            return response
        })
        const ctx = makeContext()
        const ids = (r: unknown[]) => r.map(idOf)

        vi.setSystemTime(T0)
        await deadlineTrigger.onEnable(ctx)
        cards.push({ id: 'A', name: 'Report', due: new Date(T0 + 23 * HOUR).toISOString(), dueComplete: false })

        vi.setSystemTime(T0 + 5 * MIN)
        const poll1 = ids(await deadlineTrigger.run(ctx))

        vi.setSystemTime(T0 + 60 * MIN)
        cards.push({ id: 'B', name: 'Call client', due: new Date(T0 + 6 * HOUR).toISOString(), dueComplete: false })

        vi.setSystemTime(T0 + 65 * MIN)
        const poll2 = ids(await deadlineTrigger.run(ctx))

        vi.setSystemTime(T0 + 70 * MIN)
        const poll3 = ids(await deadlineTrigger.run(ctx))

        const observed = { poll1, poll2, poll3 }
        console.log('C0168 observed', JSON.stringify(observed))
        expect(observed).toEqual({ poll1: ['A'], poll2: ['B'], poll3: [] })
    })
})
