import { Store } from '@activepieces/pieces-framework'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../src/index'
import { newCaseAttachment } from '../src/lib/trigger/new-case-attachment'
import { newCaseCreatedTrigger } from '../src/lib/trigger/new-case-in-queue'
import { idsOf, pollingTrigger } from './support/context'
import { advance, fakeSalesforce, hookContext, memoryStore, resetFakeSalesforce, sfDate, table } from './support/fake-salesforce'

const queueTrigger = pollingTrigger(newCaseCreatedTrigger)
const attachmentTrigger = pollingTrigger(newCaseAttachment)

const QUEUE = '00G5g000004XyZaEAK'
const AGENT = '0055g00000AbCdEAAZ'
const OTHER = '0055g00000ZzZzZAAZ'
const CASE = '500000000000001AAA'

function pad({ prefix, n }: { prefix: string, n: number }): string {
    return `${prefix}${String(n).padStart(6, '0')}`
}

function directCase({ id, ms }: { id: string, ms: number }) {
    table({ name: 'Case' }).push({ Id: id, OwnerId: QUEUE, CreatedDate: sfDate({ ms }), Subject: id })
}

function ownerChange({ n, ms, to }: { n: number, ms: number, to: string }): string {
    const caseId = pad({ prefix: '500H00000000', n })
    table({ name: 'Case' }).push({ Id: caseId, OwnerId: to, CreatedDate: sfDate({ ms: ms - 86_400_000 }), Subject: caseId })
    table({ name: 'CaseHistory' }).push({ Id: pad({ prefix: '017H00000000', n }), CaseId: caseId, CreatedDate: sfDate({ ms }), Field: 'Owner', DataType: 'EntityId', OldValue: AGENT, NewValue: to })
    return caseId
}

function classicAttachment({ n, ms }: { n: number, ms: number }): string {
    const id = pad({ prefix: '00P000000000', n })
    table({ name: 'Attachment' }).push({ Id: id, ParentId: CASE, Name: `${id}.png`, ContentType: 'image/png', CreatedDate: sfDate({ ms }), LastModifiedDate: sfDate({ ms }), SystemModstamp: sfDate({ ms }), Parent: { Type: 'Case' } })
    return id
}

function fileUpload({ n, ms, onCase }: { n: number, ms: number, onCase: boolean }): string {
    const doc = pad({ prefix: '069F00000000', n })
    const link = pad({ prefix: '06AF00000000', n })
    table({ name: 'ContentDocument' }).push({ Id: doc, Title: `file ${n}`, FileExtension: 'pdf' })
    table({ name: 'ContentVersion' }).push({ VersionNumber: '1', Id: pad({ prefix: '068F00000000', n }), ContentDocumentId: doc, CreatedDate: sfDate({ ms }) })
    table({ name: 'ContentDocumentLink' }).push({ Id: link, LinkedEntityId: onCase ? CASE : pad({ prefix: '001X00000000', n }), ContentDocumentId: doc, SystemModstamp: sfDate({ ms }) })
    return link
}

async function pollMany({ run, polls }: { run: () => Promise<unknown[]>, polls: number }): Promise<string[][]> {
    const perPoll: string[][] = []
    for (let p = 0; p < polls; p++) {
        advance({ ms: 60_000 })
        perPoll.push(idsOf({ rows: await run() }))
    }
    return perPoll
}

function expectOnce({ emitted, expected }: { emitted: string[], expected: string[] }) {
    expect(emitted).toHaveLength(expected.length)
    expect(new Set(emitted)).toEqual(new Set(expected))
}

async function enableQueue(): Promise<{ store: Store, run: () => Promise<unknown[]> }> {
    const store = memoryStore()
    const ctx = () => hookContext<typeof newCaseCreatedTrigger.props>({ store, propsValue: { caseQueueId: QUEUE } })
    await queueTrigger.onEnable(ctx())
    advance({ ms: 1000 })
    return { store, run: () => queueTrigger.run(ctx()) }
}

async function enableAttachment(): Promise<{ store: Store, run: () => Promise<unknown[]> }> {
    const store = memoryStore()
    const ctx = () => hookContext<typeof newCaseAttachment.props>({ store, propsValue: {} })
    await attachmentTrigger.onEnable(ctx())
    advance({ ms: 1000 })
    return { store, run: () => attachmentTrigger.run(ctx()) }
}

beforeEach(() => {
    resetFakeSalesforce()
    for (const name of ['Case', 'CaseHistory', 'Attachment', 'ContentDocument', 'ContentVersion', 'ContentDocumentLink']) table({ name })
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})

afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
})

