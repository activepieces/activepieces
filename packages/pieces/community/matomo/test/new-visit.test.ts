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

function visit({ id, ts }: { id: number; ts: number }) {
  return { idVisit: id, firstActionTimestamp: ts, serverTimestamp: ts };
}

const KEY = 'matomo_new_visit_state';

describe('New Visit trigger', () => {
  it('keeps its checkpoint across a republish and a disable', async () => {
    const { ctx, data } = memoryContext({ initial: { [KEY]: { lastIdVisit: 10, lastTimestamp: 40000 } } });
    const spy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: [visit({ id: 99, ts: 49000 })] });
    await newVisitTrigger.onDisable({ ...ctx, isRepublish: true });
    await newVisitTrigger.onEnable({ ...ctx, isRepublish: true });
    expect(spy).not.toHaveBeenCalled();
    expect(data[KEY]).toEqual({ lastIdVisit: 10, lastTimestamp: 40000 });
  });

  it('queries with a safety margin and emits only ids above the checkpoint, including late visits', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(50000 * 1000);
    const { ctx, data } = memoryContext({ initial: { [KEY]: { lastIdVisit: 10, lastTimestamp: 40000 } } });
    const spy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({
      status: 200,
      headers: {},
      body: [visit({ id: 9, ts: 39000 }), visit({ id: 10, ts: 40000 }), visit({ id: 12, ts: 30000 }), visit({ id: 11, ts: 40100 })],
    });
    const result = await newVisitTrigger.run(ctx);
    expect(result.map((v) => v['idVisit'])).toEqual([11, 12]);
    expect(bodyOf({ body: spy.mock.calls[0][0].body })).toMatchObject({
      method: 'Live.getLastVisitsDetails',
      idSite: '1',
      minTimestamp: String(40000 - 4 * 60 * 60),
      filter_sort_order: 'desc',
      filter_limit: '100',
      filter_offset: '0',
    });
    expect(data[KEY]).toEqual({ lastIdVisit: 10, lastTimestamp: 50000, seen: [[11, 50000], [12, 50000]] });
  });

  it('does not emit duplicates across two polls', async () => {
    const { ctx } = memoryContext({ initial: { [KEY]: { lastIdVisit: 0, lastTimestamp: 100 } } });
    const spy = vi.spyOn(httpClient, 'sendRequest');
    spy.mockResolvedValueOnce({ status: 200, headers: {}, body: [visit({ id: 5, ts: 110 })] });
    expect((await newVisitTrigger.run(ctx)).map((v) => v['idVisit'])).toEqual([5]);
    spy.mockResolvedValueOnce({ status: 200, headers: {}, body: [visit({ id: 5, ts: 110 }), visit({ id: 6, ts: 110 })] });
    expect((await newVisitTrigger.run(ctx)).map((v) => v['idVisit'])).toEqual([6]);
    spy.mockResolvedValueOnce({ status: 200, headers: {}, body: [visit({ id: 5, ts: 120 }), visit({ id: 6, ts: 110 })] });
    expect(await newVisitTrigger.run(ctx)).toEqual([]);
  });

  it('pages until a short page', async () => {
    const { ctx } = memoryContext({ initial: { [KEY]: { lastIdVisit: 0, lastTimestamp: 0 } } });
    const full = Array.from({ length: 100 }, (_, i) => visit({ id: i + 1, ts: 10 + i }));
    const spy = vi.spyOn(httpClient, 'sendRequest');
    spy.mockResolvedValueOnce({ status: 200, headers: {}, body: full });
    spy.mockResolvedValueOnce({ status: 200, headers: {}, body: [visit({ id: 101, ts: 500 })] });
    const result = await newVisitTrigger.run(ctx);
    expect(result.length).toBe(101);
    expect(bodyOf({ body: spy.mock.calls[1][0].body })).toMatchObject({ filter_offset: '100' });
  });

  it('leaves state unchanged when a later page fails', async () => {
    const { ctx, data } = memoryContext({ initial: { [KEY]: { lastIdVisit: 3, lastTimestamp: 100 } } });
    const full = Array.from({ length: 100 }, (_, i) => visit({ id: i + 4, ts: 100 + i }));
    const spy = vi.spyOn(httpClient, 'sendRequest');
    spy.mockResolvedValueOnce({ status: 200, headers: {}, body: full });
    spy.mockRejectedValueOnce(new Error('down'));
    await expect(newVisitTrigger.run(ctx)).rejects.toThrow('Matomo Live.getLastVisitsDetails failed');
    expect(data[KEY]).toEqual({ lastIdVisit: 3, lastTimestamp: 100 });
  });

  it('seeds the checkpoint from the newest visit on enable', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(7000 * 1000);
    const { ctx, data } = memoryContext({ initial: {} });
    const spy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: [visit({ id: 40, ts: 6950 }), visit({ id: 42, ts: 6900 }), visit({ id: 41, ts: 6800 })] });
    await newVisitTrigger.onEnable(ctx);
    expect(bodyOf({ body: spy.mock.calls[0][0].body })).toMatchObject({ filter_limit: '100', filter_sort_order: 'desc' });
    expect(data[KEY]).toEqual({ lastIdVisit: 42, lastTimestamp: 7000 });
  });
  it('reads at most three pages per poll and advances past what it read', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(20000 * 1000);
    const dataset = Array.from({ length: 500 }, (_, i) => visit({ id: 1500 - i, ts: 19900 - i }));
    const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
      const form = bodyOf({ body: request.body });
      const offset = Number(form['filter_offset']);
      return { status: 200, headers: {}, body: dataset.slice(offset, offset + Number(form['filter_limit'])) };
    });
    const { ctx, data } = memoryContext({ initial: { [KEY]: { lastIdVisit: 1000, lastTimestamp: 19500 } } });
    const result = await newVisitTrigger.run(ctx);
    expect(spy).toHaveBeenCalledTimes(3);
    expect(result.length).toBe(300);
    expect(spy.mock.calls.every((call) => call[0].timeout === 15000)).toBe(true);
    expect(data[KEY]).toMatchObject({ lastIdVisit: 1000, lastTimestamp: 20000 });
    expect(readAs<{ seen: unknown[] }>({ value: data[KEY] }).seen).toHaveLength(300);
  });
  it('fires a visit a poll missed on the next poll, once', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(10000 * 1000);
    const { ctx } = memoryContext({ initial: { [KEY]: { lastIdVisit: 5, lastTimestamp: 9700 } } });
    const spy = vi.spyOn(httpClient, 'sendRequest');
    spy.mockResolvedValueOnce({ status: 200, headers: {}, body: [visit({ id: 7, ts: 9990 })] });
    expect((await newVisitTrigger.run(ctx)).map((v) => v['idVisit'])).toEqual([7]);
    spy.mockResolvedValueOnce({ status: 200, headers: {}, body: [visit({ id: 6, ts: 10000 }), visit({ id: 7, ts: 9990 })] });
    expect((await newVisitTrigger.run(ctx)).map((v) => v['idVisit'])).toEqual([6]);
    spy.mockResolvedValueOnce({ status: 200, headers: {}, body: [visit({ id: 6, ts: 10000 }), visit({ id: 7, ts: 9990 })] });
    expect(await newVisitTrigger.run(ctx)).toEqual([]);
  });
  it('fires a visit that stays active for hours only once', async () => {
    const { ctx } = memoryContext({ initial: { [KEY]: { lastIdVisit: 5, lastTimestamp: 100000 } } });
    const spy = vi.spyOn(httpClient, 'sendRequest');
    const fired: unknown[] = [];
    for (let hour = 0; hour < 6; hour++) {
      const now = 100300 + hour * 3600;
      vi.spyOn(Date, 'now').mockReturnValue(now * 1000);
      spy.mockResolvedValueOnce({ status: 200, headers: {}, body: [{ idVisit: 9, lastActionTimestamp: now - 10 }] });
      fired.push(...(await newVisitTrigger.run(ctx)).map((v) => v['idVisit']));
    }
    expect(fired).toEqual([9]);
  });

  it('does not fire a visit again after it went quiet and its memory expired', async () => {
    const { ctx, data } = memoryContext({ initial: { [KEY]: { lastIdVisit: 5, lastTimestamp: 100000 } } });
    const spy = vi.spyOn(httpClient, 'sendRequest');
    vi.spyOn(Date, 'now').mockReturnValue(100300 * 1000);
    spy.mockResolvedValueOnce({ status: 200, headers: {}, body: [{ idVisit: 9, lastActionTimestamp: 100290 }] });
    expect((await newVisitTrigger.run(ctx)).map((v) => v['idVisit'])).toEqual([9]);
    vi.spyOn(Date, 'now').mockReturnValue((100300 + 5 * 3600) * 1000);
    spy.mockResolvedValueOnce({ status: 200, headers: {}, body: [] });
    await newVisitTrigger.run(ctx);
    expect(data[KEY]).toMatchObject({ lastIdVisit: 9, seen: [] });
    spy.mockResolvedValueOnce({ status: 200, headers: {}, body: [{ idVisit: 9, lastActionTimestamp: 100290 + 5 * 3600 }] });
    expect(await newVisitTrigger.run(ctx)).toEqual([]);
  });
});
