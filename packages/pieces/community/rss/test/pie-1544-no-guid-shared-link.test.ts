import { createHash } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { rssNewItemListTrigger } from '../src/lib/triggers/new-item-list-triggers';
import { rssNewItemTrigger } from '../src/lib/triggers/new-item-trigger';
import { fakeFeeds } from './helpers/fake-feeds';

const bodies = new Map<string, string>();
let base = '';
let stop: () => Promise<void> = async () => undefined;

beforeAll(async () => {
  const server = await fakeFeeds.startServer((req, res) => {
    const body = bodies.get(req.url ?? '');
    if (body === undefined) {
      res.writeHead(404);
      res.end('nf');
      return;
    }
    res.writeHead(200, { 'content-type': 'application/rss+xml' });
    res.end(body);
  });
  base = server.base;
  stop = server.stop;
});
afterAll(async () => {
  await stop();
});

const LINK = 'https://site.test/';

function rss({ items }: { items: string[] }): string {
  return `<?xml version="1.0"?><rss version="2.0"><channel><title>T</title><link>https://site.test/</link>${items.join('')}</channel></rss>`;
}

function item({ title, date, link }: { title: string; date?: string; link?: string }): string {
  return `<item><title>${title}</title><link>${link ?? LINK}</link>${date ? `<pubDate>${date}</pubDate>` : ''}</item>`;
}

function hash({ identity }: { identity: string }): string {
  return createHash('sha256').update(identity).digest('hex').slice(0, 16);
}

function cursorKey({ url }: { url: string }): string {
  return `rss_feed_${createHash('sha256').update(url).digest('hex').slice(0, 32)}`;
}

const ONE = 'Mon, 19 Oct 2026 08:00:00 GMT';
const TWO = 'Tue, 20 Oct 2026 08:00:00 GMT';
const THREE = 'Wed, 21 Oct 2026 08:00:00 GMT';

function singleFeed({ path }: { path: string }) {
  const trigger = fakeFeeds.asPolling(rssNewItemTrigger);
  const store = fakeFeeds.memoryStore();
  const ctx = (isRepublish?: boolean) =>
    fakeFeeds.triggerContext({ trigger, propsValue: { rss_feed_url: base + path }, store, isRepublish });
  return { trigger, store, ctx };
}

function multiFeed({ paths }: { paths: string[] }) {
  const trigger = fakeFeeds.asPolling(rssNewItemListTrigger);
  const store = fakeFeeds.memoryStore();
  const ctx = (isRepublish?: boolean) =>
    fakeFeeds.triggerContext({
      trigger,
      propsValue: { rss_feed_urls: paths.map((path) => base + path) },
      store,
      isRepublish,
    });
  return { trigger, store, ctx };
}

