/// <reference types="vitest/globals" />

import http from 'node:http';
import { createMockActionContext } from '@activepieces/pieces-framework';
import { createRecords } from '../src/lib/actions/create-records';
import { updateRecord } from '../src/lib/actions/update-record';
import { getRecord } from '../src/lib/actions/get-record';
import { deleteRecord } from '../src/lib/actions/delete-record';
import { findRecords } from '../src/lib/actions/find-records';
import { tablesCommon } from '../src/lib/common';

type Req = { method: string; url: string; body: string };
let server: http.Server;
let apiUrl: string;
let requests: Req[] = [];
let fields: unknown[] = [];
let fieldsStatus = 200;
let tablesPayload: unknown[] = [];
let deleteMode: 'ok' | 'drop-then-404' | 'always-404' = 'ok';
let deleteCalls = 0;

const baseFields = [
  { id: 'fld_name', name: 'Name', externalId: 'name', type: 'TEXT', tableId: 'tbl_1' },
  { id: 'fld_email', name: 'Email', externalId: 'email', type: 'TEXT', tableId: 'tbl_1' },
  { id: 'fld_amount', name: 'Amount', externalId: 'amount', type: 'NUMBER', tableId: 'tbl_1' },
  { id: 'fld_due', name: 'Due', externalId: 'due', type: 'DATE', tableId: 'tbl_1' },
  { id: 'fld_status', name: 'Status', externalId: 'status', type: 'STATIC_DROPDOWN', tableId: 'tbl_1', data: { options: [{ value: 'Done' }, { value: 'Open' }] } },
];

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const url = req.url ?? '';
      requests.push({ method: req.method ?? '', url, body });
      const send = (status: number, payload: unknown) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(payload));
      };
      if (req.method === 'GET' && url.startsWith('/v1/tables?')) return send(200, { data: tablesPayload, next: null, previous: null });
      if (req.method === 'GET' && url.startsWith('/v1/fields')) return send(fieldsStatus, fieldsStatus === 200 ? fields : { message: 'boom' });
      if (req.method === 'POST' && url === '/v1/records') {
        const recs: unknown[] = JSON.parse(body).records;
        return send(201, recs.map((_, i) => ({ id: `rec_${i}`, created: '', updated: '', cells: {} })));
      }
      if (req.method === 'POST' && url.startsWith('/v1/tables/')) return send(200, {});
      if (req.method === 'GET' && url.startsWith('/v1/records?')) return send(200, { data: [], next: null, previous: null });
      if (url.startsWith('/v1/records/rec_other')) return send(200, { id: 'rec_other', tableId: 'tbl_2', created: '', updated: '', cells: {} });
      if (url.startsWith('/v1/records/rec')) return send(200, { id: 'rec_1', tableId: 'tbl_1', created: '', updated: '', cells: {} });
      if (req.method === 'DELETE' && url.startsWith('/v1/records')) {
        deleteCalls++;
        if (deleteMode === 'drop-then-404') {
          if (deleteCalls === 1) return req.socket.destroy();
          return send(404, { message: 'not found' });
        }
        if (deleteMode === 'always-404') return send(404, { message: 'not found' });
        return send(200, []);
      }
      send(404, { message: 'not found' });
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const a = server.address();
  if (a === null || typeof a === 'string') throw new Error('no port');
  apiUrl = `http://127.0.0.1:${a.port}/`;
});
afterAll(() => server.close());
beforeEach(() => {
  requests = [];
  fields = baseFields;
  fieldsStatus = 200;
  tablesPayload = [{ id: 'tbl_1', externalId: 'ext_1', name: 'T' }];
  deleteMode = 'ok';
  deleteCalls = 0;
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function ctx(propsValue: any): any {
  const base = createMockActionContext({ propsValue });
  return { ...base, server: { ...base.server, apiUrl, token: 't' } };
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const propsCtx = (): any => ({ server: { apiUrl, token: 't' }, project: { id: 'p' } });
const posted = () => requests.filter((r) => r.method === 'POST' && r.url === '/v1/records');
const postedCells = () => JSON.parse(posted()[0].body).records;

describe('PIE-1588 record id path traversal', () => {
  test('update-record never reaches /clear with a ../ record id', async () => {
    await updateRecord.run(ctx({ table_id: 'ext_1', record_id: '../tables/tbl_1/clear', values: { name: 'x' } })).catch(() => undefined);
    expect(requests.some((r) => r.url.includes('/clear'))).toBe(false);
  });
  test('get-record keeps the id in one path segment', async () => {
    await getRecord.run(ctx({ table_id: 'ext_1', record_id: '../tables/tbl_1' })).catch(() => undefined);
    expect(requests.some((r) => r.url.startsWith('/v1/tables/tbl_1'))).toBe(false);
  });
});

describe('PIE-1584 / 1445 field load failure and reserved keys', () => {
  test('createFieldProperties throws when the fields request fails', async () => {
    fieldsStatus = 500;
    await expect(tablesCommon.createFieldProperties({ tableId: 'tbl_1', context: propsCtx() })).rejects.toThrow();
  });
  test('create-records values props throw when the fields request fails', async () => {
    fieldsStatus = 500;
    await expect(createRecords.props.values.props({ table_id: 'ext_1' } as never, propsCtx())).rejects.toThrow();
  });
  test('PIE-1445 a column with externalId "markdown" still gets the records form', async () => {
    fields = [{ id: 'fld_md', name: 'Notes', externalId: 'markdown', type: 'TEXT', tableId: 'tbl_1' }];
    const props = await createRecords.props.values.props({ table_id: 'ext_1' } as never, propsCtx());
    expect(Object.keys(props)).toContain('values');
  });
  test('PIE-1445 a column with externalId "__proto__" is in the form', async () => {
    fields = [JSON.parse('{"id":"fld_p","name":"Proto","externalId":"__proto__","type":"TEXT","tableId":"tbl_1"}')];
    const props = await tablesCommon.createFieldProperties({ tableId: 'tbl_1', context: propsCtx() });
    expect(Object.prototype.hasOwnProperty.call(props, '__proto__')).toBe(true);
  });
});

describe('PIE-1468 / 1475 empty mapped table must not replace the saved form', () => {
  test('update-record values props throw (not a note) on empty table', async () => {
    await expect(updateRecord.props.values.props({ table_id: '' } as never, propsCtx())).rejects.toThrow();
  });
  test('find-records filters props throw (not a note) on empty table', async () => {
    await expect(findRecords.props.filters.props({ table_id: '' } as never, propsCtx())).rejects.toThrow();
  });
});

describe('PIE-1466 empty / mismatched table key', () => {
  test('empty externalId throws', async () => {
    await expect(tablesCommon.convertTableExternalIdToId('', propsCtx())).rejects.toThrow();
  });
  test('server returning another table throws', async () => {
    tablesPayload = [{ id: 'tbl_9', externalId: 'other', name: 'Newest' }];
    await expect(tablesCommon.convertTableExternalIdToId('ext_1', propsCtx())).rejects.toThrow();
  });
});

describe('Update Record', () => {
  test('PIE-1583 value for a deleted column fails and names it', async () => {
    await expect(updateRecord.run(ctx({ table_id: 'ext_1', record_id: 'rec_1', values: { old_col: 'x' } }))).rejects.toThrow(/old_col/);
  });
  test('PIE-1430 null for a column is skipped', async () => {
    await expect(updateRecord.run(ctx({ table_id: 'ext_1', record_id: 'rec_1', values: { name: null, amount: 5 } }))).resolves.toBeDefined();
  });
  test('PIE-1452 "Infinity" in a Number column is rejected', async () => {
    await expect(updateRecord.run(ctx({ table_id: 'ext_1', record_id: 'rec_1', values: { amount: 'Infinity' } }))).rejects.toThrow();
  });
  test('PIE-1452 blank text in a Number column is not saved raw', async () => {
    await updateRecord.run(ctx({ table_id: 'ext_1', record_id: 'rec_1', values: { amount: '   ' } })).catch(() => undefined);
    const upd = requests.find((r) => r.method === 'POST' && r.url === '/v1/records/rec_1');
    expect(upd === undefined || !upd.body.includes('"   "')).toBe(true);
  });
  test('PIE-1440 a value that is not a Single Select option fails', async () => {
    await expect(updateRecord.run(ctx({ table_id: 'ext_1', record_id: 'rec_1', values: { status: 'done' } }))).rejects.toThrow();
  });
});

describe('Create Record(s) – Records as JSON', () => {
  test('PIE-1559 unknown keys fail and no blank row is posted', async () => {
    await expect(createRecords.run(ctx({ table_id: 'ext_1', values: {}, records: [{ email: 'test' }] }))).rejects.toThrow();
    expect(posted()).toHaveLength(0);
  });
  test('PIE-1571 "abc" in a Number column fails', async () => {
    await expect(createRecords.run(ctx({ table_id: 'ext_1', values: {}, records: [{ Amount: 'abc' }] }))).rejects.toThrow();
  });
  test('PIE-1571 "next week" in a Date column fails', async () => {
    await expect(createRecords.run(ctx({ table_id: 'ext_1', values: {}, records: [{ Due: 'next week' }] }))).rejects.toThrow();
  });
  test('PIE-1436 objects are saved as JSON text', async () => {
    await createRecords.run(ctx({ table_id: 'ext_1', values: {}, records: [{ Name: { x: 1 } }] }));
    expect(postedCells()[0][0].value).toBe('{"x":1}');
  });
  test('PIE-1459 a null item does not fail with a bare TypeError', async () => {
    const err = await createRecords.run(ctx({ table_id: 'ext_1', values: {}, records: [{ Name: 'a' }, null] })).then(() => null, (e: Error) => e);
    expect(err?.message ?? '').not.toMatch(/Cannot convert undefined or null/);
  });
  test('PIE-1440 create: value not a Single Select option fails', async () => {
    await expect(createRecords.run(ctx({ table_id: 'ext_1', values: { values: [{ status: 'done' }] } }))).rejects.toThrow();
  });
});

describe('Find Records', () => {
  test('PIE-1574 filter on a deleted column fails and names it', async () => {
    const filters = { filters: [{ field: { id: 'gone', type: 'TEXT', name: 'Old' }, operator: 'eq', value: 'x' }] };
    await expect(findRecords.run(ctx({ table_id: 'ext_1', filters }))).rejects.toThrow(/Old|gone/);
  });
  test('PIE-1574 filter on a deleted then recreated column says so', async () => {
    const filters = { filters: [{ field: { id: 'old_status', type: 'TEXT', name: 'Status' }, operator: 'eq', value: 'x' }] };
    await expect(findRecords.run(ctx({ table_id: 'ext_1', filters }))).rejects.toThrow(/"Status" was deleted and recreated/);
  });
  test('PIE-1564 number filter value is sent normalised', async () => {
    const filters = { filters: [{ field: { id: 'amount', type: 'NUMBER', name: 'Amount' }, operator: 'eq', value: '5.50' }] };
    await findRecords.run(ctx({ table_id: 'ext_1', filters })).catch(() => undefined);
    const list = requests.find((r) => r.method === 'GET' && r.url.startsWith('/v1/records?'));
    expect(decodeURIComponent(list?.url ?? '')).toMatch(/\[value\]=5\.5(&|$)/);
  });
});

describe('Delete Record(s)', () => {
  test('PIE-1439 empty id list fails', async () => {
    await expect(deleteRecord.run(ctx({ table_id: 'ext_1', records_ids: [] }))).rejects.toThrow();
  });
  test('PIE-1482 lost reply then 404 on retry is success', async () => {
    deleteMode = 'drop-then-404';
    await expect(deleteRecord.run(ctx({ table_id: 'ext_1', records_ids: ['rec_1'] }))).resolves.toEqual({ success: true, deleted: ['rec_1'], notFound: [] });
  });
  test('PIE-1482 deleting an already deleted id succeeds and lists it as not found', async () => {
    deleteMode = 'always-404';
    await expect(deleteRecord.run(ctx({ table_id: 'ext_1', records_ids: ['rec_1'] }))).resolves.toEqual({ success: true, deleted: [], notFound: ['rec_1'] });
    expect(deleteCalls).toBe(1);
  });
  test('PIE-1482 a normal delete lists the ids as deleted', async () => {
    await expect(deleteRecord.run(ctx({ table_id: 'ext_1', records_ids: ['rec_1', 'rec_2'] }))).resolves.toEqual({ success: true, deleted: ['rec_1', 'rec_2'], notFound: [] });
  });
});

describe('Get Record checks the selected table', () => {
  test('a record from another table is reported as not found', async () => {
    await expect(getRecord.run(ctx({ table_id: 'ext_1', record_id: 'rec_other' }))).rejects.toThrow(/not found in the selected table/);
  });
  test('a record from the selected table is returned', async () => {
    await expect(getRecord.run(ctx({ table_id: 'ext_1', record_id: 'rec_1' }))).resolves.toMatchObject({ id: 'rec_1' });
  });
});

describe('Shared cell normalisation', () => {
  const amount = { id: 'fld_amount', name: 'Amount', externalId: 'amount', type: 'NUMBER', tableId: 'tbl_1' } as never;
  test.each([
    ['05.50', '5.5'],
    ['-0', '0'],
    ['.5', '0.5'],
    ['12345678901234567890', '12345678901234567890'],
    ['1e3', '1000'],
    ['1e21', '1000000000000000000000'],
  ])('number %s is saved as %s', (value, expected) => {
    expect(tablesCommon.parseCellValue({ field: amount, value })).toBe(expected);
  });
  test.each(['Infinity', '   ', 'abc', '-', '0x10', '0b11', '0o7'])('number %j is rejected', (value) => {
    expect(() => tablesCommon.parseCellValue({ field: amount, value })).toThrow(/Amount/);
  });
});

describe('Create Record(s) – form and empty rows', () => {
  test('a valid Single Select option and an empty option are accepted', async () => {
    await createRecords.run(ctx({ table_id: 'ext_1', values: { values: [{ status: 'Done' }, { name: 'b', status: '' }] } }));
    expect(postedCells()).toEqual([[{ fieldId: 'fld_status', value: 'Done' }], [{ fieldId: 'fld_name', value: 'b' }]]);
  });
  test('a JSON row with only null values fails without posting', async () => {
    await expect(createRecords.run(ctx({ table_id: 'ext_1', values: {}, records: [{ Name: null }] }))).rejects.toThrow();
    expect(posted()).toHaveLength(0);
  });
  test('a null item next to a real row posts only the real row', async () => {
    await createRecords.run(ctx({ table_id: 'ext_1', values: {}, records: [{ Name: 'a' }, null] }));
    expect(postedCells()).toEqual([[{ fieldId: 'fld_name', value: 'a' }]]);
  });
  test('create-records values props throw (not a note) on empty table', async () => {
    await expect(createRecords.props.values.props({ table_id: '' } as never, propsCtx())).rejects.toThrow();
  });
  test('a table without columns still shows the no-fields note', async () => {
    fields = [];
    const props = await createRecords.props.values.props({ table_id: 'ext_1' } as never, propsCtx());
    expect(Object.keys(props)).toEqual(['markdown']);
  });
});

describe('PIE-1466 webhook cleanup with a blank table key', () => {
  test('makes no request', async () => {
    await tablesCommon.deleteWebhookFromTablesWithExternalId({ externalId: ' ', webhookId: 'w', context: propsCtx() });
    expect(requests).toEqual([]);
  });
});

describe('Date validation (QA)', () => {
  const due = { id: 'fld_due', name: 'Due', externalId: 'due', type: 'DATE', tableId: 'tbl_1' } as never;
  test.each(['1', '0', '2024-02-30', '12/31/2024', '2023-02-29', '2024-12-31T25:00:00Z'])('%j is rejected naming the column and format', (value) => {
    expect(() => tablesCommon.parseCellValue({ field: due, value })).toThrow(/"Due".*ISO 8601/);
  });
  test.each(['2024-02-29', '2024-12-31T14:30:00Z', '2024-12-31T14:30:00.123+02:00', '2024-12-31 14:30'])('%j is accepted unchanged', (value) => {
    expect(tablesCommon.parseCellValue({ field: due, value })).toBe(value);
  });
  test('a Date object is saved as ISO text', () => {
    expect(tablesCommon.parseCellValue({ field: due, value: new Date(Date.UTC(2024, 0, 2)) })).toBe('2024-01-02T00:00:00.000Z');
  });
});
