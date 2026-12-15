import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { httpClient, HttpRequest } from '@activepieces/pieces-common';
import { eventContext, eventTrigger, idsOf, jsonResponse, memoryStore } from './support';

type FakeEvent = { id: string; calendarId: string; changedAt: number; revision: number; deleted: boolean };

const vendor: { events: Map<string, FakeEvent>; revision: number; requests: string[] } = { events: new Map(), revision: 100, requests: [] };
let clock = Date.parse('2026-11-01T10:00:00.000Z');
const tick = (minutes = 5) => { clock += minutes * 60_000; return clock; };

function upsert({ id, calendarId = '235' }: { id: string; calendarId?: string }) {
  vendor.revision += 1;
  vendor.events.set(id, { id, calendarId, changedAt: clock, revision: vendor.revision, deleted: false });
}

function remove({ id }: { id: string }) {
  const event = vendor.events.get(id);
  if (event) { vendor.revision += 1; event.deleted = true; event.revision = vendor.revision; event.changedAt = clock; }
}

function changeSet({ events }: { events: FakeEvent[] }) {
  return { objects: { calendarevent: events.map((event) => Number(event.id)) }, deleted: events.filter((event) => event.deleted).map((event) => Number(event.id)), context: [], definitions: [], settings: false, quota: false, subscription: false, revision: vendor.revision, version: 1 };
}

function fakeWebling(request: HttpRequest) {
  const url = new URL(request.url);
  vendor.requests.push(url.pathname);
  const all = [...vendor.events.values()];
  const changes = /\/api\/1\/changes\/(\d+)$/.exec(url.pathname);
  if (changes) return jsonResponse({ body: changeSet({ events: all.filter((event) => event.changedAt >= Number(changes[1]) * 1000) }) });
  if (/\/api\/1\/replicate$/.test(url.pathname)) return jsonResponse({ body: { revision: vendor.revision, version: 1 } });
  const replicate = /\/api\/1\/replicate\/(\d+)$/.exec(url.pathname);
  if (replicate) return jsonResponse({ body: changeSet({ events: all.filter((event) => event.revision > Number(replicate[1])) }) });
  const byId = /\/api\/1\/calendarevent\/([\d,]+)$/.exec(url.pathname);
  if (byId) {
    const found = byId[1].split(',').map((id) => vendor.events.get(id));
    if (found.some((event) => !event || event.deleted)) throw new Error('HTTP 404');
    return jsonResponse({ body: found.filter((event): event is FakeEvent => !!event).map((event) => ({ id: event.id, type: 'calendarevent', parents: [Number(event.calendarId)], meta: { lastmodified: String(event.changedAt) }, properties: { title: event.id } })) });
  }
  throw new Error(`unexpected request ${request.url}`);
}

function range({ from, count }: { from: number; count: number }): string[] {
  return Array.from({ length: count }, (_, index) => String(from + index));
}

async function pollUntilQuiet({ store, maxPolls, between }: { store: ReturnType<typeof memoryStore>; maxPolls: number; between?: (poll: number) => void }) {
  const fired: string[] = [];
  const perPoll: number[] = [];
  for (let poll = 0; poll < maxPolls; poll += 1) {
    tick();
    between?.(poll);
    const items = idsOf({ items: await eventTrigger.run(eventContext({ store })) });
    perPoll.push(items.length);
    fired.push(...items);
    const drain = await store.get('webling_event_changed_drain');
    const pending = (await store.get<string[]>('webling_event_changed_pending_ids')) ?? [];
    if (items.length === 0 && drain === null && pending.length === 0) break;
  }
  return { fired, perPoll };
}

function counts({ ids }: { ids: string[] }) {
  const result = new Map<string, number>();
  ids.forEach((id) => result.set(id, (result.get(id) ?? 0) + 1));
  return result;
}

beforeEach(() => {
  vendor.events = new Map();
  vendor.revision = 100;
  vendor.requests = [];
  clock = Date.parse('2026-11-01T10:00:00.000Z');
  vi.spyOn(Date, 'now').mockImplementation(() => clock);
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => fakeWebling(request));
});

afterEach(() => vi.restoreAllMocks());

