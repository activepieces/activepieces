import { HttpError, HttpMethod, httpClient } from '@activepieces/pieces-common';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { chargebeeWebhook } from '../src/lib/common/webhook';
import { customerCreated } from '../src/lib/triggers/customer-created';

function createStore({ initial }: { initial: Record<string, unknown> }) {
  const data = new Map<string, unknown>(Object.entries(initial));
  return {
    data,
    store: {
      put: async (key: string, value: unknown) => {
        data.set(key, value);
        return value;
      },
      get: async (key: string) => data.get(key) ?? null,
      delete: async (key: string) => {
        data.delete(key);
      },
    },
  };
}

function buildContext({
  store,
  headers,
  body,
}: {
  store: ReturnType<typeof createStore>['store'];
  headers?: Record<string, string>;
  body?: unknown;
}) {
  return {
    auth: { props: { site: 'acme-test', api_key: 'k' } },
    webhookUrl: 'https://example.com/api/v1/webhooks/flow1',
    store,
    payload: { body, headers: headers ?? {}, queryParams: {} },
  };
}

function invoke({
  method,
  context,
}: {
  method: 'onEnable' | 'onDisable' | 'run' | 'test';
  context: unknown;
}): Promise<unknown> {
  const fn = customerCreated[method];
  if (typeof fn !== 'function') {
    throw new Error(`trigger has no ${method}`);
  }
  return Promise.resolve(Reflect.apply(fn, customerCreated, [context]));
}

