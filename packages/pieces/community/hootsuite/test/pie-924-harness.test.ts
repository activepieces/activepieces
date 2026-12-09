import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { httpClient } from '@activepieces/pieces-common';
import { newScheduledPostTrigger } from '../src/lib/triggers/new-scheduled-post';
import { newPublishedPostTrigger } from '../src/lib/triggers/new-published-post';
import { createVendor, idsOf, memoryStore, triggerContext, VendorMessage } from './hootsuite-vendor';

const MIN = 60_000;
const DAY = 86_400_000;
const base = Date.parse('2026-10-01T09:00:00Z');

function message({ id, state, at }: { id: string; state: string; at: number }): VendorMessage {
  return { id, state, scheduledSendTime: new Date(at).toISOString(), text: id, socialProfile: { id: '42' }, postUrl: 'https://x/' + id };
}

function setup() {
  const vendor = createVendor();
  const store = memoryStore();
  const ctx = ({ isRepublish }: { isRepublish?: boolean } = {}) => triggerContext({ store, isRepublish });
  return { vendor, store, ctx };
}

function firstItem(result: unknown): Record<string, unknown> {
  const item: unknown = Array.isArray(result) ? result[0] : undefined;
  if (typeof item !== 'object' || item === null) {
    throw new Error('expected at least one object');
  }
  return Object.fromEntries(Object.entries(item));
}

function ids(result: unknown) {
  return idsOf(result);
}

const triggers = [
  {
    name: 'New Scheduled Post',
    trigger: newScheduledPostTrigger,
    make: ({ id, offset }: { id: string; offset: number }) => message({ id, state: 'SCHEDULED', at: Date.now() + DAY + offset }),
  },
  {
    name: 'New Published Post',
    trigger: newPublishedPostTrigger,
    make: ({ id, offset }: { id: string; offset: number }) => message({ id, state: 'SENT', at: Date.now() - MIN - offset }),
  },
];

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(base);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe.each(triggers)('$name multi-poll harness', ({ trigger, make }) => {
  it('enable fires 0, new fires once, extra poll 0, republish 0, off/on 0', async () => {
    const { vendor, ctx } = setup();
    vendor.messages.push(make({ id: 'old', offset: 0 }));
    await trigger.onEnable(ctx());
    expect(ids(await trigger.run(ctx()))).toEqual([]);

    vi.setSystemTime(base + 5 * MIN);
    vendor.messages.push(make({ id: 'new', offset: 0 }));
    expect(ids(await trigger.run(ctx()))).toEqual(['new']);
    expect(ids(await trigger.run(ctx()))).toEqual([]);

    await trigger.onDisable(ctx({ isRepublish: true }));
    await trigger.onEnable(ctx({ isRepublish: true }));
    expect(ids(await trigger.run(ctx()))).toEqual([]);

    await trigger.onDisable(ctx());
    await trigger.onEnable(ctx());
    expect(ids(await trigger.run(ctx()))).toEqual([]);
  });

  it('item arriving across a republish fires once', async () => {
    const { vendor, ctx } = setup();
    await trigger.onEnable(ctx());
    vi.setSystemTime(base + 5 * MIN);
    vendor.messages.push(make({ id: 'across', offset: 0 }));
    await trigger.onDisable(ctx({ isRepublish: true }));
    await trigger.onEnable(ctx({ isRepublish: true }));
    expect(ids(await trigger.run(ctx()))).toEqual(['across']);
    expect(ids(await trigger.run(ctx()))).toEqual([]);
  });

  it('burst larger than one page fires each item once', async () => {
    const { vendor, ctx } = setup();
    await trigger.onEnable(ctx());
    vi.setSystemTime(base + 5 * MIN);
    const burst = Array.from({ length: 250 }, (_, i) => make({ id: 'b' + i, offset: i * 1000 }));
    vendor.messages.push(...burst);
    const first = ids(await trigger.run(ctx()));
    const second = ids(await trigger.run(ctx()));
    expect(new Set(first).size).toBe(250);
    expect(first.length).toBe(250);
    expect(second).toEqual([]);
    expect(vendor.calls.some((c) => c['cursor'])).toBe(true);
  });

  it('a poll over the page cap is lossless across polls', async () => {
    const { vendor, ctx } = setup();
    await trigger.onEnable(ctx());
    vi.setSystemTime(base + 5 * MIN);
    vendor.messages.push(...Array.from({ length: 2300 }, (_, i) => make({ id: 'c' + i, offset: i })));
    const all = [...ids(await trigger.run(ctx())), ...ids(await trigger.run(ctx())), ...ids(await trigger.run(ctx()))];
    expect(all.length).toBe(2300);
    expect(new Set(all).size).toBe(2300);
  });

  it('every call carries startTime/endTime at most 4 weeks apart', async () => {
    const { vendor, ctx } = setup();
    await trigger.onEnable(ctx());
    vi.setSystemTime(base + 40 * DAY);
    await trigger.run(ctx());
    await trigger.test(ctx());
    expect(vendor.calls.length).toBeGreaterThan(0);
    for (const call of vendor.calls) {
      expect(Date.parse(call['endTime']) - Date.parse(call['startTime'])).toBeLessThanOrEqual(28 * DAY);
    }
  });

  it('test() output keys match run() output keys', async () => {
    const { vendor, ctx } = setup();
    await trigger.onEnable(ctx());
    vi.setSystemTime(base + 5 * MIN);
    vendor.messages.push(make({ id: 'k', offset: 0 }));
    const fromRun = firstItem(await trigger.run(ctx()));
    const fromTest = firstItem(await trigger.test(ctx()));
    expect(Object.keys(fromTest).sort()).toEqual(Object.keys(fromRun).sort());
    expect(Object.keys(fromRun).sort()).toEqual(Object.keys(firstItem([trigger.sampleData])).sort());
    expect(fromRun['social_profile_ids']).toBe('42');
  });
});

