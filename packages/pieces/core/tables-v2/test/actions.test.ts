/// <reference types="vitest/globals" />

import http from 'node:http';
import { createMockActionContext, FieldType, StaticPropsValue } from '@activepieces/pieces-framework';
import { clearFields } from '../src/lib/actions/clear-fields';
import { createRecords } from '../src/lib/actions/create-records';
import { createTable } from '../src/lib/actions/create-table';
import { deleteRecords } from '../src/lib/actions/delete-records';
import { findRecords } from '../src/lib/actions/find-records';
import { updateRecord } from '../src/lib/actions/update-record';
import { TablesV2FilterMode, TablesV2InputMode } from '../src/lib/common/types';

let server: http.Server;
let apiUrl: string;
let requests: RecordedRequest[] = [];
let replies: Reply[] = [];

const FIELDS = [
  { id: 'f1', externalId: 'name', name: 'Name', type: FieldType.TEXT },
  { id: 'f2', externalId: 'amount', name: 'Amount', type: FieldType.NUMBER },
];

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      const request = { method: req.method ?? '', url: req.url ?? '', body: body.length > 0 ? JSON.parse(body) : undefined };
      requests.push(request);
      const reply = request.method === 'GET' && request.url.endsWith('/fields') ? { status: 200, payload: FIELDS } : replies.shift() ?? { status: 500, payload: {} };
      res.writeHead(reply.status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(typeof reply.payload === 'function' ? reply.payload(request) : reply.payload));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('test server has no port');
  }
  apiUrl = `http://127.0.0.1:${address.port}/`;
});

afterAll(() => server.close());

beforeEach(() => {
  requests = [];
  replies = [];
});

describe('Create Records', () => {
  test('maps JSON keys given as Field names to external ids and sends typecast', async () => {
    replies = [{ status: 201, payload: { records: [{ id: 'r1', created: 'c', updated: 'u', fields: { name: 'Ada', amount: 3 } }] } }];

    const output = await runCreateRecords({ tableExternalId: 'orders', inputMode: TablesV2InputMode.JSON, values: { records: [{ Name: 'Ada', amount: '3' }] }, typecast: true });

    expect(recordWrites()[0].body).toEqual({ records: [{ fields: { name: 'Ada', amount: '3' } }], typecast: true });
    expect(output).toEqual([{ id: 'r1', created: 'c', updated: 'u', fields: { name: { name: 'Name', value: 'Ada' }, amount: { name: 'Amount', value: 3 } } }]);
  });

  test('refuses more than 200 records with a pointer to Split List into Batches, and sends nothing', async () => {
    const records = Array.from({ length: 201 }, () => ({ name: 'x' }));

    await expect(runCreateRecords({ tableExternalId: 'orders', inputMode: TablesV2InputMode.JSON, values: { records }, typecast: true }))
      .rejects.toThrow('Split List into Batches');
    expect(recordWrites()).toHaveLength(0);
  });

  test('retries a busy Table and succeeds', async () => {
    replies = [
      { status: 409, payload: { code: 'TABLES_BUSY', params: { message: 'The Table is busy.' } } },
      { status: 201, payload: { records: [] } },
    ];

    await runCreateRecords({ tableExternalId: 'orders', inputMode: TablesV2InputMode.SIMPLE, values: { name: 'Ada' }, typecast: true });

    expect(recordWrites()).toHaveLength(2);
  });

  test('never retries a value error, and fails with its details', async () => {
    replies = [{ status: 409, payload: { code: 'TABLES_VALIDATION', params: { message: 'Record 0, Field "Amount": the value must be a JSON number.', fieldExternalId: 'amount', reason: 'NOT_A_NUMBER', recordIndex: 0 } } }];

    await expect(runCreateRecords({ tableExternalId: 'orders', inputMode: TablesV2InputMode.SIMPLE, values: { amount: 'abc' }, typecast: false }))
      .rejects.toThrow(/the value must be a JSON number[\s\S]*NOT_A_NUMBER/);
    expect(recordWrites()).toHaveLength(1);
  });
});

