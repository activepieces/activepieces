import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { httpClient, HttpRequest } from '@activepieces/pieces-common';
import { changeVariableForSubscriberAction } from '../src/lib/actions/change-variable-for-subscriber';
import { getContactAction } from '../src/lib/actions/get-contact';
import { clearSendPulseTokenCache } from '../src/lib/common/client';
import { newSubscriberTrigger } from '../src/lib/triggers/new-subscriber';

const AUTH = { type: 'CUSTOM_AUTH', props: { clientId: 'id-a', clientSecret: 'secret-a' } };

function stubHttp({ body }: { body: (request: HttpRequest) => unknown }): HttpRequest[] {
  const seen: HttpRequest[] = [];
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request: HttpRequest) => {
    if (request.url.endsWith('/oauth/access_token')) {
      return { status: 200, headers: {}, body: { access_token: 'token', expires_in: 3600 } };
    }
    seen.push(request);
    return { status: 200, headers: {}, body: body(request) };
  });
  return seen;
}

function memoryStore() {
  const data = new Map<string, unknown>();
  return {
    data,
    get: async (key: string) => data.get(key) ?? null,
    put: async (key: string, value: unknown) => data.set(key, value),
    delete: async (key: string) => data.delete(key),
  };
}

function call({ method, propsValue, store = memoryStore() }: { method: unknown; propsValue: Record<string, unknown>; store?: unknown }): Promise<unknown> {
  if (typeof method !== 'function') {
    throw new Error('not a method');
  }
  return Promise.resolve(Reflect.apply(method, undefined, [{ auth: AUTH, propsValue, store, webhookUrl: 'https://example.test/hook' }]));
}

beforeEach(() => clearSendPulseTokenCache());
afterEach(() => vi.restoreAllMocks());

test('a second webhook for the same event explains the SendPulse limit', async () => {
  stubHttp({ body: () => ({ success: true, data: [] }) });
  const store = memoryStore();
  await expect(call({ method: newSubscriberTrigger.onEnable, propsValue: { mailingListId: 3 }, store })).rejects.toThrow('only one "new_emails" webhook per account');
  expect(store.data.size).toBe(0);
});

test('Get Contact returns variables by name and no phone field', async () => {
  stubHttp({ body: () => [{ book_id: 3, email: 'jane.doe@example.com', status: 0, status_explain: 'New', variables: [{ name: 'Name', type: 'string', value: 'Jane' }] }] });
  expect(await call({ method: getContactAction.run, propsValue: { email: 'jane.doe@example.com' } })).toEqual({
    found: true,
    email: 'jane.doe@example.com',
    lists: [{ book_id: 3, email: 'jane.doe@example.com', status: 0, status_explain: 'New', variables: { Name: 'Jane' } }],
  });
});

test('Change Variable checks the type when only the case of the name differs', async () => {
  const seen = stubHttp({ body: (request) => (request.method === 'GET' ? [{ name: 'Age', type: 'number' }] : { result: true }) });
  const propsValue = { mailingListId: 3, email: 'jane.doe@example.com', variableName: 'age' };
  await expect(call({ method: changeVariableForSubscriberAction.run, propsValue: { ...propsValue, variableValue: 'old' } })).rejects.toThrow('expects a number');
  expect(seen.filter((request) => request.method === 'POST')).toEqual([]);
  expect(await call({ method: changeVariableForSubscriberAction.run, propsValue: { ...propsValue, variableValue: '42' } })).toMatchObject({ success: true, variableType: 'number' });
});
