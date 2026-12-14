import { httpClient } from '@activepieces/pieces-common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newScheduledPostTrigger } from '../src/lib/triggers/new-scheduled-post';
import { newPublishedPostTrigger } from '../src/lib/triggers/new-published-post';
import { createVendor, idsOf, memoryStore, triggerContext, VendorMessage } from './hootsuite-vendor';

const MIN = 60_000;
const DAY = 86_400_000;
const STORE_VALUE_MAX_SIZE = 512 * 1024;
const base = Date.parse('2026-10-01T09:00:00Z');

function message({ id, state, at }: { id: string; state: string; at: number }): VendorMessage {
  return { id, state, scheduledSendTime: new Date(at).toISOString(), text: id, socialProfile: { id: '42' } };
}

function setup() {
  const vendor = createVendor();
  const store = memoryStore();
  const ctx = () => triggerContext({ store });
  return { vendor, store, ctx };
}

function largestValue(store: ReturnType<typeof memoryStore>): number {
  return Math.max(...[...store.data.values()].map((value) => Buffer.byteLength(value)));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(base);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('New Published Post: unfinished windows resume from the page cursor', () => {
  it('2,001 posts sharing one send time all fire once across polls', async () => {
    const { vendor, ctx } = setup();
    await newPublishedPostTrigger.onEnable(ctx());
    vi.setSystemTime(base + 5 * MIN);
    const at = base + 2 * MIN;
    vendor.messages.push(...Array.from({ length: 2_001 }, (_, i) => message({ id: 'same' + i, state: 'SENT', at })));
    const fired: string[] = [];
    for (let poll = 0; poll < 4; poll++) {
      vi.setSystemTime(base + (5 + poll) * MIN);
      fired.push(...idsOf(await newPublishedPostTrigger.run(ctx())));
    }
    expect(fired.length).toBe(2_001);
    expect(new Set(fired).size).toBe(2_001);
  });

  it('a baseline larger than one enable is finished on later polls without firing', async () => {
    const { vendor, ctx } = setup();
    vendor.messages.push(...Array.from({ length: 5_050 }, (_, i) => message({ id: 'old' + i, state: 'SENT', at: base - 2 * MIN })));
    await newPublishedPostTrigger.onEnable(ctx());
    const fired: string[] = [];
    for (let poll = 0; poll < 3; poll++) {
      fired.push(...idsOf(await newPublishedPostTrigger.run(ctx())));
    }
    expect(fired).toEqual([]);
    vi.setSystemTime(base + 5 * MIN);
    vendor.messages.push(message({ id: 'new', state: 'SENT', at: base + 4 * MIN }));
    const after: string[] = [];
    for (let poll = 0; poll < 5; poll++) {
      after.push(...idsOf(await newPublishedPostTrigger.run(ctx())));
    }
    expect(after).toEqual(['new']);
  });
});

describe('New Published Post: the 24-hour overlap is kept for late posts', () => {
  it('after 5,200 sent posts in a day, a post sent late with an older time still fires once', async () => {
    const { vendor, store, ctx } = setup();
    await newPublishedPostTrigger.onEnable(ctx());
    vendor.messages.push(message({ id: 'late', state: 'SCHEDULED', at: base + 30 * 1000 }));
    vendor.messages.push(...Array.from({ length: 5_200 }, (_, i) => message({ id: 'p' + i, state: 'SENT', at: base + MIN + i * 1000 })));
    const fired: string[] = [];
    for (let poll = 0; poll < 4; poll++) {
      vi.setSystemTime(base + 2 * 60 * MIN + poll * 5 * MIN);
      fired.push(...idsOf(await newPublishedPostTrigger.run(ctx())));
    }
    expect(fired.length).toBe(5_200);
    vendor.messages[0].state = 'SENT';
    vi.setSystemTime(base + 3 * 60 * MIN);
    const after: string[] = [];
    for (let poll = 0; poll < 8; poll++) {
      after.push(...idsOf(await newPublishedPostTrigger.run(ctx())));
    }
    expect(after).toEqual(['late']);
    expect(largestValue(store)).toBeLessThan(STORE_VALUE_MAX_SIZE);
  });
});

describe('New Scheduled Post: a full window does not re-fire old posts', () => {
  it('30,001 scheduled posts are read without firing, and later sweeps stay silent', async () => {
    const { vendor, store, ctx } = setup();
    vendor.messages.push(...Array.from({ length: 30_001 }, (_, i) => message({ id: 's' + i, state: 'SCHEDULED', at: base + DAY + i * MIN })));
    await newScheduledPostTrigger.onEnable(ctx());
    const fired: string[] = [];
    for (let poll = 0; poll < 25; poll++) {
      fired.push(...idsOf(await newScheduledPostTrigger.run(ctx())));
    }
    expect(fired).toEqual([]);
    expect(largestValue(store)).toBeLessThan(STORE_VALUE_MAX_SIZE);
  }, 120_000);
});

describe('New Published Post: baseline boundary and failed continuation', () => {
  it('a post sent 30 hours before enable never fires when the last day was quiet', async () => {
    const { vendor, ctx } = setup();
    vendor.messages.push(message({ id: 'old', state: 'SENT', at: base - 30 * 60 * MIN }));
    await newPublishedPostTrigger.onEnable(ctx());
    vi.setSystemTime(base + 5 * MIN);
    expect(idsOf(await newPublishedPostTrigger.run(ctx()))).toEqual([]);
    vendor.messages.push(message({ id: 'new', state: 'SENT', at: base + 4 * MIN }));
    expect(idsOf(await newPublishedPostTrigger.run(ctx()))).toEqual(['new']);
  });

  it('a failed baseline continuation does not swallow posts sent after enable', async () => {
    const { vendor, ctx } = setup();
    vendor.messages.push(...Array.from({ length: 5_050 }, (_, i) => message({ id: 'old' + i, state: 'SENT', at: base - 2 * MIN })));
    await newPublishedPostTrigger.onEnable(ctx());
    vi.setSystemTime(base + 5 * MIN);
    vendor.messages.push(message({ id: 'new', state: 'SENT', at: base + 4 * MIN }));
    vi.mocked(httpClient.sendRequest).mockRejectedValueOnce(new Error('Hootsuite 500'));
    await expect(newPublishedPostTrigger.run(ctx())).rejects.toThrow('Hootsuite 500');
    const fired: string[] = [];
    for (let poll = 0; poll < 6; poll++) {
      fired.push(...idsOf(await newPublishedPostTrigger.run(ctx())));
    }
    expect(fired).toEqual(['new']);
  });
});

describe('New Published Post: retry after a multi-day gap', () => {
  it('a failed continuation after a catch-up does not re-fire posts whose ids were pruned', async () => {
    const { vendor, ctx } = setup();
    await newPublishedPostTrigger.onEnable(ctx());
    vendor.messages.push(...Array.from({ length: 2_001 }, (_, i) => message({ id: 'gap' + i, state: 'SENT', at: base + MIN + i * 2 * MIN })));
    vi.setSystemTime(base + 3 * DAY);
    const fired = idsOf(await newPublishedPostTrigger.run(ctx()));
    expect(fired.length).toBe(2_000);
    vi.mocked(httpClient.sendRequest).mockRejectedValueOnce(new Error('Hootsuite 500'));
    await expect(newPublishedPostTrigger.run(ctx())).rejects.toThrow('Hootsuite 500');
    for (let poll = 0; poll < 4; poll++) {
      fired.push(...idsOf(await newPublishedPostTrigger.run(ctx())));
    }
    expect(new Set(fired).size).toBe(fired.length);
    expect(fired).toContain('gap2000');
  });
});
