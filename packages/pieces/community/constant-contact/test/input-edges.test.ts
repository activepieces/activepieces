import { afterEach, describe, expect, test, vi } from 'vitest';
import { HttpMethod } from '@activepieces/pieces-common';
import { constantContactCustomApiCallAction } from '../src/lib/actions/custom-api-call';
import { aiInput } from '../src/lib/common/ai-props';
import { ccContacts } from '../src/lib/common/client';
import { ccInput } from '../src/lib/common/props';

const FIELD = '1618ae62-4752-11e9-9c8a-fa163e6b01c1';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('input edges', () => {
  test('dates that do not exist are refused instead of rolling over', () => {
    expect(() => aiInput.isoDateTime({ value: '2026-02-30', label: 'Created After' })).toThrow('Created After');
    expect(() => aiInput.isoDateTime({ value: '2026-04-31T10:00:00Z', label: 'Created After' })).toThrow('Created After');
    expect(aiInput.isoDateTime({ value: '2028-02-29', label: 'Created After' })).toBe('2028-02-29T00:00:00.000Z');
  });

  test('test email recipients are deduped without regard to case', () => {
    expect(aiInput.emailList({ value: 'A@x.com, a@x.com', label: 'Emails', max: 5 })).toEqual(['a@x.com']);
  });

  test('whole numbers refuse hex and exponent text', () => {
    expect(() => ccInput.wholeNumber({ value: '0x0C', label: 'Birthday Month', min: 1, max: 12 })).toThrow('whole number');
    expect(() => ccInput.wholeNumber({ value: '1e1', label: 'Birthday Day', min: 1, max: 31 })).toThrow('whole number');
    expect(ccInput.wholeNumber({ value: '12', label: 'Birthday Month', min: 1, max: 12 })).toBe(12);
  });

  test('anniversary refuses impossible dates in both formats', () => {
    expect(() => ccInput.anniversary('2020-13-45')).toThrow('Anniversary');
    expect(() => ccInput.anniversary('02/30/2020')).toThrow('Anniversary');
    expect(ccInput.anniversary('06/15/2020')).toBe('06/15/2020');
    expect(ccInput.anniversary('2020-6-15')).toBe('2020-6-15');
  });

  test('comma-joined values inside an array are split', () => {
    expect(ccInput.textList({ value: ['a, b', 'c'], label: 'Values' })).toEqual(['a', 'b', 'c']);
  });

  test('custom field JSON keys that differ only by case give one value', () => {
    expect(ccInput.customFieldsFromJson({ value: { [FIELD]: 'a', [FIELD.toUpperCase()]: 'b' }, label: 'Custom Fields' })).toEqual([{ custom_field_id: FIELD, value: 'b' }]);
  });

  test('an update replaces a stored custom field whose ID is upper case', () => {
    const body = ccContacts.buildPutBody({
      current: { email_address: { address: 'a@b.co', permission_to_send: 'implicit' }, custom_fields: [{ custom_field_id: FIELD.toUpperCase(), value: 'old' }] },
      changes: { custom_fields: [{ custom_field_id: FIELD, value: 'new' }] },
    });
    expect(body['custom_fields']).toEqual([{ custom_field_id: FIELD, value: 'new' }]);
  });

  test.each(['contacts/.%2e/.%2e/account', 'contacts/%2e./x', 'contacts/%2E/x'])('Custom API Call refuses the encoded dot segment in %s', async (url) => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      constantContactCustomApiCallAction.run(
        Object.assign(Object.create(null), { auth: { access_token: 't' }, propsValue: { method: HttpMethod.GET, url: { url }, headers: {}, queryParams: {} }, files: {} }),
      ),
    ).rejects.toThrow('segments');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