describe('New Case in Queue: one bound across the CaseHistory and direct Case scans', () => {
    it('delivers 5,000 Cases created in the queue in one second, once each, then polls normally', async () => {
        const { run } = await enableQueue()
        const second = fakeSalesforce.clock + 5_000
        const expected = Array.from({ length: 5_000 }, (_, i) => pad({ prefix: '500D00000000', n: i }))
        expected.forEach((id) => directCase({ id, ms: second }))
        advance({ ms: 3_600_000 })
        const perPoll = await pollMany({ run, polls: 5 })
        expectOnce({ emitted: perPoll.flat(), expected })
        directCase({ id: '500N00000000000001', ms: fakeSalesforce.clock })
        expect(await pollMany({ run, polls: 1 })).toEqual([['500N00000000000001']])
    }, 120_000)

    it('keeps history rows of a draining second while the direct scan is cut earlier', async () => {
        const { run } = await enableQueue()
        const start = fakeSalesforce.clock + 1_000
        const overfull = start + 400_000
        const direct = Array.from({ length: 2_500 }, (_, i) => pad({ prefix: '500D00000000', n: i }))
        direct.forEach((id, i) => directCase({ id, ms: start + Math.floor(i / 10) * 1000 }))
        const moved = Array.from({ length: 5_000 }, (_, i) => ownerChange({ n: i, ms: overfull, to: [7, 2_500, 4_999].includes(i) ? QUEUE : OTHER }))
        advance({ ms: 3_600_000 })
        const perPoll = await pollMany({ run, polls: 8 })
        expectOnce({ emitted: perPoll.flat(), expected: [...direct, moved[7], moved[2_500], moved[4_999]] })
        directCase({ id: '500N00000000000001', ms: fakeSalesforce.clock })
        expect(await pollMany({ run, polls: 1 })).toEqual([['500N00000000000001']])
    }, 120_000)

    it('keeps history rows after a draining direct second while the history scan is cut later', async () => {
        const { run } = await enableQueue()
        const start = fakeSalesforce.clock + 1_000
        const overfull = start + 20_000
        const direct = Array.from({ length: 5_000 }, (_, i) => pad({ prefix: '500D00000000', n: i }))
        direct.forEach((id) => directCase({ id, ms: overfull }))
        const into = [5, 150, 2_900]
        const moved = Array.from({ length: 3_000 }, (_, i) => ownerChange({ n: i, ms: start + Math.floor(i / 10) * 1000, to: into.includes(i) ? QUEUE : OTHER }))
        advance({ ms: 3_600_000 })
        const perPoll = await pollMany({ run, polls: 8 })
        expectOnce({ emitted: perPoll.flat(), expected: [...direct, ...into.map((i) => moved[i])] })
        directCase({ id: '500N00000000000001', ms: fakeSalesforce.clock })
        expect(await pollMany({ run, polls: 1 })).toEqual([['500N00000000000001']])
    }, 120_000)
})

describe('New Case Attachment: one bound across the Attachment and ContentVersion scans', () => {
    it('keeps the last chunk of an Attachment second while the File scan is cut earlier', async () => {
        const { run } = await enableAttachment()
        const start = fakeSalesforce.clock + 1_000
        const overfull = start + 600_000
        const files = Array.from({ length: 5_000 }, (_, i) => fileUpload({ n: i, ms: start + Math.floor(i / 10) * 1000, onCase: i % 500 === 0 }))
        const classic = Array.from({ length: 3_000 }, (_, i) => classicAttachment({ n: i, ms: overfull }))
        advance({ ms: 3_600_000 })
        const perPoll = await pollMany({ run, polls: 8 })
        expectOnce({ emitted: perPoll.flat(), expected: [...classic, ...files.filter((_, i) => i % 500 === 0)] })
        const later = classicAttachment({ n: 9_999, ms: fakeSalesforce.clock })
        expect(await pollMany({ run, polls: 1 })).toEqual([[later]])
    }, 120_000)

    it('keeps Attachments after a draining File second while the Attachment scan is cut later', async () => {
        const { run } = await enableAttachment()
        const start = fakeSalesforce.clock + 1_000
        const overfull = start + 20_000
        const files = Array.from({ length: 5_000 }, (_, i) => fileUpload({ n: i, ms: overfull, onCase: i % 1_000 === 1 }))
        const classic = Array.from({ length: 3_000 }, (_, i) => classicAttachment({ n: i, ms: start + Math.floor(i / 10) * 1000 }))
        advance({ ms: 3_600_000 })
        const perPoll = await pollMany({ run, polls: 8 })
        expectOnce({ emitted: perPoll.flat(), expected: [...classic, ...files.filter((_, i) => i % 1_000 === 1)] })
        const later = classicAttachment({ n: 9_999, ms: fakeSalesforce.clock })
        expect(await pollMany({ run, polls: 1 })).toEqual([[later]])
    }, 120_000)
})
