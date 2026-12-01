import { afterEach, describe, expect, test, vi } from 'vitest';
import { createMockActionContext } from '@activepieces/pieces-framework';
import '../src';
import { todoistListActivityLogAction } from '../src/lib/actions/list-activity-log.action';

function stubEndlessActivities({ defaultPageSize }: { defaultPageSize: number }): URL[] {
  const urls: URL[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request) => {
      const url = new URL(input instanceof Request ? input.url : input.toString());
      urls.push(url);
      const size = Number(url.searchParams.get('limit') ?? defaultPageSize);
      const results = Array.from({ length: size }, (_, i) => ({ id: `${urls.length}-${i}` }));
      return new Response(JSON.stringify({ results, next_cursor: `c${urls.length}` }), {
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
    const urls = stubEndlessActivities({ defaultPageSize: 50 });
    const out = await run({ limit: 5 });
    expect(out.count).toBe(5);
    expect(out.events).toHaveLength(5);
    expect(urls).toHaveLength(1);
    expect(urls[0].searchParams.get('limit')).toBe('5');
  });

  test('pages in chunks of at most 100 and asks only for what is left', async () => {
    const urls = stubEndlessActivities({ defaultPageSize: 50 });
    const out = await run({ limit: 250 });
    expect(out.count).toBe(250);
    expect(urls.map((u) => u.searchParams.get('limit'))).toEqual(['100', '100', '50']);
    expect(urls[1].searchParams.get('cursor')).toBe('c1');
  });

  test('without limit returns one page', async () => {
    const urls = stubEndlessActivities({ defaultPageSize: 50 });
    const out = await run({});
    expect(out.count).toBe(50);
    expect(urls).toHaveLength(1);
    expect(urls[0].searchParams.has('limit')).toBe(false);
  });
});
