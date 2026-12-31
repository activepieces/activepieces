import { createHash } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { rssReadMultipleFeedsAction } from '../src/lib/actions/ai/read-multiple-feeds';
import { rssFeedClient } from '../src/lib/common/feed-client';
import { feedUrlList } from '../src/lib/common/feed-urls';
import { htmlText } from '../src/lib/common/html-text';
import { rssNewItemListTrigger } from '../src/lib/triggers/new-item-list-triggers';
import { rssNewItemTrigger } from '../src/lib/triggers/new-item-trigger';
import { fakeFeeds } from './helpers/fake-feeds';

const routes = new Map<string, { body: string; status?: number; location?: string }>();
let base = '';
let stop: () => Promise<void> = async () => undefined;

beforeAll(async () => {
  const server = await fakeFeeds.startServer((req, res) => {
    const route = routes.get(req.url ?? '');
    if (!route) {
      res.writeHead(404);
      res.end('nf');
      return;
    }
    res.writeHead(route.status ?? 200, route.location ? { location: base + route.location } : { 'content-type': 'application/rss+xml' });
    res.end(route.body);
  });
  base = server.base;
  stop = server.stop;
});
afterAll(async () => {
  await stop();
});

const LINK = 'https://site.test/';
const ONE = 'Mon, 19 Oct 2026 08:00:00 GMT';
const TWO = 'Tue, 20 Oct 2026 08:00:00 GMT';

function rss({ items }: { items: string[] }): string {
  return `<?xml version="1.0"?><rss version="2.0"><channel><title>T</title>${items.join('')}</channel></rss>`;
}

function item({ title, date, link, guid }: { title: string; date?: string; link?: string; guid?: string }): string {
  return `<item><title>${title}</title><link>${link ?? LINK}</link>${guid ? `<guid isPermaLink="false">${guid}</guid>` : ''}${date ? `<pubDate>${date}</pubDate>` : ''}</item>`;
}

function hash({ identity }: { identity: string }): string {
  return createHash('sha256').update(identity).digest('hex').slice(0, 16);
}

function cursorKey({ url }: { url: string }): string {
  return `rss_feed_${createHash('sha256').update(url).digest('hex').slice(0, 32)}`;
}

function singleFeed({ path }: { path: string }) {
  const trigger = fakeFeeds.asPolling(rssNewItemTrigger);
  const store = fakeFeeds.memoryStore();
  const ctx = () => fakeFeeds.triggerContext({ trigger, propsValue: { rss_feed_url: base + path }, store });
  return { trigger, store, ctx };
}

function multiFeed({ entries }: { entries: unknown[] }) {
  const trigger = fakeFeeds.asPolling(rssNewItemListTrigger);
  const store = fakeFeeds.memoryStore();
  const ctx = () => fakeFeeds.triggerContext({ trigger, propsValue: { rss_feed_urls: entries }, store });
  return { trigger, store, ctx };
}

async function runAction({ propsValue }: { propsValue: Record<string, unknown> }): Promise<unknown> {
  return Reflect.apply(rssReadMultipleFeedsAction.run, rssReadMultipleFeedsAction, [{ propsValue, auth: undefined }]);
}

function feedItem({ title, summary }: { title: string; summary: string | null }) {
  return { id: title, title, link: null, author: null, published_at: null, updated_at: null, summary, content: null, categories: [], image_url: null, enclosures: [] };
}

describe('preflight A: shared-link group without a clear oldest', () => {
  it('fires an item appended at the end of an undated, guid-less, oldest-first feed exactly once', async () => {
    routes.set('/a-oldest-first.xml', { body: rss({ items: [item({ title: 'One' })] }) });
    const { trigger, ctx } = singleFeed({ path: '/a-oldest-first.xml' });
    await trigger.onEnable(ctx());
    expect(await trigger.run(ctx())).toEqual([]);
    routes.set('/a-oldest-first.xml', { body: rss({ items: [item({ title: 'One' }), item({ title: 'Two' })] }) });
    expect(fakeFeeds.titles(await trigger.run(ctx()))).toEqual(['Two']);
    expect(await trigger.run(ctx())).toEqual([]);
  });
});

