/// <reference types="vitest/globals" />

import { HttpError, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';

const importMock = vi.fn();
const instancesMock = vi.fn();

vi.mock('@googleapis/calendar', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@googleapis/calendar')>();
  return { ...actual, calendar: () => ({ events: { import: importMock, instances: instancesMock } }) };
});

import { aiImportEvent } from '../src/lib/actions/ai-import-event';
import { getEventById } from '../src/lib/actions/get-event-by-id';
import { listRecurringEventInstances } from '../src/lib/actions/list-recurring-event-instances';

afterEach(() => {
  importMock.mockReset();
  instancesMock.mockReset();
  vi.restoreAllMocks();
});

const RATE_LIMIT = { status: 403, reason: 'rateLimitExceeded', message: 'Rate Limit Exceeded' };
const NOT_FOUND = { status: 404, reason: 'notFound', message: 'Not Found' };
const BAD_REQUEST = { status: 400, reason: 'invalid', message: 'Invalid time zone definition for start time.' };

const importProps = {
  calendar_id: 'primary',
  ical_uid: 'abc@google.com',
  summary: 'Sync',
  start_date_time: '2026-06-01T09:00:00Z',
  end_date_time: '2026-06-01T10:00:00Z',
};

describe('Preflight: Import Event keeps Google error details', () => {
  it('403 with a rate-limit reason keeps the reason and message', async () => {
    importMock.mockRejectedValue(gaxiosError(RATE_LIMIT));
    await expect(aiImportEvent.run(context(importProps))).rejects.toThrow('(Google said: rateLimitExceeded: Rate Limit Exceeded)');
  });

  it('404 names the calendar and keeps Google text', async () => {
    importMock.mockRejectedValue(gaxiosError(NOT_FOUND));
    await expect(aiImportEvent.run(context(importProps))).rejects.toThrow('Calendar "primary" was not found. Check the calendar ID. (Google said: notFound: Not Found)');
  });

  it('400 lists time zone, recurrence, attendees and reminders and keeps Google text', async () => {
    importMock.mockRejectedValue(gaxiosError(BAD_REQUEST));
    const error = await aiImportEvent.run(context(importProps)).catch((caught: unknown) => caught);
    const text = String(error);
    for (const word of ['Time Zone', 'Recurrence', 'Attendees', 'Reminders', 'Invalid time zone definition for start time.']) {
      expect(text).toContain(word);
    }
  });
});

describe('Preflight: Get Event by ID keeps Google error details', () => {
  const props = { calendar_id: 'primary', event_id: 'evt12345' };

  it('403 with a rate-limit reason keeps the reason and message', async () => {
    rejectHttp(RATE_LIMIT);
    await expect(getEventById.run(context(props))).rejects.toThrow('(Google said: rateLimitExceeded: Rate Limit Exceeded)');
  });

  it('404 says not found', async () => {
    rejectHttp(NOT_FOUND);
    await expect(getEventById.run(context(props))).rejects.toThrow('Event with ID "evt12345" not found in calendar "primary"');
  });

  it('400 keeps Google text', async () => {
    rejectHttp(BAD_REQUEST);
    await expect(getEventById.run(context(props))).rejects.toThrow('(Google said: invalid: Invalid time zone definition for start time.)');
  });
});

describe('Preflight: List Recurring Event Instances keeps Google error details', () => {
  const props = { calendar_id: 'primary', event_id: 'series1', page_token: 'stale' };

  it('403 with a rate-limit reason keeps the reason and message', async () => {
    instancesMock.mockRejectedValue(gaxiosError(RATE_LIMIT));
    await expect(listRecurringEventInstances.run(context(props))).rejects.toThrow('(Google said: rateLimitExceeded: Rate Limit Exceeded)');
  });

  it('404 keeps Google text', async () => {
    instancesMock.mockRejectedValue(gaxiosError(NOT_FOUND));
    await expect(listRecurringEventInstances.run(context(props))).rejects.toThrow('Recurring event "series1" not found in calendar "primary". Verify the ID belongs to a recurring series. (Google said: notFound: Not Found)');
  });

  it('400 mentions a stale Page Token and keeps Google text', async () => {
    instancesMock.mockRejectedValue(gaxiosError({ status: 400, reason: 'invalid', message: 'Invalid page token value.' }));
    const error = await listRecurringEventInstances.run(context(props)).catch((caught: unknown) => caught);
    expect(String(error)).toContain('stale or wrong Page Token');
    expect(String(error)).toContain('(Google said: invalid: Invalid page token value.)');
  });
});

function gaxiosError({ status, reason, message }: { status: number; reason: string; message: string }): Error {
  return Object.assign(new Error(message), {
    code: status,
    response: { status, data: { error: { code: status, message, errors: [{ domain: 'usageLimits', reason, message }] } } },
  });
}

function rejectHttp({ status, reason, message }: { status: number; reason: string; message: string }): void {
  vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
    new HttpError({}, { status, responseBody: { error: { code: status, message, errors: [{ domain: 'usageLimits', reason, message }] } } }),
  );
}

function context(propsValue: Record<string, unknown>) {
  return Reflect.apply(fakeContext, undefined, [propsValue]);
}

function fakeContext(propsValue: Record<string, unknown>) {
  return { auth: { type: AppConnectionType.OAUTH2, access_token: 'token-123', data: {} }, propsValue, store: {}, files: {} };
}
