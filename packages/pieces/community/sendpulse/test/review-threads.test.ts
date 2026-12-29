import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { httpClient, HttpMethod, HttpRequest } from '@activepieces/pieces-common';
import { sendpulse } from '../src';
import { clearSendPulseTokenCache, sendpulseApiCall } from '../src/lib/common/client';
import { updateSubscriberAction } from '../src/lib/actions/update-subscriber';
import { updatedSubscriberTrigger } from '../src/lib/triggers/updated-subscriber';

const PROPS = { clientId: 'id-a', clientSecret: 'secret-a' };
const AUTH = { type: 'CUSTOM_AUTH', props: PROPS };

function stubHttp({ reply, tokens = ['token'] }: { reply: (request: HttpRequest) => unknown; tokens?: string[] }): HttpRequest[] {
  const seen: HttpRequest[] = [];
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request: HttpRequest) => {
    seen.push(request);
    const isTokenRequest = request.url.endsWith('/oauth/access_token');
    const body = isTokenRequest ? { access_token: tokens.shift() ?? 'later', expires_in: 3600 } : reply(request);
    return { status: 200, headers: {}, body };
  });
  return seen;
}

function contactsPage({ request, total }: { request: HttpRequest; total: number }): unknown[] {
  const offset = Number(request.queryParams?.['offset']);
  const limit = Number(request.queryParams?.['limit']);
  const length = Math.max(0, Math.min(limit, total - offset));
  return Array.from({ length }, (_, i) => ({ email: `u${offset + i}@example.com`, status: 0 }));
}

function enable({ data }: { data: Map<string, unknown> }): Promise<unknown> {
  const store = {
    get: async (key: string) => data.get(key) ?? null,
    put: async (key: string, value: unknown) => data.set(key, value),
    delete: async (key: string) => data.delete(key),
  };
  const context = { auth: AUTH, propsValue: { mailingListId: 3 }, store, isRepublish: false };
  return Reflect.apply(updatedSubscriberTrigger.onEnable, updatedSubscriberTrigger, [context]);
}

beforeEach(() => {
  clearSendPulseTokenCache();
  vi.stubGlobal('setTimeout', (callback: () => void) => queueMicrotask(callback));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Updated Subscriber limit', () => {
  test('a list with exactly 5,000 contacts is tracked', async () => {
    stubHttp({ reply: (request) => contactsPage({ request, total: 5000 }) });
    const data = new Map<string, unknown>();
    await enable({ data });
    const entries = Reflect.get(Object(data.get('subscribers_snapshot')), 'entries');
    expect(Object.keys(Object(entries))).toHaveLength(5000);
  });

  test('a list with 5,001 contacts is refused with the limit in the error', async () => {
    stubHttp({ reply: (request) => contactsPage({ request, total: 5001 }) });
    await expect(enable({ data: new Map() })).rejects.toThrow('more than 5000 contacts');
  });
});

test('every output of Update Subscriber can be picked in later steps', async () => {
  stubHttp({ reply: () => ({ result: true }) });
  const propsValue = { mailingListId: 5, email: 'jane.doe@example.com', phone: '123', variables: { name: 'Jane' } };
  const output = Object(await Reflect.apply(updateSubscriberAction.run, updateSubscriberAction, [{ auth: AUTH, propsValue }]));
  const schema = Object(updateSubscriberAction.outputSchema);
  const keys = schema.fields.map((field: { key: string }) => field.key);
  expect(keys.sort()).toEqual(Object.keys(output).sort());
});

test('Custom API Call asks for a new token instead of reusing a cached one', async () => {
  const seen = stubHttp({ reply: () => [], tokens: ['cached', 'fresh'] });
  await sendpulseApiCall({ method: HttpMethod.GET, resourceUri: '/addressbooks', auth: PROPS });
  const custom = Object(sendpulse.getAction('custom_api_call'));
  const propsValue = { url: { url: 'https://api.sendpulse.com/addressbooks' }, method: 'GET', headers: {}, queryParams: {}, body: {} };
  await Reflect.apply(custom.run, custom, [{ auth: AUTH, propsValue }]);
  expect(seen[seen.length - 1].headers?.['Authorization']).toBe('Bearer fresh');
});
