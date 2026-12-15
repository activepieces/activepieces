import { HttpRequest, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getEventsForDropdown } from '../src/lib/common/helper';
import { googleCalendarCommon } from '../src/lib/common';

afterEach(() => vi.restoreAllMocks());

const auth = Reflect.apply(() => ({ type: AppConnectionType.OAUTH2, access_token: 'token-123', data: {} }), undefined, []);

describe('PIE-1328 event dropdown', () => {
  it('looks 12 months ahead and pages up to 250 events', async () => {
    const calls: HttpRequest[] = [];
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
      calls.push(request);
      const page = Number(request.queryParams?.['pageToken'] ?? '0');
      const items = Array.from({ length: 100 }, (_, index) => ({ id: `e${page * 100 + index}`, summary: 'Meeting', start: { dateTime: '2027-02-01T10:00:00Z' } }));
      return { status: 200, headers: {}, body: { items, nextPageToken: String(page + 1) } };
    });
    const options = await getEventsForDropdown(auth, 'en.usa#holiday@group.v.calendar.google.com');
    expect(options).toHaveLength(250);
    expect(calls.length).toBeGreaterThan(1);
    expect(calls[0].url).toContain('en.usa%23holiday');
    const params = calls[0].queryParams ?? {};
    const days = (Date.parse(params['timeMax']) - Date.parse(params['timeMin'])) / 86_400_000;
    expect(Math.round(days)).toBe(365);
    expect(calls[calls.length - 1].queryParams?.['maxResults']).toBe('50');
  });

  it('help text explains the window and how to pick a later event', () => {
    expect(googleCalendarCommon.eventDropdown().description).toContain('next 12 months');
  });
});