describe('PIE-1544 New Item in Feed', () => {
  it('fires new items with no guid sharing one link', async () => {
    bodies.set('/noguid.xml', rss({ items: [item({ title: 'One', date: ONE })] }));
    const { trigger, ctx } = singleFeed({ path: '/noguid.xml' });
    await trigger.onEnable(ctx());
    expect(await trigger.run(ctx())).toEqual([]);
    bodies.set('/noguid.xml', rss({ items: [item({ title: 'Two', date: TWO }), item({ title: 'One', date: ONE })] }));
    expect(fakeFeeds.titles(await trigger.run(ctx()))).toEqual(['Two']);
    expect(await trigger.run(ctx())).toEqual([]);
  });

  it('keeps one event per item across polls, republish and a further item', async () => {
    bodies.set('/life.xml', rss({ items: [item({ title: 'One', date: ONE })] }));
    const { trigger, ctx } = singleFeed({ path: '/life.xml' });
    await trigger.onEnable(ctx());
    expect(await trigger.run(ctx())).toEqual([]);
    bodies.set('/life.xml', rss({ items: [item({ title: 'Two', date: TWO }), item({ title: 'One', date: ONE })] }));
    expect(fakeFeeds.titles(await trigger.run(ctx()))).toEqual(['Two']);
    expect(await trigger.run(ctx())).toEqual([]);
    await trigger.onEnable(ctx(true));
    expect(await trigger.run(ctx())).toEqual([]);
    bodies.set(
      '/life.xml',
      rss({ items: [item({ title: 'Three', date: THREE }), item({ title: 'Two', date: TWO }), item({ title: 'One', date: ONE })] }),
    );
    expect(fakeFeeds.titles(await trigger.run(ctx()))).toEqual(['Three']);
    expect(await trigger.run(ctx())).toEqual([]);
    bodies.set('/life.xml', rss({ items: [item({ title: 'Three', date: THREE })] }));
    expect(await trigger.run(ctx())).toEqual([]);
  });

  it('fires two new items sharing one link and one second once each', async () => {
    bodies.set('/tie.xml', rss({ items: [item({ title: 'One', date: ONE })] }));
    const { trigger, ctx } = singleFeed({ path: '/tie.xml' });
    await trigger.onEnable(ctx());
    bodies.set(
      '/tie.xml',
      rss({ items: [item({ title: 'Two A', date: TWO }), item({ title: 'Two B', date: TWO }), item({ title: 'One', date: ONE })] }),
    );
    expect(fakeFeeds.titles(await trigger.run(ctx())).sort()).toEqual(['Two A', 'Two B']);
    expect(await trigger.run(ctx())).toEqual([]);
  });

  it('keeps the old key for an item whose link is unique', async () => {
    bodies.set('/unique.xml', rss({ items: [item({ title: 'One', date: ONE, link: 'https://site.test/one' })] }));
    const { trigger, store, ctx } = singleFeed({ path: '/unique.xml' });
    await trigger.onEnable(ctx());
    const cursor = fakeFeeds.storeValue({ store, key: cursorKey({ url: base + '/unique.xml' }) });
    expect(cursor).toEqual(expect.objectContaining({ seen: expect.arrayContaining([hash({ identity: 'https://site.test/one' })]) }));
  });

  it('does not re-fire items saved under the link-only key of the previous version', async () => {
    const url = base + '/upgrade.xml';
    bodies.set(
      url.slice(base.length),
      rss({ items: [item({ title: 'Two', date: TWO }), item({ title: 'One', date: ONE }), item({ title: 'Solo', date: ONE, link: 'https://site.test/solo' })] }),
    );
    const { trigger, store, ctx } = singleFeed({ path: '/upgrade.xml' });
    await store.put(cursorKey({ url }), {
      publishedAt: Date.parse(TWO),
      seen: [hash({ identity: LINK }), hash({ identity: 'https://site.test/solo' }), hash({ identity: `c|Two|${Date.parse(TWO)}` })],
      cross: [],
    });
    expect(await trigger.run(ctx())).toEqual([]);
    expect(await trigger.run(ctx())).toEqual([]);
    bodies.set(
      '/upgrade.xml',
      rss({ items: [item({ title: 'Three', date: THREE }), item({ title: 'Two', date: TWO }), item({ title: 'One', date: ONE }), item({ title: 'Solo', date: ONE, link: 'https://site.test/solo' })] }),
    );
    expect(fakeFeeds.titles(await trigger.run(ctx()))).toEqual(['Three']);
    expect(await trigger.run(ctx())).toEqual([]);
  });

  it('does not re-fire after upgrade when only one item held the link', async () => {
    const url = base + '/upgrade-one.xml';
    bodies.set('/upgrade-one.xml', rss({ items: [item({ title: 'One', date: ONE })] }));
    const { trigger, store, ctx } = singleFeed({ path: '/upgrade-one.xml' });
    await store.put(cursorKey({ url }), {
      publishedAt: Date.parse(ONE),
      seen: [hash({ identity: LINK }), hash({ identity: `c|One|${Date.parse(ONE)}` })],
      cross: [],
    });
    expect(await trigger.run(ctx())).toEqual([]);
    bodies.set('/upgrade-one.xml', rss({ items: [item({ title: 'Two', date: TWO }), item({ title: 'One', date: ONE })] }));
    expect(fakeFeeds.titles(await trigger.run(ctx()))).toEqual(['Two']);
    expect(await trigger.run(ctx())).toEqual([]);
  });
});

describe('PIE-1544 New Items in Multiple Feeds', () => {
  it('fires undated no-guid items sharing one link', async () => {
    bodies.set('/noguid2.xml', rss({ items: [item({ title: 'One' })] }));
    const { trigger, ctx } = multiFeed({ paths: ['/noguid2.xml'] });
    await trigger.onEnable(ctx());
    expect(await trigger.run(ctx())).toEqual([]);
    bodies.set('/noguid2.xml', rss({ items: [item({ title: 'Two' }), item({ title: 'One' })] }));
    expect(fakeFeeds.titles(await trigger.run(ctx()))).toEqual(['Two']);
    expect(await trigger.run(ctx())).toEqual([]);
    await trigger.onEnable(ctx(true));
    expect(await trigger.run(ctx())).toEqual([]);
  });

  it('fires a shared-link item once when another feed already lists the first one', async () => {
    bodies.set('/m-a.xml', rss({ items: [item({ title: 'One', date: ONE })] }));
    bodies.set('/m-b.xml', rss({ items: [item({ title: 'One', date: ONE })] }));
    const { trigger, ctx } = multiFeed({ paths: ['/m-a.xml', '/m-b.xml'] });
    await trigger.onEnable(ctx());
    expect(await trigger.run(ctx())).toEqual([]);
    bodies.set('/m-a.xml', rss({ items: [item({ title: 'Two', date: TWO }), item({ title: 'One', date: ONE })] }));
    bodies.set('/m-b.xml', rss({ items: [item({ title: 'Two', date: TWO }), item({ title: 'One', date: ONE })] }));
    expect(fakeFeeds.titles(await trigger.run(ctx()))).toEqual(['Two']);
    expect(await trigger.run(ctx())).toEqual([]);
  });
});
