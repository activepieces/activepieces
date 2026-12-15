import http from 'node:http';
import { createMockActionContext } from '@activepieces/pieces-framework';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { createRecords } from '../src/lib/actions/create-records';
import { updateRecord } from '../src/lib/actions/update-record';
import { findRecords } from '../src/lib/actions/find-records';

const tables = [
  { id: 'tbl_a', externalId: 'ext_a', name: 'Orders' },
  { id: 'tbl_b', externalId: 'ext_b', name: 'Customers' },
];
const fieldsByTable: Record<string, unknown[]> = {
  tbl_a: [
    { id: 'fa_name', name: 'Name', externalId: 'a_name', type: 'TEXT', tableId: 'tbl_a' },
    { id: 'fa_price', name: 'Price', externalId: 'a_price', type: 'NUMBER', tableId: 'tbl_a' },
  ],
  tbl_b: [
    { id: 'fb_name', name: 'Name', externalId: 'b_name', type: 'TEXT', tableId: 'tbl_b' },
    { id: 'fb_price', name: 'Price', externalId: 'b_price', type: 'NUMBER', tableId: 'tbl_b' },
  ],
};

let server: http.Server;
let apiUrl = '';
let requests: { method: string; url: string; body: string }[] = [];

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      const url = req.url ?? '';
      requests.push({ method: req.method ?? '', url, body });
      const send = (status: number, payload: unknown) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(payload));
      };
      const query = new URL(url, 'http://x').searchParams;
      if (req.method === 'GET' && url.startsWith('/v1/tables?')) {
        const wanted = query.get('externalIds[0]') ?? query.get('externalIds');
        return send(200, { data: tables.filter((table) => wanted === null || table.externalId === wanted), next: null, previous: null });
      }
      if (req.method === 'GET' && url.startsWith('/v1/fields')) return send(200, fieldsByTable[query.get('tableId') ?? ''] ?? []);
      if (req.method === 'POST' && url === '/v1/records') {
        const records: unknown[] = JSON.parse(body).records;
        return send(201, records.map((_, index) => ({ id: `rec_${index}`, created: '', updated: '', cells: {} })));
      }
      if (req.method === 'GET' && url.startsWith('/v1/records?')) return send(200, { data: [], next: null, previous: null });
      if (url.startsWith('/v1/records/rec_1')) return send(200, { id: 'rec_1', tableId: query.get('tableId') ?? 'tbl_a', created: '', updated: '', cells: {} });
      send(404, { message: 'not found' });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('no port');
  apiUrl = `http://127.0.0.1:${address.port}/`;
});
afterAll(() => server.close());
beforeEach(() => {
  requests = [];
});

describe('Update Record with a mapped Table', () => {
  test('resolves to the table the values were saved for: updates the record', async () => {
    await updateRecord.run(context({ table_id: 'ext_a', record_id: 'rec_1', values: { a_name: 'Widget', a_price: 5 } }));
    const write = writes().find((request) => request.url.startsWith('/v1/records/rec_1'));
    expect(write?.body).toContain('fa_name');
    expect(write?.body).toContain('Widget');
  });

  test('resolves to another table: fails, names the columns, writes nothing', async () => {
    await expect(updateRecord.run(context({ table_id: 'ext_b', record_id: 'rec_1', values: { a_name: 'Widget' } }))).rejects.toThrow(/no longer exists in this table.*"Name"/);
    expect(writes()).toEqual([]);
  });

  test('resolves to an empty value: fails asking for a table, writes nothing', async () => {
    await expect(updateRecord.run(context({ table_id: '', record_id: 'rec_1', values: { a_name: 'Widget' } }))).rejects.toThrow(/Select a table/);
    expect(writes()).toEqual([]);
  });

  test('resolves to a table that does not exist: fails, writes nothing', async () => {
    await expect(updateRecord.run(context({ table_id: 'ext_missing', record_id: 'rec_1', values: { a_name: 'Widget' } }))).rejects.toThrow(/not found/);
    expect(writes()).toEqual([]);
  });
});

describe('Create Record(s) with a mapped Table', () => {
  test('resolves to the table the values were saved for: creates the row', async () => {
    await createRecords.run(context({ table_id: 'ext_a', values: { values: [{ a_name: 'Widget', a_price: 5 }] } }));
    expect(writes()).toHaveLength(1);
    expect(writes()[0].body).toContain('Widget');
  });

  test('resolves to another table: fails and creates no row', async () => {
    const result = await createRecords.run(context({ table_id: 'ext_b', values: { values: [{ a_name: 'Widget' }] } })).then(() => 'created', (error: Error) => error.message);
    expect(result).toMatch(/no longer exists|Unknown column|a_name/);
    expect(writes()).toEqual([]);
  });

  test('resolves to an empty value: fails and creates no row', async () => {
    await expect(createRecords.run(context({ table_id: '', values: { values: [{ a_name: 'Widget' }] } }))).rejects.toThrow();
    expect(writes()).toEqual([]);
  });
});

describe('Find Records with a mapped Table', () => {
  const savedFilter = { filters: [{ field: { id: 'a_price', type: 'NUMBER', name: 'Price' }, operator: 'eq', value: '5' }] };

  test('resolves to the table the filter was saved for: filters on that column', async () => {
    await findRecords.run(context({ table_id: 'ext_a', filters: savedFilter }));
    const list = requests.find((request) => request.method === 'GET' && request.url.startsWith('/v1/records?'));
    expect(decodeURIComponent(list?.url ?? '')).toContain('fa_price');
  });

  test('resolves to another table: fails instead of returning every row', async () => {
    await expect(findRecords.run(context({ table_id: 'ext_b', filters: savedFilter }))).rejects.toThrow(/Price/);
    expect(requests.some((request) => request.method === 'GET' && request.url.startsWith('/v1/records?'))).toBe(false);
  });
});

function writes() {
  return requests.filter((request) => request.method === 'POST' && request.url.startsWith('/v1/records'));
}

function context(propsValue: Record<string, unknown>) {
  return Reflect.apply(fakeContext, undefined, [propsValue]);
}

function fakeContext(propsValue: Record<string, unknown>) {
  const base = createMockActionContext({ propsValue });
  return { ...base, server: { ...base.server, apiUrl, token: 't' } };
}
