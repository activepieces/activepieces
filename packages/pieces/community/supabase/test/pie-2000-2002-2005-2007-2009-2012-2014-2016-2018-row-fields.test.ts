import { PropertyType } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createRow } from '../src/lib/actions/create-row';
import { updateRow } from '../src/lib/actions/update-row';
import { upsertRow } from '../src/lib/actions/upsert-row';
import { supabaseCommon } from '../src/lib/common/props';
import { fakeSupabase, RecordedRequest } from './helpers/fake-supabase';

const CREATE = supabaseCommon.table_columns;
const UPDATE = supabaseCommon.update_fields;
const UPSERT = supabaseCommon.upsert_fields;
const UNTOUCHED = { tags: [], meta: {} };

function sentRow(requests: RecordedRequest[]) {
  const parsed = JSON.parse(fakeSupabase.rowRequest(requests).body);
  return Array.isArray(parsed) ? parsed[0] : parsed;
}

afterEach(() => vi.unstubAllGlobals());

describe('PIE-2018 Create Row keeps column defaults', () => {
  test('a yes/no column can be left to its default', async () => {
    fakeSupabase.install();
    expect((await fakeSupabase.fields({ property: CREATE })).is_active.type).not.toBe(PropertyType.CHECKBOX);
  });
  test('untouched list and JSON fields are not sent', async () => {
    const requests = fakeSupabase.install();
    await fakeSupabase.run({ step: createRow, propsValue: { table_name: 'customers', row_data: { title: 'A', ...UNTOUCHED } } });
    expect(sentRow(requests)).toEqual({ title: 'A' });
  });
});

describe('PIE-2000 Update Row leaves untouched columns alone', () => {
  test('a yes/no column can be left unchanged', async () => {
    fakeSupabase.install();
    expect((await fakeSupabase.fields({ property: UPDATE })).is_active.type).not.toBe(PropertyType.CHECKBOX);
  });
  test('untouched list and JSON fields are not sent', async () => {
    const requests = fakeSupabase.install();
    await fakeSupabase.run({
      step: updateRow,
      propsValue: { table_name: 'customers', filter_column: 'id', filter_type: 'eq', filter_value: '1', update_data: { title: 'A', ...UNTOUCHED } },
    });
    expect(sentRow(requests)).toEqual({ title: 'A' });
  });
});

describe.each([['Create Row', CREATE], ['Update Row', UPDATE]])('%s field types', (_name, property) => {
  test('PIE-2014 a bigint column is not a number field', async () => {
    fakeSupabase.install();
    expect((await fakeSupabase.fields({ property })).external_id.type).not.toBe(PropertyType.NUMBER);
  });
  test('PIE-2016 a date column is passed on as written', async () => {
    fakeSupabase.install();
    expect((await fakeSupabase.fields({ property })).due_on.type).not.toBe(PropertyType.DATE_TIME);
  });
});

test('PIE-2007 Update Row offers id and the timestamp columns', async () => {
  fakeSupabase.install();
  const fields = await fakeSupabase.fields({ property: UPDATE });
  expect(Object.keys(fields)).toEqual(expect.arrayContaining(['id', 'created_at', 'updated_at', 'order_created_at']));
});

describe('PIE-2002 Upsert Row field types', () => {
  test('a JSON column gets a JSON field', async () => {
    fakeSupabase.install();
    expect((await fakeSupabase.fields({ property: UPSERT })).meta.type).toBe(PropertyType.JSON);
  });
  test('a list column gets a list field', async () => {
    fakeSupabase.install();
    expect((await fakeSupabase.fields({ property: UPSERT })).tags.type).toBe(PropertyType.ARRAY);
  });
});

describe('PIE-2005 blank values', () => {
  test('Upsert Row says that blank fields keep their value', () => {
    expect(JSON.stringify(upsertRow.props)).toMatch(/keep their current value/);
  });
  test.each([['Upsert Row', upsertRow], ['Update Row', updateRow]])('%s can clear a column', (_name, step) => {
    expect(Object.keys(step.props)).toContain('columns_to_clear');
  });
});

test.each([undefined, null, ''])('PIE-2009 Upsert Row stops when the match value is %j', async (email) => {
  const requests = fakeSupabase.install();
  await expect(
    fakeSupabase.run({ step: upsertRow, propsValue: { table_name: 'customers', on_conflict: 'email', row_data: { title: 'A', email } } })
  ).rejects.toThrow(/email/);
  expect(requests.filter(({ method }) => method === 'POST')).toHaveLength(0);
});

describe.each([['Create Row', CREATE], ['Update Row', UPDATE], ['Upsert Row', UPSERT]])('PIE-2012 %s', (_name, property) => {
  test.each([401, 503])('throws when the columns cannot load (%i)', async (schemaStatus) => {
    fakeSupabase.install({ schemaStatus });
    await expect(fakeSupabase.fields({ property })).rejects.toThrow();
  });
});
