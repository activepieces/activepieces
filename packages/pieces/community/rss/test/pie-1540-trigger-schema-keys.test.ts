import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newItemListTriggerOutputSchema, newItemTriggerOutputSchema } from '../src/lib/output-schemas';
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

function keys(schema: { fields: { key: string }[] }): string[] {
  return schema.fields.map((field) => field.key);
}

describe('PIE-1540', () => {
  it('schemas list categories and multi-feed pubDate', () => {
    expect(keys(newItemTriggerOutputSchema)).toContain('categories');
    expect(keys(newItemListTriggerOutputSchema)).toContain('categories');
    expect(keys(newItemListTriggerOutputSchema)).toContain('pubDate');
  });
});

describe('PIE-1540 real run', () => {
  it('emits every top-level schema key from a real poll', async () => {
    const feed = (items: string) =>
      `<?xml version="1.0"?><rss version="2.0"><channel><title>T</title><link>https://site.test/</link>${items}</channel></rss>`;
    const one = '<item><title>A</title><guid>a1</guid><link>https://site.test/a1</link><category>news</category><pubDate>Mon, 19 Oct 2026 08:00:00 GMT</pubDate></item>';
    const two = '<item><title>B</title><guid>b1</guid><link>https://site.test/b1</link><category>tech</category><pubDate>Tue, 20 Oct 2026 08:00:00 GMT</pubDate></item>';
    bodies.set('/k.xml', { type: 'application/rss+xml', body: feed(one) });
    const trigger = fakeFeeds.asPolling(rssNewItemListTrigger);
    const store = fakeFeeds.memoryStore();
    const ctx = () => fakeFeeds.triggerContext({ trigger, propsValue: { rss_feed_urls: [base + '/k.xml'] }, store });
    await trigger.onEnable(ctx());
    bodies.set('/k.xml', { type: 'application/rss+xml', body: feed(two + one) });
    const [emitted] = await trigger.run(ctx());
    const listKeys = keys(newItemListTriggerOutputSchema).filter((key) => key !== 'meta');
    const singleKeys = keys(newItemTriggerOutputSchema);
    [...listKeys, ...singleKeys].forEach((key) => expect(emitted).toHaveProperty(key));
    expect(emitted).toEqual(expect.objectContaining({ categories: ['tech'] }));
  });
});
