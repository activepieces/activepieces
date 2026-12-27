import { describe, expect, it } from 'vitest';
import '../src/index';
import { newCaseAttachment } from '../src/lib/trigger/new-case-attachment';
import { idsOf, memoryStore, pollingContext, pollingTrigger } from './support/context';
import { sfTime, sleep, soqlLog, tableStandIn, tables, useTableStandIn } from './support/table-stand-in';

useTableStandIn();

describe('C0760 New Case Attachment: classic attachment saved between the Attachment and File queries', () => {
  it('is delivered by a later poll instead of being skipped forever', async () => {
    const trigger = pollingTrigger(newCaseAttachment);
    const store = memoryStore();
    const ctx = () => pollingContext<typeof newCaseAttachment.props>({ store, propsValue: {}, instanceUrl: tableStandIn.base });
    await trigger.onEnable(ctx());
    tables['Attachment'] = [];
    tables['ContentDocumentLink'] = [];
    await sleep(1100);
    tables['Case'] = [{ Id: '500A00000000001AAA', SystemModstamp: sfTime(Date.now()) }];
    await sleep(1100);

    tableStandIn.beforeQuery = (soql) => {
      if (/FROM ContentVersion /.test(soql) && tables['Attachment'].length === 0) {
        tables['Attachment'].push({ Id: '00P00000000CLASSIC', ParentId: '500A00000000001AAA', Name: 'contract.pdf', ContentType: 'application/pdf', SystemModstamp: sfTime(Date.now()), CreatedDate: sfTime(Date.now()), 'Parent.Type': 'Case' });
      }
      if (/FROM ContentVersion /.test(soql) && tables['ContentDocumentLink'].length === 0) {
        tables['ContentDocumentLink'].push({ Id: '06A0000000000FILE', LinkedEntityId: '500A00000000001AAA', ContentDocumentId: '0690000000000DOC', SystemModstamp: sfTime(Date.now()) });
      }
    };

    const emitted: string[] = [];
    for (let poll = 0; poll < 3; poll++) {
      emitted.push(...idsOf({ rows: await trigger.run(ctx()) }));
      tableStandIn.beforeQuery = () => undefined;
      await sleep(1100);
    }
    console.log('C0760 SOQL sent:', JSON.stringify(soqlLog));
    console.log('C0760 attachments emitted over 3 polls:', JSON.stringify(emitted));
    expect([...emitted].sort()).toEqual(['00P00000000CLASSIC', '06A0000000000FILE']);
  }, 30_000);
});
