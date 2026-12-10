import { Store } from '@activepieces/pieces-framework'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../src/index'
import { newCaseAttachment } from '../src/lib/trigger/new-case-attachment'
import { newContact } from '../src/lib/trigger/new-contact'
import { idsOf, pollingTrigger } from './support/context'
import { advance, fakeSalesforce, hookContext, memoryStore, resetFakeSalesforce, sfDate, table } from './support/fake-salesforce'

const contact = pollingTrigger(newContact)
const attachment = pollingTrigger(newCaseAttachment)

function addContacts({ count, at, spacingMs }: { count: number, at: number, spacingMs: number }): string[] {
    return Array.from({ length: count }, (_, i) => {
        const id = `003C${String(table({ name: 'Contact' }).length).padStart(14, '0')}`
        const stamp = sfDate({ ms: at + i * spacingMs })
        table({ name: 'Contact' }).push({ Id: id, CreatedDate: stamp, LastModifiedDate: stamp, SystemModstamp: stamp })
        return id
    })
}

async function snapshot({ store }: { store: Store }) {
    return {
        lastPoll: await store.get<number>('lastPoll'),
        scannedThrough: await store.get<number>('scannedThrough'),
        pollCursors: await store.get<Record<string, unknown>>('pollCursors'),
    }
}

async function enableContact(): Promise<{ store: Store, run: () => Promise<string[]> }> {
    const store = memoryStore()
    const ctx = () => hookContext<typeof newContact.props>({ store, propsValue: {} })
    await contact.onEnable(ctx())
    advance({ ms: 1000 })
    return { store, run: async () => idsOf({ rows: await contact.run(ctx()) }) }
}

function afterTimeUp({ when, ms = 46_000 }: { when: (params: { q: string, count: number }) => boolean, ms?: number }) {
    let fired = false
    fakeSalesforce.onRequest = (params) => {
        if (!fired && when(params)) {
            fired = true
            advance({ ms })
        }
        return 'json'
    }
}

beforeEach(() => {
    resetFakeSalesforce()
    for (const name of ['Contact', 'Attachment', 'ContentVersion', 'ContentDocument', 'ContentDocumentLink', 'Case']) table({ name })
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})

afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
})

describe('a query response without records', () => {
    it('fails the poll, keeps every cursor and delivers the rows on the next poll', async () => {
        const { store, run } = await enableContact()
        const added = addContacts({ count: 3, at: fakeSalesforce.clock + 1000, spacingMs: 1000 })
        advance({ ms: 60_000 })
        const before = await snapshot({ store })
        fakeSalesforce.onRequest = () => 'text'
        await expect(run()).rejects.toThrow(/without records/)
        expect(await snapshot({ store })).toEqual(before)
        fakeSalesforce.onRequest = undefined
        expect(await run()).toEqual(added)
        expect(await run()).toEqual([])
    })

    it('fails mid-drain without moving the drain cursor, then finishes the second exactly once', async () => {
        const { store, run } = await enableContact()
        const added = addContacts({ count: 5_000, at: fakeSalesforce.clock + 5_000, spacingMs: 0 })
        advance({ ms: 60_000 })
        const first = await run()
        expect(first).toHaveLength(2_000)
        const before = await snapshot({ store })
        fakeSalesforce.onRequest = () => 'text'
        advance({ ms: 60_000 })
        await expect(run()).rejects.toThrow(/without records/)
        expect(await snapshot({ store })).toEqual(before)
        fakeSalesforce.onRequest = undefined
        const rest: string[] = []
        for (let p = 0; p < 4; p++) {
            advance({ ms: 60_000 })
            rest.push(...(await run()))
        }
        const emitted = [...first, ...rest]
        expect(emitted).toHaveLength(added.length)
        expect(new Set(emitted)).toEqual(new Set(added))
    }, 30_000)
})

