import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../src/index'
import { pollingTrigger } from './support/context'
import { newCaseAttachment as definition } from '../src/lib/trigger/new-case-attachment'
import { advance, fakeSalesforce, hookContext, memoryStore, resetFakeSalesforce, sfDate, table } from './support/fake-salesforce'

const trigger = pollingTrigger(definition)

const CASE = '500000000000001AAA'

function now() {
    return sfDate({ ms: fakeSalesforce.clock })
}

function addAttachment({ id }: { id: string }) {
    const row = { Id: id, ParentId: CASE, Name: `${id}.png`, ContentType: 'image/png', CreatedDate: now(), LastModifiedDate: now(), SystemModstamp: now(), Parent: { Type: 'Case' } }
    table({ name: 'Attachment' }).push(row)
    return row
}

function touchCase({ id }: { id: string }) {
    const existing = table({ name: 'Case' }).find((row) => row['Id'] === id)
    if (existing) {
        existing['SystemModstamp'] = now()
        return
    }
    table({ name: 'Case' }).push({ Id: id, CreatedDate: now(), SystemModstamp: now() })
}

function addFile({ id, caseId }: { id: string, caseId: string }) {
    table({ name: 'ContentDocument' }).push({ Id: `069${id}`, Title: 'contract', FileExtension: 'pdf' })
    table({ name: 'ContentVersion' }).push({ VersionNumber: '1', Id: `068${id}`, ContentDocumentId: `069${id}`, CreatedDate: now() })
    const link = { Id: id, LinkedEntityId: caseId, ContentDocumentId: `069${id}`, SystemModstamp: now(), Visibility: 'AllUsers' }
    table({ name: 'ContentDocumentLink' }).push(link)
    return link
}

function addVersion({ id, version }: { id: string, version: string }) {
    table({ name: 'ContentVersion' }).push({ VersionNumber: version, Id: `068${id}v${version}`, ContentDocumentId: `069${id}`, CreatedDate: now() })
}

async function poll({ store }: { store: ReturnType<typeof memoryStore> }) {
    advance({ ms: 60_000 })
    return (await trigger.run(hookContext<Props>({ store, propsValue: {} }))).map((row) => String(Reflect.get(Object(row), 'Id')))
}

beforeEach(() => {
    resetFakeSalesforce()
    for (const name of ['Attachment', 'Case', 'ContentDocumentLink', 'ContentDocument', 'ContentVersion']) table({ name })
})

afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
})