describe('preflight B: one article in a shared-link group in one feed and alone in another', () => {
  it.each([
    ['grouped feed first', ['/b-group.xml', '/b-alone.xml']],
    ['lone feed first', ['/b-alone2.xml', '/b-group2.xml']],
  ])('fires it once (%s)', async (_name, paths) => {
    const [groupPath, alonePath] = paths[0].includes('group') ? [paths[0], paths[1]] : [paths[1], paths[0]];
    routes.set(groupPath, { body: rss({ items: [] }) });
    routes.set(alonePath, { body: rss({ items: [] }) });
    const { trigger, ctx } = multiFeed({ entries: paths.map((path) => base + path) });
    await trigger.onEnable(ctx());
    expect(await trigger.run(ctx())).toEqual([]);
    routes.set(groupPath, { body: rss({ items: [item({ title: 'Two', date: TWO }), item({ title: 'One', date: ONE })] }) });
    routes.set(alonePath, { body: rss({ items: [item({ title: 'Two', date: TWO })] }) });
    expect(fakeFeeds.titles(await trigger.run(ctx()))).toEqual(['Two']);
    expect(await trigger.run(ctx())).toEqual([]);
  });

  it('fires Two once when the grouped feed already listed One', async () => {
    routes.set('/b3-group.xml', { body: rss({ items: [item({ title: 'One', date: ONE })] }) });
    routes.set('/b3-alone.xml', { body: rss({ items: [] }) });
    const { trigger, ctx } = multiFeed({ entries: [base + '/b3-group.xml', base + '/b3-alone.xml'] });
    await trigger.onEnable(ctx());
    routes.set('/b3-group.xml', { body: rss({ items: [item({ title: 'Two', date: TWO }), item({ title: 'One', date: ONE })] }) });
    routes.set('/b3-alone.xml', { body: rss({ items: [item({ title: 'Two', date: TWO })] }) });
    expect(fakeFeeds.titles(await trigger.run(ctx()))).toEqual(['Two']);
    expect(await trigger.run(ctx())).toEqual([]);
  });
});

describe('preflight C: relative links after a redirect in the triggers', () => {
  it('resolves the link against the final address and keeps keys of the typed URL', async () => {
    routes.set('/c-moved.xml', { body: '', status: 301, location: '/c-new/feed.xml' });
    routes.set('/c-new/feed.xml', { body: rss({ items: [] }) });
    const { trigger, store, ctx } = singleFeed({ path: '/c-moved.xml' });
    await trigger.onEnable(ctx());
    routes.set('/c-new/feed.xml', { body: rss({ items: [item({ title: 'E1', date: ONE, link: 'posts/e1', guid: 'e1' })] }) });
    const fired = await trigger.run(ctx());
    expect(fired).toEqual([expect.objectContaining({ link: base + '/c-new/posts/e1' })]);
    const cursor = fakeFeeds.storeValue({ store, key: cursorKey({ url: base + '/c-moved.xml' }) });
    expect(cursor).toEqual(expect.objectContaining({ seen: expect.arrayContaining([hash({ identity: `e1|${base}` })]) }));
    expect(await trigger.run(ctx())).toEqual([]);
  });
});

describe('preflight D/E: keyword matching', () => {
  it('keeps <String>-shaped text in a plain-text title', () => {
    const items = [feedItem({ title: 'Java List<String> tips', summary: null })];
    expect(rssFeedClient.filterItems({ items, publishedAfter: undefined, keyword: 'string', limit: undefined })).toHaveLength(1);
  });
  it('normalizes whitespace in the keyword', () => {
    const items = [feedItem({ title: 'Snow in New York', summary: null })];
    expect(rssFeedClient.filterItems({ items, publishedAfter: undefined, keyword: 'New  York', limit: undefined })).toHaveLength(1);
    expect(rssFeedClient.filterItems({ items, publishedAfter: undefined, keyword: '\tnew\nyork ', limit: undefined })).toHaveLength(1);
  });
});

describe('preflight F/H: feed URL entries', () => {
  it('skips objects with a blank url like a blank string', () => {
    expect(feedUrlList.normalizeFeedUrls({ entries: [{ url: '   ' }, { feed_url: '' }, ''] })).toEqual({ urls: [], rejected: [] });
  });
  it('accepts feed_url and prefers url when both are set', () => {
    expect(
      feedUrlList.normalizeFeedUrls({ entries: [{ feed_url: 'https://a.test/feed' }, { url: 'https://b.test/u', feed_url: 'https://b.test/f' }] }),
    ).toEqual({ urls: ['https://a.test/feed', 'https://b.test/u'], rejected: [] });
  });
});

