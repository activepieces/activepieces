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


function noTitle({ date }: { date?: string }): string {
  return `<item><link>${LINK}</link><description>d${date ?? ''}</description>${date ? `<pubDate>${date}</pubDate>` : ''}</item>`;
}

describe('QA PIE-1544 upgrade and lifecycle probes', () => {
  it('upgrade from main-shaped state with undated items sharing a link fires nothing', async () => {
    const url = base + '/qa-undated.xml';
    bodies.set('/qa-undated.xml', rss({ items: [item({ title: 'B' }), item({ title: 'A' })] }));
    const { trigger, store, ctx } = singleFeed({ path: '/qa-undated.xml' });
    await store.put(cursorKey({ url }), {
      publishedAt: null,
      seen: [hash({ identity: LINK }), hash({ identity: `c|B|undated|${LINK}` }), hash({ identity: `c|A|undated|${LINK}` })],
      cross: [],
    });
    expect(await trigger.run(ctx())).toEqual([]);
    expect(await trigger.run(ctx())).toEqual([]);
    bodies.set('/qa-undated.xml', rss({ items: [item({ title: 'C' }), item({ title: 'B' }), item({ title: 'A' })] }));
    expect(fakeFeeds.titles(await trigger.run(ctx()))).toEqual(['C']);
    expect(await trigger.run(ctx())).toEqual([]);
  });

  it('multi-feed: enable, poll nothing, new item once, poll nothing, republish nothing (dated, shared link)', async () => {
    bodies.set('/qa-m.xml', rss({ items: [item({ title: 'One', date: ONE })] }));
    const { trigger, ctx } = multiFeed({ paths: ['/qa-m.xml'] });
    await trigger.onEnable(ctx());
    expect(await trigger.run(ctx())).toEqual([]);
    bodies.set('/qa-m.xml', rss({ items: [item({ title: 'Two', date: TWO }), item({ title: 'One', date: ONE })] }));
    expect(fakeFeeds.titles(await trigger.run(ctx()))).toEqual(['Two']);
    expect(await trigger.run(ctx())).toEqual([]);
    await trigger.onEnable(ctx(true));
    expect(await trigger.run(ctx())).toEqual([]);
    bodies.set('/qa-m.xml', rss({ items: [item({ title: 'Three', date: THREE }), item({ title: 'Two', date: TWO }), item({ title: 'One', date: ONE })] }));
    expect(fakeFeeds.titles(await trigger.run(ctx()))).toEqual(['Three']);
    expect(await trigger.run(ctx())).toEqual([]);
  });

  it('title-less dated items sharing a link: one new fires once', async () => {
    bodies.set('/qa-nt.xml', rss({ items: [noTitle({ date: ONE })] }));
    const { trigger, ctx } = singleFeed({ path: '/qa-nt.xml' });
    await trigger.onEnable(ctx());
    expect(await trigger.run(ctx())).toEqual([]);
    bodies.set('/qa-nt.xml', rss({ items: [noTitle({ date: TWO }), noTitle({ date: ONE })] }));
    expect((await trigger.run(ctx())).length).toBe(1);
    expect(await trigger.run(ctx())).toEqual([]);
  });

  it('item drops out of a shared group (group shrinks to 1) does not re-fire', async () => {
    bodies.set('/qa-shrink.xml', rss({ items: [item({ title: 'One', date: ONE })] }));
    const { trigger, ctx } = singleFeed({ path: '/qa-shrink.xml' });
    await trigger.onEnable(ctx());
    bodies.set('/qa-shrink.xml', rss({ items: [item({ title: 'Two', date: TWO }), item({ title: 'One', date: ONE })] }));
    expect(fakeFeeds.titles(await trigger.run(ctx()))).toEqual(['Two']);
    bodies.set('/qa-shrink.xml', rss({ items: [item({ title: 'Two', date: TWO })] }));
    expect(await trigger.run(ctx())).toEqual([]);
    bodies.set('/qa-shrink.xml', rss({ items: [item({ title: 'Two', date: TWO }), item({ title: 'One', date: ONE })] }));
    expect(await trigger.run(ctx())).toEqual([]);
  });
});
