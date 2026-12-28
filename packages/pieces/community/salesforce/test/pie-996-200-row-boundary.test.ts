import { Store } from '@activepieces/pieces-framework'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../src/index'
import { newContact } from '../src/lib/trigger/new-contact'
import { newFieldHistoryEvent } from '../src/lib/trigger/new-field-history-event'
import { newLead } from '../src/lib/trigger/new-lead'
import { newRecord } from '../src/lib/trigger/new-record'
import { newOrUpdatedRecord } from '../src/lib/trigger/new-updated-record'
import { newUpdatedFile } from '../src/lib/trigger/new-updated-file'
import { idsOf, memoryStore, pollingContext, pollingTrigger } from './support/context'
import { at, installSalesforceStandIn, sf, sfDate } from './support/soql-stand-in'

function seed(table: string) {
    const rows: Record<string, unknown>[] = []
    const add = ({ n, time, prefix }: { n: number, time: string, prefix: string }) => {
        for (let i = 0; i < n; i++) {
            const ts = sfDate(at(time))
            const id = `${prefix}${String((i * 7919) % 100000).padStart(6, '0')}`
            rows.push({ Id: id, Name: `row ${prefix}${i}`, CreatedDate: ts, LastModifiedDate: ts, SystemModstamp: ts, Field: 'Industry', OldValue: 'A', NewValue: 'B' })
        }
    }
    add({ n: 250, time: '10:06:00', prefix: 'a0B' })
    add({ n: 5, time: '10:06:01', prefix: 'a0C' })
    sf.tables.set(table, rows)
    return rows.map((r) => String(r['Id']))
}

async function pollSeveralTimes(hooks: Hooks) {
    const store = memoryStore()
    vi.setSystemTime(new Date(at('10:00:00.250')))
    await hooks.onEnable(store)
    const emitted: string[] = []
    for (const time of ['10:10:00.100', '10:15:00.100', '10:20:00.100', '10:25:00.100']) {
        vi.setSystemTime(new Date(at(time)))
        emitted.push(...idsOf({ rows: await hooks.run(store) }))
    }
    return emitted
}

const contact = pollingTrigger(newContact)
const lead = pollingTrigger(newLead)
const record = pollingTrigger(newRecord)
const updatedRecord = pollingTrigger(newOrUpdatedRecord)
const file = pollingTrigger(newUpdatedFile)
const history = pollingTrigger(newFieldHistoryEvent)

const contactHooks: Hooks = {
    onEnable: (store) => contact.onEnable(pollingContext<typeof newContact.props>({ store, propsValue: {} })),
    run: (store) => contact.run(pollingContext<typeof newContact.props>({ store, propsValue: {} })),
}

const cases: { name: string, table: string, hooks: Hooks }[] = [
    {
        name: 'New Record (Lead)',
        table: 'Lead',
        hooks: {
            onEnable: (store) => record.onEnable(pollingContext<typeof newRecord.props>({ store, propsValue: { object: 'Lead', conditions: undefined } })),
            run: (store) => record.run(pollingContext<typeof newRecord.props>({ store, propsValue: { object: 'Lead', conditions: undefined } })),
        },
    },
    {
        name: 'New or Updated Record (Account)',
        table: 'Account',
        hooks: {
            onEnable: (store) => updatedRecord.onEnable(pollingContext<typeof newOrUpdatedRecord.props>({ store, propsValue: { object: 'Account', conditions: undefined } })),
            run: (store) => updatedRecord.run(pollingContext<typeof newOrUpdatedRecord.props>({ store, propsValue: { object: 'Account', conditions: undefined } })),
        },
    },
    { name: 'New Contact', table: 'Contact', hooks: contactHooks },
    {
        name: 'New Lead',
        table: 'Lead',
        hooks: {
            onEnable: (store) => lead.onEnable(pollingContext<typeof newLead.props>({ store, propsValue: {} })),
            run: (store) => lead.run(pollingContext<typeof newLead.props>({ store, propsValue: {} })),
        },
    },
    {
        name: 'New or Updated File',
        table: 'ContentDocument',
        hooks: {
            onEnable: (store) => file.onEnable(pollingContext<typeof newUpdatedFile.props>({ store, propsValue: { scope_info: undefined } })),
            run: (store) => file.run(pollingContext<typeof newUpdatedFile.props>({ store, propsValue: { scope_info: undefined } })),
        },
    },
    {
        name: 'New Field History Event (Account)',
        table: 'AccountHistory',
        hooks: {
            onEnable: (store) => history.onEnable(pollingContext<typeof newFieldHistoryEvent.props>({ store, propsValue: { object: 'Account' } })),
            run: (store) => history.run(pollingContext<typeof newFieldHistoryEvent.props>({ store, propsValue: { object: 'Account' } })),
        },
    },
]

describe('Salesforce polling triggers emit every row of a bulk load larger than one 200-row page', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] })
        sf.tables.clear()
        sf.queries.length = 0
        installSalesforceStandIn()
    })
    afterEach(() => {
        vi.useRealTimers()
        vi.unstubAllGlobals()
        vi.restoreAllMocks()
    })

    it('control: 150 rows in one second are all emitted (below the page size)', async () => {
        const all = seed('Contact').slice(0, 150)
        sf.tables.set('Contact', (sf.tables.get('Contact') ?? []).filter((r) => all.includes(String(r['Id']))))
        const emitted = await pollSeveralTimes(contactHooks)
        expect(new Set(emitted).size).toBe(emitted.length)
        expect([...emitted].sort()).toEqual([...all].sort())
    })

    for (const c of cases) {
        it(`${c.name}: all 255 rows are emitted exactly once`, async () => {
            const all = seed(c.table)
            const emitted = await pollSeveralTimes(c.hooks)
            expect(new Set(emitted).size, 'no row emitted twice').toBe(emitted.length)
            const missing = all.filter((id) => !emitted.includes(id))
            expect(missing.length, `rows never emitted (of ${all.length})`).toBe(0)
        })
    }
})

type Hooks = {
    onEnable: (store: Store) => Promise<unknown>
    run: (store: Store) => Promise<unknown[]>
}
