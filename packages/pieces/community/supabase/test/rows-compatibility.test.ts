import { PropertyType } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createRow } from '../src/lib/actions/create-row';
import { deleteRows } from '../src/lib/actions/delete-rows';
import { getTableSchema } from '../src/lib/actions/get-table-schema';
import { listTables } from '../src/lib/actions/list-tables';
import { searchRows } from '../src/lib/actions/search-rows';
import { updateRow } from '../src/lib/actions/update-row';
import { upsertRow } from '../src/lib/actions/upsert-row';
import { supabaseClient } from '../src/lib/common/client';
import { supabaseCommon } from '../src/lib/common/props';
import { fakeSupabase, RecordedRequest } from './helpers/fake-supabase';

const COLUMN_FUNCTION = [
  { column_name: 'id', data_type: 'bigint', is_nullable: 'NO', column_default: "nextval('customers_id_seq')" },
  { column_name: 'email', data_type: 'character varying', is_nullable: 'NO', column_default: null },
  { column_name: 'tags', data_type: 'ARRAY', is_nullable: 'YES', column_default: null },
];
const UPDATE = { table_name: 'customers', filter_column: 'id', filter_type: 'eq', filter_value: '1' };

function sentRow(requests: RecordedRequest[]) {
  return JSON.parse(fakeSupabase.rowRequest(requests).body);
}

async function search(propsValue: object) {
  const requests = fakeSupabase.install();
  await fakeSupabase.run({ step: searchRows, propsValue: { table_name: 'customers', ...propsValue } });
  return fakeSupabase.rowRequest(requests);
}

afterEach(() => vi.unstubAllGlobals());

describe('values saved by version 0.4.6', () => {
  const saved = { is_active: false, external_id: 12, due_on: '2026-12-25T00:00:00.000Z', tags: ['a'], meta: { a: 1 }, title: null };

  test('Create Row sends them unchanged', async () => {
    const requests = fakeSupabase.install();
    await fakeSupabase.run({ step: createRow, propsValue: { table_name: 'customers', row_data: saved } });
    expect(sentRow(requests)).toEqual(saved);
  });
  test('Update Row sends them unchanged and ignores the removed switch', async () => {
    const requests = fakeSupabase.install({ contentRange: '*/2' });
    const output = await fakeSupabase.run({ step: updateRow, propsValue: { ...UPDATE, count_updated: false, update_data: saved } });
    expect(sentRow(requests)).toEqual(saved);
    expect(output).toEqual({ success: true, updated_count: 2 });
  });
  test('true and false are still choices of a yes/no field', async () => {
    fakeSupabase.install();
    const { is_active } = await fakeSupabase.fields({ property: supabaseCommon.update_fields });
    expect(is_active).toMatchObject({ options: { options: [{ value: true }, { value: false }] } });
  });
  test('Search Rows works without the new fields', async () => {
    const { url, headers } = await search({ filters: [{ field: 'meta->a', operator: 'eq', value: '1' }] });
    expect(url.searchParams.get('meta->a')).toBe('eq.1');
    expect(headers.get('accept-profile')).toBe('public');
  });
});

describe('a project with the get_table_columns function', () => {
  test('its columns give the fields', async () => {
    fakeSupabase.install({ columnFunction: COLUMN_FUNCTION });
    const fields = await fakeSupabase.fields({ property: supabaseCommon.table_columns });
    expect(Object.keys(fields)).toEqual(['id', 'email', 'tags']);
    expect(fields.id.type).toBe(PropertyType.SHORT_TEXT);
    expect(fields.tags.type).toBe(PropertyType.ARRAY);
    expect(fields.email.description).toContain('Required.');
  });
  test('Get Table Schema keeps its output', async () => {
    fakeSupabase.install({ columnFunction: COLUMN_FUNCTION });
    const output = await fakeSupabase.run({ step: getTableSchema, propsValue: { table_name: 'customers' } });
    expect(output).toContainEqual({ column_name: 'email', data_type: 'character varying', format: null, description: null });
  });
  test('it is not used for another schema', async () => {
    const requests = fakeSupabase.install({ columnFunction: COLUMN_FUNCTION });
    const fields = await fakeSupabase.fields({ property: supabaseCommon.table_columns, input: { schema: 'sales' } });
    expect(Object.keys(fields)).toContain('title');
    expect(requests.every(({ url }) => !url.pathname.includes('/rpc/'))).toBe(true);
  });
  test('it decides about a blank match value when the schema cannot be read', async () => {
    const requests = fakeSupabase.install({ schemaStatus: 401, schemaError: fakeSupabase.SCHEMA_CLOSED, columnFunction: COLUMN_FUNCTION });
    await fakeSupabase.run({ step: upsertRow, propsValue: { table_name: 'customers', on_conflict: 'id', row_data: { email: 'a' } } });
    expect(sentRow(requests)).toEqual({ email: 'a' });
  });
});