describe('the poll deadline', () => {
    it('stops paging near the deadline, emits only whole seconds read and delivers the rest next poll', async () => {
        fakeSalesforce.batchSize = 2
        const { store, run } = await enableContact()
        const added = addContacts({ count: 6, at: fakeSalesforce.clock + 1000, spacingMs: 1000 })
        advance({ ms: 60_000 })
        afterTimeUp({ when: ({ count }) => count === 1, ms: 31_000 })
        const first = await run()
        expect(first).toEqual(added.slice(0, 1))
        expect(await store.get<number>('scannedThrough')).toBe(Date.parse(String(table({ name: 'Contact' })[1]['CreatedDate']).replace('+0000', 'Z')))
        fakeSalesforce.onRequest = undefined
        advance({ ms: 60_000 })
        expect(await run()).toEqual(added.slice(1))
        expect(await run()).toEqual([])
    })

    it('fails a drain whose pages run past the deadline without moving any cursor', async () => {
        fakeSalesforce.batchSize = 1_000
        const { store, run } = await enableContact()
        const added = addContacts({ count: 5_000, at: fakeSalesforce.clock + 5_000, spacingMs: 0 })
        advance({ ms: 60_000 })
        const before = await snapshot({ store })
        afterTimeUp({ when: ({ q }) => q.includes('CreatedDate = ') })
        await expect(run()).rejects.toThrow(/deadline/)
        expect(await snapshot({ store })).toEqual(before)
        fakeSalesforce.onRequest = undefined
        const emitted: string[] = []
        for (let p = 0; p < 4; p++) {
            advance({ ms: 60_000 })
            emitted.push(...(await run()))
        }
        expect(emitted).toHaveLength(added.length)
        expect(new Set(emitted)).toEqual(new Set(added))
    })

    it('stops between record chunks at the deadline without moving any cursor', async () => {
        const { store, run } = await enableContact()
        const added = addContacts({ count: 450, at: fakeSalesforce.clock + 1000, spacingMs: 100 })
        advance({ ms: 120_000 })
        const before = await snapshot({ store })
        afterTimeUp({ when: ({ q }) => q.startsWith('SELECT FIELDS(ALL)') })
        await expect(run()).rejects.toThrow(/deadline/)
        expect(await snapshot({ store })).toEqual(before)
        fakeSalesforce.onRequest = undefined
        expect(await run()).toEqual(added)
        expect(await run()).toEqual([])
    })

    it('sends no request once the time is up and keeps every cursor of a multi-scan trigger', async () => {
        const store = memoryStore()
        const ctx = () => hookContext<typeof newCaseAttachment.props>({ store, propsValue: {} })
        await attachment.onEnable(ctx())
        advance({ ms: 1000 })
        const at = sfDate({ ms: fakeSalesforce.clock + 1000 })
        table({ name: 'Attachment' }).push({ Id: '00P000000000000001', ParentId: '500000000000001AAA', Name: 'a.png', CreatedDate: at, LastModifiedDate: at, SystemModstamp: at, Parent: { Type: 'Case' } })
        advance({ ms: 60_000 })
        const before = await snapshot({ store })
        afterTimeUp({ when: ({ q }) => q.startsWith('SELECT FIELDS(ALL) FROM Attachment') })
        const sent = fakeSalesforce.queries.length
        await expect(attachment.run(ctx())).rejects.toThrow(/deadline/)
        expect(fakeSalesforce.queries.slice(sent).some((q) => q.includes('ContentVersion'))).toBe(false)
        expect(await snapshot({ store })).toEqual(before)
        fakeSalesforce.onRequest = undefined
        expect(idsOf({ rows: await attachment.run(ctx()) })).toEqual(['00P000000000000001'])
    })
})

describe('a second of exactly 2,000 rows beyond a cut', () => {
    it('finishes the drain in the poll that reads the last row', async () => {
        const { run } = await enableContact()
        const second = fakeSalesforce.clock + 5_000
        const added = addContacts({ count: 2_000, at: second, spacingMs: 0 })
        const later = addContacts({ count: 1, at: second + 1_000, spacingMs: 0 })
        advance({ ms: 60_000 })
        expect(new Set(await run())).toEqual(new Set(added))
        advance({ ms: 60_000 })
        expect(await run()).toEqual(later)
    })
})
