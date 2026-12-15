import { HttpMethod, HttpRequest, httpClient } from '@activepieces/pieces-common';
import { Store } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ActivitiesAfterPage, fleetActivity } from '../src/lib/common/activity';
import { newActivityPolling } from '../src/lib/triggers/new-activity';

const auth = { serverUrl: 'https://fleet.example.com', apiToken: 'tok' };

function memoryStore({ initial = {} }: { initial?: Record<string, unknown> } = {}): Store {
  const data = new Map<string, string>(Object.entries(initial).map(([key, value]) => [key, JSON.stringify(value)]));
  return {
    async put<T>(key: string, value: T): Promise<T> { data.set(key, JSON.stringify(value)); return value; },
    async get<T>(key: string): Promise<T | null> { const raw = data.get(key); if (raw === undefined) return null; const parsed: T = JSON.parse(raw); return parsed; },
    async delete(key: string): Promise<void> { data.delete(key); },
  };
}

function activity({ id, type = 'ran_script' }: { id: number | null; type?: string }) {
  return { id, type, created_at: null, actor_id: null, actor_full_name: null, actor_email: null, fleet_initiated: false, details: {} };
}

function fakeFleet({ feed }: { feed: { id: number; type: string }[] }) {
  return async (req: HttpRequest) => {
    expect(req.method).toBe(HttpMethod.GET);
    const perPage = Number(req.queryParams?.['per_page']);
    const after = req.queryParams?.['after'];
    if (after !== undefined) {
      expect(req.queryParams).toMatchObject({ order_key: 'id', order_direction: 'asc' });
      const rows = feed.filter((row) => row.id > Number(after)).sort((x, y) => x.id - y.id).slice(0, perPage);
      return { status: 200, headers: {}, body: { activities: rows } };
    }
    const page = Number(req.queryParams?.['page'] ?? 0);
    const rows = [...feed].sort((x, y) => y.id - x.id).slice(page * perPage, (page + 1) * perPage);
    return { status: 200, headers: {}, body: { activities: rows, meta: { has_next_results: (page + 1) * perPage < feed.length } } };
  };
}

function idsFrom({ from, to, type = 'ran_script' }: { from: number; to: number; type?: string }) {
  return Array.from({ length: to - from + 1 }, (_, i) => ({ id: from + i, type }));
}

describe('collectActivitiesAfter', () => {
  it('follows the keyset cursor and stops on a short page', async () => {
    const pages: ActivitiesAfterPage[] = [
      { activities: [7, 8].map((id) => activity({ id })), rawCount: 2 },
    ];
    const fetchAfter = vi.fn(async () => pages[0]);
    const result = await fleetActivity.collectActivitiesAfter({ lastId: 6, maxPages: 5, perPage: 2, fetchAfter });
    expect(result.activities.map((a) => a.id)).toEqual([7, 8]);
    expect(result.maxId).toBe(8);
    expect(fetchAfter).toHaveBeenCalledTimes(2);
    expect(fetchAfter).toHaveBeenLastCalledWith(8);
  });

  it('an activity without an ID does not stop paging or move the cursor', async () => {
    const fetchAfter = vi.fn(async (afterId: number) =>
      afterId === 0 ? { activities: [activity({ id: 1 }), activity({ id: null })], rawCount: 2 } : { activities: [activity({ id: 2 })], rawCount: 1 },
    );
    const result = await fleetActivity.collectActivitiesAfter({ lastId: 0, maxPages: 5, perPage: 2, fetchAfter });
    expect(result.activities.map((a) => a.id)).toEqual([1, 2]);
    expect(result.maxId).toBe(2);
  });

  it('matches activity types case-insensitively', () => {
    const filter = fleetActivity.buildTypeFilter({ selected: [], other: 'Ran_Script, LOCKED_HOST' });
    expect(fleetActivity.matchesTypes({ activity: activity({ id: 1 }), filter })).toBe(true);
  });
});

