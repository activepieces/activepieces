import { PropertyType } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { deleteRows } from '../src/lib/actions/delete-rows';
import { searchRows } from '../src/lib/actions/search-rows';
import { updateRow } from '../src/lib/actions/update-row';
import { upsertRow } from '../src/lib/actions/upsert-row';
import { supabaseCommon } from '../src/lib/common/props';
import { fakeSupabase } from './helpers/fake-supabase';

const TARGET = { table_name: 'customers', filter_type: 'eq', filter_value: '5', update_data: { title: 'A' } };

async function searchQuery(filter: object): Promise<string[]> {
  const requests = fakeSupabase.install();
  await fakeSupabase.run({ step: searchRows, propsValue: { table_name: 'customers', filters: [filter] } });
  const { searchParams } = fakeSupabase.rowRequest(requests).url;
  return [...searchParams].map(([name, value]) => `${name}=${value}`);
}

afterEach(() => vi.unstubAllGlobals());

describe('Is one of with a typed list', () => {
  test.each([
    ['[1234567890123456789, 2]', '(1234567890123456789,2)'],
    ['[-1234567890123456789,0.12345678901234567891]', '(-1234567890123456789,0.12345678901234567891)'],
    ['["12, 13", 1234567890123456789, "a \\"b\\"", true]', '("12, 13",1234567890123456789,"a \\"b\\"",true)'],
    ['[1e3, 7]', '(1000,7)'],
    ['[{"a":1}]', '("{\\"a\\":1}")'],
  ])('%s', async (value, expected) => {
    expect(await searchQuery({ field: 'external_id', operator: 'in', value })).toContain(`external_id=in.${expected}`);
  });
});

test('Upsert Row refuses to empty its match column and writes nothing', async () => {
  const requests = fakeSupabase.install();
  const propsValue = { table_name: 'customers', on_conflict: 'id', row_data: { id: '5', title: 'A' }, columns_to_clear: ['id'] };
  await expect(fakeSupabase.run({ step: upsertRow, propsValue })).rejects.toThrow("'id' is the match column");
  expect(requests).toHaveLength(0);
});

describe('column names that PostgREST uses itself', () => {
  const names = ['limit', 'offset', 'order', 'and', 'or', 'select', 'columns', 'on_conflict'];

  test.each(names)('Search Rows filters by %s', async (field) => {
    expect(await searchQuery({ field, operator: 'eq', value: '5' })).toContain(`"${field}"=eq.5`);
  });
  test.each(names)('Delete Rows filters by %s', async (filter_column) => {
    const requests = fakeSupabase.install();
    await fakeSupabase.run({ step: deleteRows, propsValue: { ...TARGET, filter_column, return_deleted: true } });
    expect(fakeSupabase.rowRequest(requests).url.searchParams.get(`"${filter_column}"`)).toBe('eq.5');
  });
  test.each(names)('Update Row filters by %s', async (filter_column) => {
    const requests = fakeSupabase.install();
    await fakeSupabase.run({ step: updateRow, propsValue: { ...TARGET, filter_column, return_updated: true } });
    expect(fakeSupabase.rowRequest(requests).url.searchParams.get(`"${filter_column}"`)).toBe('eq.5');
  });
  test('only the last part of a related column is quoted', async () => {
    expect(await searchQuery({ field: 'orders.limit', operator: 'eq', value: '5' })).toContain('orders."limit"=eq.5');
  });
  test.each(['title', 'Full Näme', 'orders.id', 'orders.select', 'meta->>limit', 'meta->a->>b', '"limit"'])(
    '%s is sent unchanged',
    async (field) => {
      expect(await searchQuery({ field, operator: 'eq', value: '5' })).toContain(`${field}=eq.5`);
    }
  );
  test.each([
    ['Delete Rows', deleteRows, ' '],
    ['Delete Rows', deleteRows, 'meta->>a.limit'],
    ['Update Row', updateRow, ' '],
    ['Update Row', updateRow, 'meta->>a.limit'],
  ])('%s sends nothing without a usable filter (%#)', async (_name, step, filter_column) => {
    const requests = fakeSupabase.install();
    await expect(fakeSupabase.run({ step, propsValue: { ...TARGET, filter_column } })).rejects.toThrow(/filter by/);
    expect(requests.filter(({ method }) => method !== 'GET')).toHaveLength(0);
  });
});

test.each([
  ['Create Row', supabaseCommon.table_columns],
  ['Update Row', supabaseCommon.update_fields],
  ['Upsert Row', supabaseCommon.upsert_fields],
])('%s shows a JSON field for a jsonb column', async (_name, property) => {
  fakeSupabase.install();
  expect((await fakeSupabase.fields({ property }))['meta'].type).toBe(PropertyType.JSON);
});
