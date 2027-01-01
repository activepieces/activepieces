import { afterEach, describe, expect, test, vi } from 'vitest';
import { httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import '../src/index';
import { getContacts } from '../src/lib/actions/get-contacts';

const CONTACTS = 'https://acme.freshdesk.com/api/v2/contacts/';

afterEach(() => {
  vi.restoreAllMocks();
});

async function sentUrl(propsValue: Record<string, unknown>): Promise<string> {
  const sendRequest = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: [] });
  await getContacts.run(
    Object.assign(Object.create(null), {
      auth: { type: AppConnectionType.CUSTOM_AUTH, props: { base_url: 'https://acme.freshdesk.com/', access_token: 'key_test' } },
      propsValue,
    }),
  );
  return sendRequest.mock.calls[0][0].url;
}

describe('freshdesk get contacts query string', () => {
  test('an untouched form sends no query', async () => {
    await expect(sentUrl({ filter_type: '', filter_value: '', filter_status: '', per_page: 0 })).resolves.toBe(`${CONTACTS}?`);
  });

  test('sends the email filter, state and page size together', async () => {
    await expect(sentUrl({ filter_type: 'email', filter_value: 'jane@example.com', filter_status: 'verified', per_page: 50 })).resolves.toBe(
      `${CONTACTS}?email=jane%40example.com&state=verified&per_page=50`,
    );
  });

  test('keeps a chosen filter whose value is empty', async () => {
    await expect(sentUrl({ filter_type: 'email', filter_value: '', filter_status: '', per_page: 0 })).resolves.toBe(`${CONTACTS}?email=`);
  });

  test.each([undefined, null])('sends no filter when the value is %s', async (filterValue) => {
    await expect(sentUrl({ filter_type: 'email', filter_value: filterValue, per_page: 0 })).resolves.toBe(`${CONTACTS}?`);
  });

  test('sends no query when every filter is undefined', async () => {
    await expect(sentUrl({ filter_type: undefined, filter_value: undefined, filter_status: undefined, per_page: 0 })).resolves.toBe(`${CONTACTS}?`);
  });

  test('sends only the state', async () => {
    await expect(sentUrl({ filter_type: '', filter_value: '', filter_status: 'deleted', per_page: 0 })).resolves.toBe(`${CONTACTS}?state=deleted`);
  });

  test('sends no page size for 0', async () => {
    await expect(sentUrl({ filter_type: 'company_id', filter_value: '42', per_page: 0 })).resolves.toBe(`${CONTACTS}?company_id=42`);
  });
});
