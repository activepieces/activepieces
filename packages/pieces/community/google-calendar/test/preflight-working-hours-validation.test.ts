import { httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findFreeSlots } from '../src/lib/actions/find-free-slots';

afterEach(() => vi.restoreAllMocks());

const window = { calendar_ids: ['primary'], start_date: '2026-12-15T00:00:00Z', end_date: '2026-12-16T00:00:00Z' };

describe('Preflight: Find Free Time Slots validates working hours', () => {
  it.each([
    [Number.NaN, 17, 'Working Hours Start "NaN" must be a whole hour from 0 to 24'],
    [9, 25, 'Working Hours End "25" must be a whole hour from 0 to 24'],
    [-1, 17, 'Working Hours Start "-1" must be a whole hour'],
    [9.5, 17, 'Working Hours Start "9.5" must be a whole hour'],
    [25, undefined, 'Working Hours Start "25" must be a whole hour'],
  ])('start %s end %s fails before the request', async (start, end, message) => {
    const spy = mockBusy();
    await expect(findFreeSlots.run(context({ ...window, working_hours_start: start, working_hours_end: end }))).rejects.toThrow(message);
    expect(spy).not.toHaveBeenCalled();
  });

  it('ignores working hours when only one of them is set, as before', async () => {
    mockBusy();
    for (const [start, end] of [[9, undefined], [undefined, 17], [9, '']]) {
      const out = await findFreeSlots.run(context({ ...window, working_hours_start: start, working_hours_end: end }));
      expect(out.free_slots.map((slot) => [slot.start, slot.end])).toEqual([['2026-12-15T00:00:00.000Z', '2026-12-16T00:00:00.000Z']]);
    }
  });

  it('accepts 0 to 24 as the whole day and leaves both empty unclipped', async () => {
    mockBusy();
    const fullDay = await findFreeSlots.run(context({ ...window, working_hours_start: 0, working_hours_end: 24 }));
    expect(fullDay.free_slots.map((slot) => [slot.start, slot.end])).toEqual([['2026-12-15T00:00:00.000Z', '2026-12-16T00:00:00.000Z']]);
    const unclipped = await findFreeSlots.run(context(window));
    expect(unclipped.count).toBe(1);
  });
});

function mockBusy() {
  return vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: { calendars: { primary: { busy: [] } } } });
}

function context(propsValue: Record<string, unknown>) {
  return Reflect.apply(fakeContext, undefined, [propsValue]);
}

function fakeContext(propsValue: Record<string, unknown>) {
  return { auth: { type: AppConnectionType.OAUTH2, access_token: 'token-123', data: {} }, propsValue, store: {}, files: {} };
}
