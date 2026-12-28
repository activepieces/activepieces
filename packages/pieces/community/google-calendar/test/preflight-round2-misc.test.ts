import { HttpError, HttpRequest, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findFreeSlots } from '../src/lib/actions/find-free-slots';
import { findFreeBusy } from '../src/lib/actions/find-busy-free-periods';
import { getEventById } from '../src/lib/actions/get-event-by-id';
import { calendarIdUtils } from '../src/lib/common/calendar-id';
import { googleApiError } from '../src/lib/common/google-error';
import { eventText } from '../src/lib/common/event-text';
import { getEventDropdownState } from '../src/lib/common/helper';
import { googleCalendarCommon } from '../src/lib/common';
import { getEventsActionOutputSchema } from '../src/lib/output-schemas';
import { newEventMatchingSearch } from '../src/lib/triggers/new-event-matching-search';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const window = { calendar_ids: ['primary'], start_date: '2026-12-15T00:00:00Z', end_date: '2026-12-16T00:00:00Z' };

describe('Round 2: working hours that land on the same instant', () => {
  it('24 to 0 and 24 to 24 fail as the same hour', async () => {
    mockHttp(() => ({ calendars: { primary: { busy: [] } } }));
    for (const [start, end] of [[24, 0], [0, 0], [24, 24]]) {
      await expect(findFreeSlots.run(context({ ...window, working_hours_start: start, working_hours_end: end }))).rejects.toThrow('same hour');
    }
  });

  it('0 to 24 is still the full day and 24 to 9 is midnight to 09:00', async () => {
    mockHttp(() => ({ calendars: { primary: { busy: [] } } }));
    const full = await findFreeSlots.run(context({ ...window, working_hours_start: 0, working_hours_end: 24 }));
    expect(full.free_slots.map((slot) => [slot.start, slot.end])).toEqual([['2026-12-15T00:00:00.000Z', '2026-12-16T00:00:00.000Z']]);
    const early = await findFreeSlots.run(context({ ...window, working_hours_start: 24, working_hours_end: 9 }));
    expect(early.free_slots.map((slot) => [slot.start, slot.end])).toEqual([['2026-12-15T00:00:00.000Z', '2026-12-15T09:00:00.000Z']]);
  });
});

describe('Round 2: calendar id helper', () => {
  it('throws "Calendar is required" for a missing or non-string id', () => {
    for (const bad of [undefined, null, 42, '  ']) {
      expect(() => calendarIdUtils.encode(bad)).toThrow('Calendar is required');
    }
    expect(calendarIdUtils.decode(' abc%40x.com ')).toBe('abc@x.com');
  });

  it('Get Event by ID and Find Busy/Free use the encoded-once / decoded id', async () => {
    const calls = mockHttp((request) => (request.url.endsWith('/freeBusy') ? { calendars: {} } : { id: 'e1', status: 'confirmed' }));
    await getEventById.run(context({ calendar_id: 'abc%40group.calendar.google.com', event_id: 'evt12345' }));
    await findFreeBusy.run(context({ calendar_ids: ['abc%40group.calendar.google.com'], start_date: window.start_date, end_date: window.end_date }));
    expect(calls[0].url).toBe('https://www.googleapis.com/calendar/v3/calendars/abc%40group.calendar.google.com/events/evt12345');
    expect(calls[1].body).toMatchObject({ items: [{ id: 'abc@group.calendar.google.com' }] });
  });
});

describe('Round 2: Google error bodies that are not JSON', () => {
  it('an HTML body gives no message and falls back to the status', () => {
    const error = new HttpError({}, { status: 502, responseBody: '<html><body>Bad Gateway</body></html>' });
    expect(googleApiError.detail(error)).toEqual({});
    expect(googleApiError.describe(error)).toBe('HTTP 502');
  });

  it('other plain text is cut to 300 characters', () => {
    const error = new HttpError({}, { status: 500, responseBody: 'x'.repeat(1000) });
    expect(googleApiError.detail(error).message).toHaveLength(300);
  });

  it('Get Event by ID keeps the HTTP status in the fallback message', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new HttpError({}, { status: 502, responseBody: '<html>oops</html>' }));
    await expect(getEventById.run(context({ calendar_id: 'primary', event_id: 'evt12345' }))).rejects.toThrow('Failed to fetch event (HTTP 502): HTTP 502');
  });
});

