import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../src/index'
import { newOrUpdatedRecord as definition } from '../src/lib/trigger/new-updated-record'
import { idsOf, pollingTrigger } from './support/context'
import { advance, fakeSalesforce, hookContext, memoryStore, resetFakeSalesforce, sfDate, table } from './support/fake-salesforce'

const trigger = pollingTrigger(definition)

const propsValue = { object: 'Account', conditions: "Industry = 'Technology'" }

function onByIdRead({ change }: { change: () => void }) {
    let done = false
    fakeSalesforce.onRequest = ({ q }) => {
        if (!done && q.includes('FIELDS(ALL)') && q.includes('Id IN')) {
            done = true
            change()
        }
        return 'json'
    }
}

async function enabledWithRow() {
    const store = memoryStore()
    await trigger.onEnable(hookContext<Props>({ store, propsValue }))
    advance({ ms: 5_000 })
    const row = { Id: '001000000000001AAA', Name: 'Acme', Industry: 'Technology', LastModifiedDate: sfDate({ ms: fakeSalesforce.clock }) }
    table({ name: 'Account' }).push(row)
    advance({ ms: 60_000 })
    return { store, row }
}

describe('fetchWindow re-applies conditions and the window on the by-Id read', () => {
    beforeEach(() => {
        resetFakeSalesforce()
    })
    afterEach(() => {
        vi.useRealTimers()
        vi.restoreAllMocks()
    })

    it('keeps one window end when the clock crosses a second during the scan', async () => {
        const { store, row } = await enabledWithRow()
        const windowEnd = Math.floor(fakeSalesforce.clock / 1000) * 1000
        let scanned = false
        let reread = false
        fakeSalesforce.onRequest = ({ q }) => {
            if (!scanned && !q.includes('Id IN') && q.includes('ORDER BY')) {
                scanned = true
                advance({ ms: 2_000 })
            } else if (scanned && !reread && q.includes('Id IN')) {
                reread = true
                row.Name = 'Acme Late'
                row.LastModifiedDate = sfDate({ ms: windowEnd + 500 })
            }
            return 'json'
        }
        const first = await trigger.run(hookContext<Props>({ store, propsValue }))
        advance({ ms: 60_000 })
        const second = await trigger.run(hookContext<Props>({ store, propsValue }))
        expect(first).toEqual([])
        expect(idsOf({ rows: second })).toEqual(['001000000000001AAA'])
        expect(second[0]).toMatchObject({ Name: 'Acme Late' })
    })

    it('does not emit a record that stops matching the conditions between the two reads', async () => {
        const { store, row } = await enabledWithRow()
        onByIdRead({ change: () => { row.Industry = 'Retail'; row.LastModifiedDate = sfDate({ ms: fakeSalesforce.clock - 1_000 }) } })
        expect(await trigger.run(hookContext<Props>({ store, propsValue }))).toEqual([])
        advance({ ms: 60_000 })
        expect(await trigger.run(hookContext<Props>({ store, propsValue }))).toEqual([])
    })

    it('emits a record edited between the two reads once, with the newer body, and not again next poll', async () => {
        const { store, row } = await enabledWithRow()
        onByIdRead({ change: () => { row.Name = 'Acme Edited'; row.LastModifiedDate = sfDate({ ms: fakeSalesforce.clock - 1_000 }) } })
        const first = await trigger.run(hookContext<Props>({ store, propsValue }))
        expect(idsOf({ rows: first })).toEqual(['001000000000001AAA'])
        expect(first[0]).toMatchObject({ Name: 'Acme Edited' })
        advance({ ms: 60_000 })
        expect(await trigger.run(hookContext<Props>({ store, propsValue }))).toEqual([])
    })

    it('leaves a record edited past the window end for the next poll and emits it there once', async () => {
        const { store, row } = await enabledWithRow()
        onByIdRead({ change: () => { row.Name = 'Acme Later'; row.LastModifiedDate = sfDate({ ms: fakeSalesforce.clock }) } })
        expect(await trigger.run(hookContext<Props>({ store, propsValue }))).toEqual([])
        advance({ ms: 60_000 })
        const next = await trigger.run(hookContext<Props>({ store, propsValue }))
        expect(idsOf({ rows: next })).toEqual(['001000000000001AAA'])
        expect(next[0]).toMatchObject({ Name: 'Acme Later' })
        advance({ ms: 60_000 })
        expect(await trigger.run(hookContext<Props>({ store, propsValue }))).toEqual([])
    })
})

type Props = typeof definition.props
