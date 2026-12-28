/// <reference types="vitest/globals" />

import http from 'node:http';
import { createMockActionContext } from '@activepieces/pieces-framework';
import { createTable } from '../src/lib/actions/create-table';
import { findRecords } from '../src/lib/actions/find-records';
import { tablesCommon } from '../src/lib/common';

const tableFields = [
  { id: 'fld_name', name: 'Name', externalId: 'ext_name', type: 'TEXT', tableId: 'tbl_1' },
  { id: 'fld_email', name: 'Email', externalId: 'ext_email', type: 'TEXT', tableId: 'tbl_1' },
  { id: 'fld_age', name: 'Age', externalId: 'ext_age', type: 'NUMBER', tableId: 'tbl_1' },
];

let server: http.Server;
let apiUrl: string;
let lastTableBody: { fields: { name: string; type: string; data: unknown }[] } | null = null;
let lastRecordsQuery = '';

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      const send = (status: number, payload: unknown) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(payload));
      };
      if (req.method === 'POST' && req.url === '/v1/tables') {
        lastTableBody = JSON.parse(body);
        return send(201, { id: 'tbl_new', externalId: 'ext_new', name: 'T' });
      }
      if (req.method === 'GET' && req.url?.startsWith('/v1/tables')) {
        return send(200, { data: [{ id: 'tbl_1', externalId: 'ext_1', name: 'T' }], next: null, previous: null });
      }
      if (req.method === 'GET' && req.url?.startsWith('/v1/fields')) {
        return send(200, tableFields);
      }
      if (req.method === 'GET' && req.url?.startsWith('/v1/records')) {
        lastRecordsQuery = decodeURIComponent(req.url);
        return send(200, { data: [], next: null, previous: null });
      }
      send(404, {});
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('no port');
  apiUrl = `http://127.0.0.1:${address.port}/`;
});

afterAll(() => server.close());

describe('Create Table with agent-style column types (PIE-1580)', () => {
  test.each([
    ['text', 'TEXT'],
    ['Number', 'NUMBER'],
    ['date', 'DATE'],
    ['date & time', 'DATETIME'],
    ['single select', 'STATIC_DROPDOWN'],
    ['STATIC_DROPDOWN', 'STATIC_DROPDOWN'],
  ])('maps "%s" to %s', async (input, expected) => {
    const base = createMockActionContext<typeof createTable.props>({
      propsValue: { name: 'T', fields: [{ name: 'Col', type: input, options: 'a, b' }] },
    });
    await createTable.run({ ...base, server: { ...base.server, apiUrl } });
    expect(lastTableBody?.fields[0].type).toBe(expected);
  });

  test('still rejects an unknown type', async () => {
    const base = createMockActionContext<typeof createTable.props>({
      propsValue: { name: 'T', fields: [{ name: 'Col', type: 'banana' }] },
    });
    await expect(createTable.run({ ...base, server: { ...base.server, apiUrl } })).rejects.toThrow();
  });
});

describe('Record field props expose the column name to agents (PIE-1575)', () => {
  test('each field description names its column', async () => {
    const props = await tablesCommon.createFieldProperties({ tableId: 'tbl_1', context: { server: { apiUrl, token: 't' } } });
    expect(props['ext_name'].description).toBe('Name (Text)');
    expect(props['ext_email'].description).toBe('Email (Text)');
    expect(props['ext_age'].description).toBe('Age (Number)');
  });
});

describe('Find Records with agent-style filters (PIE-1567)', () => {
  function run(filters: unknown[]) {
    const base = createMockActionContext<typeof findRecords.props>({
      propsValue: { table_id: 'ext_1', filters: { filters }, limit: undefined },
    });
    return findRecords.run({ ...base, server: { ...base.server, apiUrl } });
  }

  test('accepts a column name and operator label', async () => {
    await run([{ field: 'Email', operator: 'Equals', value: 'a@b.co' }]);
    expect(lastRecordsQuery).toContain('[fieldId]=fld_email');
    expect(lastRecordsQuery).toContain('[operator]=eq');
  });

  test('accepts a column name in any case and an operator code', async () => {
    await run([{ field: 'age', operator: 'gt', value: '30' }]);
    expect(lastRecordsQuery).toContain('[fieldId]=fld_age');
    expect(lastRecordsQuery).toContain('[operator]=gt');
  });

  test('type-checks against the real column type for a name', async () => {
    await expect(run([{ field: 'Age', operator: 'gt', value: 'abc' }])).rejects.toThrow();
  });

  test('keeps working with the builder field object', async () => {
    await run([{ field: { id: 'ext_name', type: 'TEXT', name: 'Name' }, operator: 'eq', value: 'Ada' }]);
    expect(lastRecordsQuery).toContain('[fieldId]=fld_name');
  });

  test('fails clearly on an unknown column', async () => {
    await expect(run([{ field: 'Nope', operator: 'eq', value: 'x' }])).rejects.toThrow(/Use a column name: Name, Email, Age/);
  });
});
