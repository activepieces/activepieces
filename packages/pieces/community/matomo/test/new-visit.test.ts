import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { createMockPollingTriggerContext } from '../../../framework/src/lib/test';
import { newVisitTrigger } from '../src/lib/triggers/new-visit';

const auth = { type: AppConnectionType.CUSTOM_AUTH, props: { domain: 'http://localhost:8081', tokenAuth: 'abc123', siteId: '1' } };

afterEach(() => {
  vi.restoreAllMocks();
});

function memoryContext({ initial }: { initial: Record<string, unknown> }) {
  const data: Record<string, unknown> = { ...initial };
  const base = createMockPollingTriggerContext<typeof newVisitTrigger.props>({ propsValue: { siteId: undefined } });
  return {
    data,
    ctx: {
      ...base,
      auth,
      store: {
        put: async <T>(key: string, value: T) => {
          data[key] = value;
          return value;
        },
        get: async <T>(key: string): Promise<T | null> => {
          const value = data[key];
          return value === undefined ? null : readAs<T>({ value });
        },
        delete: async (key: string) => {
          delete data[key];
        },
      },
    },
  };
}

function readAs<T>({ value }: { value: unknown }): T {
  return JSON.parse(JSON.stringify(value));
}

function bodyOf({ body }: { body: unknown }) {
  return Object.fromEntries(new URLSearchParams(String(body)));
}

function fakeMatomo({ visits, beforeEach }: { visits: { id: number; ts: number }[]; beforeEach?: (count: number) => void }) {
  const requests: Record<string, string>[] = [];
  const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
    const form = bodyOf({ body: request.body });
    requests.push(form);
    beforeEach?.(requests.length);
    const afterId = /^visitId>(\d+)$/.exec(form['segment'] ?? '');
    const min = form['minTimestamp'] === undefined ? -Infinity : Number(form['minTimestamp']);
    const sign = form['filter_sort_order'] === 'asc' ? 1 : -1;
    const offset = Number(form['filter_offset'] ?? 0);
    const rows = visits
      .filter((v) => (afterId ? v.id > Number(afterId[1]) : true) && v.ts > min)
      .sort((a, b) => sign * (a.ts - b.ts || a.id - b.id))
      .slice(offset, offset + Number(form['filter_limit']))
      .map((v) => ({ idVisit: v.id, lastActionTimestamp: v.ts }));
    return { status: 200, headers: {}, body: rows };
  });
  return { spy, requests };
}

async function poll({ ctx }: { ctx: ReturnType<typeof memoryContext>['ctx'] }): Promise<unknown[]> {
  return (await newVisitTrigger.run(ctx)).map((v) => v['idVisit']);
}

const KEY = 'matomo_new_visit_state';

