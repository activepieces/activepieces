import { afterEach, describe, expect, test, vi } from 'vitest';
import { createMockActionContext } from '@activepieces/pieces-framework';
import '../src';
import { todoistListActivityLogAction } from '../src/lib/actions/list-activity-log.action';

function stubActivities({ total }: { total: number }): URL[] {
  const urls: URL[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request) => {
      const url = new URL(input instanceof Request ? input.url : input.toString());
      urls.push(url);
      const offset = Number(url.searchParams.get('cursor') ?? 0);
      const size = Number(url.searchParams.get('limit') ?? DEFAULT_PAGE_SIZE);
      const end = Math.min(offset + size, total);
      const results = Array.from({ length: end - offset }, (_, i) => ({ id: `e${offset + i}` }));
      return new Response(JSON.stringify({ results, next_cursor: end < total ? String(end) : null }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
  return urls;
}

function run(propsValue: Record<string, unknown>) {
  return todoistListActivityLogAction.run({
    ...createMockActionContext({ propsValue }),
    auth: { access_token: 'tok' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('list activity log limit', () => {
  test('stops at limit instead of following every cursor', async () => {
    const urls = stubActivities({ total: Number.POSITIVE_INFINITY });
    const out = await run({ limit: 5 });
    expect(out.count).toBe(5);
    expect(out.events).toHaveLength(5);
    expect(out.has_more).toBe(true);
    expect(urls).toHaveLength(1);
    expect(urls[0].searchParams.get('limit')).toBe('5');
  });

  test('keeps the page size constant across cursors and trims to limit', async () => {
    const urls = stubActivities({ total: Number.POSITIVE_INFINITY });
    const out = await run({ limit: 250 });
    expect(out.count).toBe(250);
    expect(urls.map((u) => u.searchParams.get('limit'))).toEqual(['200', '200']);
    expect(urls[1].searchParams.get('cursor')).toBe('200');
  });

  test('stops when the history runs out before limit', async () => {
    const urls = stubActivities({ total: 30 });
    const out = await run({ limit: 250 });
    expect(out.count).toBe(30);
    expect(out.has_more).toBe(false);
    expect(urls).toHaveLength(1);
  });

  test('flags events trimmed from the last page when the history ends there', async () => {
    const urls = stubActivities({ total: 300 });
    const out = await run({ limit: 250 });
    expect(out.count).toBe(250);
    expect(out.has_more).toBe(true);
    expect(urls).toHaveLength(2);
  });

  test('without limit returns one page and flags the rest', async () => {
    const urls = stubActivities({ total: 120 });
    const out = await run({});
    expect(out.count).toBe(DEFAULT_PAGE_SIZE);
    expect(out.has_more).toBe(true);
    expect(urls).toHaveLength(1);
    expect(urls[0].searchParams.has('limit')).toBe(false);
  });
});

const DEFAULT_PAGE_SIZE = 50;
