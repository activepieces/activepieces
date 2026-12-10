import { AppConnectionType, Store } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createMockPollingTriggerContext } from '../../../framework/src/lib/test';
import { klaviyoTransport } from '../src/lib/common/client';
import { newProfileTrigger } from '../src/lib/triggers/new-profile';
import { newEventTrigger, pollNewEvents } from '../src/lib/triggers/new-event';
import { profileAddedToListOrSegmentTrigger } from '../src/lib/triggers/profile-added-to-list-segment';

function idOf(item: unknown): string {
  return typeof item === 'object' && item !== null && 'id' in item ? String(item.id) : '';
}

function stub({ replies }: { replies: Reply[] }): URL[] {
  const seen: URL[] = [];
  vi.spyOn(klaviyoTransport, 'getDispatcher').mockResolvedValue({});
  vi.stubGlobal('fetch', async (input: string | URL) => {
    seen.push(new URL(String(input)));
    const reply = replies[Math.min(seen.length - 1, replies.length - 1)];
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  });
  return seen;
}

function memoryStore({ initial }: { initial: Record<string, unknown> }): Store & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>(Object.entries(initial));
  return {
    data,
    async put<T>(key: string, value: T): Promise<T> {
      data.set(key, value);
      return value;
    },
    async get<T>(key: string): Promise<T | null> {
      return data.has(key) ? JSON.parse(JSON.stringify(data.get(key))) : null;
    },
    async delete(key: string): Promise<void> {
      data.delete(key);
    },
  };
}

function profilesPage({ count, created, next, offset }: { count: number; created: string; next: string | null; offset: number }): Reply {
  return {
    status: 200,
    body: {
      data: Array.from({ length: count }, (_, index) => ({ type: 'profile', id: `P${offset + index}`, attributes: { created, updated: created } })),
      links: { next },
    },
  };
}