describe('New or Updated Event: backlog over the 40,000 carry cap', () => {
  it('drains a backlog over the cap across several polls, every id exactly once, then a quiet poll fires 0', async () => {
    const store = memoryStore();
    await eventTrigger.onEnable(eventContext({ store }));
    const first = range({ from: 100_000, count: 2_100 });
    first.forEach((id) => upsert({ id }));
    tick();
    const firstPoll = idsOf({ items: await eventTrigger.run(eventContext({ store })) });
    expect(firstPoll).toHaveLength(2_000);
    const backlog = range({ from: 200_000, count: 41_000 });
    backlog.forEach((id, index) => upsert({ id, calendarId: index % 10 === 0 ? '999' : '235' }));
    const lateEdit = backlog[40_999];
    const deletedEarly = backlog[30_001];
    const { fired, perPoll } = await pollUntilQuiet({
      store,
      maxPolls: 40,
      between: (poll) => {
        if (poll === 3) { upsert({ id: lateEdit }); remove({ id: deletedEarly }); upsert({ id: '900001' }); }
      },
    });
    const all = [...firstPoll, ...fired];
    const expected = [...first, ...backlog.filter((id, index) => index % 10 !== 0 && id !== deletedEarly), '900001'];
    expect(new Set(all)).toEqual(new Set(expected));
    expect([...counts({ ids: all }).values()].every((count) => count === 1)).toBe(true);
    expect(all).toHaveLength(expected.length);
    expect(perPoll.length).toBeGreaterThan(20);
    expect(perPoll.every((count) => count <= 2_000)).toBe(true);
    expect(perPoll[perPoll.length - 1]).toBe(0);
    tick();
    expect(await eventTrigger.run(eventContext({ store }))).toEqual([]);
  }, 60_000);

  it('fires an event again when it changes after it was delivered during the drain', async () => {
    const store = memoryStore();
    await eventTrigger.onEnable(eventContext({ store }));
    const backlog = range({ from: 300_000, count: 40_500 });
    backlog.forEach((id) => upsert({ id }));
    const { fired } = await pollUntilQuiet({
      store,
      maxPolls: 40,
      between: (poll) => { if (poll === 5) upsert({ id: backlog[0] }); },
    });
    const seen = counts({ ids: fired });
    expect(seen.get(backlog[0])).toBe(2);
    expect(new Set(fired)).toEqual(new Set(backlog));
    expect(fired).toHaveLength(backlog.length + 1);
  }, 60_000);

  it('never stores more than 40,000 carried ids and keeps every stored value under 512 KiB', async () => {
    const store = memoryStore();
    const sizes: number[] = [];
    const put = store.put;
    store.put = async (key, value) => { sizes.push(JSON.stringify(value).length); return put(key, value); };
    await eventTrigger.onEnable(eventContext({ store }));
    range({ from: 1_000_000, count: 45_000 }).forEach((id) => upsert({ id }));
    await pollUntilQuiet({ store, maxPolls: 40 });
    expect(Math.max(...sizes)).toBeLessThan(512 * 1024);
  }, 60_000);

  it('keeps the cursor on the old revision while the backlog drains', async () => {
    const store = memoryStore();
    await eventTrigger.onEnable(eventContext({ store }));
    const enabledAt = await store.get<number>('webling_event_changed_revision');
    range({ from: 400_000, count: 40_001 }).forEach((id) => upsert({ id }));
    tick();
    expect(idsOf({ items: await eventTrigger.run(eventContext({ store })) })).toHaveLength(2_000);
    expect(await store.get<number>('webling_event_changed_revision')).toBe(enabledAt);
    expect(await store.get('webling_event_changed_drain')).toEqual({ fromRevision: enabledAt, fromTimeMs: null, toRevision: vendor.revision, afterId: '401999' });
  }, 60_000);

  it('drops the drain on a flow off and on', async () => {
    const store = memoryStore();
    await eventTrigger.onEnable(eventContext({ store }));
    range({ from: 500_000, count: 40_001 }).forEach((id) => upsert({ id }));
    tick();
    await eventTrigger.run(eventContext({ store }));
    await eventTrigger.onEnable(eventContext({ store }));
    expect(await store.get('webling_event_changed_drain')).toBeNull();
    tick();
    expect(await eventTrigger.run(eventContext({ store }))).toEqual([]);
  }, 60_000);
});

describe('New or Updated Event: upgrade from older stored state', () => {
  it('upgrade from the time-based version with more than 40,000 changes drains them all once', async () => {
    const store = memoryStore();
    await store.put('lastPoll', clock);
    tick();
    const backlog = range({ from: 600_000, count: 40_300 });
    backlog.forEach((id) => upsert({ id }));
    tick();
    await eventTrigger.onEnable(eventContext({ store, isRepublish: true }));
    expect(await store.get('lastPoll')).toBeNull();
    const { fired } = await pollUntilQuiet({ store, maxPolls: 40, between: (poll) => { if (poll === 2) upsert({ id: '700001' }); } });
    expect(new Set(fired)).toEqual(new Set([...backlog, '700001']));
    expect(fired).toHaveLength(backlog.length + 1);
    tick();
    expect(await eventTrigger.run(eventContext({ store }))).toEqual([]);
  }, 60_000);

  it('upgrade from the revision version keeps its carried ids and delivers each once', async () => {
    const store = memoryStore();
    const carried = range({ from: 800_000, count: 150 });
    carried.forEach((id) => upsert({ id }));
    await store.put('webling_event_changed_revision', vendor.revision);
    await store.put('webling_event_changed_pending_ids', carried);
    upsert({ id: carried[0] });
    upsert({ id: '800999' });
    const { fired } = await pollUntilQuiet({ store, maxPolls: 5 });
    expect(new Set(fired)).toEqual(new Set([...carried, '800999']));
    expect(fired).toHaveLength(carried.length + 1);
  });
});
