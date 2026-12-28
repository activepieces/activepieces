import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { rssReadMultipleFeedsAction } from '../src/lib/actions/ai/read-multiple-feeds';
import { rssNewItemListTrigger } from '../src/lib/triggers/new-item-list-triggers';
import { fakeFeeds } from './helpers/fake-feeds';

const bodies = new Map<string, { type: string; body: string; status?: number; location?: string }>();
let base = '';
let stop: () => Promise<void> = async () => undefined;

beforeAll(async () => {
  const server = await fakeFeeds.startServer((req, res) => {
    const route = bodies.get(req.url ?? '');
    if (!route) {
      res.writeHead(404);
      res.end('nf');
      return;
    }
    res.writeHead(route.status ?? 200, route.location ? { location: base + route.location } : { 'content-type': route.type });
    res.end(route.body);
  });
  base = server.base;
  stop = server.stop;
});
afterAll(async () => {
  await stop();
});

const rss = (items: string) =>
  `<?xml version="1.0"?><rss version="2.0"><channel><title>T</title><link>https://site.test/</link>${items}</channel></rss>`;

async function runAction({
  action,
  propsValue,
}: {
  action: { run: unknown };
  propsValue: Record<string, unknown>;
}): Promise<Record<string, unknown>> {
  if (typeof action.run !== 'function') {
    throw new Error('action has no run');
  }
  return Reflect.apply(action.run, action, [{ propsValue, auth: undefined }]);
}

describe('PIE-1533', () => {
  it('accepts Find Site Feeds objects', async () => {
    bodies.set('/a.xml', { type: 'application/rss+xml', body: rss('<item><title>A</title><guid>a1</guid><link>https://site.test/a1</link></item>') });
    const out = await runAction({ action: rssReadMultipleFeedsAction, propsValue: {
      rss_feed_urls: [{ url: base + '/a.xml', title: 'A', format: 'rss' }],
    } });
    expect(out['count']).toBe(1);
  });
  it('lists entries that are not feed URLs under failed', async () => {
    bodies.set('/b.xml', { type: 'application/rss+xml', body: rss('<item><title>B</title><guid>b1</guid><link>https://site.test/b1</link></item>') });
    const out = await runAction({ action: rssReadMultipleFeedsAction, propsValue: {
      rss_feed_urls: [{ url: base + '/b.xml' }, { title: 'no url' }, 42, ''],
    } });
    expect(out['count']).toBe(1);
    expect(out['failed']).toEqual([
      { feed_url: '{"title":"no url"}', error: 'not a feed URL' },
      { feed_url: '42', error: 'not a feed URL' },
    ]);
  });
  it('rejects a list with no feed URL at all', async () => {
    await expect(runAction({ action: rssReadMultipleFeedsAction, propsValue: { rss_feed_urls: [{ title: 'x' }] } })).rejects.toThrow('None of the entries is a feed URL');
  });
  it('accepts Find Site Feeds objects in the multi-feed trigger', async () => {
    bodies.set('/c.xml', { type: 'application/rss+xml', body: rss('<item><title>C1</title><guid>c1</guid><link>https://site.test/c1</link><pubDate>Mon, 19 Oct 2026 08:00:00 GMT</pubDate></item>') });
    const trigger = fakeFeeds.asPolling(rssNewItemListTrigger);
    const store = fakeFeeds.memoryStore();
    const ctx = () => fakeFeeds.triggerContext({ trigger, propsValue: { rss_feed_urls: [{ url: base + '/c.xml', title: 'C', format: 'rss' }] }, store });
    await trigger.onEnable(ctx());
    expect(await trigger.run(ctx())).toEqual([]);
    bodies.set('/c.xml', { type: 'application/rss+xml', body: rss('<item><title>C2</title><guid>c2</guid><link>https://site.test/c2</link><pubDate>Tue, 20 Oct 2026 08:00:00 GMT</pubDate></item><item><title>C1</title><guid>c1</guid><link>https://site.test/c1</link><pubDate>Mon, 19 Oct 2026 08:00:00 GMT</pubDate></item>') });
    expect(fakeFeeds.titles(await trigger.run(ctx()))).toEqual(['C2']);
  });
});