function eventsPage({ ids, next, datetime = '2026-11-11T09:00:00+00:00' }: { ids: string[]; next: string | null; datetime?: string }): Reply {
  return {
    status: 200,
    body: {
      data: ids.map((id) => ({ type: 'event', id, attributes: { datetime, timestamp: 1, uuid: id, event_properties: {} }, relationships: { metric: { data: { type: 'metric', id: 'M1' } } } })),
      links: { next },
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('klaviyo New Profile trigger', () => {
  test('a same-second batch past the cap is kept whole', async () => {
    const same = '2026-11-11T09:00:00+00:00';
    const seen = stub({
      replies: [
        ...Array.from({ length: 5 }, (_, page) => profilesPage({ count: 100, created: same, next: `https://a.klaviyo.com/api/profiles?page%5Bcursor%5D=c${page + 1}`, offset: page * 100 })),
        profilesPage({ count: 50, created: same, next: 'https://a.klaviyo.com/api/profiles?page%5Bcursor%5D=c6', offset: 500 }),
        { status: 200, body: { data: [{ type: 'profile', id: 'LATER', attributes: { created: '2026-11-11T09:00:01+00:00' } }], links: { next: null } } },
      ],
    });
    const store = memoryStore({ initial: { lastPoll: Date.parse('2026-11-11T08:00:00Z') } });
    const context = { ...createMockPollingTriggerContext({ propsValue: {} }), auth: AUTH, store };
    const items = await newProfileTrigger.run(context);
    expect(items).toHaveLength(550);
    expect(seen[0].searchParams.get('filter')).toBe('greater-than(created,2026-11-11T08:00:00.000Z)');
    expect(seen[1].searchParams.get('page[cursor]')).toBe('c1');
    expect(store.data.get('lastPoll')).toBe(Date.parse(same));
  });

  test('turning the flow on again drops a saved page cursor, a republish keeps it even when the server disables first', async () => {
    const cursor = { path: '/profiles', cursor: 'c9', boundary: '2026-11-11T09:00:00+00:00', since: SINCE };
    for (const trigger of [newProfileTrigger, profileAddedToListOrSegmentTrigger]) {
      const store = memoryStore({ initial: { klaviyo_poll_cursor: cursor } });
      const base = { ...createMockPollingTriggerContext({ propsValue: { targetType: 'list', listId: 'L1', segmentId: undefined } }), auth: AUTH, store };
      await trigger.onEnable({ ...base, isRepublish: true });
      expect(store.data.get('klaviyo_poll_cursor')).toEqual(cursor);
      await trigger.onEnable({ ...base, isRepublish: false });
      expect(store.data.has('klaviyo_poll_cursor')).toBe(false);
      store.data.set('klaviyo_poll_cursor', cursor);
      await trigger.onDisable(base);
      await trigger.onEnable({ ...base, isRepublish: true });
      expect(store.data.get('klaviyo_poll_cursor')).toEqual(cursor);
    }
  });

  test('a poll that runs out of time saves the page cursor with its own filter and the next poll resumes it', async () => {
    const seen = stub({
      replies: [
        profilesPage({ count: 100, created: '2026-11-11T09:00:00+00:00', next: 'https://a.klaviyo.com/api/profiles?page%5Bcursor%5D=c1', offset: 0 }),
        profilesPage({ count: 100, created: '2026-11-11T09:00:00+00:00', next: 'https://a.klaviyo.com/api/profiles?page%5Bcursor%5D=c2', offset: 100 }),
        { status: 200, body: { data: [{ type: 'profile', id: 'LATER', attributes: { created: '2026-11-11T09:00:05+00:00' } }], links: { next: null } } },
      ],
    });
    const realNow = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(realNow);
    const store = memoryStore({ initial: { lastPoll: Date.parse('2026-11-11T08:00:00Z') } });
    const context = { ...createMockPollingTriggerContext({ propsValue: {} }), auth: AUTH, store };
    clock.mockReturnValueOnce(realNow).mockReturnValue(realNow + 41_000);
    const first = await newProfileTrigger.run(context);
    expect(first).toHaveLength(100);
    expect(seen).toHaveLength(1);
    clock.mockReturnValue(realNow + 50_000);
    const second = await newProfileTrigger.run(context);
    expect(seen[1].searchParams.get('page[cursor]')).toBe('c1');
    expect(seen[1].searchParams.get('filter')).toBe(seen[0].searchParams.get('filter'));
    expect(second.map(idOf)).toEqual(Array.from({ length: 100 }, (_, index) => `P${100 + index}`));
  });

  test('a same-second batch over ten times the cap fires across polls, each profile once, instead of failing', async () => {
    const same = '2026-11-11T09:00:00+00:00';
    const seen = stub({
      replies: [
        ...Array.from({ length: 51 }, (_, page) => profilesPage({ count: 100, created: same, next: `https://a.klaviyo.com/api/profiles?page%5Bcursor%5D=c${page + 1}`, offset: page * 100 })),
        { status: 200, body: { data: [{ type: 'profile', id: 'LAST_TIE', attributes: { created: same } }, { type: 'profile', id: 'LATER', attributes: { created: '2026-11-11T09:00:01+00:00' } }], links: { next: null } } },
        { status: 200, body: { data: [{ type: 'profile', id: 'LATER', attributes: { created: '2026-11-11T09:00:01+00:00' } }], links: { next: null } } },
      ],
    });
    const store = memoryStore({ initial: { lastPoll: Date.parse('2026-11-11T08:00:00Z') } });
    const context = { ...createMockPollingTriggerContext({ propsValue: {} }), auth: AUTH, store };
    const first = await newProfileTrigger.run(context);
    expect(first).toHaveLength(5000);
    const second = await newProfileTrigger.run(context);
    expect(seen[50].searchParams.get('page[cursor]')).toBe('c50');
    expect(seen[50].searchParams.get('filter')).toBe(seen[0].searchParams.get('filter'));
    expect(second.map(idOf)).toEqual([...Array.from({ length: 100 }, (_, index) => `P${5000 + index}`), 'LAST_TIE']);
    const third = await newProfileTrigger.run(context);
    expect(third.map(idOf)).toEqual(['LATER']);
    const ids = [...first, ...second, ...third].map(idOf);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('klaviyo Profile Added to List/Segment trigger', () => {
  test('qa: polls the encoded segment members by joined_group_at and keeps a same-second batch past the 1000 cap', async () => {
    const same = '2026-11-11T09:00:00+00:00';
    const member = ({ id, joined }: { id: string; joined: string }) => ({ type: 'profile', id, attributes: { created: same, joined_group_at: joined } });
    const seen = stub({
      replies: [
        ...Array.from({ length: 10 }, (_, page) => ({ status: 200, body: { data: Array.from({ length: 100 }, (_, index) => member({ id: `P${page * 100 + index}`, joined: same })), links: { next: `https://a.klaviyo.com/api/x?page%5Bcursor%5D=c${page + 1}` } } })),
        { status: 200, body: { data: [member({ id: 'TIE', joined: same }), member({ id: 'LATER', joined: '2026-11-11T09:00:05+00:00' })], links: { next: null } } },
      ],
    });
    const store = memoryStore({ initial: { lastPoll: Date.parse('2026-11-11T08:00:00Z') } });
    const context = { ...createMockPollingTriggerContext({ propsValue: { targetType: 'segment', listId: undefined, segmentId: 'S/1' } }), auth: AUTH, store };
    const items = await profileAddedToListOrSegmentTrigger.run(context);
    expect(seen[0].pathname).toBe('/api/segments/S%2F1/profiles');
    expect(seen[0].searchParams.get('filter')).toBe('greater-than(joined_group_at,2026-11-11T08:00:00.000Z)');
    expect(seen[0].searchParams.get('sort')).toBe('joined_group_at');
    expect(items).toHaveLength(1001);
    expect(items[1000]).toMatchObject({ id: 'TIE', target_type: 'segment', target_id: 'S/1', joined_group_at: same });
  });
});

describe('klaviyo New Event trigger', () => {
  test('applies the 10-minute look-back, dedupes by id and stores the poll time', async () => {
    const now = Date.parse('2026-11-11T10:00:00Z');
    const seen = stub({ replies: [eventsPage({ ids: ['E1', 'E2'], next: null })] });
    const store = memoryStore({ initial: { klaviyo_new_event_state: { since: SINCE, checkpoint: '2026-11-11T09:50:00.000Z', recentIds: ['E1'] } } });
    const items = await pollNewEvents({ auth: AUTH, store, metricId: 'M1', profileId: undefined, now });
    expect(seen[0].searchParams.get('filter')).toBe('equals(metric_id,"M1"),greater-or-equal(datetime,2026-11-11T09:40:00.000Z)');
    expect(items.map((item) => item['id'])).toEqual(['E2']);
    expect(store.data.get('klaviyo_new_event_state')).toEqual({ since: SINCE, checkpoint: '2026-11-11T10:00:00.000Z', seen: {}, recentIds: [] });
  });

  test('does not fire twice for the same event on the next poll', async () => {
    stub({ replies: [eventsPage({ ids: ['E1', 'E2'], next: null })] });
    const store = memoryStore({ initial: { klaviyo_new_event_state: { since: SINCE, checkpoint: '2026-11-11T09:50:00.000Z', recentIds: ['E1', 'E2'] } } });
    expect(await pollNewEvents({ auth: AUTH, store, metricId: 'M1', profileId: undefined, now: Date.parse('2026-11-11T10:05:00Z') })).toEqual([]);
  });

  test('does not write the store when a page fails', async () => {
    stub({ replies: [eventsPage({ ids: ['E1'], next: 'https://a.klaviyo.com/api/events?page%5Bcursor%5D=c2' }), { status: 500, body: { errors: [{ detail: 'boom' }] } }] });
    const initial = { since: SINCE, checkpoint: '2026-11-11T09:50:00.000Z', recentIds: [] };
    const store = memoryStore({ initial: { klaviyo_new_event_state: initial } });
    await expect(pollNewEvents({ auth: AUTH, store, metricId: 'M1', profileId: 'P1', now: Date.now() })).rejects.toThrow('boom');
    expect(store.data.get('klaviyo_new_event_state')).toEqual(initial);
  });

  test('a poll that runs out of time stops at the end of the current second and resumes there', async () => {
    const pages = Array.from({ length: 4 }, (_, page) => eventsPage({ ids: Array.from({ length: 200 }, (_, index) => `E${page * 200 + index}`), next: `https://a.klaviyo.com/api/events?page%5Bcursor%5D=c${page + 1}`, datetime: `2026-11-11T09:${String(41 + page).padStart(2, '0')}:00+00:00` }));
    const seen = stub({ replies: pages });
    const realNow = Date.now();
    vi.spyOn(Date, 'now').mockReturnValueOnce(realNow).mockReturnValue(realNow + 41_000);
    const store = memoryStore({ initial: { klaviyo_new_event_state: { since: SINCE, checkpoint: '2026-11-11T09:50:00.000Z', recentIds: [] } } });
    const first = await pollNewEvents({ auth: AUTH, store, metricId: 'M1', profileId: undefined, now: Date.parse('2026-11-11T10:00:00Z') });
    expect(first).toHaveLength(400);
    expect(seen).toHaveLength(2);
    expect(store.data.get('klaviyo_new_event_state')).toMatchObject({ checkpoint: '2026-11-11T09:50:00.000Z', resumeFrom: '2026-11-11T09:42:00+00:00' });
  });

  test('a one-second tie still running after 50 s saves its page cursor and the next poll continues there', async () => {
    const pages = Array.from({ length: 3 }, (_, page) => eventsPage({ ids: Array.from({ length: 200 }, (_, index) => `T${page * 200 + index}`), next: `https://a.klaviyo.com/api/events?page%5Bcursor%5D=t${page + 1}` }));
    stub({ replies: pages });
    const realNow = Date.now();
    vi.spyOn(Date, 'now').mockReturnValueOnce(realNow).mockReturnValue(realNow + 51_000);
    const store = memoryStore({ initial: { klaviyo_new_event_state: { since: SINCE, checkpoint: '2026-11-11T09:50:00.000Z', recentIds: [] } } });
    const first = await pollNewEvents({ auth: AUTH, store, metricId: 'M1', profileId: undefined, now: Date.parse('2026-11-11T10:00:00Z') });
    expect(first).toHaveLength(200);
    expect(store.data.get('klaviyo_new_event_state')).toMatchObject({ tie: { cursor: 't1' } });
  });

  test('a saved tie cursor Klaviyo rejects is dropped and the poll goes on after that second', async () => {
    const tie = { cursor: 'old', windowStart: '2026-11-11T09:55:00.000Z', boundary: '2026-11-11T09:58:00+00:00' };
    const store = memoryStore({ initial: { klaviyo_new_event_state: { since: SINCE, checkpoint: '2026-11-11T09:50:00.000Z', recentIds: [], resumeFrom: tie.boundary, tie } } });
    const seen = stub({ replies: [{ status: 400, body: { errors: [{ detail: 'Invalid page cursor' }] } }, eventsPage({ ids: ['AFTER'], next: null, datetime: '2026-11-11T09:59:00+00:00' })] });
    const events = await pollNewEvents({ auth: AUTH, store, metricId: 'M1', profileId: undefined, now: Date.parse('2026-11-11T10:00:00Z') });
    expect(events.map(idOf)).toEqual(['AFTER']);
    expect(seen[1].searchParams.get('filter')).toContain('greater-or-equal(datetime,2026-11-11T09:58:01.000Z)');
    expect(seen[1].searchParams.get('page[cursor]')).toBeNull();
    expect(store.data.get('klaviyo_new_event_state')).not.toHaveProperty('tie');
  });

  test('an event at the whole second where the next look-back starts fires once', async () => {
    const seen = stub({ replies: [eventsPage({ ids: ['E1'], next: null, datetime: '2026-11-11T09:50:00+00:00' })] });
    const store = memoryStore({ initial: { klaviyo_new_event_state: { since: SINCE, checkpoint: '2026-11-11T09:50:00.500Z', recentIds: [] } } });
    const first = await pollNewEvents({ auth: AUTH, store, metricId: 'M1', profileId: undefined, now: Date.parse('2026-11-11T10:00:00.700Z') });
    const second = await pollNewEvents({ auth: AUTH, store, metricId: 'M1', profileId: undefined, now: Date.parse('2026-11-11T10:05:00.700Z') });
    expect(first.map(idOf)).toEqual(['E1']);
    expect(second).toEqual([]);
    expect(seen[1].searchParams.get('filter')).toContain('greater-or-equal(datetime,2026-11-11T09:50:00.000Z)');
  });

  test('a window of more than 2000 events fires them, reads to the end of the last second and resumes there', async () => {
    const pages = Array.from({ length: 12 }, (_, page) => eventsPage({ ids: Array.from({ length: 200 }, (_, index) => `E${page * 200 + index}`), next: `https://a.klaviyo.com/api/events?page%5Bcursor%5D=c${page + 1}`, datetime: `2026-11-11T09:${String(41 + page).padStart(2, '0')}:00+00:00` }));
    const seen = stub({ replies: pages });
    const initial = { since: SINCE, checkpoint: '2026-11-11T09:50:00.000Z', recentIds: ['OLD'] };
    const store = memoryStore({ initial: { klaviyo_new_event_state: initial } });
    const first = await pollNewEvents({ auth: AUTH, store, metricId: 'M1', profileId: undefined, now: Date.parse('2026-11-11T10:00:00Z') });
    expect(first).toHaveLength(2200);
    expect(seen).toHaveLength(11);
    expect(store.data.get('klaviyo_new_event_state')).toMatchObject({ checkpoint: '2026-11-11T09:50:00.000Z', resumeFrom: '2026-11-11T09:51:00+00:00', seen: expect.objectContaining({ E2000: Date.parse('2026-11-11T09:51:00Z'), E2199: Date.parse('2026-11-11T09:51:00Z') }) });
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    const next = stub({ replies: [eventsPage({ ids: ['E2199', 'E2200', 'E2201'], next: null, datetime: '2026-11-11T09:51:00+00:00' })] });
    const second = await pollNewEvents({ auth: AUTH, store, metricId: 'M1', profileId: undefined, now: Date.parse('2026-11-11T10:00:30Z') });
    expect(second.map((event) => event['id'])).toEqual(['E2200', 'E2201']);
    expect(next[0].searchParams.get('filter')).toContain('greater-or-equal(datetime,2026-11-11T09:51:00+00:00)');
    expect(store.data.get('klaviyo_new_event_state')).not.toHaveProperty('resumeFrom');
    expect(store.data.get('klaviyo_new_event_state')).not.toHaveProperty('floor');
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    const burstEnd = eventsPage({ ids: ['E2201', 'E2202'], next: null, datetime: '2026-11-11T09:51:00+00:00' });
    const late = eventsPage({ ids: ['LATE'], next: null, datetime: '2026-11-11T09:50:40+00:00' });
    const third = stub({ replies: [{ status: 200, body: { data: [...late.body.data, ...burstEnd.body.data], links: { next: null } } }] });
    const after = await pollNewEvents({ auth: AUTH, store, metricId: 'M1', profileId: undefined, now: Date.parse('2026-11-11T10:00:50Z') });
    expect(third[0].searchParams.get('filter')).toContain('greater-or-equal(datetime,2026-11-11T09:50:30.000Z)');
    expect(after.map((event) => event['id'])).toEqual(['LATE', 'E2202']);
  });

  test('2001 events in one second are all fired across two polls', async () => {
    const ids = Array.from({ length: 2001 }, (_, index) => `E${index}`);
    const pages = Array.from({ length: 11 }, (_, page) => eventsPage({ ids: ids.slice(page * 200, page * 200 + 200), next: page === 10 ? null : `https://a.klaviyo.com/api/events?page%5Bcursor%5D=c${page + 1}` }));
    stub({ replies: pages });
    const store = memoryStore({ initial: { klaviyo_new_event_state: { since: SINCE, checkpoint: '2026-11-11T09:50:00.000Z', recentIds: [] } } });
    const first = await pollNewEvents({ auth: AUTH, store, metricId: 'M1', profileId: undefined, now: Date.parse('2026-11-11T10:00:00Z') });
    expect(first).toHaveLength(2001);
  });

  test('more than 20000 events with one time are fired across polls from a saved page cursor, none twice', async () => {
    const pages = Array.from({ length: 100 }, (_, page) => eventsPage({ ids: Array.from({ length: 200 }, (_, index) => `E${page * 200 + index}`), next: `https://a.klaviyo.com/api/events?page%5Bcursor%5D=c${page + 1}` }));
    stub({ replies: pages });
    const store = memoryStore({ initial: { klaviyo_new_event_state: { since: SINCE, checkpoint: '2026-11-11T09:50:00.000Z', recentIds: [] } } });
    const first = await pollNewEvents({ auth: AUTH, store, metricId: 'M1', profileId: undefined, now: Date.parse('2026-11-11T10:00:00Z') });
    expect(first).toHaveLength(20000);
    expect(store.data.get('klaviyo_new_event_state')).toMatchObject({ tie: { cursor: 'c100' } });
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    const rest = eventsPage({ ids: ['E20000', 'E20001'], next: null });
    const later = eventsPage({ ids: ['NEXT'], next: null, datetime: '2026-11-11T09:59:00+00:00' });
    const second = stub({ replies: [{ status: 200, body: { data: [...rest.body.data, ...later.body.data], links: { next: null } } }] });
    const after = await pollNewEvents({ auth: AUTH, store, metricId: 'M1', profileId: undefined, now: Date.parse('2026-11-11T10:01:00Z') });
    expect(second[0].searchParams.get('page[cursor]')).toBe('c100');
    expect(after.map((event) => event['id'])).toEqual(['E20000', 'E20001', 'NEXT']);
    expect(store.data.get('klaviyo_new_event_state')).not.toHaveProperty('tie');
  });

  test('an event in the same second as the enable time still fires, since Klaviyo times have whole seconds', async () => {
    stub({ replies: [eventsPage({ ids: ['E1'], next: null, datetime: '2026-11-11T09:50:04+00:00' })] });
    const store = memoryStore({ initial: { klaviyo_new_event_state: { since: '2026-11-11T09:50:04.250Z', checkpoint: '2026-11-11T09:50:04.250Z', recentIds: [] } } });
    const items = await pollNewEvents({ auth: AUTH, store, metricId: 'M1', profileId: undefined, now: Date.parse('2026-11-11T09:51:00Z') });
    expect(items.map((event) => event['id'])).toEqual(['E1']);
  });

  test('a window never starts before the trigger start time, so old events are not paged again', async () => {
    const seen = stub({ replies: [eventsPage({ ids: [], next: null })] });
    const store = memoryStore({ initial: { klaviyo_new_event_state: { since: '2026-11-11T09:55:00.000Z', checkpoint: '2026-11-11T09:56:00.000Z', recentIds: [] } } });
    await pollNewEvents({ auth: AUTH, store, metricId: 'M1', profileId: undefined, now: Date.parse('2026-11-11T10:00:00Z') });
    expect(seen[0].searchParams.get('filter')).toContain('greater-or-equal(datetime,2026-11-11T09:55:00.000Z)');
  });

  test('a burst that ends on a future-dated event neither skips late events nor fires twice afterwards', async () => {
    const future = '2026-11-11T12:00:00+00:00';
    const first = stub({ replies: [eventsPage({ ids: ['F1', 'F2'], next: null, datetime: future })] });
    const store = memoryStore({ initial: { klaviyo_new_event_state: { since: SINCE, checkpoint: '2026-11-11T09:58:00.000Z', resumeFrom: future, seen: { F1: Date.parse(future) }, recentIds: [] } } });
    const resumed = await pollNewEvents({ auth: AUTH, store, metricId: 'M1', profileId: undefined, now: Date.parse('2026-11-11T10:00:00Z') });
    expect(first[0].searchParams.get('filter')).toContain(`greater-or-equal(datetime,${future})`);
    expect(resumed.map((event) => event['id'])).toEqual(['F2']);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    const lateEvent = eventsPage({ ids: ['LATE'], next: null, datetime: '2026-11-11T09:59:00+00:00' });
    const futures = eventsPage({ ids: ['F1', 'F2'], next: null, datetime: future });
    const next = stub({ replies: [{ status: 200, body: { data: [...lateEvent.body.data, ...futures.body.data], links: { next: null } } }] });
    const after = await pollNewEvents({ auth: AUTH, store, metricId: 'M1', profileId: undefined, now: Date.parse('2026-11-11T10:01:00Z') });
    expect(next[0].searchParams.get('filter')).toContain('greater-or-equal(datetime,2026-11-11T09:50:00.000Z)');
    expect(after.map((event) => event['id'])).toEqual(['LATE']);
  });

  test('more than 5000 seen events keep the newest 5000 and a floor, so the store stays small and nothing fires twice', async () => {
    const pages = Array.from({ length: 6 }, (_, minute) => eventsPage({ ids: Array.from({ length: 1000 }, (_, index) => `E${minute * 1000 + index}`), next: null, datetime: `2026-11-11T09:5${minute}:00+00:00` }));
    const all = { status: 200, body: { data: pages.flatMap((page) => page.body.data), links: { next: null } } };
    stub({ replies: [all] });
    const store = memoryStore({ initial: { klaviyo_new_event_state: { since: SINCE, checkpoint: '2026-11-11T09:58:00.000Z', recentIds: [] } } });
    expect(await pollNewEvents({ auth: AUTH, store, metricId: 'M1', profileId: undefined, now: Date.parse('2026-11-11T09:59:00Z') })).toHaveLength(6000);
    const state = await store.get<{ seen: Record<string, number>; floor: string }>('klaviyo_new_event_state');
    expect(Object.keys(state?.seen ?? {})).toHaveLength(5000);
    expect(state?.floor).toBe('2026-11-11T09:51:00.000Z');
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    const again = stub({ replies: [{ status: 200, body: { data: pages.slice(1).flatMap((page) => page.body.data), links: { next: null } } }] });
    expect(await pollNewEvents({ auth: AUTH, store, metricId: 'M1', profileId: undefined, now: Date.parse('2026-11-11T09:59:30Z') })).toEqual([]);
    expect(again[0].searchParams.get('filter')).toContain('greater-or-equal(datetime,2026-11-11T09:51:00.000Z)');
  });

  test('more than 5000 events in one second keep the seen set under the store limit and never fire twice', async () => {
    const ids = Array.from({ length: 6000 }, (_, index) => `E${index}`);
    const tied = eventsPage({ ids, next: null, datetime: '2026-11-11T09:59:00+00:00' });
    stub({ replies: [tied] });
    const store = memoryStore({ initial: { klaviyo_new_event_state: { since: SINCE, checkpoint: '2026-11-11T09:58:00.000Z', recentIds: [] } } });
    expect(await pollNewEvents({ auth: AUTH, store, metricId: 'M1', profileId: undefined, now: Date.parse('2026-11-11T09:59:30Z') })).toHaveLength(6000);
    const state = store.data.get('klaviyo_new_event_state');
    expect(Buffer.byteLength(JSON.stringify(state))).toBeLessThan(512 * 1024);
    expect(state).toMatchObject({ floor: '2026-11-11T09:59:01.000Z' });
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    const again = stub({ replies: [eventsPage({ ids: [], next: null })] });
    expect(await pollNewEvents({ auth: AUTH, store, metricId: 'M1', profileId: undefined, now: Date.parse('2026-11-11T10:00:00Z') })).toEqual([]);
    expect(again[0].searchParams.get('filter')).toContain('greater-or-equal(datetime,2026-11-11T09:59:01.000Z)');
  });

  test('onDisable keeps the checkpoint so a republish does not skip events', async () => {
    const initial = { since: SINCE, checkpoint: '2026-11-11T09:50:00.000Z', recentIds: ['E1'] };
    const store = memoryStore({ initial: { klaviyo_new_event_state: initial } });
    await newEventTrigger.onDisable({ ...createMockPollingTriggerContext({ propsValue: { metric_id: 'M1' } }), auth: AUTH, store });
    expect(store.data.get('klaviyo_new_event_state')).toEqual(initial);
  });

  test('qa: a first poll without state only stores a checkpoint and fires nothing', async () => {
    const seen = stub({ replies: [eventsPage({ ids: ['E1'], next: null })] });
    const store = memoryStore({ initial: {} });
    expect(await pollNewEvents({ auth: AUTH, store, metricId: 'M1', profileId: undefined, now: Date.parse('2026-11-11T10:00:00Z') })).toEqual([]);
    expect(seen).toHaveLength(0);
    expect(store.data.get('klaviyo_new_event_state')).toEqual({ since: '2026-11-11T10:00:00.000Z', checkpoint: '2026-11-11T10:00:00.000Z', recentIds: [] });
  });

  test('first poll after enable skips events from before enable and returns later ones', async () => {
    const enabledAt = '2026-11-11T10:00:00.000Z';
    stub({
      replies: [
        {
          status: 200,
          body: {
            data: [
              { type: 'event', id: 'BEFORE', attributes: { datetime: '2026-11-11T09:55:00+00:00', timestamp: 1, uuid: 'b', event_properties: {} }, relationships: {} },
              { type: 'event', id: 'AFTER', attributes: { datetime: '2026-11-11T10:01:00+00:00', timestamp: 2, uuid: 'a', event_properties: {} }, relationships: {} },
            ],
            links: { next: null },
          },
        },
      ],
    });
    const store = memoryStore({ initial: {} });
    const context = { ...createMockPollingTriggerContext({ propsValue: { metric_id: 'M1', profile_id: undefined } }), auth: AUTH, store };
    vi.useFakeTimers({ now: Date.parse(enabledAt), toFake: ['Date'] });
    await newEventTrigger.onEnable(context);
    vi.useRealTimers();
    const items = await pollNewEvents({ auth: AUTH, store, metricId: 'M1', profileId: undefined, now: Date.parse('2026-11-11T10:05:00Z') });
    expect(items.map((item) => item['id'])).toEqual(['AFTER']);
  });

  test('since stays at the enable time across polls', async () => {
    stub({ replies: [eventsPage({ ids: ['E1'], next: null, datetime: '2026-11-11T10:02:00+00:00' })] });
    const store = memoryStore({ initial: { klaviyo_new_event_state: { since: '2026-11-11T10:00:00.000Z', checkpoint: '2026-11-11T10:00:00.000Z', recentIds: [] } } });
    await pollNewEvents({ auth: AUTH, store, metricId: 'M1', profileId: undefined, now: Date.parse('2026-11-11T10:05:00Z') });
    await pollNewEvents({ auth: AUTH, store, metricId: 'M1', profileId: undefined, now: Date.parse('2026-11-11T10:10:00Z') });
    expect(store.data.get('klaviyo_new_event_state')).toMatchObject({ since: '2026-11-11T10:00:00.000Z', checkpoint: '2026-11-11T10:10:00.000Z' });
  });

  test('republish keeps the existing state', async () => {
    const existing = { since: '2026-11-11T08:00:00.000Z', checkpoint: '2026-11-11T09:00:00.000Z', recentIds: ['E1'] };
    const store = memoryStore({ initial: { klaviyo_new_event_state: existing } });
    const context = { ...createMockPollingTriggerContext({ propsValue: { metric_id: 'M1', profile_id: undefined } }), auth: AUTH, store, isRepublish: true };
    await newEventTrigger.onEnable(context);
    expect(store.data.get('klaviyo_new_event_state')).toEqual(existing);
  });

  test('test() returns the latest events and writes no state', async () => {
    const seen = stub({ replies: [eventsPage({ ids: ['E9'], next: null })] });
    const store = memoryStore({ initial: {} });
    const context = { ...createMockPollingTriggerContext({ propsValue: { metric_id: 'M1', profile_id: undefined } }), auth: AUTH, store };
    const items = await newEventTrigger.test(context);
    expect(items).toHaveLength(1);
    expect(seen[0].searchParams.get('sort')).toBe('-datetime');
    expect(store.data.size).toBe(0);
  });
});

const SINCE = '2026-11-11T08:00:00.000Z';

const AUTH: { type: AppConnectionType.SECRET_TEXT; secret_text: string } = { type: AppConnectionType.SECRET_TEXT, secret_text: 'pk_test' };

type Reply = { status: number; body: unknown };
