import { Store } from '@activepieces/pieces-framework';
import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import '../src/index';
import { salesforceUtils } from '../src/lib/common/utils';
import { newCaseCreatedTrigger } from '../src/lib/trigger/new-case-in-queue';
import { idsOf, isObject, memoryStore, pollingContext, pollingTrigger } from './support/context';

const trigger = pollingTrigger(newCaseCreatedTrigger);

const QUEUE_ID_18 = '00G5g000004XyZaEAK';
const QUEUE_ID_15 = QUEUE_ID_18.slice(0, 15);
const CASE_CREATED_IN_QUEUE = '5005g00000AAAAAAA1';
const CASE_MOVED_INTO_QUEUE = '5005g00000BBBBBBB2';

const sameId = ({ a, b }: { a: string, b: string }) => a.slice(0, 15) === b.slice(0, 15);

let t0 = 0;
const sfDate = (ms: number) => new Date(ms).toISOString().replace('Z', '+0000');

function since(q: string): number {
  const m = /CreatedDate > (\S+)/.exec(q);
  return m ? new Date(m[1]).getTime() : 0;
}

function org() {
  return {
    cases: [
      { Id: CASE_CREATED_IN_QUEUE, OwnerId: QUEUE_ID_18, CreatedDate: sfDate(t0 + 10_000) },
      { Id: CASE_MOVED_INTO_QUEUE, OwnerId: QUEUE_ID_18, CreatedDate: sfDate(t0 - 86_400_000) },
    ],
    history: [
      { CaseId: CASE_MOVED_INTO_QUEUE, CreatedDate: sfDate(t0 + 20_000), NewValue: QUEUE_ID_18 },
      { CaseId: CASE_MOVED_INTO_QUEUE, CreatedDate: sfDate(t0 + 20_000), NewValue: 'Tier 2 Support' },
    ],
  };
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const q = url.searchParams.get('q') ?? '';
  const { cases, history } = org();
  let records: unknown[] = [];
  if (/FROM CaseHistory/.test(q)) {
    records = history.filter((r) => new Date(r.CreatedDate).getTime() > since(q));
  } else if (/SELECT Id, CreatedDate, OwnerId FROM Case WHERE CreatedDate/.test(q)) {
    records = cases
      .filter((c) => new Date(c.CreatedDate).getTime() > since(q))
      .map((c) => ({ Id: c.Id, CreatedDate: c.CreatedDate, OwnerId: c.OwnerId }));
  } else if (/SELECT Id, CreatedDate FROM Case WHERE OwnerId/.test(q)) {
    const owner = /OwnerId = '([^']+)'/.exec(q)![1];
    records = cases
      .filter((c) => sameId({ a: c.OwnerId, b: owner }) && new Date(c.CreatedDate).getTime() > since(q))
      .map((c) => ({ Id: c.Id, CreatedDate: c.CreatedDate }));
  } else if (/SELECT FIELDS\(ALL\) FROM Case WHERE Id IN/.test(q)) {
    const ids = [...q.matchAll(/'([^']+)'/g)].map((m) => m[1]);
    records = cases.filter((c) => ids.some((id) => sameId({ a: id, b: c.Id })));
  }
  res.statusCode = 200;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ totalSize: records.length, done: true, records }));
});

let base = '';
beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  base = isObject(address) ? `http://127.0.0.1:${String(address['port'])}` : '';
});
afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

function ctx({ store, caseQueueId }: { store: Store, caseQueueId: string }) {
  return pollingContext<typeof newCaseCreatedTrigger.props>({ store, propsValue: { caseQueueId }, instanceUrl: base });
}

async function casesEmittedFor(caseQueueId: string): Promise<string[]> {
  const store = memoryStore();
  await trigger.onEnable(ctx({ store, caseQueueId }));
  t0 = (await store.get<number>('lastPoll')) ?? 0;
  return idsOf({ rows: await trigger.run(ctx({ store, caseQueueId })) }).sort();
}

describe('New Case in Queue: queue configured by id', () => {
  it('control: the 18-character queue id detects both the new Case and the Case moved into the queue', async () => {
    expect(await casesEmittedFor(QUEUE_ID_18)).toEqual([CASE_CREATED_IN_QUEUE, CASE_MOVED_INTO_QUEUE]);
  });

  it('the 15-character form of the same queue id detects both as well', async () => {
    expect(await casesEmittedFor(QUEUE_ID_15)).toEqual([CASE_CREATED_IN_QUEUE, CASE_MOVED_INTO_QUEUE]);
  });
});

describe('salesforceUtils.normalizeSalesforceId', () => {
  it.each([
    ['001A0000006Vm9r', '001A0000006Vm9rIAC'],
    ['001A0000006Vm9rIAC', '001A0000006Vm9rIAC'],
    ['00G5g000004XyZa', '00G5g000004XyZaEAK'],
  ])('turns %s into %s', (input, expected) => {
    expect(salesforceUtils.normalizeSalesforceId(input)).toBe(expected);
  });

  it('keeps ids that differ only by case apart', () => {
    expect(salesforceUtils.sameSalesforceId({ a: '001A0000006Vm9r', b: '001a0000006Vm9r' })).toBe(false);
  });
});