describe('polling trigger', () => {
  afterEach(() => vi.restoreAllMocks());

  it('enableCursor stores the newest id and keeps state only when isRepublish === true', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(fakeFleet({ feed: idsFrom({ from: 1, to: 50 }) }));
    const store = memoryStore({ initial: { [newActivityPolling.CURSOR_KEY]: 7 } });
    await newActivityPolling.enableCursor({ auth, store, isRepublish: true });
    expect(spy).not.toHaveBeenCalled();
    expect(await store.get(newActivityPolling.CURSOR_KEY)).toBe(7);
    await newActivityPolling.enableCursor({ auth, store, isRepublish: false });
    expect(spy.mock.calls[0][0].queryParams).toMatchObject({ per_page: '1', order_direction: 'desc' });
    expect(await store.get(newActivityPolling.CURSOR_KEY)).toBe(50);
    await store.put(newActivityPolling.CURSOR_KEY, 7);
    await newActivityPolling.enableCursor({ auth, store, isRepublish: undefined });
    expect(await store.get(newActivityPolling.CURSOR_KEY)).toBe(50);
  });

  it('empty feed on enable -> cursor 0, then emits new items oldest-first once', async () => {
    const feed: { id: number; type: string }[] = [];
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(fakeFleet({ feed }));
    const store = memoryStore();
    await newActivityPolling.enableCursor({ auth, store, isRepublish: undefined });
    expect(await store.get(newActivityPolling.CURSOR_KEY)).toBe(0);
    feed.push(...idsFrom({ from: 1, to: 2 }));
    expect((await newActivityPolling.pollActivities({ auth, store, filter: null })).map((a) => a.id)).toEqual([1, 2]);
    expect(await newActivityPolling.pollActivities({ auth, store, filter: null })).toEqual([]);
  });

  it('filters by type but still advances past skipped types', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(fakeFleet({ feed: [{ id: 4, type: 'ran_script' }, { id: 5, type: 'locked_host' }, { id: 6, type: 'ran_script' }] }));
    const store = memoryStore({ initial: { [newActivityPolling.CURSOR_KEY]: 3 } });
    const out = await newActivityPolling.pollActivities({ auth, store, filter: new Set(['ran_script']) });
    expect(out.map((a) => a.id)).toEqual([4, 6]);
    expect(await store.get(newActivityPolling.CURSOR_KEY)).toBe(6);
  });

  it('reads at most 5 pages of 100 per poll', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(fakeFleet({ feed: idsFrom({ from: 1, to: 1000 }) }));
    const store = memoryStore({ initial: { [newActivityPolling.CURSOR_KEY]: 0 } });
    const out = await newActivityPolling.pollActivities({ auth, store, filter: null });
    expect(spy).toHaveBeenCalledTimes(5);
    expect(out.map((a) => a.id)).toEqual(Array.from({ length: 500 }, (_, i) => i + 1));
    expect(await store.get(newActivityPolling.CURSOR_KEY)).toBe(500);
  });

  it('a burst of 12,345 activities drains over polls with no loss and no duplicates', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(fakeFleet({ feed: idsFrom({ from: 101, to: 12445 }) }));
    const store = memoryStore({ initial: { [newActivityPolling.CURSOR_KEY]: 100 } });
    const seen: number[] = [];
    for (let poll = 0; poll < 30; poll++) {
      const out = await newActivityPolling.pollActivities({ auth, store, filter: null });
      seen.push(...out.flatMap((a) => (a.id === null ? [] : [a.id])));
    }
    expect(seen).toEqual(Array.from({ length: 12345 }, (_, i) => 101 + i));
  });

  it('republish keeps the cursor, so nothing is skipped', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(fakeFleet({ feed: idsFrom({ from: 1, to: 12 }) }));
    const store = memoryStore({ initial: { [newActivityPolling.CURSOR_KEY]: 10 } });
    await newActivityPolling.enableCursor({ auth, store, isRepublish: true });
    expect((await newActivityPolling.pollActivities({ auth, store, filter: null })).map((a) => a.id)).toEqual([11, 12]);
  });

  it('API error does not move the cursor', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new Error('fetch failed'));
    const store = memoryStore({ initial: { [newActivityPolling.CURSOR_KEY]: 10 } });
    await expect(newActivityPolling.pollActivities({ auth, store, filter: null })).rejects.toThrow();
    expect(await store.get(newActivityPolling.CURSOR_KEY)).toBe(10);
  });
});
