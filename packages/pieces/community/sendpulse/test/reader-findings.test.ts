import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { httpClient, HttpError, HttpRequest } from '@activepieces/pieces-common';
import { clearSendPulseTokenCache } from '../src/lib/common/client';
import { getContactAction } from '../src/lib/actions/get-contact';
import { updateSubscriberAction } from '../src/lib/actions/update-subscriber';
import { newSubscriberTrigger } from '../src/lib/triggers/new-subscriber';
import { newUnsubscriberTrigger } from '../src/lib/triggers/new-unsubscriber';
import { updatedSubscriberTrigger } from '../src/lib/triggers/updated-subscriber';

const WEBHOOK_URL = 'https://example.test/hook';
const AUTH = { type: 'CUSTOM_AUTH', props: { clientId: 'id-a', clientSecret: 'secret-a' } };

function stubHttp({ handler, tokenStatus = 200 }: { handler: (request: HttpRequest) => Reply; tokenStatus?: number }): Call[] {
  const calls: Call[] = [];
  let tokensGiven = 0;
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request: HttpRequest) => {
    if (request.url.endsWith('/oauth/access_token')) {
      tokensGiven += 1;
      const token = `token-${tokensGiven}`;
      calls.push({ request, at: Date.now() });
      await new Promise((resolve) => setTimeout(resolve, 50));
      if (tokenStatus === 0) {
        throw new Error('socket hang up');
      }
      if (tokenStatus >= 400) {
        throw new HttpError(undefined, { status: tokenStatus, responseBody: { message: 'token reply' } });
      }
      return { status: 200, headers: {}, body: { access_token: token, expires_in: 3600 } };
    }
    calls.push({ request, at: Date.now() });
    const reply = handler(request);
    if (reply.latency) {
      await new Promise((resolve) => setTimeout(resolve, reply.latency));
    }
    if (reply.status === 0) {
      throw new Error('socket hang up');
    }
    if (reply.status >= 400) {
      throw new HttpError(request.body, { status: reply.status, responseBody: reply.body });
    }
    return { status: reply.status, headers: {}, body: reply.body };
  });
  return calls;
}

function apiCalls(calls: Call[]): Call[] {
  return calls.filter(({ request }) => !request.url.endsWith('/oauth/access_token'));
}

function memoryStore({ initial = {} }: { initial?: Record<string, unknown> } = {}) {
  const data = new Map<string, unknown>(Object.entries(initial));
  return {
    data,
    get: async (key: string) => data.get(key) ?? null,
    put: async (key: string, value: unknown) => data.set(key, value),
    delete: async (key: string) => data.delete(key),
  };
}

async function settle(promise: Promise<unknown>): Promise<{ value?: unknown; error?: string }> {
  const outcome = promise.then(
    (value) => ({ value }),
    (error: unknown) => ({ error: error instanceof Error ? error.message : String(error) }),
  );
  await vi.runAllTimersAsync();
  return outcome;
}

function callTrigger({ method, store, isRepublish = false }: { method: unknown; store: unknown; isRepublish?: boolean }) {
  if (typeof method !== 'function') {
    throw new Error('not a trigger method');
  }
  const context = { auth: AUTH, propsValue: { mailingListId: 3 }, store, isRepublish, webhookUrl: WEBHOOK_URL };
  return settle(Promise.resolve(Reflect.apply(method, undefined, [context])));
}

function runAction({ action, propsValue }: { action: { run: unknown }; propsValue: Record<string, unknown> }) {
  if (typeof action.run !== 'function') {
    throw new Error('not an action');
  }
  return settle(Promise.resolve(Reflect.apply(action.run, action, [{ auth: AUTH, propsValue }])));
}

function snapshotSize(store: ReturnType<typeof memoryStore>): number {
  return Object.keys(Object(Reflect.get(Object(store.data.get('subscribers_snapshot')), 'entries'))).length;
}

