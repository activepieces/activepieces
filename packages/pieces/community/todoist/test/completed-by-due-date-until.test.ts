import { afterEach, describe, expect, test, vi } from 'vitest';
import { createMockActionContext } from '@activepieces/pieces-framework';
import '../src';
import { todoistListCompletedTasksByDueDateAction } from '../src/lib/actions/list-completed-tasks-by-due-date.action';

function stubCompleted(): URL[] {
  const urls: URL[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request) => {
      urls.push(new URL(input instanceof Request ? input.url : input.toString()));
      return new Response(JSON.stringify({ items: [], next_cursor: null }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
  return urls;
}

async function sentUntil(until: string): Promise<string | null> {
  const urls = stubCompleted();
  await todoistListCompletedTasksByDueDateAction.run({
    ...createMockActionContext({ propsValue: { since: '2026-06-01', until } }),
    auth: { access_token: 'tok' },
  });
  return urls[0].searchParams.get('until');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('list completed tasks by due date: until is inclusive', () => {
  test.each([
    ['2026-06-27', '2026-06-28'],
    ['2026-06-27T23:59:59Z', '2026-06-28'],
    ['2026-06-27T23:30:00-05:00', '2026-06-28'],
    ['2026-12-31', '2027-01-01'],
    ['2028-02-28', '2028-02-29'],
  ])('until %s is sent as %s', async (until, expected) => {
    expect(await sentUntil(until)).toBe(expected);
  });

  test.each(['2026-02-30', '2026-06-31', '2026-13-01', '2026-06-270', 'next friday'])(
    'until %s is passed through for Todoist to reject',
    async (until) => {
      expect(await sentUntil(until)).toBe(until);
    },
  );
});