describe('New Published Post limits', () => {
  it('more sent posts in a day than the dedupe set holds still fire each post at most once', async () => {
    const { vendor, ctx } = setup();
    await newPublishedPostTrigger.onEnable(ctx());
    vi.setSystemTime(base + 2 * 60 * MIN);
    const sent = Array.from({ length: 5_200 }, (_, i) => message({ id: 'p' + i, state: 'SENT', at: base + MIN + i * 1000 }));
    vendor.messages.push(...sent);
    const fired: string[] = [];
    for (let poll = 0; poll < 8; poll++) {
      vi.setSystemTime(base + 2 * 60 * MIN + poll * 5 * MIN);
      fired.push(...ids(await newPublishedPostTrigger.run(ctx())));
    }
    expect(new Set(fired).size).toBe(fired.length);
    expect(fired.length).toBe(5_200);
  });

  it('a post sent before a re-enable is not fired after it', async () => {
    const { vendor, ctx } = setup();
    vi.setSystemTime(base + 3 * DAY);
    await newPublishedPostTrigger.onEnable(ctx());
    vendor.messages.push(message({ id: 'fresh', state: 'SENT', at: base + 3 * DAY + MIN }));
    vi.setSystemTime(base + 3 * DAY + 5 * MIN);
    expect(ids(await newPublishedPostTrigger.run(ctx()))).toEqual(['fresh']);
    vendor.messages.push(message({ id: 'before-window', state: 'SENT', at: base + 2 * DAY - MIN }));
    expect(ids(await newPublishedPostTrigger.run(ctx()))).toEqual([]);
  });
});

describe('New Scheduled Post specifics', () => {
  it('a failed poll while the baseline is still being read does not fire the unread backlog', async () => {
    const { vendor, ctx } = setup();
    vendor.messages.push(...Array.from({ length: 10_050 }, (_, i) => message({ id: 'old' + i, state: 'SCHEDULED', at: base + DAY + i * 1000 })));
    await newScheduledPostTrigger.onEnable(ctx());
    const send = vi.mocked(httpClient.sendRequest);
    send.mockRejectedValueOnce(new Error('Hootsuite 500'));
    await expect(newScheduledPostTrigger.run(ctx())).rejects.toThrow('Hootsuite 500');
    const fired: string[] = [];
    for (let poll = 0; poll < 12; poll++) {
      fired.push(...ids(await newScheduledPostTrigger.run(ctx())));
    }
    expect(fired).toEqual([]);
  });

  it('an enable that cannot read every scheduled post finishes the baseline on later polls without firing', async () => {
    const { vendor, ctx } = setup();
    const backlog = Array.from({ length: 10_050 }, (_, i) => message({ id: 'old' + i, state: 'SCHEDULED', at: base + DAY + i * 1000 }));
    vendor.messages.push(...backlog);
    await newScheduledPostTrigger.onEnable(ctx());
    expect(ids(await newScheduledPostTrigger.run(ctx()))).toEqual([]);
    expect(ids(await newScheduledPostTrigger.run(ctx()))).toEqual([]);
    vendor.messages.push(message({ id: 'new', state: 'SCHEDULED', at: base + 2 * DAY + 500 }));
    const fired: string[] = [];
    for (let poll = 0; poll < 12; poll++) {
      fired.push(...ids(await newScheduledPostTrigger.run(ctx())));
    }
    expect(fired).toEqual(['new']);
  });

  it('rescheduling a seen post does not re-fire', async () => {
    const { vendor, ctx } = setup();
    vendor.messages.push(message({ id: 'r', state: 'SCHEDULED', at: base + 3 * DAY }));
    await newScheduledPostTrigger.onEnable(ctx());
    vendor.messages[0].scheduledSendTime = new Date(base + 1 * DAY).toISOString();
    expect(ids(await newScheduledPostTrigger.run(ctx()))).toEqual([]);
  });
});

