import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError, httpClient, HttpRequest } from '@activepieces/pieces-common';
import { dataContext, dataTrigger, eventContext, eventTrigger, idsOf, jsonResponse, memoryStore } from './support';

type FakeEvent = { id: string; calendarId: string; changedAt: number; revision: number; deleted: boolean };

type FakeMember = { id: string; changedAt: number; revision: number };
const vendor: { events: FakeEvent[]; members: FakeMember[]; changesSince: string[]; listRequests: string[]; replicateSince: string[]; eventRequests: number; revision: number } = { events: [], members: [], changesSince: [], listRequests: [], replicateSince: [], eventRequests: 0, revision: 100 };
const nextRevision = () => { vendor.revision += 1; return vendor.revision; };
let clock = Date.parse('2026-11-01T10:00:00.000Z');
const tick = (minutes = 5) => { clock += minutes * 60_000; return clock; };

function naive({ ms }: { ms: number }) {
  return new Date(ms + 3_600_000).toISOString().slice(0, 19).replace('T', ' ');
}

function addEvent({ id, calendarId = '235' }: { id: string; calendarId?: string }) {
  vendor.events.push({ id, calendarId, changedAt: tick(1), revision: nextRevision(), deleted: false });
}

function editEvent({ id }: { id: string }) {
  const event = vendor.events.find((candidate) => candidate.id === id);
  if (event) { event.changedAt = tick(1); event.revision = nextRevision(); }
}

function deleteEvent({ id }: { id: string }) {
  const event = vendor.events.find((candidate) => candidate.id === id);
  if (event) { event.deleted = true; event.changedAt = tick(1); event.revision = nextRevision(); }
}

function toWebling({ event }: { event: FakeEvent }) {
  return { id: event.id, type: 'calendarevent', parents: [Number(event.calendarId)], meta: { lastmodified: naive({ ms: event.changedAt }) }, properties: { title: event.id } };
}

function respond({ status, body }: { status: number; body: unknown }) {
  if (status !== 200) throw new HttpError({}, { status, responseBody: body });
  return jsonResponse({ body });
}

function changeSet({ events, members }: { events: FakeEvent[]; members: { id: string }[] }) {
  const objects: Record<string, number[]> = {};
  if (events.length > 0) objects['calendarevent'] = events.map((event) => Number(event.id));
  if (members.length > 0) objects['member'] = members.map((member) => Number(member.id));
  return { objects, deleted: events.filter((event) => event.deleted).map((event) => Number(event.id)), context: [], definitions: [], settings: false, quota: false, subscription: false, revision: vendor.revision, version: 1 };
}

function fakeWebling(request: HttpRequest) {
  const url = new URL(request.url);
  const changes = /\/api\/1\/changes\/(\d+)$/.exec(url.pathname);
  if (changes) {
    vendor.changesSince.push(changes[1]);
    const sinceMs = Number(changes[1]) * 1000;
    return respond({ status: 200, body: changeSet({ events: vendor.events.filter((event) => event.changedAt >= sinceMs), members: vendor.members.filter((member) => member.changedAt >= sinceMs) }) });
  }
  if (/\/api\/1\/replicate$/.test(url.pathname)) {
    return respond({ status: 200, body: { revision: vendor.revision, version: 1 } });
  }
  const replicate = /\/api\/1\/replicate\/(\d+)$/.exec(url.pathname);
  if (replicate) {
    vendor.replicateSince.push(replicate[1]);
    const since = Number(replicate[1]);
    return respond({ status: 200, body: changeSet({ events: vendor.events.filter((event) => event.revision > since), members: vendor.members.filter((member) => member.revision > since) }) });
  }
  if (url.pathname === '/api/1/calendarevent') {
    vendor.listRequests.push(url.search);
    const calendarId = /\$parents\.\$id=(\d+)/.exec(decodeURIComponent(url.search))?.[1];
    return respond({ status: 200, body: vendor.events.filter((event) => !event.deleted && event.calendarId === calendarId).map((event) => toWebling({ event })) });
  }
  const byId = /\/api\/1\/calendarevent\/([\d,]+)$/.exec(url.pathname);
  if (byId) {
    vendor.eventRequests += 1;
    const found = byId[1].split(',').map((id) => vendor.events.find((event) => event.id === id));
    if (found.some((event) => !event || event.deleted)) return respond({ status: 404, body: {} });
    return respond({ status: 200, body: found.filter((event): event is FakeEvent => !!event).map((event) => toWebling({ event })) });
  }
  throw new Error(`unexpected request ${request.url}`);
}

