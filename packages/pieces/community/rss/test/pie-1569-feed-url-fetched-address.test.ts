import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { rssFindSiteFeedsAction } from '../src/lib/actions/ai/find-site-feeds';
import { rssReadFeedAction } from '../src/lib/actions/ai/read-feed';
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

describe('PIE-1569', () => {
  it('returns the fetched URL, not a stale self link', async () => {
    const atom = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>A</title><link rel="self" href="http://localhost:8080/old.xml"/><entry><id>e1</id><title>E</title><updated>2026-10-20T08:00:00Z</updated></entry></feed>`;
    bodies.set('/self.xml', { type: 'application/atom+xml', body: atom });
    const out = await runAction({ action: rssFindSiteFeedsAction, propsValue: { site_url: base + '/self.xml' } });
    expect(out['feeds']).toEqual([expect.objectContaining({ url: base + '/self.xml' })]);
  });
  it('Read Feed returns the fetched URL, the declared self link and links resolved after a redirect', async () => {
    const atom = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>A</title><link rel="self" href="http://localhost:8080/old.xml"/><entry><id>e1</id><title>E</title><link href="posts/e1"/><updated>2026-10-20T08:00:00Z</updated></entry></feed>`;
    bodies.set('/moved.xml', { type: '', body: '', status: 301, location: '/new/feed.xml' });
    bodies.set('/new/feed.xml', { type: 'application/atom+xml', body: atom });
    const out = await runAction({ action: rssReadFeedAction, propsValue: { rss_feed_url: base + '/moved.xml' } });
    expect(out['feed']).toEqual(expect.objectContaining({ feed_url: base + '/new/feed.xml', self_url: 'http://localhost:8080/old.xml' }));
    expect(out['items']).toEqual([expect.objectContaining({ link: base + '/new/posts/e1' })]);
  });
});
