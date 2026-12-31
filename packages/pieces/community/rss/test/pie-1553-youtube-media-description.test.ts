import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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

describe('PIE-1553', () => {
  it('maps media:description for YouTube feeds', async () => {
    const yt = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/"><title>Ch</title><entry><id>yt:video:abc</id><title>Vid</title><link rel="alternate" href="https://www.youtube.com/watch?v=abc"/><published>2026-10-20T08:00:00+00:00</published><media:group><media:title>Vid</media:title><media:description>Unique zebra words</media:description></media:group></entry></feed>`;
    bodies.set('/yt', { type: 'application/atom+xml', body: yt });
    const out = await runAction({ action: rssReadFeedAction, propsValue: { rss_feed_url: base + '/yt', keyword: 'zebra' } });
    expect(out['count']).toBe(1);
  });
});