describe('Round 2: event text matching', () => {
  it('ignores Object.prototype names as entities', () => {
    expect(eventText.plain('a &toString; b &valueOf; c &constructor;')).toBe('a &toString; b &valueOf; c &constructor;');
  });

  it('separates hr, blockquote, pre, dd and dt', () => {
    expect(eventText.plain('A<hr>B<blockquote>C</blockquote>D<pre>E</pre><dl><dt>F</dt><dd>G</dd></dl>')).toBe('A B C D E F G');
  });

  it('matches across NFC and NFD forms', () => {
    expect(eventText.includesText({ text: 'Café meeting', searchTerm: 'café' })).toBe(true);
    expect(eventText.includesText({ text: 'Caf&eacute; meeting', searchTerm: 'café' })).toBe(true);
    expect(eventText.fieldIncludes({ value: 'Team  \n Sync', searchTerm: 'team sync' })).toBe(true);
  });

  it('a whitespace-only term matches nothing', () => {
    expect(eventText.includesText({ text: 'anything', searchTerm: '   ' })).toBe(false);
    expect(eventText.fieldIncludes({ value: 'anything', searchTerm: '\t' })).toBe(false);
  });
});

describe('Round 2: New Event Matching Search with a whitespace-only term', () => {
  it('treats it as empty and makes no request', async () => {
    const calls = mockHttp(() => ({ items: [] }));
    const fired = await newEventMatchingSearch.run(Reflect.apply(() => ({ auth: { type: AppConnectionType.OAUTH2, access_token: 't', data: {} }, propsValue: { calendar_id: 'primary', search_term: '   ' }, store: {} }), undefined, []));
    expect(fired).toEqual([]);
    expect(calls).toHaveLength(0);
  });
});

describe('Round 2: event dropdown deadline and incomplete placeholder', () => {
  const auth = Reflect.apply(() => ({ type: AppConnectionType.OAUTH2, access_token: 'token-123', data: {} }), undefined, []);

  it('stops paging before the 45 s deadline and flags the list as incomplete', async () => {
    let now = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const calls = mockHttp(() => {
      now += 20_000;
      return { items: [{ id: `e${now}`, start: { dateTime: '2027-01-01T10:00:00Z' } }], nextPageToken: 'more' };
    });
    const state = await getEventDropdownState({ authProp: auth, calendarId: 'primary' });
    expect(calls).toHaveLength(2);
    expect(state.incomplete).toBe(true);
    expect(state.options).toHaveLength(2);
  });

  it('a later page failure is flagged; a full read is not', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mockHttp((request) => {
      if (request.queryParams?.['pageToken']) {
        throw new Error('backendError');
      }
      return { items: [{ id: 'e1' }], nextPageToken: 'p2' };
    });
    expect(await getEventDropdownState({ authProp: auth, calendarId: 'primary' })).toMatchObject({ incomplete: true, options: [{ value: 'e1' }] });
    vi.restoreAllMocks();
    mockHttp(() => ({ items: [{ id: 'e1' }] }));
    expect((await getEventDropdownState({ authProp: auth, calendarId: 'primary' })).incomplete).toBe(false);
  });

  it('the dropdown shows a placeholder when the list is incomplete and stays enabled', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mockHttp((request) => {
      if (request.queryParams?.['pageToken']) {
        throw new Error('backendError');
      }
      return { items: [{ id: 'e1' }], nextPageToken: 'p2' };
    });
    const dropdown = googleCalendarCommon.eventDropdown();
    const result = await dropdown.options({ auth, calendar_id: 'primary' }, Reflect.apply(() => ({}), undefined, []));
    expect(result.disabled).toBe(false);
    expect(result.placeholder).toContain('incomplete');
  });
});

describe('Round 2: Get Events output schema', () => {
  it('lists nextSyncToken', () => {
    expect(getEventsActionOutputSchema.fields?.map((field) => field.key)).toContain('nextSyncToken');
  });
});

function mockHttp(answer: (request: HttpRequest) => unknown): HttpRequest[] {
  const calls: HttpRequest[] = [];
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
    calls.push(request);
    return { status: 200, headers: {}, body: answer(request) };
  });
  return calls;
}

function context(propsValue: Record<string, unknown>) {
  return Reflect.apply(fakeContext, undefined, [propsValue]);
}

function fakeContext(propsValue: Record<string, unknown>) {
  return { auth: { type: AppConnectionType.OAUTH2, access_token: 'token-123', data: {} }, propsValue, store: {}, files: {} };
}
