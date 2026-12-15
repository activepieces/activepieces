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
  calendar_id: 'primary',
  ical_uid: 'abc@google.com',
  summary: 'Sync',
  start_date_time: '2026-06-01T09:00:00Z',
  end_date_time: '2026-06-01T10:00:00Z',
};

describe('Preflight: Import Event accepts attendee objects', () => {
  it('sends attendees given in the Get Event shape, with displayName and optional', async () => {
    await aiImportEvent.run(
      context({
        ...base,
        attendees: [
          'plain@example.com',
          { email: 'ann@example.com', displayName: 'Ann', optional: true, responseStatus: 'accepted' },
          { email: ' bob@example.com ' },
        ],
      }),
    );
    expect(importMock.mock.calls[0][0].requestBody.attendees).toEqual([
      { email: 'plain@example.com' },
      { email: 'ann@example.com', displayName: 'Ann', optional: true, responseStatus: 'accepted' },
      { email: 'bob@example.com', displayName: undefined, optional: undefined },
    ]);
  });

  it('fails on an attendee object without an email, naming the item and never printing [object Object]', async () => {
    const run = aiImportEvent.run(context({ ...base, attendees: ['a@example.com', { displayName: 'No email' }] }));
    await expect(run).rejects.toThrow('Attendee #2 is not valid');
    await expect(
      aiImportEvent.run(context({ ...base, attendees: [{ email: '' }] })),
    ).rejects.not.toThrow('[object Object]');
    await expect(aiImportEvent.run(context({ ...base, attendees: [42] }))).rejects.toThrow('Attendee #1');
    expect(importMock).not.toHaveBeenCalled();
  });
});

describe('Preflight: Import Event accepts reminder objects', () => {
  it('sends {method, minutes} objects next to plain minutes, including email reminders', async () => {
    await aiImportEvent.run(
      context({ ...base, reminder_minutes: [10, '30', { method: 'popup', minutes: 60 }, { method: 'email', minutes: '1440' }, { minutes: 5 }] }),
    );
    expect(importMock.mock.calls[0][0].requestBody.reminders).toEqual({
      useDefault: false,
      overrides: [
        { method: 'popup', minutes: 10 },
        { method: 'popup', minutes: 30 },
        { method: 'popup', minutes: 60 },
        { method: 'email', minutes: 1440 },
        { method: 'popup', minutes: 5 },
      ],
    });
  });

  it('rejects an unknown method or a bad object with a readable message', async () => {
    await expect(
      aiImportEvent.run(context({ ...base, reminder_minutes: [{ method: 'sms', minutes: 10 }] })),
    ).rejects.toThrow('Reminder #1 has method "sms"');
    await expect(
      aiImportEvent.run(context({ ...base, reminder_minutes: [10, { method: 'popup' }] })),
    ).rejects.toThrow('Reminder #2 is not valid');
    await expect(
      aiImportEvent.run(context({ ...base, reminder_minutes: [{ method: 'popup', minutes: { value: 3 } }] })),
    ).rejects.toThrow('Reminder #1 needs "minutes"');
    const error = await aiImportEvent.run(context({ ...base, reminder_minutes: [{ foo: 1 }] })).catch((caught: unknown) => caught);
    expect(String(error)).not.toContain('[object Object]');
    expect(importMock).not.toHaveBeenCalled();
  });
});

function context(propsValue: Record<string, unknown>) {
  return Reflect.apply(fakeContext, undefined, [propsValue]);
}

function fakeContext(propsValue: Record<string, unknown>) {
  return { auth: { type: AppConnectionType.OAUTH2, access_token: 'token-123', data: {} }, propsValue, store: {}, files: {} };
}