describe('New Case Attachment behaviour', () => {
    it('fires once per Attachment and File across polls and across a republish', async () => {
        touchCase({ id: CASE })
        const store = memoryStore()
        await trigger.onEnable(hookContext<Props>({ store, propsValue: {} }))
        expect(await poll({ store })).toEqual([])
        addAttachment({ id: '00P000000000000001' })
        advance({ ms: 1000 })
        addFile({ id: '06A000000000000001', caseId: CASE })
        expect(await poll({ store })).toEqual(['00P000000000000001', '06A000000000000001'])
        expect(await poll({ store })).toEqual([])
        await trigger.onEnable(hookContext<Props>({ store, propsValue: {}, isRepublish: true }))
        expect(await store.get<string[]>('seenFileLinkIds')).toEqual(['06A000000000000001'])
        expect(await poll({ store })).toEqual([])
        addAttachment({ id: '00P000000000000002' })
        expect(await poll({ store })).toEqual(['00P000000000000002'])
    })

    it('does not fire again when an Attachment is renamed or a File is re-shared', async () => {
        touchCase({ id: CASE })
        const store = memoryStore()
        await trigger.onEnable(hookContext<Props>({ store, propsValue: {} }))
        advance({ ms: 1000 })
        const attachment = addAttachment({ id: '00P000000000000001' })
        const link = addFile({ id: '06A000000000000001', caseId: CASE })
        expect(await poll({ store })).toHaveLength(2)
        Object.assign(attachment, { Name: 'renamed.png', LastModifiedDate: now(), SystemModstamp: now() })
        Object.assign(link, { Visibility: 'InternalUsers', SystemModstamp: now() })
        touchCase({ id: CASE })
        expect(await poll({ store })).toEqual([])
    })

    it('finds a File on a Case that changed together with more than 200 other Cases', async () => {
        const store = memoryStore()
        await trigger.onEnable(hookContext<Props>({ store, propsValue: {} }))
        advance({ ms: 1000 })
        fakeSalesforce.batchSize = 100
        for (let i = 0; i < 250; i++) touchCase({ id: `500${String(i).padStart(15, '0')}` })
        addFile({ id: '06A000000000000009', caseId: `500${String(249).padStart(15, '0')}` })
        expect(await poll({ store })).toEqual(['06A000000000000009'])
    })

    it('fills Case id, Name, ContentType and CreatedDate on File events', async () => {
        const store = memoryStore()
        await trigger.onEnable(hookContext<Props>({ store, propsValue: {} }))
        advance({ ms: 1000 })
        const link = addFile({ id: '06A000000000000001', caseId: CASE })
        advance({ ms: 60_000 })
        const [event] = await trigger.run(hookContext<Props>({ store, propsValue: {} }))
        expect(event).toMatchObject({ ParentId: CASE, Name: 'contract.pdf', ContentType: 'application/pdf', CreatedDate: link.SystemModstamp, attachment_type: 'File' })
    })

    it('fails the poll and keeps the cursor when a page returns a 500', async () => {
        touchCase({ id: CASE })
        const store = memoryStore()
        await trigger.onEnable(hookContext<Props>({ store, propsValue: {} }))
        const before = await store.get<number>('lastPoll')
        advance({ ms: 1000 })
        addAttachment({ id: '00P000000000000001' })
        fakeSalesforce.pageRequests = 0
        fakeSalesforce.failOnPage = 2
        advance({ ms: 60_000 })
        await expect(trigger.run(hookContext<Props>({ store, propsValue: {} }))).rejects.toThrow()
        expect(await store.get<number>('lastPoll')).toBe(before)
        fakeSalesforce.failOnPage = undefined
        expect(await poll({ store })).toEqual(['00P000000000000001'])
    })

    it('reads 5,000 new File versions over several polls without throwing and delivers each Case File once', async () => {
        const store = memoryStore()
        await trigger.onEnable(hookContext<Props>({ store, propsValue: {} }))
        const start = advance({ ms: 1000 })
        const onCases = [10, 2_500, 4_990]
        for (let i = 0; i < 5_000; i++) {
            const at = sfDate({ ms: start + Math.floor(i / 10) * 1000 })
            const entity = onCases.includes(i) ? CASE : `001${String(i).padStart(15, '0')}`
            table({ name: 'ContentDocument' }).push({ Id: `069F${i}`, Title: `file ${i}`, FileExtension: 'pdf' })
            table({ name: 'ContentVersion' }).push({ VersionNumber: '1', Id: `068F${i}`, ContentDocumentId: `069F${i}`, CreatedDate: at })
            table({ name: 'ContentDocumentLink' }).push({ Id: `06AF${i}`, LinkedEntityId: entity, ContentDocumentId: `069F${i}`, SystemModstamp: at })
        }
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        advance({ ms: 3_600_000 })
        const perPoll: string[][] = []
        for (let p = 0; p < 6; p++) {
            perPoll.push(await poll({ store }))
        }
        const emitted = perPoll.flat()
        expect(warn).toHaveBeenCalled()
        expect(perPoll.filter((ids) => ids.length > 0).length).toBeGreaterThan(1)
        expect(emitted).toEqual(onCases.map((i) => `06AF${i}`))
    }, 60_000)

    it('fires once for a File added to a Case created and last modified before the window, and not on re-share or rename', async () => {
        table({ name: 'Case' }).push({ Id: CASE, CreatedDate: sfDate({ ms: fakeSalesforce.clock - 86_400_000 }), SystemModstamp: sfDate({ ms: fakeSalesforce.clock - 86_400_000 }) })
        const store = memoryStore()
        await trigger.onEnable(hookContext<Props>({ store, propsValue: {} }))
        advance({ ms: 1000 })
        const link = addFile({ id: '06A000000000000007', caseId: CASE })
        table({ name: 'ContentDocumentLink' }).push({ Id: '06A000000000000008', LinkedEntityId: '005000000000000USR', ContentDocumentId: '06906A000000000000007', SystemModstamp: now() })
        expect(await poll({ store })).toEqual(['06A000000000000007'])
        Object.assign(link, { Visibility: 'InternalUsers', SystemModstamp: now() })
        const document = table({ name: 'ContentDocument' }).find((row) => row['Id'] === '06906A000000000000007')
        Object.assign(document ?? {}, { Title: 'renamed' })
        expect(await poll({ store })).toEqual([])
        expect(await poll({ store })).toEqual([])
    })

    it('drains 5,000 File uploads that share one second across polls, once each, then polls normally', async () => {
        const store = memoryStore()
        await trigger.onEnable(hookContext<Props>({ store, propsValue: {} }))
        const second = advance({ ms: 5_000 })
        const at = sfDate({ ms: second })
        const onCases = [3, 2_222, 4_999]
        for (let i = 0; i < 5_000; i++) {
            const entity = onCases.includes(i) ? CASE : `001${String(i).padStart(15, '0')}`
            table({ name: 'ContentDocument' }).push({ Id: `069S${String(i).padStart(5, '0')}`, Title: `file ${i}`, FileExtension: 'pdf' })
            table({ name: 'ContentVersion' }).push({ VersionNumber: '1', Id: `068S${String(i).padStart(5, '0')}`, ContentDocumentId: `069S${String(i).padStart(5, '0')}`, CreatedDate: at })
            table({ name: 'ContentDocumentLink' }).push({ Id: `06AS${String(i).padStart(5, '0')}`, LinkedEntityId: entity, ContentDocumentId: `069S${String(i).padStart(5, '0')}`, SystemModstamp: at })
        }
        vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        const perPoll: string[][] = []
        for (let p = 0; p < 4; p++) {
            perPoll.push(await poll({ store }))
        }
        expect(perPoll.flat()).toEqual(onCases.map((i) => `06AS${String(i).padStart(5, '0')}`))
        expect(perPoll.filter((ids) => ids.length > 0).length).toBeGreaterThan(1)
        addAttachment({ id: '00P000000000000077' })
        expect(await poll({ store })).toEqual(['00P000000000000077'])
    }, 60_000)

    it('does not fire for a new version of a File linked to a Case before the trigger was enabled', async () => {
        addFile({ id: '06A000000000000041', caseId: CASE })
        const store = memoryStore()
        await trigger.onEnable(hookContext<Props>({ store, propsValue: {} }))
        advance({ ms: 1000 })
        addVersion({ id: '06A000000000000041', version: '2' })
        expect(await poll({ store })).toEqual([])
    })

    it('does not fire for a new version of an existing Case File after an upgrade with no seen list', async () => {
        addFile({ id: '06A000000000000042', caseId: CASE })
        const store = memoryStore()
        await trigger.onEnable(hookContext<Props>({ store, propsValue: {} }))
        await store.delete('seenFileLinkIds')
        advance({ ms: 1000 })
        addVersion({ id: '06A000000000000042', version: '2' })
        expect(await poll({ store })).toEqual([])
    })

    it('fires once for a brand-new File and not for its later versions', async () => {
        const store = memoryStore()
        await trigger.onEnable(hookContext<Props>({ store, propsValue: {} }))
        advance({ ms: 1000 })
        addFile({ id: '06A000000000000043', caseId: CASE })
        expect(await poll({ store })).toEqual(['06A000000000000043'])
        addVersion({ id: '06A000000000000043', version: '2' })
        expect(await poll({ store })).toEqual([])
    })
})

type Props = typeof definition.props
