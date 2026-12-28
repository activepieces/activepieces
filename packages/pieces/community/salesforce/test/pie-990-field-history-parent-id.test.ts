import { describe, expect, it } from 'vitest';
import '../src/index';
import { newFieldHistoryEvent } from '../src/lib/trigger/new-field-history-event';
import { isObject, memoryStore, pollingContext, pollingTrigger } from './support/context';
import { sfTime, sleep, tableStandIn, tables, useTableStandIn } from './support/table-stand-in';

useTableStandIn();

const trigger = pollingTrigger(newFieldHistoryEvent);
const recordIdKey = newFieldHistoryEvent.outputSchema?.fields.find((f) => f.label === 'Record ID')?.key ?? '';

async function oneChange({ object, historyTable, row }: { object: string, historyTable: string, row: Record<string, unknown> }) {
  const store = memoryStore();
  const ctx = () => pollingContext<typeof newFieldHistoryEvent.props>({ store, propsValue: { object }, instanceUrl: tableStandIn.base });
  tables[historyTable] = [];
  await trigger.onEnable(ctx());
  await sleep(1100);
  tables[historyTable].push({ ...row, CreatedDate: sfTime(Date.now()) });
  await sleep(1100);
  return (await trigger.run(ctx())).filter(isObject);
}

describe('C0981 New Field History Event: advertised "Record ID"', () => {
  it('holds the changed Case for a Case field change', async () => {
    const events = await oneChange({ object: 'Case', historyTable: 'CaseHistory', row: {
      Id: '017000000000CHIST1', IsDeleted: false, CaseId: '500000000000CASE01', CreatedById: '005000000000USER01',
      Field: 'Status', DataType: 'DynamicEnum', OldValue: 'New', NewValue: 'Escalated',
    } });
    console.log('C0981 Case event:', JSON.stringify(events), 'recordIdKey:', recordIdKey);
    expect(events).toHaveLength(1);
    expect(events[0][recordIdKey]).toBe('500000000000CASE01');
  }, 20_000);

  it('control: holds the changed record for a custom-object field change', async () => {
    const events = await oneChange({ object: 'Invoice__c', historyTable: 'Invoice__History', row: {
      Id: '017000000000IHIST1', IsDeleted: false, ParentId: 'a01000000000INV001', CreatedById: '005000000000USER01',
      Field: 'Amount__c', DataType: 'Currency', OldValue: 10, NewValue: 20,
    } });
    console.log('C0981 Invoice__c event:', JSON.stringify(events));
    expect(events).toHaveLength(1);
    expect(events[0][recordIdKey]).toBe('a01000000000INV001');
  }, 20_000);
});
