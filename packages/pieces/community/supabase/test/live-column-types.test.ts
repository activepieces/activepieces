import { PropertyType } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { supabaseCommon } from '../src/lib/common/props';
import { fakeSupabase } from './helpers/fake-supabase';

const COLUMNS = {
  required: ['id', 'title'],
  properties: {
    id: { type: 'integer', format: 'int64', description: 'Note:\nThis is a Primary Key.<pk/>' },
    title: { type: 'string', format: 'text' },
    count: { type: 'integer', format: 'int32' },
    small: { type: 'integer', format: 'int16' },
    ratio: { type: 'number', format: 'double' },
    big: { type: 'integer', format: 'int64' },
  },
};

afterEach(() => vi.unstubAllGlobals());

describe.each([
  ['Create Row', supabaseCommon.table_columns],
  ['Update Row', supabaseCommon.update_fields],
  ['Upsert Row', supabaseCommon.upsert_fields],
])('%s with the column formats of current projects', (_name, property) => {
  test('whole numbers and decimals keep a number field, long numbers a text field', async () => {
    fakeSupabase.install({ definition: COLUMNS });
    const fields = await fakeSupabase.fields({ property });
    expect(['count', 'small', 'ratio', 'big'].map((name) => fields[name].type)).toEqual([
      PropertyType.NUMBER,
      PropertyType.NUMBER,
      PropertyType.NUMBER,
      PropertyType.SHORT_TEXT,
    ]);
  });
});

test('a primary key that Supabase can number is not called simply required', async () => {
  fakeSupabase.install({ definition: COLUMNS });
  const fields = await fakeSupabase.fields({ property: supabaseCommon.table_columns });
  expect(fields['id'].description).toContain('unless Supabase numbers the rows itself');
  expect(fields['title'].description).toMatch(/Required\.$/);
});