describe('Upsert Row match value', () => {
  test.each([undefined, null, ''])('a blank automatic ID (%j) adds the row', async (id) => {
    const requests = fakeSupabase.install({ contentRange: '*/1' });
    const output = await fakeSupabase.run({ step: upsertRow, propsValue: { table_name: 'customers', on_conflict: 'id', row_data: { id, title: 'A' } } });
    expect(sentRow(requests)).toEqual({ title: 'A' });
    expect(output).toEqual({ success: true, upserted_count: 1 });
  });
  test('0 and false are values', async () => {
    const requests = fakeSupabase.install();
    await fakeSupabase.run({ step: upsertRow, propsValue: { table_name: 'customers', on_conflict: 'external_id', row_data: { external_id: 0 } } });
    expect(sentRow(requests)).toEqual({ external_id: 0 });
  });
  test('the match column cannot be cleared', async () => {
    fakeSupabase.install();
    await expect(
      fakeSupabase.run({ step: upsertRow, propsValue: { table_name: 'customers', on_conflict: 'email', row_data: { email: 'a' }, columns_to_clear: ['email'] } })
    ).rejects.toThrow(/email/);
  });
});

test('Columns to Clear sends null', async () => {
  const requests = fakeSupabase.install();
  await fakeSupabase.run({ step: updateRow, propsValue: { ...UPDATE, update_data: { title: 'A', tags: [] }, columns_to_clear: ['tags'] } });
  expect(sentRow(requests)).toEqual({ title: 'A', tags: null });
});

describe('Is one of in Update Row and Delete Rows', () => {
  test.each([
    ['a list', ['a', 'b, c', 'say "x"'], 'in.(a,"b, c","say \\"x\\"")'],
    ['mapped text', 'active, pending', 'in.(active,pending)'],
  ])('reads %s', async (_name, filter_values, expected) => {
    const requests = fakeSupabase.install();
    await fakeSupabase.run({ step: deleteRows, propsValue: { ...UPDATE, filter_type: 'in', filter_values } });
    expect(fakeSupabase.rowRequest(requests).url.searchParams.get('id')).toBe(expected);
  });
  test.each([
    ['no value', { filter_type: 'eq', filter_value: undefined }],
    ['an empty list', { filter_type: 'in', filter_values: [] }],
    ['only commas', { filter_type: 'in', filter_values: ' , ' }],
  ])('nothing is deleted with %s', async (_name, filter) => {
    const requests = fakeSupabase.install();
    await expect(fakeSupabase.run({ step: deleteRows, propsValue: { ...UPDATE, ...filter } })).rejects.toThrow(/value/i);
    expect(requests).toHaveLength(0);
  });
  test.each([['is_null', 'is.null'], ['is_not_null', 'not.is.null']])('%s needs no value', async (filter_type, expected) => {
    const requests = fakeSupabase.install();
    await fakeSupabase.run({ step: deleteRows, propsValue: { ...UPDATE, filter_type, filter_value: undefined } });
    expect(fakeSupabase.rowRequest(requests).url.searchParams.get('id')).toBe(expected);
  });
});

describe('Search Rows', () => {
  test.each(['Equals', 'equals', 'EQ'])('accepts the condition %s', async (operator) => {
    const { url } = await search({ filters: [{ field: 'title', operator, value: 'A' }] });
    expect(url.searchParams.get('title')).toBe('eq.A');
  });
  test.each([
    ['contains', '{a,b}', 'cs.{a,b}'],
    ['contains', { a: 1 }, 'cs.{"a":1}'],
    ['containedBy', ['a', 'b'], 'cd.{a,b}'],
    ['is', null, 'is.null'],
  ])('sends %s %j as before', async (operator, value, expected) => {
    const { url } = await search({ filters: [{ field: 'tags', operator, value }] });
    expect(url.searchParams.get('tags')).toBe(expected);
  });
  test('the primary key follows the chosen order', async () => {
    const { url } = await search({ order_by: 'title', order_direction: 'desc' });
    expect(url.searchParams.get('order')).toBe('title.desc,id.asc');
  });
  test('works when the primary key cannot be read', async () => {
    const requests = fakeSupabase.install({ schemaStatus: 401, schemaError: fakeSupabase.SCHEMA_CLOSED });
    await fakeSupabase.run({ step: searchRows, propsValue: { table_name: 'customers' } });
    expect(fakeSupabase.rowRequest(requests).url.searchParams.get('order')).toBeNull();
  });
});

describe('schema and keys', () => {
  test('a write goes to the chosen schema', async () => {
    const requests = fakeSupabase.install();
    await fakeSupabase.run({ step: createRow, propsValue: { table_name: 'customers', schema: 'sales', row_data: { title: 'A' } } });
    expect(fakeSupabase.rowRequest(requests).headers.get('content-profile')).toBe('sales');
  });
  test('List Tables reads the chosen schema', async () => {
    const requests = fakeSupabase.install();
    expect(await fakeSupabase.run({ step: listTables, propsValue: { schema: 'sales' } })).toEqual([{ name: 'customers' }]);
    expect(requests[0].headers.get('accept-profile')).toBe('sales');
  });
  test.each([['sb_secret_abc', null], ['eyJ.fake.key', 'Bearer eyJ.fake.key']])('the client sends %s correctly', async (apiKey, authorization) => {
    const requests = fakeSupabase.install();
    await supabaseClient.create({ auth: { url: fakeSupabase.PROJECT_URL, apiKey } }).from('customers').select();
    expect(requests[0].headers.get('apikey')).toBe(apiKey);
    expect(requests[0].headers.get('authorization')).toBe(authorization);
  });
});
