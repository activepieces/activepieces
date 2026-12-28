import { HttpRequest, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getEventsForDropdown } from '../src/lib/common/helper';
import { googleCalendarCommon } from '../src/lib/common';

afterEach(() => vi.restoreAllMocks());

const auth = Reflect.apply(() => ({ type: AppConnectionType.OAUTH2, access_token: 'token-123', data: {} }), undefined, []);

describe('Preflight: event dropdown page cap and partial results', () => {
  it('reads at most 10 pages even when Google keeps returning tiny pages', async () => {
    const calls = mockPages(() => ({ items: [event(`e${Math.random()}`)], nextPageToken: 'more' }));
    const options = await getEventsForDropdown(auth, 'primary');
    expect(calls).toHaveLength(10);
    expect(options).toHaveLength(10);
  });

  it('keeps the events already read when a later page fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const calls = mockPages((request) => {
      if (request.queryParams?.['pageToken'] === 'p3') {
        throw new Error('backendError');
      }
      const page = Number(request.queryParams?.['pageToken']?.slice(1) ?? '1');
      return { items: [event(`e${page}`)], nextPageToken: `p${page + 1}` };
    });
    const options = await getEventsForDropdown(auth, 'primary');
    expect(calls).toHaveLength(3);
    expect(options.map((option) => option.value)).toEqual(['e1', 'e2']);
  });

  it('a failing first page still returns an empty list', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mockPages(() => {
      throw new Error('forbidden');
    });
    expect(await getEventsForDropdown(auth, 'primary')).toEqual([]);
  });
});

describe('Preflight: event dropdown help text', () => {
  it('does not tell trigger users to map an ID from a previous step', () => {
    const description = googleCalendarCommon.eventDropdown().description ?? '';
    expect(description).toBe('Upcoming events in the next 12 months (first 250).');
    expect(description).not.toContain('previous step');
  });
});

function event(id: string) {
  return { id, summary: 'Meeting', start: { dateTime: '2027-02-01T10:00:00Z' } };
}

function mockPages(answer: (request: HttpRequest) => unknown): HttpRequest[] {
  const calls: HttpRequest[] = [];
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
    calls.push(request);
    return { status: 200, headers: {}, body: answer(request) };
  });
  return calls;
}