describe('Create Table', () => {
  test('creates the table, then each Field in order, and splits Dropdown options at commas', async () => {
    replies = [
      { status: 201, payload: { id: 't1', externalId: 'orders', name: 'Orders', recordCount: 0 } },
      { status: 201, payload: { id: 'f1', externalId: 'name', name: 'Name', type: FieldType.TEXT } },
      { status: 201, payload: { id: 'f2', externalId: 'status', name: 'Status', type: FieldType.STATIC_DROPDOWN } },
    ];

    const output = await runCreateTable({
      name: 'Orders',
      fields: [
        { name: 'Name', type: FieldType.TEXT },
        { name: 'Status', type: FieldType.STATIC_DROPDOWN, options: 'Open, Done ,' },
      ],
    });

    expect(requests.map((request) => [request.method, request.url, request.body])).toEqual([
      ['POST', '/v1/tables-v2', { name: 'Orders' }],
      ['POST', '/v1/tables-v2/orders/fields', { name: 'Name', type: FieldType.TEXT }],
      ['POST', '/v1/tables-v2/orders/fields', { name: 'Status', type: FieldType.STATIC_DROPDOWN, settings: { options: ['Open', 'Done'] } }],
    ]);
    expect(output).toEqual({
      id: 't1',
      externalId: 'orders',
      name: 'Orders',
      fields: [{ externalId: 'name', name: 'Name', type: FieldType.TEXT }, { externalId: 'status', name: 'Status', type: FieldType.STATIC_DROPDOWN }],
    });
  });
});

describe('Clear Fields', () => {
  test('sets the chosen Fields to null and nothing else', async () => {
    replies = [{ status: 200, payload: { records: [{ id: 'r1', created: 'c', updated: 'u', fields: { name: 'Ada', amount: null } }] } }];

    await runClearFields({ tableExternalId: 'orders', recordId: 'r1', fieldsToClear: { fieldExternalIds: ['amount'] } });

    expect(recordWrites()[0].body).toEqual({ records: [{ id: 'r1', fields: { amount: null } }] });
  });

  test('refuses to run with no Field chosen, and sends nothing', async () => {
    await expect(runClearFields({ tableExternalId: 'orders', recordId: 'r1', fieldsToClear: { fieldExternalIds: [] } })).rejects.toThrow('Choose at least one Field');
    expect(recordWrites()).toHaveLength(0);
  });
});

describe('Update Record', () => {
  test('sends only the inputs that are filled in', async () => {
    replies = [{ status: 200, payload: { records: [{ id: 'r1', created: 'c', updated: 'u', fields: { name: 'Bob', amount: 3 } }] } }];

    await runUpdateRecord({ tableExternalId: 'orders', recordId: 'r1', inputMode: TablesV2InputMode.SIMPLE, values: { name: 'Bob', amount: '' }, typecast: undefined });

    expect(recordWrites()[0].body).toEqual({ records: [{ id: 'r1', fields: { name: 'Bob' } }], typecast: true });
  });
});

describe('Find Records', () => {
  test('pages through the cursor up to the limit, at most 200 per page', async () => {
    replies = [
      { status: 200, payload: (request: RecordedRequest) => ({ data: records(bodyLimit(request)), next: 'page-2' }) },
      { status: 200, payload: (request: RecordedRequest) => ({ data: records(bodyLimit(request)), next: 'page-3' }) },
    ];

    const output = await runFindRecords({ tableExternalId: 'orders', filterMode: TablesV2FilterMode.SIMPLE, query: {}, limit: 250 });

    expect(listBodies().map((body) => [body['limit'], body['cursor']])).toEqual([[200, undefined], [50, 'page-2']]);
    expect(output).toHaveLength(250);
  });

  test('reads to the last page when Limit is empty', async () => {
    replies = [
      { status: 200, payload: { data: records(200), next: 'page-2' } },
      { status: 200, payload: { data: records(3), next: null } },
    ];

    const output = await runFindRecords({ tableExternalId: 'orders', filterMode: TablesV2FilterMode.SIMPLE, query: {}, limit: undefined });

    expect(output).toHaveLength(203);
  });

  test('builds one filter group from the conditions, and splits is one of values at commas', async () => {
    replies = [{ status: 200, payload: { data: [], next: null } }];

    await runFindRecords({
        tableExternalId: 'orders',
        filterMode: TablesV2FilterMode.SIMPLE,
        query: {
          match: 'or',
          conditions: [
            { field: 'name', operator: 'any_of', value: 'Ada, Bob ,' },
            { field: 'amount', operator: 'exists' },
          ],
          sort: [{ field: 'amount', order: 'DESC' }],
          fieldExternalIds: ['name'],
        },
        limit: 10,
    });

    expect(listBodies()[0]).toEqual({
      filters: { operator: 'or', items: [{ fieldExternalId: 'name', operator: 'any_of', value: ['Ada', 'Bob'] }, { fieldExternalId: 'amount', operator: 'exists' }] },
      sort: [{ fieldExternalId: 'amount', order: 'DESC' }],
      fieldExternalIds: ['name'],
      limit: 10,
    });
  });
});

