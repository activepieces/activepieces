import { afterEach, describe, expect, test, vi } from 'vitest';
import { createRow } from '../src/lib/actions/create-row';
import { deleteRows } from '../src/lib/actions/delete-rows';
import { searchRows } from '../src/lib/actions/search-rows';
import { updateRow } from '../src/lib/actions/update-row';
import { upsertRow } from '../src/lib/actions/upsert-row';
import { supabaseAuth } from '../src/lib/auth';
import { supabaseClient } from '../src/lib/common/client';
import { supabaseCommon } from '../src/lib/common/props';
import { fakeSupabase, RecordedRequest } from './helpers/fake-supabase';

const { PROJECT_URL, SCHEMA_CLOSED, TABLE_DEFINITION } = fakeSupabase;
const CLOSED = { schemaStatus: 401, schemaError: SCHEMA_CLOSED };
const REQUIRED_LISTS = {
  required: ['id', 'tags', 'meta', 'title'],
  properties: TABLE_DEFINITION.properties,
};
const UPDATE = { table_name: 'customers', filter_column: 'id', filter_type: 'eq', filter_value: '1' };

function sentRow(requests: RecordedRequest[]) {
  return JSON.parse(fakeSupabase.rowRequest(requests).body);
}
function validate(apiKey: string) {
  return supabaseAuth.validate!({ auth: { url: PROJECT_URL, apiKey } } as never);
}
function create(row_data: object) {
  return fakeSupabase.run({ step: createRow, propsValue: { table_name: 'customers', row_data } });
}
function update(propsValue: object) {
  return fakeSupabase.run({ step: updateRow, propsValue: { ...UPDATE, ...propsValue } });
}
function upsert(propsValue: object) {
  return fakeSupabase.run({ step: upsertRow, propsValue: { table_name: 'customers', on_conflict: 'id', ...propsValue } });
}
function search(propsValue: object = {}) {
  return fakeSupabase.run({ step: searchRows, propsValue: { table_name: 'customers', ...propsValue } });
}

afterEach(() => vi.unstubAllGlobals());

describe('API keys', () => {
  test.each([' sb_secret_X', 'sb_secret_X ', 'sb_secret_X\n'])('%j is trimmed and never sent as a Bearer token', async (apiKey) => {
    const requests = fakeSupabase.install();
    const client = supabaseClient.create({ auth: { url: PROJECT_URL, apiKey } });
    await client.from('customers').select();
    await client.storage.listBuckets();
    await client.auth.admin.listUsers();
    expect(await validate(apiKey)).toEqual({ valid: true });
    expect(requests).toHaveLength(4);
    requests.forEach(({ headers }) => {
      expect(headers.get('apikey')).toBe('sb_secret_X');
      expect(headers.get('authorization')).toBeNull();
    });
  });
  test.each(['sb_secret_A\nB', 'eyJ.a b', 'eyJ.a\u0000b'])('%j is refused before any request and not repeated', async (apiKey) => {
    const requests = fakeSupabase.install();
    const result = await validate(apiKey);
    expect(result).toMatchObject({ valid: false });
    expect(JSON.stringify(result)).not.toContain(JSON.stringify(apiKey).slice(1, -1));
    expect(requests).toHaveLength(0);
  });
  test('the key is removed from messages', async () => {
    fakeSupabase.install({ schemaStatus: 400, schemaError: { message: 'bad header eyJ.fake.key' } });
    expect(JSON.stringify(await validate('eyJ.fake.key'))).not.toContain('eyJ.fake.key');
    await expect(fakeSupabase.fields({ property: supabaseCommon.table_columns })).rejects.toThrow(/bad header \[API key\]/);
  });
});

