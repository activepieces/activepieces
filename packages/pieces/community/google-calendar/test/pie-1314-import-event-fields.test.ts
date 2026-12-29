/// <reference types="vitest/globals" />

import { AppConnectionType } from '@activepieces/pieces-framework';

const importMock = vi.fn();

vi.mock('@googleapis/calendar', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@googleapis/calendar')>();
  return { ...actual, calendar: () => ({ events: { import: importMock } }) };
});

import { aiImportEvent } from '../src/lib/actions/ai-import-event';

beforeEach(() => importMock.mockResolvedValue({ data: { id: 'imported' } }));
afterEach(() => importMock.mockReset());

const base = { calendar_id: 'primary', ical_uid: 'abc@google.com', summary: 'Sync' };

describe('PIE-1314 Import Event sends the optional fields', () => {
  it('sends attendees, recurrence, time zone, reminders, show-as and visibility', async () => {
    await aiImportEvent.run(
      context({
        ...base,
        start_date_time: '2026-06-01T09:00:00Z',
        end_date_time: '2026-06-01T10:00:00Z',
        time_zone: 'America/New_York',
        attendees: ['a@example.com', ' ', 'b@example.com'],
        recurrence: ['RRULE:FREQ=WEEKLY;COUNT=3'],
        reminder_minutes: [10, '60'],
        transparency: 'transparent',
        visibility: 'private',
      }),
    );
    const body = importMock.mock.calls[0][0].requestBody;
    expect(body.attendees).toEqual([{ email: 'a@example.com' }, { email: 'b@example.com' }]);
    expect(body.recurrence).toEqual(['RRULE:FREQ=WEEKLY;COUNT=3']);
    expect(body.start).toEqual({ dateTime: '2026-06-01T09:00:00Z', timeZone: 'America/New_York' });
    expect(body.reminders).toEqual({ useDefault: false, overrides: [{ method: 'popup', minutes: 10 }, { method: 'popup', minutes: 60 }] });
    expect(body.transparency).toBe('transparent');
    expect(body.visibility).toBe('private');
  });

  it('imports an all-day event with dates as written', async () => {
    await aiImportEvent.run(context({ ...base, all_day: true, start_date_time: '2026-06-01', end_date_time: '2026-06-02' }));
    const body = importMock.mock.calls[0][0].requestBody;
    expect(body.start).toEqual({ date: '2026-06-01', timeZone: undefined });
    expect(body.end).toEqual({ date: '2026-06-02', timeZone: undefined });
  });

  it('sends only the basics when optional fields are empty', async () => {
    await aiImportEvent.run(context({ ...base, start_date_time: '2026-06-01T09:00:00Z', end_date_time: '2026-06-01T10:00:00Z' }));
    const body = importMock.mock.calls[0][0].requestBody;
    expect(body.attendees).toBeUndefined();
    expect(body.recurrence).toBeUndefined();
    expect(body.reminders).toBeUndefined();
  });

  it('requires a time zone for a recurring timed event', async () => {
    await expect(
      aiImportEvent.run(context({ ...base, start_date_time: '2026-06-01T09:00:00Z', end_date_time: '2026-06-01T10:00:00Z', recurrence: ['RRULE:FREQ=DAILY'] })),
    ).rejects.toThrow('Time Zone is required');
    expect(importMock).not.toHaveBeenCalled();
  });

  it('rejects a bad reminder value', async () => {
    await expect(
      aiImportEvent.run(context({ ...base, start_date_time: '2026-06-01T09:00:00Z', end_date_time: '2026-06-01T10:00:00Z', reminder_minutes: ['soon'] })),
    ).rejects.toThrow('not a whole number');
  });

  it('sends an offset-less time as wall-clock plus time zone, independent of the worker zone', async () => {
    await aiImportEvent.run(context({ ...base, start_date_time: '2026-06-01T09:00', end_date_time: '2026-06-01 10:30:00', time_zone: 'Asia/Tokyo' }));
    const body = importMock.mock.calls[0][0].requestBody;
    expect(body.start).toEqual({ dateTime: '2026-06-01T09:00:00', timeZone: 'Asia/Tokyo' });
    expect(body.end).toEqual({ dateTime: '2026-06-01T10:30:00', timeZone: 'Asia/Tokyo' });
  });

  it('ignores empty reminders and rejects negative or fractional ones', async () => {
    await aiImportEvent.run(context({ ...base, start_date_time: '2026-06-01T09:00:00Z', end_date_time: '2026-06-01T10:00:00Z', reminder_minutes: ['', null, ' ', 15] }));
    expect(importMock.mock.calls[0][0].requestBody.reminders.overrides).toEqual([{ method: 'popup', minutes: 15 }]);
    for (const bad of [-5, 1.5, '2.5']) {
      await expect(
        aiImportEvent.run(context({ ...base, start_date_time: '2026-06-01T09:00:00Z', end_date_time: '2026-06-01T10:00:00Z', reminder_minutes: [bad] })),
      ).rejects.toThrow('not a whole number');
    }
  });

  it('fails before the API call with more than 5 reminders', async () => {
    importMock.mockClear();
    await expect(
      aiImportEvent.run(context({ ...base, start_date_time: '2026-06-01T09:00:00Z', end_date_time: '2026-06-01T10:00:00Z', reminder_minutes: [1, 2, 3, 4, 5, 6] })),
    ).rejects.toThrow('at most 5 reminders');
    expect(importMock).not.toHaveBeenCalled();
  });

  it('sends 09:00 New York wall-clock unchanged to the API, not shifted to UTC', async () => {
    await aiImportEvent.run(context({ ...base, start_date_time: '2026-06-01T09:00:00', end_date_time: '2026-06-01T10:00', time_zone: 'America/New_York' }));
    const body = importMock.mock.calls[0][0].requestBody;
    expect(body.start).toEqual({ dateTime: '2026-06-01T09:00:00', timeZone: 'America/New_York' });
    expect(body.end).toEqual({ dateTime: '2026-06-01T10:00:00', timeZone: 'America/New_York' });
  });

  it('passes an explicit offset through as-is', async () => {
    await aiImportEvent.run(context({ ...base, start_date_time: '2026-06-01T09:00:00-04:00', end_date_time: '2026-06-01T10:00:00.500+05:30' }));
    const body = importMock.mock.calls[0][0].requestBody;
    expect(body.start).toEqual({ dateTime: '2026-06-01T09:00:00-04:00', timeZone: undefined });
    expect(body.end).toEqual({ dateTime: '2026-06-01T10:00:00.500+05:30', timeZone: undefined });
  });

  it('requires a time zone for an offset-less timed value and names the field', async () => {
    await expect(
      aiImportEvent.run(context({ ...base, start_date_time: '2026-06-01T09:00:00Z', end_date_time: '2026-06-01T10:00' })),
    ).rejects.toThrow('End Time "2026-06-01T10:00" has no UTC offset, so Time Zone is required');
    expect(importMock).not.toHaveBeenCalled();
  });

  it('rejects malformed timed values with the field name', async () => {
    for (const bad of ['tomorrow 9am', '2026-06-01', '2026-02-30T09:00', '2026-06-01T25:00Z', '2026-06-01T09:00+1500', '1717232400000']) {
      await expect(
        aiImportEvent.run(context({ ...base, start_date_time: bad, end_date_time: '2026-06-01T10:00:00Z', time_zone: 'UTC' })),
      ).rejects.toThrow(`Start Time "${bad}" is not a valid ISO 8601 date-time`);
    }
    expect(importMock).not.toHaveBeenCalled();
  });

  it('rejects anything but YYYY-MM-DD for all-day events', async () => {
    for (const bad of ['2026-06-01T00:00:00Z', '06/01/2026', '2026-13-01']) {
      await expect(
        aiImportEvent.run(context({ ...base, all_day: true, start_date_time: '2026-06-01', end_date_time: bad })),
      ).rejects.toThrow(`End Time "${bad}" is not a valid date`);
    }
    expect(importMock).not.toHaveBeenCalled();
  });

  it('agent description no longer claims a full copy', () => {
    const description = aiImportEvent.aiMetadata?.description ?? '';
    expect(description).not.toContain('private copy');
    expect(description).toContain('does NOT read or copy the source event');
  });
});

function context(propsValue: Record<string, unknown>) {
  return Reflect.apply(fakeContext, undefined, [propsValue]);
}

function fakeContext(propsValue: Record<string, unknown>) {
  return { auth: { type: AppConnectionType.OAUTH2, access_token: 'token-123', data: {} }, propsValue, store: {}, files: {} };
}