describe('Delete Records', () => {
  test('sends 450 ids as requests of 200, 200 and 50, one after another', async () => {
    const ids = Array.from({ length: 450 }, (_, index) => `r${index}`);
    replies = [0, 1, 2].map(() => ({ status: 200, payload: (request: RecordedRequest) => ({ records: idsOf(request).map((id) => ({ id, deleted: true })) }) }));

    const output = await runDeleteRecords({ tableExternalId: 'orders', ids });

    expect(requests.filter((request) => request.method === 'DELETE').map((request) => idsOf(request).length)).toEqual([200, 200, 50]);
    expect(output).toHaveLength(450);
  });
});

function runCreateRecords(propsValue: StaticPropsValue<typeof createRecords.props>) {
  const base = createMockActionContext<typeof createRecords.props>({ propsValue });
  return createRecords.run({ ...base, server: { ...base.server, apiUrl } });
}

function runCreateTable(propsValue: StaticPropsValue<typeof createTable.props>) {
  const base = createMockActionContext<typeof createTable.props>({ propsValue });
  return createTable.run({ ...base, server: { ...base.server, apiUrl } });
}

function runClearFields(propsValue: StaticPropsValue<typeof clearFields.props>) {
  const base = createMockActionContext<typeof clearFields.props>({ propsValue });
  return clearFields.run({ ...base, server: { ...base.server, apiUrl } });
}

function runUpdateRecord(propsValue: StaticPropsValue<typeof updateRecord.props>) {
  const base = createMockActionContext<typeof updateRecord.props>({ propsValue });
  return updateRecord.run({ ...base, server: { ...base.server, apiUrl } });
}

function runFindRecords(propsValue: StaticPropsValue<typeof findRecords.props>) {
  const base = createMockActionContext<typeof findRecords.props>({ propsValue });
  return findRecords.run({ ...base, server: { ...base.server, apiUrl } });
}

function runDeleteRecords(propsValue: StaticPropsValue<typeof deleteRecords.props>) {
  const base = createMockActionContext<typeof deleteRecords.props>({ propsValue });
  return deleteRecords.run({ ...base, server: { ...base.server, apiUrl } });
}

function recordWrites(): RecordedRequest[] {
  return requests.filter((request) => request.method === 'POST' && /\/records(\/update)?$/.test(request.url));
}

function listBodies(): Record<string, unknown>[] {
  return requests.filter((request) => request.url.endsWith('/records/list')).map((request) => request.body);
}

function bodyLimit(request: RecordedRequest): number {
  return Number(request.body['limit']);
}

function idsOf(request: RecordedRequest): string[] {
  const ids = request.body['ids'];
  return Array.isArray(ids) ? ids.map(String) : [];
}

function records(count: number) {
  return Array.from({ length: count }, (_, index) => ({ id: `r${index}`, created: 'c', updated: 'u', fields: {} }));
}

type RecordedRequest = {
  method: string;
  url: string;
  body: Record<string, unknown>;
};

type Reply = {
  status: number;
  payload: unknown | ((request: RecordedRequest) => unknown);
};