describe('preflight G: rejected entries are named', () => {
  it('warns about rejected entries in the triggers and throws when none is usable', async () => {
    routes.set('/g.xml', { body: rss({ items: [] }) });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const mixed = multiFeed({ entries: [base + '/g.xml', { foo: 1 }] });
    await mixed.trigger.onEnable(mixed.ctx());
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('{"foo":1}'));
    const long = 'x'.repeat(500);
    const none = multiFeed({ entries: [{ foo: 1 }, { name: long }] });
    const error = await none.trigger.onEnable(none.ctx()).then(() => null, (thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(Error);
    const message = error instanceof Error ? error.message : '';
    expect(message).toMatch(/^None of the feed entries is a feed URL: \{"foo":1\}; /);
    expect(message).toMatch(/Provide at least one feed URL\.$/);
    expect(message).not.toContain(long);
    warn.mockRestore();
  });
  it('Read Multiple Feeds names each failed entry with its error', async () => {
    await expect(runAction({ propsValue: { rss_feed_urls: [base + '/g-missing-1.xml', base + '/g-missing-2.xml'] } })).rejects.toThrow(
      new RegExp(`${base}/g-missing-1\\.xml: Could not load.*; ${base}/g-missing-2\\.xml: Could not load`),
    );
  });
});

describe('preflight I: decodeEntities', () => {
  it.each([
    ['&eacute;', 'é'],
    ['&Sigma;', 'Σ'],
    ['&Omega;', 'Ω'],
    ['&sigmaf;', String.fromCodePoint(962)],
    ['&hellip;', '…'],
    ['&mdash;', '—'],
    ['&AMP;', '&'],
    ['&#x2014;', '—'],
    ['&#8212;', '—'],
  ])('decodes %s', (entity, expected) => {
    expect(htmlText.decodeEntities({ text: `a${entity}b` })).toBe(`a${expected}b`);
  });
});

describe('preflight code-3: shared-link items keyed on link and date', () => {
  const THREE = 'Wed, 21 Oct 2026 08:00:00 GMT';

  it('single feed: an edited title of a dated shared-link item does not fire again, a new item fires once', async () => {
    const path = '/c3-single.xml';
    routes.set(path, { body: rss({ items: [item({ title: 'Two', date: TWO }), item({ title: 'One', date: ONE })] }) });
    const { trigger, ctx } = singleFeed({ path });
    await trigger.onEnable(ctx());
    expect(await trigger.run(ctx())).toEqual([]);
    routes.set(path, { body: rss({ items: [item({ title: 'Two (edited)', date: TWO }), item({ title: 'One', date: ONE })] }) });
    expect(await trigger.run(ctx())).toEqual([]);
    routes.set(path, {
      body: rss({ items: [item({ title: 'Three', date: THREE }), item({ title: 'Two (edited)', date: TWO }), item({ title: 'One', date: ONE })] }),
    });
    expect(fakeFeeds.titles(await trigger.run(ctx()))).toEqual(['Three']);
    expect(await trigger.run(ctx())).toEqual([]);
  });

  it('single feed: two new items with the same date and link but different titles both fire once', async () => {
    const path = '/c3-tie.xml';
    routes.set(path, { body: rss({ items: [item({ title: 'One', date: ONE }), item({ title: 'Zero', date: 'Sun, 18 Oct 2026 08:00:00 GMT' })] }) });
    const { trigger, ctx } = singleFeed({ path });
    await trigger.onEnable(ctx());
    expect(await trigger.run(ctx())).toEqual([]);
    routes.set(path, {
      body: rss({ items: [item({ title: 'Tie A', date: THREE }), item({ title: 'Tie B', date: THREE }), item({ title: 'One', date: ONE }), item({ title: 'Zero', date: 'Sun, 18 Oct 2026 08:00:00 GMT' })] }),
    });
    expect([...fakeFeeds.titles(await trigger.run(ctx()))].sort()).toEqual(['Tie A', 'Tie B']);
    expect(await trigger.run(ctx())).toEqual([]);
  });

  it('single feed: a seen item does not fire again when a new item with the same link and date joins it', async () => {
    const path = '/c3-join.xml';
    routes.set(path, { body: rss({ items: [item({ title: 'Two', date: TWO }), item({ title: 'One', date: ONE })] }) });
    const { trigger, ctx } = singleFeed({ path });
    await trigger.onEnable(ctx());
    expect(await trigger.run(ctx())).toEqual([]);
    routes.set(path, {
      body: rss({ items: [item({ title: 'Two B', date: TWO }), item({ title: 'Two', date: TWO }), item({ title: 'One', date: ONE })] }),
    });
    expect(fakeFeeds.titles(await trigger.run(ctx()))).toEqual(['Two B']);
    expect(await trigger.run(ctx())).toEqual([]);
  });

  it('multi feed: an edited title of a dated shared-link item does not fire again', async () => {
    const path = '/c3-multi.xml';
    routes.set(path, { body: rss({ items: [item({ title: 'Two', date: TWO }), item({ title: 'One', date: ONE })] }) });
    const { trigger, ctx } = multiFeed({ entries: [base + path] });
    await trigger.onEnable(ctx());
    expect(await trigger.run(ctx())).toEqual([]);
    routes.set(path, { body: rss({ items: [item({ title: 'Two (edited)', date: TWO }), item({ title: 'One', date: ONE })] }) });
    expect(await trigger.run(ctx())).toEqual([]);
    routes.set(path, {
      body: rss({ items: [item({ title: 'Three', date: THREE }), item({ title: 'Two (edited)', date: TWO }), item({ title: 'One', date: ONE })] }),
    });
    expect(fakeFeeds.titles(await trigger.run(ctx()))).toEqual(['Three']);
  });
});
