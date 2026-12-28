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

describe('Preflight: Import Event date-time formats', () => {
  it.each([
    ['2026-06-01T09:00:00.123456789Z', '2026-06-01T09:00:00.123Z'],
    ['2026-06-01T09:00:00.5Z', '2026-06-01T09:00:00.5Z'],
    ['2026-06-01t09:00:00z', '2026-06-01T09:00:00Z'],
    ['2026-06-01T09:00+0400', '2026-06-01T09:00:00+04:00'],
    ['2026-06-01T09:00:00.000000-0530', '2026-06-01T09:00:00.000-05:30'],
    ['2026-06-01 09:00:00+04:00', '2026-06-01T09:00:00+04:00'],
  ])('accepts %s', async (input, expected) => {
    await aiImportEvent.run(context({ ...base, start_date_time: input, end_date_time: '2026-06-01T23:00:00Z' }));
    expect(importMock.mock.calls[0][0].requestBody.start.dateTime).toBe(expected);
  });

  it('a date-only value on a timed import points at the All-Day Event option', async () => {
    await expect(
      aiImportEvent.run(context({ ...base, start_date_time: '2026-06-01', end_date_time: '2026-06-02' })),
    ).rejects.toThrow('All-Day Event');
    expect(importMock).not.toHaveBeenCalled();
  });

  it('still rejects offsets beyond 14 hours, with or without a colon', async () => {
    for (const bad of ['2026-06-01T09:00+1500', '2026-06-01T09:00+15:00', '2026-06-01T09:00+0460']) {
      await expect(
        aiImportEvent.run(context({ ...base, start_date_time: bad, end_date_time: '2026-06-01T23:00:00Z' })),
      ).rejects.toThrow('is not a valid ISO 8601 date-time');
    }
  });
});

function context(propsValue: Record<string, unknown>) {
  return Reflect.apply(fakeContext, undefined, [propsValue]);
}

function fakeContext(propsValue: Record<string, unknown>) {
  return { auth: { type: AppConnectionType.OAUTH2, access_token: 'token-123', data: {} }, propsValue, store: {}, files: {} };
}
