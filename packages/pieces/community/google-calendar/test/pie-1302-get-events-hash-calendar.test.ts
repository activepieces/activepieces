import { HttpRequest, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runGetEvents } from '../src/lib/actions/get-events';
import { createQuickCalendarEvent } from '../src/lib/actions/create-quick-event';

const HOLIDAYS = 'en.usa#holiday@group.v.calendar.google.com';

afterEach(() => vi.restoreAllMocks());

describe('PIE-1302 calendar IDs with # are encoded', () => {
  it('Get Events encodes a holiday calendar id', async () => {
    const calls = mockGoogle(() => ({ items: [] }));
    await runGetEvents(context({ calendar_id: HOLIDAYS, event_types: [], singleEvents: false }));
    expect(calls[0].url).toBe('https://www.googleapis.com/calendar/v3/calendars/en.usa%23holiday%40group.v.calendar.google.com/events');
  });

  it('Create Quick Event encodes the calendar id', async () => {
    const calls = mockGoogle(() => ({ id: 'e1' }));
    await createQuickCalendarEvent.run(context({ calendar_id: HOLIDAYS, text: 'Lunch tomorrow at noon', send_updates: 'none' }));
    expect(calls[0].url).toContain('/calendars/en.usa%23holiday%40group.v.calendar.google.com/events/quickAdd');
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

function context(propsValue: Record<string, unknown>) {
  return Reflect.apply(fakeContext, undefined, [propsValue]);
}

function fakeContext(propsValue: Record<string, unknown>) {
  return { auth: { type: AppConnectionType.OAUTH2, access_token: 'token-123', data: {} }, propsValue, store: {}, files: {} };
}
