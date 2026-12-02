import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../src/index'
import { newFieldHistoryEvent } from '../src/lib/trigger/new-field-history-event'
import { isObject, memoryStore, pollingContext, pollingTrigger } from './support/context'
import { at, installSalesforceStandIn, sf, sfDate } from './support/soql-stand-in'

const trigger = pollingTrigger(newFieldHistoryEvent)

async function enableAndPoll(object: string): Promise<Record<string, unknown>[]> {
    const store = memoryStore()
    vi.setSystemTime(new Date(at('10:00:00.250')))
    await trigger.onEnable(pollingContext<typeof newFieldHistoryEvent.props>({ store, propsValue: { object } }))
    vi.setSystemTime(new Date(at('10:10:00.100')))
    const events = await trigger.run(pollingContext<typeof newFieldHistoryEvent.props>({ store, propsValue: { object } }))
    return events.filter(isObject)
}

function historyRow({ id, parentKey, parentId, field, oldValue, newValue, time }: { id: string, parentKey: string, parentId: string, field: string, oldValue: unknown, newValue: unknown, time: string }) {
    return { Id: id, [parentKey]: parentId, IsDeleted: false, CreatedById: '005000000000001', CreatedDate: sfDate(at(time)), Field: field, DataType: 'Text', OldValue: oldValue, NewValue: newValue }
}

describe('New Field History Event on namespaced custom objects', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] })
        sf.tables.clear(); sf.failures.clear(); sf.queries.length = 0
        installSalesforceStandIn()
    })
    afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

    it('control: acme__Invoice__c reads acme__Invoice__History', async () => {
        sf.tables.set('acme__Invoice__History', [historyRow({ id: 'a0H000000000001', parentKey: 'ParentId', parentId: 'a0I000000000001', field: 'acme__Status__c', oldValue: 'Draft', newValue: 'Sent', time: '10:06:00' })])
        const events = await enableAndPoll('acme__Invoice__c')
        expect(events.map((e) => [e.Field, e.OldValue, e.NewValue])).toEqual([['acme__Status__c', 'Draft', 'Sent']])
    })

    it('acme__customer__c reads acme__customer__History and emits its field change', async () => {
        sf.tables.set('acme__customer__History', [historyRow({ id: 'a0H000000000002', parentKey: 'ParentId', parentId: 'a0J000000000001', field: 'acme__Tier__c', oldValue: 'Silver', newValue: 'Gold', time: '10:06:00' })])
        const events = await enableAndPoll('acme__customer__c')
        expect(events.map((e) => [e.Field, e.OldValue, e.NewValue])).toEqual([['acme__Tier__c', 'Silver', 'Gold']])
    })
})
