import { httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findFreeSlots } from '../src/lib/actions/find-free-slots';

afterEach(() => vi.restoreAllMocks());

describe('PIE-1309 Find Free Time Slots with working hours past midnight', () => {
  it('22 to 6 UTC returns only the night slots', async () => {
    mockBusy([]);
    const out = await findFreeSlots.run(context({ calendar_ids: ['primary'], start_date: '2026-12-15T00:00:00Z', end_date: '2026-12-17T00:00:00Z', working_hours_start: 22, working_hours_end: 6 }));
    expect(out.free_slots.map((slot) => [slot.start, slot.end])).toEqual([
      ['2026-12-15T00:00:00.000Z', '2026-12-15T06:00:00.000Z'],
      ['2026-12-15T22:00:00.000Z', '2026-12-16T06:00:00.000Z'],
      ['2026-12-16T22:00:00.000Z', '2026-12-17T00:00:00.000Z'],
    ]);
  });

  it('17 to 1 UTC (9-17 Pacific) keeps the evening slot across midnight and respects busy blocks', async () => {
    mockBusy([{ start: '2026-12-15T23:00:00Z', end: '2026-12-16T00:30:00Z' }]);
    const out = await findFreeSlots.run(context({ calendar_ids: ['primary'], start_date: '2026-12-15T00:00:00Z', end_date: '2026-12-16T12:00:00Z', working_hours_start: 17, working_hours_end: 1 }));
    expect(out.free_slots.map((slot) => [slot.start, slot.end])).toEqual([
      ['2026-12-15T00:00:00.000Z', '2026-12-15T01:00:00.000Z'],
      ['2026-12-15T17:00:00.000Z', '2026-12-15T23:00:00.000Z'],
      ['2026-12-16T00:30:00.000Z', '2026-12-16T01:00:00.000Z'],
    ]);
  });

  it('same-day hours still clip as before', async () => {
    mockBusy([]);
    const out = await findFreeSlots.run(context({ calendar_ids: ['primary'], start_date: '2026-12-15T00:00:00Z', end_date: '2026-12-16T00:00:00Z', working_hours_start: 9, working_hours_end: 17 }));
    expect(out.free_slots.map((slot) => [slot.start, slot.end])).toEqual([['2026-12-15T09:00:00.000Z', '2026-12-15T17:00:00.000Z']]);
  });

  it('equal start and end hours is a clear error', async () => {
    mockBusy([]);
    await expect(
      findFreeSlots.run(context({ calendar_ids: ['primary'], start_date: '2026-12-15T00:00:00Z', end_date: '2026-12-16T00:00:00Z', working_hours_start: 9, working_hours_end: 9 })),
    ).rejects.toThrow('same hour');
  });
});

function mockBusy(busy: { start: string; end: string }[]): void {
  vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: { calendars: { primary: { busy } } } });
}

function context(propsValue: Record<string, unknown>) {
  return Reflect.apply(fakeContext, undefined, [propsValue]);
}

function fakeContext(propsValue: Record<string, unknown>) {
  return { auth: { type: AppConnectionType.OAUTH2, access_token: 'token-123', data: {} }, propsValue, store: {}, files: {} };
}