describe('keys that may not read the schema', () => {
  const missingTable = { status: 404, body: { code: 'PGRST205', message: 'Could not find the table' } };

  test('the documented answer is enough', async () => {
    fakeSupabase.install({ ...CLOSED, tableAnswer: { status: 401, body: {} } });
    expect(await validate('eyJ.anon.key')).toEqual({ valid: true });
  });
  test.each([401, 403])('any other wording (%i) is checked on a table route', async (schemaStatus) => {
    const requests = fakeSupabase.install({ schemaStatus, schemaError: { message: 'Some other wording' }, tableAnswer: missingTable });
    expect(await validate('sb_publishable_abc')).toEqual({ valid: true });
    expect(requests).toHaveLength(2);
  });
  test.each([
    { status: 401, body: { message: 'Invalid API key' } },
    { status: 401, body: { code: 'PGRST301', message: 'JWT could not be decoded' } },
    { status: 404, body: 'not found' },
    { status: 503, body: {} },
  ])('a key that the table route refuses is not valid: $status $body', async (tableAnswer) => {
    fakeSupabase.install({ schemaStatus: 401, schemaError: { message: 'Some other wording' }, tableAnswer });
    expect(await validate('sb_publishable_abc')).toMatchObject({ valid: false });
  });
});

describe('empty "Is one of" list', () => {
  test.each([['[]'], [undefined], [[]]])('Search Rows finds no rows with %j', async (value) => {
    const requests = fakeSupabase.install();
    await search({ filters: [{ field: 'title', operator: 'in', value }] });
    expect(fakeSupabase.rowRequest(requests).url.searchParams.get('title')).toBe('in.()');
  });
  test.each([['Update Row', updateRow], ['Delete Rows', deleteRows]])('%s refuses it', async (_name, step) => {
    const requests = fakeSupabase.install();
    await expect(
      fakeSupabase.run({ step, propsValue: { ...UPDATE, filter_type: 'in', filter_values: '[]', update_data: { title: 'A' } } })
    ).rejects.toThrow(/at least one value/);
    expect(requests).toHaveLength(0);
  });
});

describe('empty lists and objects', () => {
  const empty = { title: 'A', tags: [], meta: {} };

  test('Create Row keeps them for required columns, Upsert Row never overwrites with them', async () => {
    const created = fakeSupabase.install({ definition: REQUIRED_LISTS });
    await create(empty);
    expect(sentRow(created)).toEqual(empty);
    const upserted = fakeSupabase.install({ definition: REQUIRED_LISTS });
    await upsert({ row_data: { id: 1, ...empty } });
    expect(sentRow(upserted)).toEqual({ id: 1, title: 'A' });
  });
  test('Upsert Row empties a required list only through Columns to Clear', async () => {
    const requests = fakeSupabase.install({ definition: REQUIRED_LISTS });
    await upsert({ row_data: { id: 1, ...empty }, columns_to_clear: ['tags'] });
    expect(sentRow(requests)).toEqual({ id: 1, title: 'A', tags: [] });
  });
  test('Search Rows still works for a table the API description leaves out', async () => {
    const requests = fakeSupabase.install({ rows: [{ id: 1 }] });
    await fakeSupabase.run({ step: searchRows, propsValue: { table_name: 'orders' } });
    expect(fakeSupabase.rowRequest(requests).url.searchParams.get('order')).toBeNull();
  });
  test('a required column with a default is left to its default', async () => {
    const { tags, ...others } = TABLE_DEFINITION.properties;
    const requests = fakeSupabase.install({ definition: { required: ['tags'], properties: { ...others, tags: { ...tags, default: '{new}' } } } });
    await create(empty);
    expect(sentRow(requests)).toEqual({ title: 'A' });
  });
  test('when the schema cannot be read, Create Row sends them and Upsert Row does not', async () => {
    const created = fakeSupabase.install(CLOSED);
    await create(empty);
    expect(sentRow(created)).toEqual(empty);
    const upserted = fakeSupabase.install(CLOSED);
    await upsert({ row_data: { id: 1, ...empty } });
    expect(sentRow(upserted)).toEqual({ id: 1, title: 'A' });
  });
  test('Columns to Clear uses [] and {} only where null is not allowed', async () => {
    const required = fakeSupabase.install({ definition: REQUIRED_LISTS });
    await update({ update_data: {}, columns_to_clear: ['tags', 'meta', 'email'] });
    expect(sentRow(required)).toEqual({ tags: [], meta: {}, email: null });
    const nullable = fakeSupabase.install();
    await update({ update_data: {}, columns_to_clear: ['tags', 'meta'] });
    expect(sentRow(nullable)).toEqual({ tags: null, meta: null });
  });
  test('nothing left to write is an error', async () => {
    const requests = fakeSupabase.install();
    await expect(update({ update_data: { tags: [], meta: {} } })).rejects.toThrow(/Nothing to update/);
    await expect(upsert({ row_data: { id: '' } })).rejects.toThrow(/Nothing to update/);
    expect(requests.every(({ url }) => url.pathname === '/rest/v1/')).toBe(true);
  });
  test('the Update Row help says what an empty list does', async () => {
    fakeSupabase.install();
    const { tags } = await fakeSupabase.fields({ property: supabaseCommon.update_fields });
    expect(tags.description).toMatch(/leaves the column unchanged.*Columns to Clear/);
  });
});

