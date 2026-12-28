import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { httpClient, HttpRequest } from '@activepieces/pieces-common';
import { changeVariableForSubscriberAction } from '../src/lib/actions/change-variable-for-subscriber';
import { getContactAction } from '../src/lib/actions/get-contact';
import { clearSendPulseTokenCache } from '../src/lib/common/client';
import { newSubscriberTrigger } from '../src/lib/triggers/new-subscriber';
import { newUnsubscriberTrigger } from '../src/lib/triggers/new-unsubscriber';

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

function call({ method, propsValue, store = memoryStore(), body }: { method: unknown; propsValue: Record<string, unknown>; store?: unknown; body?: unknown }): Promise<unknown> {
  if (typeof method !== 'function') {
    throw new Error('not a method');
  }
  return Promise.resolve(Reflect.apply(method, undefined, [{ auth: AUTH, propsValue, store, webhookUrl: 'https://example.test/hook', payload: { body } }]));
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

test.each([
  { name: 'New Subscriber', trigger: newSubscriberTrigger, event: 'new_emails' },
  { name: 'New Unsubscriber', trigger: newUnsubscriberTrigger, event: 'unsubscribe' },
])('$name reads the event from the "0" field of the new SendPulse webhook body', async ({ trigger, event }) => {
  const item = { event, book_id: 3, email: 'jane.doe@example.com', timestamp: 1766534400 };
  const envelope = { '0': item, user_id: 1, scope: 'email_service', event_type: event, occurred_at: '2025-12-24T00:00:00Z', data: {} };
  const expected = [expect.objectContaining({ id: 'jane.doe@example.com_1766534400', email: 'jane.doe@example.com', mailingListId: '3' })];
  const run = (body: unknown) => call({ method: trigger.run, propsValue: { mailingListId: 3 }, body });
  expect(await run(envelope)).toEqual(expected);
  expect(await run([envelope])).toEqual(expected);
  expect(await run([item])).toEqual(expected);
  expect(await run(item)).toEqual(expected);
  expect(await run({ ...envelope, '0': { ...item, book_id: 4 } })).toEqual([]);
  expect(await run({ user_id: 1, event_type: 'test', occurred_at: '2025-12-24T00:00:00Z', data: {} })).toEqual([]);
});