function basic({ username, password }: { username: string; password: string }) {
  return `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('webhook endpoint body', () => {
  it('uses the documented keys', () => {
    const body = chargebeeWebhook.buildWebhookEndpointBody({
      webhookUrl: 'https://x/y',
      eventType: 'subscription_cancelled',
      username: 'u',
      password: 'p',
    });
    expect(Object.keys(body).sort()).toEqual(
      ['api_version', 'basic_auth_password', 'basic_auth_username', 'enabled_events[0]', 'name', 'url'].sort()
    );
    expect(body['enabled_events[0]']).toBe('subscription_cancelled');
    expect(body.url).toBe('https://x/y');
    expect(body.name.length).toBeLessThanOrEqual(50);
    expect(body.name.startsWith('Activepieces subscription_cancelled ')).toBe(true);
  });
});

const BASE = 'https://acme-test.chargebee.com/api/v2';
const FLOW_URL = 'https://example.com/api/v1/webhooks/flow1';

type Route = (request: { method: string; url: string; body?: unknown }) => Promise<{ status: number; headers: Record<string, string>; body: unknown }>;

function routeChargebee({
  endpoints = [],
  deleteError,
  createId = 'whv2_new',
  createError,
}: {
  endpoints?: { id: string; url: string }[][];
  deleteError?: HttpError;
  createId?: string;
  createError?: HttpError;
}): Route {
  return async (request) => {
    if (request.method === HttpMethod.GET && request.url.startsWith(`${BASE}/webhook_endpoints`)) {
      const offset = new URL(request.url).searchParams.get('offset');
      const page = offset === null ? 0 : Number(offset);
      const next = page + 1 < endpoints.length ? String(page + 1) : undefined;
      return {
        status: 200,
        headers: {},
        body: {
          list: (endpoints[page] ?? []).map((endpoint) => ({ webhook_endpoint: endpoint })),
          ...(next ? { next_offset: next } : {}),
        },
      };
    }
    if (request.url.endsWith('/delete')) {
      if (deleteError) throw deleteError;
      return { status: 200, headers: {}, body: {} };
    }
    if (request.method === HttpMethod.POST && request.url === `${BASE}/webhook_endpoints`) {
      if (createError) throw createError;
      return { status: 200, headers: {}, body: { webhook_endpoint: { id: createId } } };
    }
    throw new Error(`unexpected request ${request.method} ${request.url}`);
  };
}

function mockChargebee(route: Route) {
  return vi
    .spyOn(httpClient, 'sendRequest')
    .mockImplementation((request) => route({ method: request.method, url: request.url, body: request.body }));
}

function urlsOf(spy: ReturnType<typeof mockChargebee>) {
  return spy.mock.calls.map((call) => `${call[0].method} ${call[0].url.split('?')[0]}`);
}

describe('trigger lifecycle', () => {
  it('lists endpoints with a page size under 100, then creates the endpoint and stores it', async () => {
    const spy = mockChargebee(routeChargebee({ createId: 'whv2_1' }));
    const { store, data } = createStore({ initial: {} });
    await invoke({ method: 'onEnable', context: buildContext({ store }) });
    const list = spy.mock.calls[0][0];
    expect(list.method).toBe(HttpMethod.GET);
    expect(new URL(list.url).searchParams.get('limit')).toBe('99');
    const create = spy.mock.calls[1][0];
    expect(create.method).toBe(HttpMethod.POST);
    expect(create.url).toBe(`${BASE}/webhook_endpoints`);
    expect(create.redactBodyInErrors).toBe(true);
    expect(String(create.body)).toContain('enabled_events[0]=customer_created');
    expect(String(create.body)).toContain('url=https%3A%2F%2Fexample.com%2Fapi%2Fv1%2Fwebhooks%2Fflow1');
    expect(data.get(chargebeeWebhook.WEBHOOK_STORE_KEY)).toMatchObject({ endpointId: 'whv2_1' });
  });

  it('deletes orphaned endpoints with this flow URL on every page, and leaves other URLs alone', async () => {
    const spy = mockChargebee(
      routeChargebee({
        endpoints: [
          [
            { id: 'whv2_orphan1', url: FLOW_URL },
            { id: 'whv2_other', url: 'https://example.com/api/v1/webhooks/flow2' },
          ],
          [{ id: 'whv2_orphan2', url: FLOW_URL }],
        ],
      })
    );
    const { store, data } = createStore({ initial: {} });
    await invoke({ method: 'onEnable', context: buildContext({ store }) });
    const calls = urlsOf(spy);
    expect(calls).toContain(`POST ${BASE}/webhook_endpoints/whv2_orphan1/delete`);
    expect(calls).toContain(`POST ${BASE}/webhook_endpoints/whv2_orphan2/delete`);
    expect(calls).not.toContain(`POST ${BASE}/webhook_endpoints/whv2_other/delete`);
    expect(data.get(chargebeeWebhook.WEBHOOK_STORE_KEY)).toMatchObject({ endpointId: 'whv2_new' });
  });

  it('also deletes the stored registration and clears the old pending-delete key', async () => {
    const spy = mockChargebee(routeChargebee({}));
    const { store, data } = createStore({
      initial: {
        [chargebeeWebhook.WEBHOOK_STORE_KEY]: { endpointId: 'whv2_old', username: 'u', password: 'p' },
        _chargebee_webhook_pending_delete: ['whv2_x'],
      },
    });
    await invoke({ method: 'onEnable', context: buildContext({ store }) });
    expect(urlsOf(spy)).toContain(`POST ${BASE}/webhook_endpoints/whv2_old/delete`);
    expect(data.has('_chargebee_webhook_pending_delete')).toBe(false);
    expect(data.get(chargebeeWebhook.WEBHOOK_STORE_KEY)).toMatchObject({ endpointId: 'whv2_new' });
  });

  it('still enables when an orphan cannot be deleted', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockChargebee(
      routeChargebee({
        endpoints: [[{ id: 'whv2_orphan', url: FLOW_URL }]],
        deleteError: new HttpError('', { status: 500, responseBody: { message: 'boom' } }),
      })
    );
    const { store, data } = createStore({ initial: {} });
    await invoke({ method: 'onEnable', context: buildContext({ store }) });
    expect(data.get(chargebeeWebhook.WEBHOOK_STORE_KEY)).toMatchObject({ endpointId: 'whv2_new' });
    expect(warn).toHaveBeenCalled();
  });

  it('deletes the endpoint named by a kept 0.1.5 store key on the next enable', async () => {
    const send = mockChargebee(routeChargebee({ endpoints: [[]] }));
    const { store, data } = createStore({ initial: { _chargebee_customer_created_webhook_id: 'old_w' } });
    await invoke({ method: 'onEnable', context: buildContext({ store }) });
    expect(send.mock.calls.some(([request]) => String(request.url).endsWith('/webhook_endpoints/old_w/delete'))).toBe(true);
    expect(data.has('_chargebee_customer_created_webhook_id')).toBe(false);
  });

  it('still enables when listing endpoints fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const route = routeChargebee({});
    vi.spyOn(httpClient, 'sendRequest').mockImplementation((request) => {
      if (request.method === HttpMethod.GET) {
        return Promise.reject(new HttpError('', { status: 503, responseBody: { message: 'down' } }));
      }
      return route(request);
    });
    const { store, data } = createStore({ initial: {} });
    await invoke({ method: 'onEnable', context: buildContext({ store }) });
    expect(data.get(chargebeeWebhook.WEBHOOK_STORE_KEY)).toMatchObject({ endpointId: 'whv2_new' });
  });

  it('still enables when the endpoint list answers 200 without a list array', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const route = routeChargebee({});
    vi.spyOn(httpClient, 'sendRequest').mockImplementation((request) => {
      if (request.method === HttpMethod.GET) {
        return Promise.resolve({ status: 200, headers: {}, body: { unexpected: true } });
      }
      return route(request);
    });
    const { store, data } = createStore({ initial: {} });
    await invoke({ method: 'onEnable', context: buildContext({ store }) });
    expect(data.get(chargebeeWebhook.WEBHOOK_STORE_KEY)).toMatchObject({ endpointId: 'whv2_new' });
  });

  it('deletes the new endpoint and rethrows when saving the registration fails', async () => {
    const spy = mockChargebee(routeChargebee({ createId: 'whv2_9' }));
    const { store } = createStore({ initial: {} });
    const failingStore = {
      ...store,
      put: async () => {
        throw new Error('store unavailable');
      },
    };
    await expect(
      invoke({ method: 'onEnable', context: buildContext({ store: failingStore }) })
    ).rejects.toThrow('store unavailable');
    expect(urlsOf(spy)).toContain(`POST ${BASE}/webhook_endpoints/whv2_9/delete`);
  });

  it('maps the Chargebee endpoint-limit error to the cap message', async () => {
    mockChargebee(
      routeChargebee({
        createError: new HttpError('', {
          status: 400,
          responseBody: {
            api_error_code: 'invalid_request',
            message:
              'Cannot add webhook endpoint: this operation exceeds the maximum number of allowed webhook endpoints in Chargebee.',
          },
        }),
      })
    );
    const { store } = createStore({ initial: {} });
    await expect(invoke({ method: 'onEnable', context: buildContext({ store }) })).rejects.toThrow(
      chargebeeWebhook.WEBHOOK_LIMIT_MESSAGE
    );
  });

  it('throws when the create response has no webhook_endpoint', async () => {
    const route = routeChargebee({});
    vi.spyOn(httpClient, 'sendRequest').mockImplementation((request) => {
      if (request.method === HttpMethod.POST && request.url === `${BASE}/webhook_endpoints`) {
        return Promise.resolve({ status: 200, headers: {}, body: { webhook: { id: 'x' } } });
      }
      return route(request);
    });
    const { store } = createStore({ initial: {} });
    await expect(invoke({ method: 'onEnable', context: buildContext({ store }) })).rejects.toThrow(
      /webhook_endpoint\.id/
    );
  });

  it('deletes on disable, tolerates 404 and clears the legacy keys', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new HttpError('', { status: 404, responseBody: { message: 'not found' } })
    );
    const { store, data } = createStore({
      initial: {
        [chargebeeWebhook.WEBHOOK_STORE_KEY]: { endpointId: 'whv2_1', username: 'u', password: 'p' },
        _chargebee_customer_created_webhook_id: 'old',
        _chargebee_webhook_pending_delete: ['whv2_x'],
      },
    });
    await invoke({ method: 'onDisable', context: buildContext({ store }) });
    expect(spy.mock.calls[0][0].url).toBe(`${BASE}/webhook_endpoints/whv2_1/delete`);
    expect(data.size).toBe(0);
  });

  it('does not throw when the disable delete fails, and keeps the registration so the next enable deletes it', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new HttpError('', { status: 500, responseBody: { message: 'boom' } })
    );
    const { store, data } = createStore({
      initial: { [chargebeeWebhook.WEBHOOK_STORE_KEY]: { endpointId: 'w', username: 'u', password: 'p' } },
    });
    await invoke({ method: 'onDisable', context: buildContext({ store }) });
    expect(data.has(chargebeeWebhook.WEBHOOK_STORE_KEY)).toBe(true);
    expect(warn).toHaveBeenCalled();
  });

  it('deletes the endpoint named by the 0.1.5 store key on disable', async () => {
    const send = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: {} });
    const { store, data } = createStore({ initial: { _chargebee_customer_created_webhook_id: 'old_w' } });
    await invoke({ method: 'onDisable', context: buildContext({ store }) });
    expect(send.mock.calls.some(([request]) => String(request.url).endsWith('/webhook_endpoints/old_w/delete'))).toBe(true);
    expect(data.has('_chargebee_customer_created_webhook_id')).toBe(false);
  });

  it('keeps the 0.1.5 store key when deleting that endpoint fails', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new Error('Chargebee 500'));
    const { store, data } = createStore({ initial: { _chargebee_customer_created_webhook_id: 'old_w' } });
    await invoke({ method: 'onDisable', context: buildContext({ store }) });
    expect(data.get('_chargebee_customer_created_webhook_id')).toBe('old_w');
  });
});

describe('event dedupe', () => {
  it('runs an event once and keeps at most 200 seen ids in one store key', async () => {
    const registration = { endpointId: 'w', username: 'ap_user', password: 'y'.repeat(10) };
    const auth = { authorization: `Basic ${Buffer.from(`${registration.username}:${registration.password}`).toString('base64')}` };
    const seen = Array.from({ length: 200 }, (_, index) => `ev_old_${index}`);
    const { store, data } = createStore({ initial: { [chargebeeWebhook.WEBHOOK_STORE_KEY]: registration, _chargebee_seen_events: seen } });
    const event = { id: 'ev_new', event_type: 'customer_created', content: {} };
    expect(await invoke({ method: 'run', context: buildContext({ store, body: event, headers: auth }) })).toHaveLength(1);
    expect(await invoke({ method: 'run', context: buildContext({ store, body: event, headers: auth }) })).toHaveLength(0);
    const stored = data.get('_chargebee_seen_events');
    expect(Array.isArray(stored) && stored.length).toBe(200);
    expect(Array.isArray(stored) && stored.includes('ev_old_0')).toBe(false);
  });
});

describe('event dedupe under concurrent deliveries', () => {
  it('still recognises both events when two deliveries interleave', async () => {
    const registration = { endpointId: 'w', username: 'ap_user', password: 'y'.repeat(10) };
    const auth = { authorization: `Basic ${Buffer.from(`${registration.username}:${registration.password}`).toString('base64')}` };
    const { store } = createStore({ initial: { [chargebeeWebhook.WEBHOOK_STORE_KEY]: registration } });
    const run = (id: string) => invoke({ method: 'run', context: buildContext({ store, body: { id, event_type: 'customer_created', content: {} }, headers: auth }) });
    const [first, second] = await Promise.all([run('ev_a'), run('ev_b')]);
    expect([first, second].map((items) => items.length)).toEqual([1, 1]);
    expect(await run('ev_a')).toHaveLength(0);
    expect(await run('ev_b')).toHaveLength(0);
  });
});

describe('basic auth on run', () => {
  const fixturePassword = 'x'.repeat(10);
  const registration = { endpointId: 'w', username: 'ap_user', password: fixturePassword };
  const event = { id: 'ev_1', event_type: 'customer_created', content: {} };

  it('accepts the right credentials', async () => {
    const { store } = createStore({ initial: { [chargebeeWebhook.WEBHOOK_STORE_KEY]: registration } });
    const result = await invoke({ method: 'run', context: buildContext({ store, body: event, headers: { authorization: basic(registration) } }) });
    expect(result).toEqual([{ ...event, _dedupe_key: 'chargebee:ev_1' }]);
  });

  it.each([
    ['no header', {}],
    ['wrong password same length', { authorization: basic({ username: 'ap_user', password: `${fixturePassword.slice(0, -1)}y` }) }],
    ['wrong length', { authorization: basic({ username: 'ap_user', password: 'short' }) }],
    ['bearer', { authorization: 'Bearer abc' }],
  ])('rejects %s', async (_label, headers) => {
    const { store } = createStore({ initial: { [chargebeeWebhook.WEBHOOK_STORE_KEY]: registration } });
    const result = await invoke({ method: 'run', context: buildContext({ store, body: event, headers }) });
    expect(result).toEqual([]);
  });

  it('starts one run per Chargebee event id when an event is re-sent', async () => {
    const { store } = createStore({ initial: { [chargebeeWebhook.WEBHOOK_STORE_KEY]: registration } });
    const headers = { authorization: basic(registration) };
    const first = await invoke({ method: 'run', context: buildContext({ store, body: event, headers }) });
    const again = await invoke({ method: 'run', context: buildContext({ store, body: event, headers }) });
    const other = await invoke({ method: 'run', context: buildContext({ store, body: { ...event, id: 'ev_2' }, headers }) });
    expect(first).toEqual([{ ...event, _dedupe_key: 'chargebee:ev_1' }]);
    expect(again).toEqual([]);
    expect(other).toEqual([{ ...event, id: 'ev_2', _dedupe_key: 'chargebee:ev_2' }]);
  });

  it('ignores another event type', async () => {
    const { store } = createStore({ initial: { [chargebeeWebhook.WEBHOOK_STORE_KEY]: registration } });
    const result = await invoke({ method: 'run', context: buildContext({
        store,
        body: { ...event, event_type: 'payment_failed' },
        headers: { Authorization: basic(registration) },
      }) });
    expect(result).toEqual([]);
  });

  it('verifyBasicAuth compares case-insensitive header names', () => {
    expect(
      chargebeeWebhook.verifyBasicAuth({
        headers: { AUTHORIZATION: basic({ username: 'a', password: 'b' }) },
        username: 'a',
        password: 'b',
      })
    ).toBe(true);
  });
});

describe('test()', () => {
  it('unwraps events', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({
      status: 200,
      headers: {},
      body: { list: [{ event: { id: 'ev_1' } }] },
    });
    const { store } = createStore({ initial: {} });
    const result = await invoke({ method: 'test', context: buildContext({ store }) });
    expect(result).toEqual([{ id: 'ev_1' }]);
    expect(spy.mock.calls[0][0].url).toBe(
      'https://acme-test.chargebee.com/api/v2/events?limit=5&event_type[is]=customer_created'
    );
  });
});
