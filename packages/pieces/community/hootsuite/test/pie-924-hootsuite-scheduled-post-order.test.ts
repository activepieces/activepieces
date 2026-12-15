import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newScheduledPostTrigger } from '../src/lib/triggers/new-scheduled-post';
import { createVendor, idsOf, memoryStore, triggerContext, VendorMessage } from './hootsuite-vendor';

const DAY = 86_400_000;
const base = Date.parse('2026-10-01T09:00:00Z');
const post = ({ id, daysAhead }: { id: string; daysAhead: number }): VendorMessage => ({
  id,
  state: 'SCHEDULED',
  scheduledSendTime: new Date(base + daysAhead * DAY).toISOString(),
  text: 'post ' + id,
  socialProfile: { id: 'p1' },
});

function setup() {
  const vendor = createVendor();
  const ctx = triggerContext({ store: memoryStore() });
  return { vendor, ctx };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(base);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('PIE-924 Hootsuite New Scheduled Post trigger', () => {
  it('fires for a newly scheduled post whose send time is earlier than an already scheduled post', async () => {
    const { vendor, ctx } = setup();
    vendor.messages.push(post({ id: 'next-week', daysAhead: 7 }));
    await newScheduledPostTrigger.onEnable(ctx);

    vendor.messages.push(post({ id: 'tomorrow', daysAhead: 1 }));
    const emitted = idsOf(await newScheduledPostTrigger.run(ctx));

    expect(emitted).toEqual(['tomorrow']);
  });

  it('does not re-fire for already scheduled posts when the latest scheduled post is deleted', async () => {
    const { vendor, ctx } = setup();
    vendor.messages.push(post({ id: 'next-week', daysAhead: 7 }), post({ id: 'tomorrow', daysAhead: 1 }), post({ id: 'in-3-days', daysAhead: 3 }));
    await newScheduledPostTrigger.onEnable(ctx);

    vendor.messages.splice(0, 1);
    const emitted = idsOf(await newScheduledPostTrigger.run(ctx));

    expect(emitted).toEqual([]);
  });

  it('always sends startTime and endTime at most 4 weeks apart', async () => {
    const { vendor, ctx } = setup();
    await newScheduledPostTrigger.onEnable(ctx);
    await newScheduledPostTrigger.run(ctx);
    for (const call of vendor.calls) {
      expect(Date.parse(call['endTime']) - Date.parse(call['startTime'])).toBeLessThanOrEqual(28 * DAY);
      expect(call['state']).toBe('SCHEDULED');
    }
  });
});