const ids = (items: unknown[]) => idsOf({ items });

beforeEach(() => {
  vendor.events = [];
  vendor.members = [];
  vendor.changesSince = [];
  vendor.listRequests = [];
  vendor.eventRequests = 0;
  vendor.replicateSince = [];
  vendor.revision = 100;
  clock = Date.parse('2026-11-01T10:00:00.000Z');
  vi.spyOn(Date, 'now').mockImplementation(() => clock);
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => fakeWebling(request));
});

afterEach(() => vi.restoreAllMocks());

describe('New or Updated Event behaviour', () => {
  it('fires once per change across polls, never for events from before enable', async () => {
    addEvent({ id: '1' });
    tick();
    const store = memoryStore();
    await eventTrigger.onEnable(eventContext({ store }));
    tick();
    expect(await eventTrigger.run(eventContext({ store }))).toEqual([]);
    expect(vendor.eventRequests).toBe(0);
    addEvent({ id: '2' });
    tick();
    expect(ids(await eventTrigger.run(eventContext({ store })))).toEqual(['2']);
    tick();
    expect(await eventTrigger.run(eventContext({ store }))).toEqual([]);
    editEvent({ id: '1' });
    tick();
    expect(ids(await eventTrigger.run(eventContext({ store })))).toEqual(['1']);
  });

  it('asks Webling for the changes after the revision stored at enable', async () => {
    const store = memoryStore();
    await eventTrigger.onEnable(eventContext({ store }));
    addEvent({ id: '9' });
    tick();
    await eventTrigger.run(eventContext({ store }));
    tick();
    await eventTrigger.run(eventContext({ store }));
    expect(vendor.replicateSince).toEqual(['100', '101']);
  });

  it('test() lists the calendar events without a time window and keeps no cursor', async () => {
    const store = memoryStore();
    await eventTrigger.test(eventContext({ store }));
    expect(vendor.changesSince).toEqual([]);
    expect(vendor.replicateSince).toEqual([]);
    expect(vendor.listRequests).toHaveLength(1);
    expect(decodeURIComponent(vendor.listRequests[0])).toContain('$parents.$id=235');
    expect(await store.get('webling_event_changed_revision')).toBeNull();
  });

  it('test() returns events last changed more than 7 days ago', async () => {
    addEvent({ id: '1' });
    tick(30 * 24 * 60);
    expect(ids(await eventTrigger.test(eventContext({ store: memoryStore() })))).toEqual(['1']);
  });

  it('test() returns at most the 5 newest events of the selected calendar', async () => {
    for (const id of ['1', '2', '3', '4', '5', '6', '7']) addEvent({ id });
    addEvent({ id: '8', calendarId: '999' });
    deleteEvent({ id: '7' });
    expect(ids(await eventTrigger.test(eventContext({ store: memoryStore() })))).toEqual(['6', '5', '4', '3', '2']);
  });

  it('sampleData has the keys of a real Webling event', () => {
    expect(Object.keys(eventTrigger.sampleData ?? {}).sort()).toEqual(['children', 'id', 'links', 'meta', 'parents', 'properties', 'readonly', 'type']);
  });

  it('starts from the current revision when no revision is stored, emitting nothing', async () => {
    const store = memoryStore();
    await store.put('lastPoll', clock - 60_000);
    addEvent({ id: '3' });
    expect(await eventTrigger.run(eventContext({ store }))).toEqual([]);
    addEvent({ id: '4' });
    expect(ids(await eventTrigger.run(eventContext({ store })))).toEqual(['4']);
  });

  it('resets to the current revision without replay when Webling answers revision -1', async () => {
    const store = memoryStore();
    await eventTrigger.onEnable(eventContext({ store }));
    addEvent({ id: '5' });
    vi.spyOn(httpClient, 'sendRequest').mockImplementationOnce(async () => respond({ status: 200, body: { objects: {}, deleted: [], revision: -1 } }));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(await eventTrigger.run(eventContext({ store }))).toEqual([]);
    expect(await store.get('webling_event_changed_revision')).toBe(vendor.revision);
    addEvent({ id: '6' });
    expect(ids(await eventTrigger.run(eventContext({ store })))).toEqual(['6']);
  });

  it('keeps the cursor when the event fetch fails, and emits next time', async () => {
    const store = memoryStore();
    await eventTrigger.onEnable(eventContext({ store }));
    addEvent({ id: '8' });
    const spy = vi.mocked(httpClient.sendRequest);
    spy.mockImplementationOnce(async (request) => fakeWebling(request)).mockImplementationOnce(async () => respond({ status: 500, body: {} }));
    await expect(eventTrigger.run(eventContext({ store }))).rejects.toThrow();
    expect(ids(await eventTrigger.run(eventContext({ store })))).toEqual(['8']);
  });

  it('onDisable keeps the stored revision in every case', async () => {
    const store = memoryStore();
    await eventTrigger.onEnable(eventContext({ store }));
    await eventTrigger.onDisable(eventContext({ store, isRepublish: true }));
    expect(await store.get('webling_event_changed_revision')).toBe(100);
    await eventTrigger.onDisable(eventContext({ store }));
    expect(await store.get('webling_event_changed_revision')).toBe(100);
  });

  it('takes the current revision on a flow off and on (isRepublish undefined) and replays nothing from the off period', async () => {
    const store = memoryStore();
    await eventTrigger.onEnable(eventContext({ store }));
    await eventTrigger.onDisable(eventContext({ store }));
    addEvent({ id: '20' });
    tick();
    await eventTrigger.onEnable(eventContext({ store }));
    tick();
    expect(await eventTrigger.run(eventContext({ store }))).toEqual([]);
    addEvent({ id: '21' });
    tick();
    expect(ids(await eventTrigger.run(eventContext({ store })))).toEqual(['21']);
  });

  it('takes the current revision on a republish with changed input (isRepublish false)', async () => {
    const store = memoryStore();
    await eventTrigger.onEnable(eventContext({ store }));
    addEvent({ id: '30' });
    tick();
    await eventTrigger.onDisable(eventContext({ store, isRepublish: false }));
    await eventTrigger.onEnable(eventContext({ store, isRepublish: false }));
    tick();
    expect(await eventTrigger.run(eventContext({ store }))).toEqual([]);
  });

  it('skips deleted events and events of other calendars', async () => {
    addEvent({ id: '1' });
    const store = memoryStore();
    await eventTrigger.onEnable(eventContext({ store }));
    addEvent({ id: '2' });
    addEvent({ id: '3', calendarId: '999' });
    deleteEvent({ id: '1' });
    tick();
    expect(ids(await eventTrigger.run(eventContext({ store })))).toEqual(['2']);
  });

  it('fetches more than 100 changed events in chunks', async () => {
    const store = memoryStore();
    await eventTrigger.onEnable(eventContext({ store }));
    const burst = Array.from({ length: 105 }, (_, index) => String(1000 + index));
    burst.forEach((id) => addEvent({ id }));
    tick();
    const fired = ids(await eventTrigger.run(eventContext({ store })));
    expect(new Set(fired)).toEqual(new Set(burst));
    expect(fired).toHaveLength(105);
    expect(vendor.eventRequests).toBe(2);
  });

  it('reads at most 2000 changed events per poll and carries the rest to the next poll', async () => {
    const store = memoryStore();
    await eventTrigger.onEnable(eventContext({ store }));
    const burst = Array.from({ length: 2100 }, (_, index) => String(10000 + index));
    burst.forEach((id) => addEvent({ id }));
    tick();
    const first = ids(await eventTrigger.run(eventContext({ store })));
    expect(first).toHaveLength(2000);
    expect(vendor.eventRequests).toBe(20);
    deleteEvent({ id: burst[2099] });
    tick();
    const second = ids(await eventTrigger.run(eventContext({ store })));
    expect(second).toHaveLength(99);
    expect(new Set([...first, ...second])).toEqual(new Set(burst.slice(0, 2099)));
    tick();
    expect(await eventTrigger.run(eventContext({ store }))).toEqual([]);
  });

  it('fails loudly instead of saving an invalid revision', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockImplementationOnce(async () => jsonResponse({ body: { revision: -1, version: 1 } }));
    await expect(eventTrigger.onEnable(eventContext({ store: memoryStore() }))).rejects.toThrow('valid change revision');
  });

  it('accepts a revision Webling sends as a numeric string', async () => {
    const store = memoryStore();
    vi.spyOn(httpClient, 'sendRequest').mockImplementationOnce(async () => jsonResponse({ body: { revision: '4759', version: 1 } }));
    await eventTrigger.onEnable(eventContext({ store }));
    expect(await store.get('webling_event_changed_revision')).toBe(4759);
  });

  it('on upgrade, carries more than 40000 changed events as a drain instead of skipping any', async () => {
    const store = memoryStore();
    await store.put('lastPoll', clock);
    tick();
    const changedAt = tick(1);
    for (let index = 0; index < 40_001; index += 1) {
      vendor.events.push({ id: String(1_000_000 + index), calendarId: '9013', changedAt, revision: nextRevision(), deleted: false });
    }
    await eventTrigger.onEnable(eventContext({ store, isRepublish: true }));
    expect(await store.get<string[]>('webling_event_changed_pending_ids')).toEqual([]);
    expect(await store.get('webling_event_changed_drain')).toEqual({ fromRevision: null, fromTimeMs: Date.parse('2026-11-01T10:00:00.000Z'), toRevision: vendor.revision, afterId: null });
  });

  it('on upgrade, reads at most the last 7 days of changes', async () => {
    const store = memoryStore();
    await store.put('lastPoll', clock - 30 * 24 * 60 * 60 * 1000);
    await eventTrigger.onEnable(eventContext({ store, isRepublish: true }));
    expect(vendor.changesSince).toEqual([String(Math.floor((clock - 7 * 24 * 60 * 60 * 1000) / 1000))]);
  });

  it('turning an old flow back on after the upgrade does not replay the time it was off', async () => {
    const store = memoryStore();
    await store.put('lastPoll', clock);
    tick();
    addEvent({ id: '1' });
    tick();
    await eventTrigger.onEnable(eventContext({ store }));
    expect(await store.get('lastPoll')).toBeNull();
    expect(vendor.changesSince).toEqual([]);
    tick();
    expect(await eventTrigger.run(eventContext({ store }))).toEqual([]);
  });

  it('stops fetching after 30 s and carries the rest to the next poll', async () => {
    const store = memoryStore();
    await eventTrigger.onEnable(eventContext({ store }));
    Array.from({ length: 300 }, (_, index) => String(30000 + index)).forEach((id) => addEvent({ id }));
    tick();
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
      if (request.url.includes('/calendarevent/')) clock += 20_000;
      return fakeWebling(request);
    });
    expect(await eventTrigger.run(eventContext({ store }))).toHaveLength(200);
    expect(await eventTrigger.run(eventContext({ store }))).toHaveLength(100);
  });

  it('fails a poll whose revision is missing without moving the cursor', async () => {
    const store = memoryStore();
    await eventTrigger.onEnable(eventContext({ store }));
    vi.spyOn(httpClient, 'sendRequest').mockImplementationOnce(async () => jsonResponse({ body: { objects: {}, deleted: [], revision: null } }));
    await expect(eventTrigger.run(eventContext({ store }))).rejects.toThrow('valid change revision');
    expect(await store.get('webling_event_changed_revision')).toBe(vendor.revision);
  });

  it('a publish with changed input after the upgrade does not replay the old window', async () => {
    const store = memoryStore();
    await store.put('lastPoll', clock);
    tick();
    addEvent({ id: '1' });
    tick();
    await eventTrigger.onEnable(eventContext({ store, isRepublish: false }));
    expect(await store.get('lastPoll')).toBeNull();
    tick();
    expect(await eventTrigger.run(eventContext({ store }))).toEqual([]);
  });

  it('drops carried events when the trigger is turned off and on', async () => {
    const store = memoryStore();
    await eventTrigger.onEnable(eventContext({ store }));
    Array.from({ length: 2001 }, (_, index) => String(20000 + index)).forEach((id) => addEvent({ id }));
    tick();
    expect(await eventTrigger.run(eventContext({ store }))).toHaveLength(2000);
    await eventTrigger.onEnable(eventContext({ store }));
    tick();
    expect(await eventTrigger.run(eventContext({ store }))).toEqual([]);
  });

  it('on upgrade from the time-based version, emits the events changed since its last poll once', async () => {
    const store = memoryStore();
    addEvent({ id: '1' });
    tick();
    await store.put('lastPoll', clock);
    tick();
    addEvent({ id: '2' });
    tick();
    await eventTrigger.onEnable(eventContext({ store, isRepublish: true }));
    expect(await store.get('lastPoll')).toBeNull();
    tick();
    expect(ids(await eventTrigger.run(eventContext({ store })))).toEqual(['2']);
    tick();
    expect(await eventTrigger.run(eventContext({ store }))).toEqual([]);
  });

  it('loses nothing and repeats nothing across a republish', async () => {
    const store = memoryStore();
    await eventTrigger.onEnable(eventContext({ store }));
    addEvent({ id: '7' });
    await eventTrigger.onDisable(eventContext({ store, isRepublish: true }));
    await eventTrigger.onEnable(eventContext({ store, isRepublish: true }));
    tick();
    expect(ids(await eventTrigger.run(eventContext({ store })))).toEqual(['7']);
    tick();
    expect(await eventTrigger.run(eventContext({ store }))).toEqual([]);
  });

  it('loses no carried id when the revision write fails after the pending write', async () => {
    const store = memoryStore();
    await eventTrigger.onEnable(eventContext({ store }));
    addEvent({ id: '30' });
    await store.put('webling_event_changed_revision', vendor.revision);
    await store.put('webling_event_changed_pending_ids', ['30']);
    addEvent({ id: '31' });
    let failRevisionWrite = true;
    const flaky = {
      ...store,
      put: async <T>(key: string, value: T) => {
        if (key === 'webling_event_changed_revision' && failRevisionWrite) {
          failRevisionWrite = false;
          throw new Error('store unavailable');
        }
        return await store.put(key, value);
      },
    };
    await expect(eventTrigger.run(eventContext({ store: flaky }))).rejects.toThrow('store unavailable');
    expect(ids(await eventTrigger.run(eventContext({ store }))).sort()).toEqual(['30', '31']);
    expect(await eventTrigger.run(eventContext({ store }))).toEqual([]);
  });

  it('clears carried ids on a revision -1 reset so a deleted carried event does not block later polls', async () => {
    const store = memoryStore();
    await eventTrigger.onEnable(eventContext({ store }));
    addEvent({ id: '40' });
    await store.put('webling_event_changed_revision', vendor.revision);
    await store.put('webling_event_changed_pending_ids', ['40']);
    deleteEvent({ id: '40' });
    vi.spyOn(httpClient, 'sendRequest').mockImplementationOnce(async () => respond({ status: 200, body: { objects: {}, deleted: [], revision: -1 } }));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(await eventTrigger.run(eventContext({ store }))).toEqual([]);
    expect(await store.get('webling_event_changed_pending_ids')).toBeNull();
    addEvent({ id: '41' });
    expect(ids(await eventTrigger.run(eventContext({ store })))).toEqual(['41']);
  });

  it('drops a carried id Webling no longer has instead of failing every poll', async () => {
    const store = memoryStore();
    await eventTrigger.onEnable(eventContext({ store }));
    addEvent({ id: '50' });
    addEvent({ id: '51' });
    await store.put('webling_event_changed_revision', vendor.revision);
    await store.put('webling_event_changed_pending_ids', ['50', '51']);
    const event = vendor.events.find((candidate) => candidate.id === '50');
    if (event) event.deleted = true;
    expect(ids(await eventTrigger.run(eventContext({ store })))).toEqual(['51']);
    expect(await store.get('webling_event_changed_pending_ids')).toEqual([]);
  });

  it('test() returns the newest changed event first', async () => {
    addEvent({ id: '1' });
    addEvent({ id: '2' });
    const sample = await eventTrigger.test(eventContext({ store: memoryStore() }));
    expect(ids(sample)).toEqual(['2', '1']);
  });
});

