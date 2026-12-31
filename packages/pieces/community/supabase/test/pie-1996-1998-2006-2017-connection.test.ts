import { afterEach, describe, expect, test, vi } from 'vitest';
import { supabase } from '../src';
import { getTableSchema } from '../src/lib/actions/get-table-schema';
import { listTables } from '../src/lib/actions/list-tables';
import { supabaseAuth } from '../src/lib/auth';
import { fakeSupabase } from './helpers/fake-supabase';

const ANON_REFUSAL = { message: 'Access to schema is forbidden', hint: 'Use a secret key' };

function validate(apiKey: string) {
  return supabaseAuth.validate!({ auth: { url: fakeSupabase.PROJECT_URL, apiKey } } as never);
}

afterEach(() => vi.unstubAllGlobals());

describe('PIE-1996 current API keys', () => {
  test.each(['sb_secret_abc', 'sb_publishable_abc'])('accepts %s and sends it in apikey only', async (key) => {
    const requests = fakeSupabase.install();
    expect(await validate(key)).toEqual({ valid: true });
    expect(requests[0].headers.get('apikey')).toBe(key);
    expect(requests[0].headers.get('authorization')).toBeNull();
  });
});

describe('PIE-2017 refused keys', () => {
  test.each([401, 403])('a key refused with %i is not valid', async (schemaStatus) => {
    fakeSupabase.install({ schemaStatus });
    expect(await validate('eyJ.wrong.key')).toMatchObject({ valid: false });
  });
  test('an account access token is not a project key', async () => {
    fakeSupabase.install();
    expect(await validate('sbp_abc')).toMatchObject({ valid: false });
  });
  test('guard: a valid Anonymous Key that may not read the schema stays valid', async () => {
    fakeSupabase.install({ schemaStatus: 401, schemaError: ANON_REFUSAL });
    expect(await validate('eyJ.anon.key')).toEqual({ valid: true });
  });
});

describe('PIE-1998 Anonymous Key', () => {
  test('the connection help does not recommend it for triggers', () => {
    expect(supabaseAuth.description).not.toMatch(/Use \*\*Anonymous Key\*\*/);
  });
  test('List Tables shows the reason Supabase gives', async () => {
    fakeSupabase.install({ schemaStatus: 401, schemaError: ANON_REFUSAL });
    await expect(fakeSupabase.run({ step: listTables, propsValue: {} })).rejects.toThrow(/schema is forbidden/);
  });
  test('Get Table Schema shows the reason Supabase gives', async () => {
    fakeSupabase.install({ schemaStatus: 401, schemaError: ANON_REFUSAL });
    await expect(
      fakeSupabase.run({ step: getTableSchema, propsValue: { table_name: 'customers' } })
    ).rejects.toThrow(/schema is forbidden/);
  });
});

test('a reason that already ends with a full stop is not given a second one', async () => {
  const schemaError = { message: 'Secret API key required', hint: 'Only secret API keys can be used for this endpoint.' };
  fakeSupabase.install({ schemaStatus: 401, schemaError });
  await expect(fakeSupabase.run({ step: listTables, propsValue: {} })).rejects.toThrow(
    '(401): Secret API key required. Only secret API keys can be used for this endpoint. Check the API key'
  );
});

test('PIE-2006 Custom API Call sends the apikey header', async () => {
  const requests = fakeSupabase.install();
  await fakeSupabase.run({
    step: supabase.actions()['custom_api_call'] as never,
    propsValue: { url: { url: `${fakeSupabase.PROJECT_URL}/rest/v1/customers` }, method: 'GET', headers: {}, queryParams: {}, body: {} },
  });
  expect(requests[0].headers.get('authorization')).toBe('Bearer eyJ.fake.key');
  expect(requests[0].headers.get('apikey')).toBe('eyJ.fake.key');
});