function contact({ id, version = 1 }: { id: number; version?: number }) {
  return { email: `u${id}@example.com`, status: 0, variables: { v: version } };
}

function pageOf({ request, contacts }: { request: HttpRequest; contacts: unknown[] }): unknown[] {
  const offset = Number(request.queryParams?.['offset']);
  return contacts.slice(offset, offset + Number(request.queryParams?.['limit']));
}

beforeEach(() => {
  clearSendPulseTokenCache();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe.each([
  { name: 'New Subscriber', trigger: newSubscriberTrigger, action: 'new_emails' },
  { name: 'New Unsubscriber', trigger: newUnsubscriberTrigger, action: 'unsubscribe' },
])('$name webhook', ({ trigger, action }) => {
  function stubWebhooks({ deleteStatus = 200, deleteBody = { message: 'delete reply' }, listed = [], listStatus = 200, tokenStatus }: WebhookReplies = {}) {
    const calls = stubHttp({
      tokenStatus,
      handler: (request) => {
        if (request.method === 'DELETE') {
          return { status: deleteStatus, body: deleteBody };
        }
        return request.method === 'GET' ? { status: listStatus, body: { success: true, data: listed } } : { status: 200, body: { data: [{ id: 22, action }] } };
      },
    });
    return () => apiCalls(calls).map(({ request }) => `${request.method} ${request.url.split('/webhook')[1]}`);
  }

  test.each(['5f0c1a2b3c4d5e6f7a8b9c0d', ''])('a stored id that is not a SendPulse id (%s) is dropped without a call', async (webhookId) => {
    const requests = stubWebhooks({ deleteStatus: 500 });
    const store = memoryStore({ initial: { webhook_id: webhookId } });
    await callTrigger({ method: trigger.onEnable, store });
    expect(requests()).toEqual(['GET ', 'POST ']);
    expect(store.data.get('webhook_id')).toBe('22');
  });

  test.each([400, 403, 422])('an id that SendPulse refuses with %i is forgotten and turning on continues', async (deleteStatus) => {
    const requests = stubWebhooks({ deleteStatus });
    const store = memoryStore({ initial: { webhook_id: 11 } });
    const { error } = await callTrigger({ method: trigger.onEnable, store });
    expect(error).toBeUndefined();
    expect(requests()).toEqual(['DELETE /11', 'GET ', 'POST ']);
  });

  test.each([
    { deleteStatus: 0 },
    { deleteStatus: 401 },
    { deleteStatus: 408 },
    { deleteStatus: 429 },
    { deleteStatus: 503 },
    { deleteStatus: 400, deleteBody: { error_code: 2020202020, message: 'More than 10 requests per second' } },
    { tokenStatus: 400 },
    { tokenStatus: 0 },
  ])('$deleteStatus $tokenStatus blocks turning on, names the webhook and keeps its id', async (replies) => {
    const requests = stubWebhooks(replies);
    const store = memoryStore({ initial: { webhook_id: 11 } });
    const { error } = await callTrigger({ method: trigger.onEnable, store });
    expect(error).toContain('An earlier SendPulse webhook of this flow (ID 11) could not be removed.');
    expect(error).toContain('delete that webhook in your SendPulse account');
    expect(requests()).not.toContain('POST ');
    expect(store.data.get('webhook_id')).toBe(11);
  });

  test('webhooks saved by a create that timed out are removed, others are left alone', async () => {
    const requests = stubWebhooks({ listed: [{ id: 31, url: WEBHOOK_URL, action }, { id: 32, url: 'https://example.test/other', action }] });
    const store = memoryStore();
    await callTrigger({ method: trigger.onEnable, store });
    expect(requests()).toEqual(['GET ', 'DELETE /31', 'POST ']);
  });

  test('turning on stops when SendPulse is down during the list, and continues when it refuses the list', async () => {
    const down = stubWebhooks({ listStatus: 503 });
    expect((await callTrigger({ method: trigger.onEnable, store: memoryStore() })).error).toContain('list webhooks failed');
    expect(down()).toEqual(['GET ']);
    vi.restoreAllMocks();
    const refused = stubWebhooks({ listStatus: 403 });
    expect((await callTrigger({ method: trigger.onEnable, store: memoryStore() })).error).toBeUndefined();
    expect(refused()).toEqual(['GET ', 'POST ']);
  });

  test('a normal turn-on creates one webhook and deletes none', async () => {
    const requests = stubWebhooks();
    const store = memoryStore();
    await callTrigger({ method: trigger.onEnable, store });
    expect(requests()).toEqual(['GET ', 'POST ']);
    expect(store.data.get('webhook_id')).toBe('22');
  });

  test.each([200, 404])('a leftover webhook is deleted before a new one is created (delete answers %i)', async (deleteStatus) => {
    const requests = stubWebhooks({ deleteStatus });
    const store = memoryStore({ initial: { webhook_id: 11 } });
    await callTrigger({ method: trigger.onEnable, store });
    expect(requests()).toEqual(['DELETE /11', 'GET ', 'POST ']);
    expect(store.data.get('webhook_id')).toBe('22');
  });

  test('when the leftover cannot be deleted, turning on fails, keeps its id and creates nothing', async () => {
    const requests = stubWebhooks({ deleteStatus: 500 });
    const store = memoryStore({ initial: { webhook_id: 11 } });
    const { error } = await callTrigger({ method: trigger.onEnable, store });
    expect(error).toContain('delete webhook failed');
    expect(requests()).toEqual(['DELETE /11']);
    expect(store.data.get('webhook_id')).toBe(11);
  });

  test('a failed delete on turn-off keeps the id, and the next turn-on removes that webhook', async () => {
    stubWebhooks({ deleteStatus: 500 });
    const store = memoryStore({ initial: { webhook_id: 11 } });
    await callTrigger({ method: trigger.onDisable, store });
    expect(store.data.get('webhook_id')).toBe(11);
    vi.restoreAllMocks();
    const requests = stubWebhooks();
    await callTrigger({ method: trigger.onEnable, store });
    expect(requests()).toEqual(['DELETE /11', 'GET ', 'POST ']);
  });

  test('a republish replaces the webhook once', async () => {
    const requests = stubWebhooks();
    const store = memoryStore({ initial: { webhook_id: 11 } });
    await callTrigger({ method: trigger.onDisable, store, isRepublish: true });
    await callTrigger({ method: trigger.onEnable, store, isRepublish: true });
    expect(requests()).toEqual(['DELETE /11', 'GET ', 'POST ']);
    expect(store.data.get('webhook_id')).toBe('22');
  });
});

describe('Update Subscriber errors', () => {
  const propsValue = { mailingListId: 5, email: 'jane.doe@example.com', phone: '123' };

  test.each([0, 500, 504])('status %i does not claim that nothing was applied', async (status) => {
    stubHttp({ handler: () => ({ status, body: { message: 'Server problem.' } }) });
    const { error } = await runAction({ action: updateSubscriberAction, propsValue });
    expect(error).not.toContain('Nothing was applied');
    expect(error).toContain('It is unknown if this was applied: phone update.');
    expect(error).not.toContain('..');
  });

  test('a refused request still says that nothing was applied, with one full stop', async () => {
    stubHttp({ handler: () => ({ status: 400, body: { message: 'Invalid phone.' } }) });
    const { error } = await runAction({ action: updateSubscriberAction, propsValue });
    expect(error).toMatch(/Invalid phone\. Nothing was applied\.$/);
  });

  test.each([0, 503])('when the token request fails (%i), nothing was sent, so nothing was applied', async (tokenStatus) => {
    const calls = stubHttp({ tokenStatus, handler: () => ({ status: 200, body: { result: true } }) });
    const { error } = await runAction({ action: updateSubscriberAction, propsValue });
    expect(apiCalls(calls)).toHaveLength(0);
    expect(error).toMatch(/Nothing was applied\.$/);
    expect(error).not.toContain('unknown');
  });

  test('a network failure gives the advice to check SendPulse once', async () => {
    stubHttp({ handler: () => ({ status: 0, body: null }) });
    const { error } = await runAction({ action: updateSubscriberAction, propsValue });
    expect(error).toMatch(/\(socket hang up\)\. It is unknown if this was applied: phone update\. Check the contact in SendPulse before retrying\.$/);
  });
});

test('Get Contact returns the phone as text', async () => {
  stubHttp({ handler: () => ({ status: 200, body: [{ book_id: 7, email: 'jane.doe@example.com', phone: 15550100 }] }) });
  const { value } = await runAction({ action: getContactAction, propsValue: { email: 'jane.doe@example.com' } });
  expect(value).toMatchObject({ lists: [{ book_id: 7, phone: '15550100' }] });
});

describe('Updated Subscriber reading a long list', () => {
  const contacts = Array.from({ length: 5000 }, (_, id) => contact({ id }));

  test.each([100, 3000])('5,000 contacts at %i ms a page are read in time, with at most 5 requests in any second', async (latency) => {
    const calls: Call[] = [];
    const all = stubHttp({ handler: (request) => ({ status: 200, latency, body: pageOf({ request, contacts }) }) });
    const started = Date.now();
    const { error } = await callTrigger({ method: updatedSubscriberTrigger.onEnable, store: memoryStore() });
    calls.push(...apiCalls(all));
    expect(error).toBeUndefined();
    expect(calls).toHaveLength(51);
    expect(calls[50].at + latency - started).toBeLessThan(45000);
    const busiest = Math.max(...calls.map(({ at }) => calls.filter((other) => other.at >= at && other.at < at + 1000).length));
    expect(busiest).toBeLessThanOrEqual(5);
  });

  test.each([429, 503])('a page that answers %i once is asked again', async (status) => {
    const failed = new Set<unknown>();
    stubHttp({
      handler: (request) => {
        const offset = request.queryParams?.['offset'];
        if (offset === '300' && !failed.has(offset)) {
          failed.add(offset);
          return { status, body: { message: 'busy' } };
        }
        return { status: 200, body: pageOf({ request, contacts: contacts.slice(0, 450) }) };
      },
    });
    const store = memoryStore();
    await callTrigger({ method: updatedSubscriberTrigger.onEnable, store });
    expect(snapshotSize(store)).toBe(450);
  });

  test.each([200, 400])('the "more than 10 requests per second" error with status %i is asked again', async (status) => {
    const failed = new Set<unknown>();
    stubHttp({
      handler: (request) => {
        const offset = request.queryParams?.['offset'];
        if (offset === '100' && !failed.has(offset)) {
          failed.add(offset);
          return { status, body: { error_code: 2020202020, message: 'More than 10 requests per second' } };
        }
        return { status: 200, body: pageOf({ request, contacts: contacts.slice(0, 150) }) };
      },
    });
    const store = memoryStore();
    const { error } = await callTrigger({ method: updatedSubscriberTrigger.onEnable, store });
    expect(error).toBeUndefined();
    expect(snapshotSize(store)).toBe(150);
  });

  test('a batch whose token is rejected asks for one new token', async () => {
    const calls = stubHttp({
      handler: (request) => {
        const expired = request.headers?.['Authorization'] === 'Bearer token-1' && request.queryParams?.['offset'] !== '0';
        return expired ? { status: 401, body: { message: 'expired' } } : { status: 200, body: pageOf({ request, contacts: contacts.slice(0, 550) }) };
      },
    });
    const store = memoryStore();
    await callTrigger({ method: updatedSubscriberTrigger.onEnable, store });
    expect(calls.length - apiCalls(calls).length).toBe(2);
    expect(snapshotSize(store)).toBe(550);
  });

  test('contacts on pages after a short page of the same batch are kept', async () => {
    stubHttp({
      handler: (request) => {
        const page = pageOf({ request, contacts: contacts.slice(0, 350) });
        return { status: 200, body: request.queryParams?.['offset'] === '100' ? page.slice(1) : page };
      },
    });
    const store = memoryStore();
    await callTrigger({ method: updatedSubscriberTrigger.onEnable, store });
    expect(snapshotSize(store)).toBe(349);
  });

  test('a page that keeps failing, or a read that takes too long, fails the poll and keeps the snapshot', async () => {
    const before = { listId: '3', mode: 'full', entries: {} };
    const store = memoryStore({ initial: { subscribers_snapshot: before } });
    const calls = stubHttp({ handler: (request) => (request.queryParams?.['offset'] === '300' ? { status: 503, body: { message: 'busy' } } : { status: 200, body: pageOf({ request, contacts }) }) });
    expect((await callTrigger({ method: updatedSubscriberTrigger.run, store })).error).toContain('HTTP 503');
    expect(calls.filter(({ request }) => request.queryParams?.['offset'] === '300')).toHaveLength(2);
    expect(store.data.get('subscribers_snapshot')).toBe(before);

    vi.restoreAllMocks();
    stubHttp({ handler: (request) => ({ status: 200, latency: 10000, body: pageOf({ request, contacts }) }) });
    const started = Date.now();
    expect((await callTrigger({ method: updatedSubscriberTrigger.run, store })).error).toContain('time allowed');
    expect(Date.now() - started).toBeLessThan(60000);
    expect(store.data.get('subscribers_snapshot')).toBe(before);
  });
});

describe('Updated Subscriber when contacts move between pages during a read', () => {
  async function poll({ store, body }: { store: unknown; body: (request: HttpRequest) => unknown[] }): Promise<unknown[]> {
    vi.restoreAllMocks();
    stubHttp({ handler: (request) => ({ status: 200, body: body(request) }) });
    const { value } = await callTrigger({ method: updatedSubscriberTrigger.run, store });
    return Array.isArray(value) ? value.map((item) => item.email) : [];
  }

  test('a contact returned on two pages starts one run', async () => {
    const list = Array.from({ length: 120 }, (_, id) => contact({ id }));
    const store = memoryStore();
    await poll({ store, body: (request) => pageOf({ request, contacts: list }) });
    const changed = list.map((item, id) => (id === 99 ? contact({ id, version: 2 }) : item));
    const shifted = [...changed.slice(0, 100), changed[99], ...changed.slice(100)];
    expect(await poll({ store, body: (request) => pageOf({ request, contacts: shifted }) })).toEqual(['u99@example.com']);
  });

  test('a contact missing from one read still reports its change in the next', async () => {
    const store = memoryStore();
    await poll({ store, body: () => [contact({ id: 1 }), contact({ id: 2 })] });
    expect(await poll({ store, body: () => [contact({ id: 1 })] })).toEqual([]);
    expect(await poll({ store, body: () => [contact({ id: 1 }), contact({ id: 2, version: 2 })] })).toEqual(['u2@example.com']);
  });

  test('a removed contact is forgotten after the second read without it', async () => {
    const store = memoryStore();
    await poll({ store, body: () => [contact({ id: 1 }), contact({ id: 2 })] });
    await poll({ store, body: () => [contact({ id: 1 })] });
    await poll({ store, body: () => [contact({ id: 1 })] });
    expect(await poll({ store, body: () => [contact({ id: 1 }), contact({ id: 2, version: 2 })] })).toEqual([]);
  });
});

type Reply = { status: number; body: unknown; latency?: number };
type WebhookReplies = { deleteStatus?: number; deleteBody?: unknown; listed?: unknown[]; listStatus?: number; tokenStatus?: number };
type Call = { request: HttpRequest; at: number };
