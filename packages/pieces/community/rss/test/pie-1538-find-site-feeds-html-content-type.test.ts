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

describe('PIE-1538', () => {
  it('returns a feed served as text/html', async () => {
    bodies.set('/php-feed', { type: 'text/html; charset=utf-8', body: rss('<item><title>A</title><guid>a1</guid></item>') });
    const out = await runAction({ action: rssFindSiteFeedsAction, propsValue: { site_url: base + '/php-feed' } });
    expect(out['count']).toBe(1);
  });
});