describe('New Visit trigger', () => {
  it('seeds the checkpoint from the highest visit id, not the most recently active page', async () => {
    const visits = [...Array.from({ length: 150 }, (_, i) => ({ id: i + 1, ts: 1000 + i })), { id: 400, ts: 10 }];
    fakeMatomo({ visits });
    const { ctx, data } = memoryContext({ initial: {} });
    await newVisitTrigger.onEnable(ctx);
    expect(data[KEY]).toEqual({ lastIdVisit: 400, seen: [] });
  });

  it('keeps its checkpoint across a republish and a disable', async () => {
    const { spy } = fakeMatomo({ visits: [{ id: 99, ts: 49000 }] });
    const { ctx, data } = memoryContext({ initial: { [KEY]: { lastIdVisit: 7, seen: [] } } });
    await newVisitTrigger.onEnable({ ...ctx, isRepublish: true });
    await newVisitTrigger.onDisable(ctx);
    expect(spy).not.toHaveBeenCalled();
    expect(data[KEY]).toEqual({ lastIdVisit: 7, seen: [] });
  });

  it('asks only for visits above the checkpoint, oldest activity first', async () => {
    const { requests } = fakeMatomo({ visits: [{ id: 3, ts: 10 }, { id: 9, ts: 20 }] });
    const { ctx, data } = memoryContext({ initial: { [KEY]: { lastIdVisit: 5, seen: [] } } });
    expect(await poll({ ctx })).toEqual([9]);
    expect(requests[0]).toMatchObject({ method: 'Live.getLastVisitsDetails', segment: 'visitId>5', filter_sort_order: 'asc', filter_limit: '100', filter_offset: '0', idSite: '1' });
    expect(requests[0]['minTimestamp']).toBeUndefined();
    expect(data[KEY]).toEqual({ lastIdVisit: 9, seen: [] });
  });

  it('fires a visit created out of id order once, and never again', async () => {
    const visits = [{ id: 12, ts: 100 }, { id: 11, ts: 300 }];
    fakeMatomo({ visits });
    const { ctx } = memoryContext({ initial: { [KEY]: { lastIdVisit: 10, seen: [] } } });
    expect(await poll({ ctx })).toEqual([11, 12]);
    visits.push({ id: 13, ts: 50 });
    visits[0].ts = 900;
    expect(await poll({ ctx })).toEqual([13]);
    expect(await poll({ ctx })).toEqual([]);
  });

  it('fires every visit of a burst larger than one poll, over several polls, each once', async () => {
    const visits = Array.from({ length: 2001 }, (_, i) => ({ id: 1001 + i, ts: 5000 + (i % 37) * 3 + Math.floor(i / 37) }));
    fakeMatomo({ visits });
    const { ctx, data } = memoryContext({ initial: { [KEY]: { lastIdVisit: 1000, seen: [] } } });
    const fired: unknown[] = [];
    for (let i = 0; i < 10; i++) {
      fired.push(...(await poll({ ctx })));
      visits[i * 7].ts += 10000;
    }
    expect(fired.length).toBe(2001);
    expect(new Set(fired).size).toBe(2001);
    expect(data[KEY]).toEqual({ lastIdVisit: 3001, seen: [] });
  });

  it('misses no visit when many already-read visits act again between two pages', async () => {
    const visits = Array.from({ length: 1000 }, (_, i) => ({ id: 101 + i, ts: 1000 + i }));
    const fired: unknown[] = [];
    fakeMatomo({
      visits,
      beforeEach: (count) => {
        for (let k = 0; k < 40; k++) {
          visits[(count * 13 + k * 7) % 1000].ts = 5000 + count * 100 + k;
        }
      },
    });
    const { ctx } = memoryContext({ initial: { [KEY]: { lastIdVisit: 100, seen: [] } } });
    for (let i = 0; i < 12; i++) {
      fired.push(...(await poll({ ctx })));
    }
    expect(new Set(fired).size).toBe(1000);
    expect(fired.length).toBe(1000);
  });

  it('gets past more visits in one second than a poll can read', async () => {
    const visits = Array.from({ length: 700 }, (_, i) => ({ id: 11 + i, ts: 500 }));
    fakeMatomo({ visits });
    const { ctx, data } = memoryContext({ initial: { [KEY]: { lastIdVisit: 10, seen: [] } } });
    const fired: unknown[] = [];
    for (let i = 0; i < 4; i++) {
      fired.push(...(await poll({ ctx })));
    }
    expect(new Set(fired).size).toBe(700);
    expect(data[KEY]).toEqual({ lastIdVisit: 710, seen: [] });
  });

  it('stops paging at its time budget and saves progress', async () => {
    const visits = Array.from({ length: 1000 }, (_, i) => ({ id: 1 + i, ts: 100 + i }));
    let now = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    fakeMatomo({ visits, beforeEach: () => { now += 15000; } });
    const { ctx, data } = memoryContext({ initial: { [KEY]: { lastIdVisit: 0, seen: [] } } });
    expect((await poll({ ctx })).length).toBe(298);
    expect(data[KEY]).toMatchObject({ lastIdVisit: 0, cursor: { after: expect.any(Number) } });
  });

  it('stops its enable search after three requests', async () => {
    const { requests } = fakeMatomo({ visits: [] });
    const { spy } = { spy: vi.spyOn(httpClient, 'sendRequest') };
    let next = 1;
    spy.mockImplementation(async () => ({ status: 200, headers: {}, body: [{ idVisit: next++, lastActionTimestamp: 1 }] }));
    const { ctx, data } = memoryContext({ initial: {} });
    await newVisitTrigger.onEnable(ctx);
    expect(spy).toHaveBeenCalledTimes(3);
    expect(data[KEY]).toEqual({ lastIdVisit: 3, seen: [] });
    expect(requests.length).toBe(0);
  });

  it('remembers every fired visit as compact id ranges while a backlog lasts', async () => {
    const visits = Array.from({ length: 500 }, (_, i) => ({ id: 30001 + i, ts: 100 + i }));
    fakeMatomo({ visits });
    const { ctx, data } = memoryContext({ initial: { [KEY]: { lastIdVisit: 30000, seen: [[1, 20000]], cursor: { skip: 0 } } } });
    await poll({ ctx });
    expect(readAs<{ seen: unknown }>({ value: data[KEY] }).seen).toEqual([[1, 20000], [30001, 30397]]);
    visits[0].ts = 99999;
    expect(await poll({ ctx })).not.toContain(30001);
  });

  it('fires a visit that stays active for hours only once', async () => {
    const visits = [{ id: 9, ts: 100 }];
    fakeMatomo({ visits });
    const { ctx } = memoryContext({ initial: { [KEY]: { lastIdVisit: 5, seen: [] } } });
    const fired: unknown[] = [];
    for (let hour = 0; hour < 6; hour++) {
      visits[0].ts = 100 + hour * 3600;
      fired.push(...(await poll({ ctx })));
    }
    expect(fired).toEqual([9]);
  });

  it('leaves state unchanged when a later page fails', async () => {
    const visits = Array.from({ length: 150 }, (_, i) => ({ id: i + 4, ts: 100 + i }));
    const { spy } = fakeMatomo({ visits });
    spy.mockImplementationOnce(spy.getMockImplementation() ?? (async () => ({ status: 200, headers: {}, body: [] })));
    spy.mockRejectedValueOnce(new Error('boom'));
    const { ctx, data } = memoryContext({ initial: { [KEY]: { lastIdVisit: 3, seen: [] } } });
    await expect(newVisitTrigger.run(ctx)).rejects.toThrow();
    expect(data[KEY]).toEqual({ lastIdVisit: 3, seen: [] });
  });
});