describe('New Published Post specifics', () => {
  it('post sent with the same timestamp as the cursor still fires once', async () => {
    const { vendor, ctx } = setup();
    vendor.messages.push(message({ id: 'a', state: 'SENT', at: base - MIN }));
    await newPublishedPostTrigger.onEnable(ctx());
    vendor.messages.push(message({ id: 'tie', state: 'SENT', at: base - MIN }));
    expect(ids(await newPublishedPostTrigger.run(ctx()))).toEqual(['tie']);
    expect(ids(await newPublishedPostTrigger.run(ctx()))).toEqual([]);
  });

  it('scheduled posts do not fire the published trigger until sent', async () => {
    const { vendor, ctx } = setup();
    await newPublishedPostTrigger.onEnable(ctx());
    vendor.messages.push(message({ id: 's', state: 'SCHEDULED', at: base + 2 * MIN }));
    expect(ids(await newPublishedPostTrigger.run(ctx()))).toEqual([]);
    vi.setSystemTime(base + 5 * MIN);
    vendor.messages[0].state = 'SENT';
    expect(ids(await newPublishedPostTrigger.run(ctx()))).toEqual(['s']);
  });
});

describe('review follow-ups', () => {
  it('published: a post that turns SENT 3h after its scheduled time, behind the cursor, fires exactly once', async () => {
    const { vendor, ctx } = setup();
    await newPublishedPostTrigger.onEnable(ctx());
    vendor.messages.push(message({ id: 'late', state: 'SCHEDULED', at: base + 10 * MIN }));
    vi.setSystemTime(base + 3 * 60 * MIN + 15 * MIN);
    vendor.messages.push(message({ id: 'fresh', state: 'SENT', at: base + 3 * 60 * MIN + 10 * MIN }));
    expect(ids(await newPublishedPostTrigger.run(ctx()))).toEqual(['fresh']);
    vi.setSystemTime(base + 3 * 60 * MIN + 20 * MIN);
    vendor.messages[0].state = 'SENT';
    expect(ids(await newPublishedPostTrigger.run(ctx()))).toEqual(['late']);
    expect(ids(await newPublishedPostTrigger.run(ctx()))).toEqual([]);
  });

  it('scheduled test() returns up to 5 newest first across pages', async () => {
    const { vendor, ctx } = setup();
    vendor.messages.push(...Array.from({ length: 150 }, (_, i) => message({ id: 'p' + i, state: 'SCHEDULED', at: base + DAY + i * MIN })));
    expect(ids(await newScheduledPostTrigger.test(ctx()))).toEqual(['p149', 'p148', 'p147', 'p146', 'p145']);
  });

  it.each([
    { trigger: newScheduledPostTrigger, msg: message({ id: 'x', state: 'SCHEDULED', at: base + DAY }) },
    { trigger: newPublishedPostTrigger, msg: message({ id: 'x', state: 'SENT', at: base - MIN }) },
  ])('run() without stored state takes a silent baseline', async ({ trigger, msg }) => {
    const { vendor, ctx } = setup();
    vendor.messages.push(msg);
    expect(ids(await trigger.run(ctx()))).toEqual([]);
    expect(ids(await trigger.run(ctx()))).toEqual([]);
    vi.setSystemTime(base + 5 * MIN);
    vendor.messages.push({ ...msg, id: 'y' });
    expect(ids(await trigger.run(ctx()))).toEqual(['y']);
  });
});
