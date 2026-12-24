import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { rssFeedClient } from '../src/lib/common/feed-client';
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

describe('PIE-1546', () => {
  const items = [
    { id: '1', title: 'x', link: null, author: null, published_at: null, updated_at: null, summary: '<img class="wp-block-image" src="a.png">', content: null, categories: [], image_url: null, enclosures: [] },
    { id: '2', title: 'y', link: null, author: null, published_at: null, updated_at: null, summary: '<p>Salt <b>and</b> pepper &amp; more</p>', content: null, categories: [], image_url: null, enclosures: [] },
  ];
  it('does not match markup only', () => {
    expect(rssFeedClient.filterItems({ items, publishedAfter: undefined, keyword: 'image', limit: undefined })).toHaveLength(0);
  });
  it('matches formatted phrase and decoded amp', () => {
    expect(rssFeedClient.filterItems({ items, publishedAfter: undefined, keyword: 'salt and pepper', limit: undefined }).map((i) => i.id)).toEqual(['2']);
    expect(rssFeedClient.filterItems({ items, publishedAfter: undefined, keyword: 'pepper & more', limit: undefined }).map((i) => i.id)).toEqual(['2']);
  });
});