describe('On Changed Data behaviour', () => {
  it('fires only for polls with changes, and once per change', async () => {
    const store = memoryStore();
    await dataTrigger.onEnable(dataContext({ store }));
    tick();
    expect(await dataTrigger.run(dataContext({ store }))).toEqual([]);
    vendor.members.push({ id: '4270', changedAt: tick(1), revision: nextRevision() });
    tick();
    const fired = await dataTrigger.run(dataContext({ store }));
    expect(fired).toHaveLength(1);
    expect(fired[0]).toMatchObject({ objects: { member: [4270] } });
    tick();
    expect(await dataTrigger.run(dataContext({ store }))).toEqual([]);
  });

  it('fires for a deletion', async () => {
    addEvent({ id: '5' });
    const store = memoryStore();
    await dataTrigger.onEnable(dataContext({ store }));
    deleteEvent({ id: '5' });
    tick();
    expect(await dataTrigger.run(dataContext({ store }))).toMatchObject([{ deleted: [5] }]);
  });

  it('loses nothing across a republish', async () => {
    const store = memoryStore();
    await dataTrigger.onEnable(dataContext({ store }));
    vendor.members.push({ id: '1', changedAt: tick(1), revision: nextRevision() });
    await dataTrigger.onEnable(dataContext({ store, isRepublish: true }));
    tick();
    expect(await dataTrigger.run(dataContext({ store }))).toHaveLength(1);
  });

  it('fires for a change set that only changes field definitions or settings', async () => {
    const store = memoryStore();
    await dataTrigger.onEnable(dataContext({ store }));
    const base = { objects: {}, deleted: [], context: [], definitions: [], settings: false, quota: false, subscription: false, revision: vendor.revision + 1, version: 1 };
    vi.spyOn(httpClient, 'sendRequest').mockImplementationOnce(async () => jsonResponse({ body: { ...base, definitions: ['member'] } }));
    expect(await dataTrigger.run(dataContext({ store }))).toHaveLength(1);
    vi.spyOn(httpClient, 'sendRequest').mockImplementationOnce(async () => jsonResponse({ body: { ...base, settings: true, revision: vendor.revision + 2 } }));
    expect(await dataTrigger.run(dataContext({ store }))).toHaveLength(1);
    vi.spyOn(httpClient, 'sendRequest').mockImplementationOnce(async () => jsonResponse({ body: { ...base, quota: true, revision: vendor.revision + 3 } }));
    expect(await dataTrigger.run(dataContext({ store }))).toEqual([]);
  });

  it('on upgrade from the time-based version, emits the changes since its last poll once', async () => {
    const store = memoryStore();
    await store.put('lastPoll', clock);
    tick();
    vendor.members.push({ id: '4270', changedAt: tick(1), revision: nextRevision() });
    await dataTrigger.onEnable(dataContext({ store, isRepublish: true }));
    expect(await store.get('lastPoll')).toBeNull();
    tick();
    expect(await dataTrigger.run(dataContext({ store }))).toHaveLength(1);
    tick();
    expect(await dataTrigger.run(dataContext({ store }))).toEqual([]);
  });

  it('on upgrade, skips a carried change set over 256 KB with a warning instead of storing it', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const store = memoryStore();
    await store.put('lastPoll', clock);
    tick();
    const changedAt = tick(1);
    for (let index = 0; index < 40_000; index += 1) {
      vendor.members.push({ id: String(1_000_000 + index), changedAt, revision: nextRevision() });
    }
    await dataTrigger.onEnable(dataContext({ store, isRepublish: true }));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('too large to carry'));
    tick();
    expect(await dataTrigger.run(dataContext({ store }))).toEqual([]);
  });

  it('test() returns the change set even when quiet', async () => {
    expect(await dataTrigger.test(dataContext({ store: memoryStore() }))).toHaveLength(1);
  });
});
