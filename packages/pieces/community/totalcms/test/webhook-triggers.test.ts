import { createHmac } from 'crypto';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { deletedObjectInstantTrigger } from '../src/lib/triggers/deleted-object-instant';
import { importCompletedTrigger } from '../src/lib/triggers/import-completed';
import { newObjectInstantTrigger } from '../src/lib/triggers/new-object-instant';
import { publishedBlogPostInstantTrigger } from '../src/lib/triggers/published-blog-post-instant';
import { totalcmsStoreTriggers } from '../src/lib/triggers/store-events';
import { API_KEY, contextWithStore, memoryStore, SITE, stubFetch } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
});

const SECRET = 'a'.repeat(64);
const WEBHOOK_URL = 'https://flows.example.com/api/v1/webhooks/abc';

function site() {
  return stubFetch((request) => {
    if (request.method === 'POST' && request.path === '/api/webhooks') {
      return { status: 201, body: { data: { id: 'wh_1', secret: SECRET } } };
    }
    if (request.method === 'DELETE') {
      return { body: { deleted: true } };
    }
    return { status: 404, body: {} };
  });
}

function hookContext({ store, event, secret = SECRET }: { store: ReturnType<typeof memoryStore>; event?: Record<string, unknown>; secret?: string }) {
  const rawBody = JSON.stringify(event ?? {});
  return {
    ...contextWithStore({ propsValue: { collections: ['blog'] }, store }),
    webhookUrl: WEBHOOK_URL,
    payload: {
      body: event ?? {},
      rawBody,
      headers: { 'x-totalcms-signature': `sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}` },
      queryParams: {},
    },
  };
}

function eventOf(overrides: Record<string, unknown>) {
  return { event: 'object.created', collection: 'blog', id: 'hello', object: { id: 'hello', title: 'Hello', draft: false }, previous: null, ...overrides };
}

