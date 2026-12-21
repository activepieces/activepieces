import { HttpRequest, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runGetEvents, getEvents } from '../src/lib/actions/get-events';
import { aiListEvents } from '../src/lib/actions/ai-list-events';
import { createQuickCalendarEvent } from '../src/lib/actions/create-quick-event';
import { getEventsForDropdown } from '../src/lib/common/helper';
import { calendarIdUtils } from '../src/lib/common/calendar-id';

afterEach(() => vi.restoreAllMocks());

describe('Preflight: calendar ids are encoded exactly once', () => {
  it('decodes an already percent-encoded id before encoding it', () => {
    expect(calendarIdUtils.encode('abc%40group.calendar.google.com')).toBe('abc%40group.calendar.google.com');
    expect(calendarIdUtils.encode('abc@group.calendar.google.com')).toBe('abc%40group.calendar.google.com');
    expect(calendarIdUtils.encode('en.usa#holiday@group.v.calendar.google.com')).toBe('en.usa%23holiday%40group.v.calendar.google.com');
    expect(calendarIdUtils.encode('bad%zzid')).toBe('bad%25zzid');
  });

  it('Get Events, Create Quick Event and the event dropdown use the encoded-once id', async () => {
    const calls = mockGoogle(() => ({ items: [] }));
    await runGetEvents(context({ calendar_id: 'abc%40group.calendar.google.com', event_types: [], singleEvents: false }));
    await createQuickCalendarEvent.run(context({ calendar_id: 'abc%40group.calendar.google.com', text: 'Lunch tomorrow at noon' }));
    await getEventsForDropdown(auth(), 'abc%40group.calendar.google.com');
    expect(calls.map((call) => call.url)).toEqual([
      'https://www.googleapis.com/calendar/v3/calendars/abc%40group.calendar.google.com/events',
      'https://www.googleapis.com/calendar/v3/calendars/abc%40group.calendar.google.com/events/quickAdd',
      'https://www.googleapis.com/calendar/v3/calendars/abc%40group.calendar.google.com/events',
    ]);
  });
});

describe('Preflight: Get Events keeps the last page sync token', () => {
  it('returns nextSyncToken from the final page of a multi-page read', async () => {
    mockGoogle((request) =>
      request.queryParams?.['pageToken'] === 'p2'
        ? { items: [{ id: 'b' }], nextSyncToken: 'sync-final' }
        : { summary: 'Work', items: [{ id: 'a' }], nextPageToken: 'p2' },
    );
    const out = await runGetEvents(context({ calendar_id: 'primary', event_types: [], singleEvents: false }));
    expect(out.body.nextSyncToken).toBe('sync-final');
    expect(out.body.summary).toBe('Work');
  });
});

describe('Preflight: Get Events output cap counts bytes', () => {
  it('stops after a page whose UTF-8 size passes 10 MB even though its UTF-16 length does not', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const wide = '€'.repeat(4 * 1024 * 1024);
    const calls = mockGoogle(() => ({ items: [{ id: 'a', description: wide }], nextPageToken: 'p2' }));
    const out = await runGetEvents(context({ calendar_id: 'primary', event_types: [], singleEvents: false }));
    expect(calls).toHaveLength(1);
    expect(out.truncated).toBe(true);
  });
});

describe('Preflight: truncation hint does not point at a page token', () => {
  it('both Get Events and List Events tell the agent to narrow the date range', () => {
    for (const description of [getEvents.aiMetadata?.description ?? '', aiListEvents.aiMetadata?.description ?? '']) {
      expect(description).toContain('narrow the date range to get the rest');
      expect(description).not.toContain('see nextPageToken');
    }
  });
});

function mockGoogle(answer: (request: HttpRequest) => unknown): HttpRequest[] {
  const calls: HttpRequest[] = [];
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
    calls.push(request);
    return { status: 200, headers: {}, body: answer(request) };
  });
  return calls;
}

function auth() {
  return Reflect.apply(() => ({ type: AppConnectionType.OAUTH2, access_token: 'token-123', data: {} }), undefined, []);
}

function context(propsValue: Record<string, unknown>) {
  return Reflect.apply(fakeContext, undefined, [propsValue]);
}

function fakeContext(propsValue: Record<string, unknown>) {
  return { auth: { type: AppConnectionType.OAUTH2, access_token: 'token-123', data: {} }, propsValue, store: {}, files: {} };
}
