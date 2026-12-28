import { httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findFreeBusy } from '../src/lib/actions/find-busy-free-periods';

afterEach(() => vi.restoreAllMocks());

const window = { start_date: '2026-12-15T00:00:00Z', end_date: '2026-12-16T00:00:00Z' };

describe('Preflight: Find Busy/Free error hint follows the Google reason', () => {
  it('gives a per-calendar hint for internalError and tooManyCalendarsRequested and keeps the reason codes', async () => {
    mockFreeBusy({
      'a@x.com': { errors: [{ domain: 'global', reason: 'internalError' }], busy: [] },
      'b@x.com': { errors: [{ domain: 'calendar', reason: 'tooManyCalendarsRequested' }], busy: [] },
      'c@x.com': { errors: [{ domain: 'global', reason: 'notFound' }], busy: [] },
    });
    const error = await findFreeBusy.run(context({ calendar_ids: ['a@x.com', 'b@x.com', 'c@x.com'], ...window })).catch((caught: unknown) => caught);
    const text = String(error);
    expect(text).toContain('a@x.com (internalError): Google had a temporary error; try again');
    expect(text).toContain('b@x.com (tooManyCalendarsRequested): select at most 50 calendars');
    expect(text).toContain('c@x.com (notFound): check the calendar ID and that it is shared with the connected account');
    expect(text).not.toContain('List Calendars');
  });

  it('backendError also reads as a temporary error', async () => {
    mockFreeBusy({ 'a@x.com': { errors: [{ domain: 'global', reason: 'backendError' }], busy: [] } });
    await expect(findFreeBusy.run(context({ calendar_ids: ['a@x.com'], ...window }))).rejects.toThrow('a@x.com (backendError): Google had a temporary error; try again');
  });
});

function mockFreeBusy(calendars: Record<string, unknown>): void {
  vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: { kind: 'calendar#freeBusy', calendars } });
}

function context(propsValue: Record<string, unknown>) {
  return Reflect.apply(fakeContext, undefined, [propsValue]);
}

function fakeContext(propsValue: Record<string, unknown>) {
  return { auth: { type: AppConnectionType.OAUTH2, access_token: 'token-123', data: {} }, propsValue, store: {}, files: {} };
}
