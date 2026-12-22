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
    const above = /visitId>(\d+)/.exec(form['segment'] ?? '');
    const upTo = /visitId<=(\d+)/.exec(form['segment'] ?? '');
    const sign = form['filter_sort_order'] === 'asc' ? 1 : -1;
    const limit = Number(form['filter_limit']);
    const rows = visits
      .filter((v) => (above ? v.id > Number(above[1]) : true) && (upTo ? v.id <= Number(upTo[1]) : true))
      .sort((a, b) => sign * (a.ts - b.ts || a.id - b.id))
      .slice(0, limit === -1 ? undefined : limit)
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
    expect(data[KEY]).toEqual({ lastIdVisit: 400, window: 1000 });
  });

  it('keeps its checkpoint across a republish and a disable', async () => {
    const { spy } = fakeMatomo({ visits: [{ id: 99, ts: 49000 }] });
    const { ctx, data } = memoryContext({ initial: { [KEY]: { lastIdVisit: 7, window: 1000 } } });
    await newVisitTrigger.onEnable({ ...ctx, isRepublish: true });
    await newVisitTrigger.onDisable(ctx);
    expect(spy).not.toHaveBeenCalled();
    expect(data[KEY]).toEqual({ lastIdVisit: 7, window: 1000 });
  });

  it('reads a window of ids above the checkpoint in one request and moves the checkpoint to the newest id', async () => {
    const { requests } = fakeMatomo({ visits: [{ id: 3, ts: 10 }, { id: 9, ts: 20 }, { id: 8, ts: 5 }] });
    const { ctx, data } = memoryContext({ initial: { [KEY]: { lastIdVisit: 5, window: 1000 } } });
    expect(await poll({ ctx })).toEqual([8, 9]);
    expect(requests.at(-1)).toMatchObject({ method: 'Live.getLastVisitsDetails', segment: 'visitId>5;visitId<=9', filter_limit: '-1', idSite: '1' });
    expect(data[KEY]).toMatchObject({ lastIdVisit: 9 });
    expect(await poll({ ctx })).toEqual([]);
  });

  it('fires a visit created out of id order once, and never again', async () => {
    const visits = [{ id: 12, ts: 100 }, { id: 11, ts: 300 }];
    fakeMatomo({ visits });
    const { ctx } = memoryContext({ initial: { [KEY]: { lastIdVisit: 10, window: 1000 } } });
    expect(await poll({ ctx })).toEqual([11, 12]);
    visits.push({ id: 13, ts: 50 });
    visits[0].ts = 900;
    expect(await poll({ ctx })).toEqual([13]);
    expect(await poll({ ctx })).toEqual([]);
  });

  it('fires every visit of a burst once while visits keep acting, and shrinks its window when busy', async () => {
    const visits = Array.from({ length: 5001 }, (_, i) => ({ id: 1001 + i, ts: 5000 + (i % 37) }));
    fakeMatomo({
      visits,
      beforeEach: (count) => {
        for (let k = 0; k < 40; k++) {
          visits[(count * 13 + k * 7) % 5001].ts += 1000;
        }
      },
    });
    const { ctx, data } = memoryContext({ initial: { [KEY]: { lastIdVisit: 1000, window: 1000 } } });
    const fired: unknown[] = [];
    for (let i = 0; i < 20; i++) {
      fired.push(...(await poll({ ctx })));
    }
    expect(fired.length).toBe(5001);
    expect(new Set(fired).size).toBe(5001);
    expect(readAs<{ lastIdVisit: number; window: number }>({ value: data[KEY] })).toEqual({ lastIdVisit: 6001, window: 500 });
  });

  it('skips over ids of other sites with a growing window', async () => {
    const visits = [{ id: 50000, ts: 1 }];
    const { requests } = fakeMatomo({ visits });
    const { ctx, data } = memoryContext({ initial: { [KEY]: { lastIdVisit: 10, window: 1000 } } });
    expect(await poll({ ctx })).toEqual([50000]);
    expect(requests.length).toBeLessThan(12);
    expect(data[KEY]).toMatchObject({ lastIdVisit: 50000 });
  });

  it('fires a visit that stays active for hours only once', async () => {
    const visits = [{ id: 9, ts: 100 }];
    fakeMatomo({ visits });
    const { ctx } = memoryContext({ initial: { [KEY]: { lastIdVisit: 5, window: 1000 } } });
    const fired: unknown[] = [];
    for (let hour = 0; hour < 6; hour++) {
      visits[0].ts = 100 + hour * 3600;
      fired.push(...(await poll({ ctx })));
    }
    expect(fired).toEqual([9]);
  });

  it('stops at its time budget and keeps the progress it made', async () => {
    const visits = Array.from({ length: 3000 }, (_, i) => ({ id: 1 + i, ts: 100 }));
    let now = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    fakeMatomo({ visits, beforeEach: () => { now += 15000; } });
    const { ctx, data } = memoryContext({ initial: { [KEY]: { lastIdVisit: 0, window: 100 } } });
    const fired = await poll({ ctx });
    expect(fired.length).toBe(100);
    expect(data[KEY]).toMatchObject({ lastIdVisit: 100 });
  });

  it('keeps what it read and halves its window when a later window times out', async () => {
    const visits = Array.from({ length: 300 }, (_, i) => ({ id: 1 + i, ts: 100 }));
    const { spy } = fakeMatomo({ visits });
    const real = spy.getMockImplementation();
    let calls = 0;
    spy.mockImplementation(async (request) => {
      calls++;
      if (calls === 4) {
        throw new Error('timeout');
      }
      return real ? real(request) : { status: 200, headers: {}, body: [] };
    });
    const { ctx, data } = memoryContext({ initial: { [KEY]: { lastIdVisit: 0, window: 100 } } });
    expect((await poll({ ctx })).length).toBe(100);
    expect(data[KEY]).toEqual({ lastIdVisit: 100, window: 50 });
  });

  it('leaves state unchanged and fails when the first window fails', async () => {
    const { spy } = fakeMatomo({ visits: [{ id: 9, ts: 1 }] });
    const real = spy.getMockImplementation();
    let calls = 0;
    spy.mockImplementation(async (request) => {
      calls++;
      if (calls === 3) {
        throw new Error('boom');
      }
      return real ? real(request) : { status: 200, headers: {}, body: [] };
    });
    const { ctx, data } = memoryContext({ initial: { [KEY]: { lastIdVisit: 3, window: 1000 } } });
    await expect(newVisitTrigger.run(ctx)).rejects.toThrow('boom');
    expect(data[KEY]).toEqual({ lastIdVisit: 3, window: 500 });
  });

  it('stops its enable search after three requests', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest');
    let next = 1;
    spy.mockImplementation(async () => ({ status: 200, headers: {}, body: [{ idVisit: next++, lastActionTimestamp: 1 }] }));
    const { ctx, data } = memoryContext({ initial: {} });
    await newVisitTrigger.onEnable(ctx);
    expect(spy).toHaveBeenCalledTimes(3);
    expect(data[KEY]).toEqual({ lastIdVisit: 3, window: 1000 });
  });
});
