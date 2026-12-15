import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../src/index'
import { newContact } from '../src/lib/trigger/new-contact'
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

describe('New Field History Event reports Salesforce failures instead of reporting "no changes"', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] })
        sf.tables.clear(); sf.failures.clear(); sf.queries.length = 0
        installSalesforceStandIn()
    })
    afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

    it('control: an object without a history table still polls quietly to no events', async () => {
        const events = await enableAndPoll('Pricebook2')
        expect(events).toEqual([])
    })

    it('control: sibling New Contact fails the poll on an expired session', async () => {
        const contact = pollingTrigger(newContact)
        sf.failures.set('Contact', { status: 401, errorCode: 'INVALID_SESSION_ID', message: 'Session expired or invalid' })
        const store = memoryStore()
        await contact.onEnable(pollingContext<typeof newContact.props>({ store, propsValue: {} }))
        await expect(contact.run(pollingContext<typeof newContact.props>({ store, propsValue: {} }))).rejects.toThrow(/INVALID_SESSION_ID/)
    })

    it('an expired session fails the poll', async () => {
        sf.tables.set('AccountHistory', [historyRow({ id: '017000000000001', parentKey: 'AccountId', parentId: '001000000000001', field: 'Industry', oldValue: 'Agriculture', newValue: 'Technology', time: '10:06:00' })])
        sf.failures.set('AccountHistory', { status: 401, errorCode: 'INVALID_SESSION_ID', message: 'Session expired or invalid' })
        await expect(enableAndPoll('Account')).rejects.toThrow(/INVALID_SESSION_ID/)
    })

    it('an exhausted daily API limit fails the poll', async () => {
        sf.tables.set('AccountHistory', [])
        sf.failures.set('AccountHistory', { status: 403, errorCode: 'REQUEST_LIMIT_EXCEEDED', message: 'TotalRequests Limit exceeded.' })
        await expect(enableAndPoll('Account')).rejects.toThrow(/REQUEST_LIMIT_EXCEEDED/)
    })
})
