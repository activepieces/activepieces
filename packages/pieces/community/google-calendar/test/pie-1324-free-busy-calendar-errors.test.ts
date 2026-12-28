import { httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findFreeBusy } from '../src/lib/actions/find-busy-free-periods';
import { aiFindBusyPeriods } from '../src/lib/actions/ai-find-busy-periods';

afterEach(() => vi.restoreAllMocks());

const window = { start_date: '2026-12-15T00:00:00Z', end_date: '2026-12-16T00:00:00Z' };

describe('PIE-1324 Find Busy/Free fails on unreadable calendars', () => {
  it('throws with the calendar id and reason', async () => {
    mockFreeBusy({ 'x@other.com': { errors: [{ domain: 'global', reason: 'notFound' }], busy: [] }, primary: { busy: [] } });
    await expect(findFreeBusy.run(context({ calendar_ids: ['x@other.com', 'primary'], ...window }))).rejects.toThrow('x@other.com (notFound)');
  });

  it('the agent Find Busy Periods tool throws too', async () => {
    mockFreeBusy({ 'x@other.com': { errors: [{ domain: 'global', reason: 'notFound' }], busy: [] } });
    await expect(aiFindBusyPeriods.run(context({ calendar_ids: ['x@other.com'], ...window }))).rejects.toThrow('notFound');
  });

  it('returns the body when every calendar is readable', async () => {
    const busy = [{ start: '2026-12-15T10:00:00Z', end: '2026-12-15T11:00:00Z' }];
    mockFreeBusy({ primary: { busy } });
    const out = await findFreeBusy.run(context({ calendar_ids: ['primary'], ...window }));
    expect(out.calendars['primary'].busy).toEqual(busy);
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
