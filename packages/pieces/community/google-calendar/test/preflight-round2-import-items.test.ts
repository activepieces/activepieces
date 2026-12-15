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

const base = {
  calendar_id: 'abc%40group.calendar.google.com',
  ical_uid: 'abc@google.com',
  summary: 'Sync',
  start_date_time: '2026-06-01T09:00:00Z',
  end_date_time: '2026-06-01T10:00:00Z',
};

describe('Round 2: Import Event reminders', () => {
  it('rejects a blank minutes string in a reminder object instead of reading it as 0', async () => {
    for (const minutes of ['', '   ']) {
      await expect(aiImportEvent.run(context({ ...base, reminder_minutes: [{ method: 'popup', minutes }] }))).rejects.toThrow('is empty');
    }
    expect(importMock).not.toHaveBeenCalled();
  });

  it('accepts reminders sent as JSON text and names a broken JSON item', async () => {
    await aiImportEvent.run(context({ ...base, reminder_minutes: ['{"method":"email","minutes":1440}', 10] }));
    expect(importMock.mock.calls[0][0].requestBody.reminders.overrides).toEqual([
      { method: 'email', minutes: 1440 },
      { method: 'popup', minutes: 10 },
    ]);
    await expect(aiImportEvent.run(context({ ...base, reminder_minutes: [5, '{"method":'] }))).rejects.toThrow('Reminder #2 looks like JSON but could not be parsed');
  });
});

describe('Round 2: Import Event attendees', () => {
  it('reads optional as boolean or "true"/"false" and keeps responseStatus, comment and additionalGuests', async () => {
    await aiImportEvent.run(
      context({
        ...base,
        attendees: [
          { email: 'a@example.com', optional: 'true', responseStatus: 'tentative', comment: 'Maybe', additionalGuests: 2 },
          { email: 'b@example.com', optional: 'false', responseStatus: 'bogus', additionalGuests: -1 },
          '{"email":"c@example.com","optional":true}',
        ],
      }),
    );
    expect(importMock.mock.calls[0][0].requestBody.attendees).toEqual([
      { email: 'a@example.com', optional: true, responseStatus: 'tentative', comment: 'Maybe', additionalGuests: 2 },
      { email: 'b@example.com', optional: false },
      { email: 'c@example.com', optional: true },
    ]);
  });

  it('names a broken JSON attendee item', async () => {
    await expect(aiImportEvent.run(context({ ...base, attendees: ['a@example.com', '{"email": '] }))).rejects.toThrow('Attendee #2 looks like JSON but could not be parsed');
  });

  it('passes the decoded calendar id to the SDK', async () => {
    await aiImportEvent.run(context(base));
    expect(importMock.mock.calls[0][0].calendarId).toBe('abc@group.calendar.google.com');
  });
});

function context(propsValue: Record<string, unknown>) {
  return Reflect.apply(fakeContext, undefined, [propsValue]);
}

function fakeContext(propsValue: Record<string, unknown>) {
  return { auth: { type: AppConnectionType.OAUTH2, access_token: 'token-123', data: {} }, propsValue, store: {}, files: {} };
}
