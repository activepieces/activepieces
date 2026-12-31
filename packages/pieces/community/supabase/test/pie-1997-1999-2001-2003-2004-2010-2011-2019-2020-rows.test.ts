import { afterEach, describe, expect, test, vi } from 'vitest';
import { createRow } from '../src/lib/actions/create-row';
import { deleteRows } from '../src/lib/actions/delete-rows';
import { searchRows } from '../src/lib/actions/search-rows';
import { updateRow } from '../src/lib/actions/update-row';
import { upsertRow } from '../src/lib/actions/upsert-row';
import { newRow } from '../src/lib/triggers/new-row';
import { fakeSupabase } from './helpers/fake-supabase';

const MATCH = { table_name: 'customers', filter_column: 'id', filter_type: 'eq', filter_value: '1' };

async function search(propsValue: object) {
  const requests = fakeSupabase.install();
  await fakeSupabase.run({ step: searchRows, propsValue: { table_name: 'customers', ...propsValue } });
  return fakeSupabase.rowRequest(requests).url.searchParams;
}

function filter({ field = 'status', operator = 'eq', value }: { field?: string; operator?: string; value: unknown }) {
  return { filters: [{ field, operator, value }] };
}

afterEach(() => vi.unstubAllGlobals());

describe('PIE-2020 column names', () => {
  test.each(['First Name', 'prénom'])('filters on %s', async (field) => {
    expect((await search(filter({ field, value: 'Jane' }))).get(field)).toBe('eq.Jane');
  });
  test('selects a related table and an alias', async () => {
    expect((await search({ columns: 'label:name, instruments(name)' })).get('select')).toBe('label:name,instruments(name)');
  });
});

describe('PIE-2004 Is one of', () => {
  test('guard: plain values', async () => {
    expect((await search(filter({ operator: 'in', value: 'active,pending' }))).get('status')).toBe('in.(active,pending)');
  });
  test.each([
    ['spaces after commas', 'active, pending', 'in.(active,pending)'],
    ['a mapped list', '["active","pending"]', 'in.(active,pending)'],
    ['a quoted value with a comma', '"Paris, France",Rome', 'in.("Paris, France",Rome)'],
  ])('reads %s', async (_name, value, expected) => {
    expect((await search(filter({ operator: 'in', value }))).get('status')).toBe(expected);
  });
});

test('PIE-1997 pages are read in primary key order', async () => {
  expect((await search({ page: 2 })).get('order')).toMatch(/^id\b/);
});

test('PIE-1999 the JSON example uses the form that works for text', () => {
  expect(JSON.stringify(searchRows.props.filters)).toContain('->>');
});

test('PIE-2001 an unknown condition names the accepted codes', async () => {
  fakeSupabase.install();
  await expect(
    fakeSupabase.run({ step: searchRows, propsValue: { table_name: 'customers', ...filter({ operator: 'same as', value: 'x' }) } })
  ).rejects.toThrow(/\beq\b.*\bneq\b/);
});

describe('PIE-2003 rows changed', () => {
  test('Update Row reports 0 when nothing matched', async () => {
    fakeSupabase.install({ contentRange: '*/0' });
    expect(await fakeSupabase.run({ step: updateRow, propsValue: { ...MATCH, update_data: { title: 'A' } } })).toMatchObject({ updated_count: 0 });
  });
  test('Delete Rows reports 0 when nothing matched', async () => {
    fakeSupabase.install({ contentRange: '*/0' });
    expect(await fakeSupabase.run({ step: deleteRows, propsValue: MATCH })).toMatchObject({ deleted_count: 0 });
  });
});

test.each([
  ['Create Row', createRow],
  ['Search Rows', searchRows],
  ['Update Row', updateRow],
  ['Upsert Row', upsertRow],
  ['Delete Rows', deleteRows],
  ['New Row', newRow],
])('PIE-2010 %s does not list the columns of a demo table', (_name, step) => {
  expect(JSON.stringify(step.outputSchema)).not.toContain('is_done');
});

describe('PIE-2011 New Row', () => {
  function deliver(event: object) {
    return fakeSupabase.run({
      step: newRow,
      propsValue: { table_name: 'customers', schema: 'public' },
      extra: { payload: { body: { type: 'INSERT', record: { id: 1 }, old_record: null, ...event } } },
    });
  }
  test('ignores a row of another table', async () => {
    expect(await deliver({ table: 'orders', schema: 'public' })).toEqual([]);
  });
  test('ignores the same table in another schema', async () => {
    expect(await deliver({ table: 'customers', schema: 'archive' })).toEqual([]);
  });
  test('guard: fires for the chosen table', async () => {
    expect(await deliver({ table: 'customers', schema: 'public' })).toHaveLength(1);
  });
});

describe('PIE-2019 schemas other than public', () => {
  test('the Table list is loaded from the chosen schema', async () => {
    const requests = fakeSupabase.install();
    await newRow.props.table_name.options({ auth: fakeSupabase.auth(), schema: 'sales' } as never, {} as never);
    expect(requests.some(({ headers }) => headers.get('accept-profile') === 'sales')).toBe(true);
  });
  test('the Table list reloads when Schema changes', () => {
    expect(newRow.props.table_name.refreshers).toContain('schema');
  });
  test.each([
    ['Create Row', createRow],
    ['Search Rows', searchRows],
    ['Update Row', updateRow],
    ['Upsert Row', upsertRow],
    ['Delete Rows', deleteRows],
  ])('%s has a Schema field', (_name, step) => {
    expect(Object.keys(step.props)).toContain('schema');
  });
});
