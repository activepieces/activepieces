import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { rssFindSiteFeedsAction } from '../src/lib/actions/ai/find-site-feeds';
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

describe('PIE-1550', () => {
  it('resolves relative feed links against the final URL', async () => {
    bodies.set('/blog', { type: '', body: '', status: 301, location: '/blog/' });
    bodies.set('/blog/', { type: 'text/html', body: '<html><head><link rel="alternate" type="application/rss+xml" href="feed.xml"></head></html>' });
    const out = await runAction({ action: rssFindSiteFeedsAction, propsValue: { site_url: base + '/blog' } });
    expect(out['feeds']).toEqual([expect.objectContaining({ url: base + '/blog/feed.xml' })]);
  });
  it('stops after too many redirects', async () => {
    bodies.set('/loop', { type: '', body: '', status: 302, location: '/loop' });
    await expect(runAction({ action: rssFindSiteFeedsAction, propsValue: { site_url: base + '/loop' } })).rejects.toThrow('too many redirects');
  });
});
