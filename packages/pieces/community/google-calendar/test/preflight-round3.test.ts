/// <reference types="vitest/globals" />

import { HttpError, HttpRequest, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';

const importMock = vi.fn();

vi.mock('@googleapis/calendar', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@googleapis/calendar')>();
  return { ...actual, calendar: () => ({ events: { import: importMock } }) };
});

import { aiImportEvent } from '../src/lib/actions/ai-import-event';
import { findFreeSlots } from '../src/lib/actions/find-free-slots';
import { getEventById } from '../src/lib/actions/get-event-by-id';
import { calendarIdUtils } from '../src/lib/common/calendar-id';
import { googleApiError } from '../src/lib/common/google-error';
import { freeBusyErrors } from '../src/lib/common/free-busy-errors';
import { getEventDropdownState } from '../src/lib/common/helper';
import { googleCalendarCommon } from '../src/lib/common';

beforeEach(() => importMock.mockResolvedValue({ data: { id: 'imported' } }));
afterEach(() => {
  importMock.mockReset();
  vi.restoreAllMocks();
});

const auth = Reflect.apply(() => ({ type: AppConnectionType.OAUTH2, access_token: 'token-123', data: {} }), undefined, []);
const importBase = {
  calendar_id: 'primary',
  ical_uid: 'abc@google.com',
  summary: 'Sync',
  start_date_time: '2026-06-01T09:00:00Z',
  end_date_time: '2026-06-01T10:00:00Z',
};

describe('Round 3: calendarIdUtils', () => {
  it('keeps an already-encoded id encoded once', () => {
    expect(calendarIdUtils.encode('abc%40group.calendar.google.com')).toBe('abc%40group.calendar.google.com');
    expect(calendarIdUtils.decode('abc%40group.calendar.google.com')).toBe('abc@group.calendar.google.com');
  });

  it('a malformed escape is kept raw and encoded', () => {
    expect(calendarIdUtils.decode('%E0%A4%A')).toBe('%E0%A4%A');
    expect(calendarIdUtils.encode('%E0%A4%A')).toBe('%25E0%25A4%25A');
  });

  it('undefined or blank ids throw Calendar is required', () => {
    expect(() => calendarIdUtils.encode(undefined)).toThrow('Calendar is required');
    expect(() => calendarIdUtils.decode('   ')).toThrow('Calendar is required');
  });
});

describe('Round 3: Find Free Time Slots uses the shared per-reason hints', () => {
  it('shows the reason hint for each unreadable calendar', async () => {
    mockHttp(() => ({
      calendars: {
        'a@x.com': { busy: [], errors: [{ domain: 'global', reason: 'backendError' }] },
        'b@x.com': { busy: [], errors: [{ domain: 'calendar', reason: 'tooManyCalendarsRequested' }] },
      },
    }));
    const error = await findFreeSlots
      .run(context({ calendar_ids: ['a@x.com', 'b@x.com'], start_date: '2026-12-15T00:00:00Z', end_date: '2026-12-16T00:00:00Z' }))
      .catch((caught: unknown) => caught);
    expect(String(error)).toContain('a@x.com (backendError): Google had a temporary error; try again');
    expect(String(error)).toContain('b@x.com (tooManyCalendarsRequested): select at most 50 calendars');
    expect(String(error)).not.toContain('List Calendars');
    expect(freeBusyErrors.hintForReason('notFound')).toContain('shared with the connected account');
  });
});

describe('Round 3: event dropdown states', () => {
  it('a first-page failure disables the dropdown with the reason', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new HttpError({}, { status: 403, responseBody: { error: { code: 403, message: 'Forbidden', errors: [{ reason: 'forbidden' }] } } }),
    );
    const result = await googleCalendarCommon.eventDropdown().options({ auth, calendar_id: 'primary' }, Reflect.apply(() => ({}), undefined, []));
    expect(result).toEqual({ disabled: true, options: [], placeholder: 'Could not load events: forbidden: Forbidden' });
  });

  it('stopping at 250 with more events left says so', async () => {
    mockHttp((request) => {
      const page = Number(request.queryParams?.['pageToken'] ?? '0');
      return { items: Array.from({ length: 125 }, (_, i) => ({ id: `e${page}-${i}` })), nextPageToken: String(page + 1) };
    });
    const state = await getEventDropdownState({ authProp: auth, calendarId: 'primary' });
    expect(state).toMatchObject({ capped: true, incomplete: false });
    const result = await googleCalendarCommon.eventDropdown().options({ auth, calendar_id: 'primary' }, Reflect.apply(() => ({}), undefined, []));
    expect(result.disabled).toBe(false);
    expect(result.placeholder).toBe('Showing the first 250 upcoming events.');
  });
});

describe('Round 3: Import Event list and value parsing', () => {
  it('parses Attendees and Reminders given as one JSON array text', async () => {
    await aiImportEvent.run(context({ ...importBase, attendees: '["a@example.com", {"email": "b@example.com"}]', reminder_minutes: '[10, {"method": "email", "minutes": 60}]' }));
    const body = importMock.mock.calls[0][0].requestBody;
    expect(body.attendees).toEqual([{ email: 'a@example.com' }, { email: 'b@example.com' }]);
    expect(body.reminders.overrides).toEqual([{ method: 'popup', minutes: 10 }, { method: 'email', minutes: 60 }]);
  });

  it('fails clearly on a JSON text that is not an array', async () => {
    await expect(aiImportEvent.run(context({ ...importBase, attendees: '[not json' }))).rejects.toThrow('Attendees looks like a JSON array but could not be parsed');
  });

  it('accepts only digits as minutes text', async () => {
    for (const bad of ['0x10', '1e2', '+5']) {
      await expect(aiImportEvent.run(context({ ...importBase, reminder_minutes: [bad] }))).rejects.toThrow('not a whole number');
    }
  });

  it('reads optional and responseStatus case-insensitively and rejects bad values by attendee', async () => {
    await aiImportEvent.run(context({ ...importBase, attendees: [{ email: 'a@example.com', optional: 'True', responseStatus: 'Accepted' }] }));
    expect(importMock.mock.calls[0][0].requestBody.attendees).toEqual([{ email: 'a@example.com', optional: true, responseStatus: 'accepted' }]);
    await expect(aiImportEvent.run(context({ ...importBase, attendees: ['x@example.com', { email: 'a@example.com', optional: 'maybe' }] }))).rejects.toThrow('Attendee #2 has "optional" "maybe"');
    await expect(aiImportEvent.run(context({ ...importBase, attendees: [{ email: 'a@example.com', responseStatus: 'bogus' }] }))).rejects.toThrow('Attendee #1 has "responseStatus" "bogus"');
  });
});

describe('Round 3: network errors are not printed as HTTP statuses', () => {
  it('a string error code reads as a network error', async () => {
    const error = Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' });
    expect(googleApiError.status(error)).toBeUndefined();
    expect(googleApiError.describe(error)).toBe('network error ECONNRESET: socket hang up');
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(error);
    await expect(getEventById.run(context({ calendar_id: 'primary', event_id: 'evt12345' }))).rejects.toThrow('Failed to fetch event: network error ECONNRESET: socket hang up');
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