describe('blank text', () => {
  test('is dropped for a yes/no column and kept for a text column', async () => {
    const requests = fakeSupabase.install();
    await update({ update_data: { title: '', is_active: '' } });
    expect(sentRow(requests)).toEqual({ title: '' });
  });
});

describe('blank match value', () => {
  test.each([CLOSED, { schemaStatus: 503 }])('a blank id adds the row when the schema cannot be read (%j)', async (answer) => {
    const requests = fakeSupabase.install(answer);
    await upsert({ row_data: { title: 'A' } });
    expect(sentRow(requests)).toEqual({ title: 'A' });
  });
  test('another column gives the real reason', async () => {
    fakeSupabase.install(CLOSED);
    await expect(upsert({ on_conflict: 'email', row_data: { title: 'A' } })).rejects.toThrow(/could not be checked.*schema is forbidden/);
  });
  test.each([['unassigned', false], ['gen_random_uuid()', true], ['(gen_random_uuid())::text', true], ['extensions.uuid_generate_v4()', true]])(
    'a column with default %s: allowed %s',
    async (columnDefault, isAllowed) => {
      fakeSupabase.install({
        definition: { properties: { ...TABLE_DEFINITION.properties, email: { type: 'string', format: 'text', default: columnDefault } } },
      });
      const result = upsert({ on_conflict: 'email', row_data: { title: 'A' } });
      await (isAllowed ? expect(result).resolves.toMatchObject({ success: true }) : expect(result).rejects.toThrow(/email/));
    }
  );
});

describe('page order', () => {
  test.each([429, 503])('a schema request that keeps failing with %i stops the search', async (schemaStatus) => {
    const requests = fakeSupabase.install({ schemaStatus });
    await expect(search({ page: 2 })).rejects.toThrow(String(schemaStatus));
    expect(requests).toHaveLength(3);
  });
  test('a short failure is retried', async () => {
    const requests = fakeSupabase.install();
    const answer = globalThis.fetch;
    let calls = 0;
    vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
      calls += 1;
      if (calls === 1) {
        throw new Error('socket closed');
      }
      return answer(input, init);
    });
    await search();
    expect(fakeSupabase.rowRequest(requests).url.searchParams.get('order')).toBe('id.asc');
  });
  test.each([
    ['user.id', '"user.id".asc'],
    ['a,b', '"a,b".asc'],
    ['say "x"', '"say \\"x\\"".asc'],
    ['First Name', 'First Name.asc'],
  ])('the key column %s is quoted when needed', async (name, expected) => {
    const requests = fakeSupabase.install({
      definition: { properties: { [name]: { type: 'integer', format: 'bigint', description: '<pk/>' } } },
    });
    await search();
    expect(fakeSupabase.rowRequest(requests).url.searchParams.get('order')).toBe(expected);
  });
  test('the chosen column is quoted when needed', async () => {
    const requests = fakeSupabase.install(CLOSED);
    await search({ order_by: 'user.name', order_direction: 'desc' });
    expect(fakeSupabase.rowRequest(requests).url.searchParams.get('order')).toBe('"user.name".desc');
  });
});

test('only a real id column gets the short text field', async () => {
  const text = { type: 'string', format: 'text' };
  fakeSupabase.install({ definition: { properties: { video_script: text, provider_notes: text, customer_id: text, userId: text } } });
  const fields = await fakeSupabase.fields({ property: supabaseCommon.update_fields });
  expect(Object.values(fields).map(({ type }) => type)).toEqual(['LONG_TEXT', 'LONG_TEXT', 'SHORT_TEXT', 'SHORT_TEXT']);
});