describe('instant triggers', () => {
  test('enable registers the flow URL for the collection and disable removes it', async () => {
    const seen = site();
    const store = memoryStore();
    await newObjectInstantTrigger.onEnable(hookContext({ store }));
    expect(seen[0]).toMatchObject({ method: 'POST', url: `${SITE}/api/webhooks` });
    expect(seen[0].headers.get('x-api-key')).toBe(API_KEY);
    expect(seen[0].json).toEqual({ name: 'New Object', url: WEBHOOK_URL, events: ['object.created'], collections: ['blog'], instant: true });
    await newObjectInstantTrigger.onEnable({ ...hookContext({ store: memoryStore() }), propsValue: { collections: ['blog', 'news'], send_through_job_queue: true } });
    expect(seen[1].json).toMatchObject({ collections: ['blog', 'news'], instant: false });
    await newObjectInstantTrigger.onDisable(hookContext({ store }));
    expect(seen[2]).toMatchObject({ method: 'DELETE', path: '/api/webhooks/wh_1' });
    await newObjectInstantTrigger.onDisable(hookContext({ store }));
    expect(seen).toHaveLength(3);
  });

  test('a site without event webhooks gets an error that says so', async () => {
    stubFetch(() => ({ status: 404, body: {} }));
    await expect(newObjectInstantTrigger.onEnable(hookContext({ store: memoryStore() }))).rejects.toThrow(
      'They require Total CMS Pro, 3.7.0 or later',
    );
  });

  test.each([
    [401, 'Invalid API key', 'Total CMS does not know this API key'],
    [
      403,
      'This API key does not allow POST on this endpoint. Check its methods and endpoints in Utilities → API Keys.',
      'Total CMS refused to register the webhook: This API key does not allow POST on this endpoint.',
    ],
    [
      400,
      "url must be reachable from the public internet: 'ap.lan' has no public address",
      "Total CMS cannot send events to this Activepieces address: url must be reachable from the public internet: 'ap.lan' has no public address. Total CMS only calls addresses on the public internet. When Activepieces runs on your own network, the site owner can allow its host with webhooks.allowHosts",
    ],
    [400, "url cannot be reached: 'ap.lan' does not resolve", 'webhooks.allowHosts'],
  ])('a %i "%s" at registration is explained', async (status, message, expected) => {
    stubFetch(() => ({ status, body: { error: { message } } }));
    await expect(newObjectInstantTrigger.onEnable(hookContext({ store: memoryStore() }))).rejects.toThrow(expected);
  });

  test('another 400 keeps the reason Total CMS gave', async () => {
    stubFetch(() => ({ status: 400, body: { error: { message: 'unknown event: object.exploded' } } }));
    await expect(newObjectInstantTrigger.onEnable(hookContext({ store: memoryStore() }))).rejects.toThrow('unknown event: object.exploded');
  });

  test('emits the object of a signed event and drops one signed with another secret', async () => {
    site();
    const store = memoryStore();
    await newObjectInstantTrigger.onEnable(hookContext({ store }));
    expect(await newObjectInstantTrigger.run(hookContext({ store, event: eventOf({}) }))).toEqual([{ collection: 'blog', id: 'hello', title: 'Hello', draft: false }]);
    expect(await newObjectInstantTrigger.run(hookContext({ store, event: eventOf({}), secret: 'b'.repeat(64) }))).toEqual([]);
    expect(await newObjectInstantTrigger.run(hookContext({ store, event: eventOf({ event: 'object.updated' }) }))).toEqual([]);
  });

  test('a deleted object comes with the fields it had', async () => {
    site();
    const store = memoryStore();
    await deletedObjectInstantTrigger.onEnable(hookContext({ store }));
    const event = eventOf({ event: 'object.deleted', object: null, previous: { id: 'hello', title: 'Hello' } });
    expect(await deletedObjectInstantTrigger.run(hookContext({ store, event }))).toEqual([{ collection: 'blog', id: 'hello', title: 'Hello' }]);
  });

  test('a blog post fires when it goes live, not while it is a draft or on later edits', async () => {
    const seen = site();
    const store = memoryStore();
    await publishedBlogPostInstantTrigger.onEnable(hookContext({ store }));
    expect(seen[0].json).toMatchObject({ events: ['object.created', 'object.updated'] });
    await expect(publishedBlogPostInstantTrigger.onEnable({ ...hookContext({ store: memoryStore() }), propsValue: {} })).rejects.toThrow('Pick at least one blog');
    const run = async (overrides: Record<string, unknown>) => (await publishedBlogPostInstantTrigger.run(hookContext({ store, event: eventOf(overrides) }))).length;
    const draft = { id: 'hello', draft: true };
    const live = { id: 'hello', draft: false };
    expect(await run({ object: live })).toBe(1);
    expect(await run({ object: draft })).toBe(0);
    expect(await run({ event: 'object.updated', object: live, previous: draft })).toBe(1);
    expect(await run({ event: 'object.updated', object: live, previous: live })).toBe(0);
    expect(await run({ event: 'object.updated', object: draft, previous: live })).toBe(0);
  });

  test('a store trigger asks for its one event with no collection and emits the order with its lines as a list', async () => {
    const seen = site();
    const store = memoryStore();
    const orderPaid = totalcmsStoreTriggers.find((trigger) => trigger.name === 'order_paid');
    if (orderPaid === undefined) {
      throw new Error('order_paid is missing');
    }
    await orderPaid.onEnable(hookContext({ store }));
    expect(seen[0].json).toEqual({ name: 'Order Paid', url: WEBHOOK_URL, events: ['order.paid'], collections: [], instant: true });
    const event = { event: 'order.paid', collection: 'orders', data: { orderId: 'o1', grandTotal: 4900, lines: { 'line-1': { sku: 'MUG-1', qty: 2 } } } };
    expect(await orderPaid.run(hookContext({ store, event }))).toEqual([
      { collection: 'orders', orderId: 'o1', grandTotal: 4900, lines: [{ id: 'line-1', sku: 'MUG-1', qty: 2 }] },
    ]);
    expect(await orderPaid.run(hookContext({ store, event: { ...event, event: 'order.refunded' } }))).toEqual([]);
  });

  test('with no collection picked it watches every collection', async () => {
    const seen = site();
    await newObjectInstantTrigger.onEnable({ ...hookContext({ store: memoryStore() }), propsValue: {} });
    expect(seen[0].json).toMatchObject({ collections: [] });
  });

  test('an import reports what it wrote', async () => {
    const seen = site();
    const store = memoryStore();
    await importCompletedTrigger.onEnable(hookContext({ store }));
    expect(seen[0].json).toMatchObject({ events: ['import.completed'], collections: ['blog'] });
    const event = { event: 'import.completed', collection: 'blog', data: { count: 2, created: ['a'], updated: ['b'] } };
    expect(await importCompletedTrigger.run(hookContext({ store, event }))).toEqual([{ collection: 'blog', count: 2, created: ['a'], updated: ['b'] }]);
  });
});
