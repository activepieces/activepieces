import { httpClient } from '@activepieces/pieces-common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { vapi } from '../src/index';
import { callEnded, callEndedInternals } from '../src/lib/triggers/call-ended';

const { selectNewCalls, LOOKBACK_MS } = callEndedInternals;
const T0 = Date.parse('2026-11-17T10:00:00.000Z');

function makeStore() {
  const data = new Map<string, unknown>();
  return {
    data,
    get: async (key: string) => (data.has(key) ? data.get(key) : null),
    put: async (key: string, value: unknown) => {
      data.set(key, value);
      return value;
    },
    delete: async (key: string) => {
      data.delete(key);
    },
  };
}

function invoke({ fn, context }: { fn: unknown; context: unknown }): Promise<unknown> {
  if (typeof fn !== 'function') throw new Error('not a function');
  return Promise.resolve(Reflect.apply(fn, callEnded, [context]));
}

function call({ id, status, endedAtMs }: { id: string; status: string; endedAtMs?: number }) {
  return {
    id,
    status,
    endedAt: endedAtMs === undefined ? undefined : new Date(endedAtMs).toISOString(),
    updatedAt: new Date((endedAtMs ?? T0) + 1000).toISOString(),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('selectNewCalls', () => {
  it('emits only ended calls after enable, oldest first, and never twice', () => {
    const state = { enabledAt: T0, lastPollAt: T0, emitted: [] };
    const first = selectNewCalls({
      calls: [
        call({ id: 'late', status: 'ended', endedAtMs: T0 + 2000 }),
        call({ id: 'early', status: 'ended', endedAtMs: T0 + 1000 }),
        call({ id: 'live', status: 'in-progress' }),
        call({ id: 'before-enable', status: 'ended', endedAtMs: T0 - 1000 }),
      ],
      state,
      pollStartedAt: T0 + 60_000,
    });
    expect(first.emit.map((c) => c['id'])).toEqual(['early', 'late']);
    const second = selectNewCalls({
      calls: [
        call({ id: 'early', status: 'ended', endedAtMs: T0 + 1000 }),
        call({ id: 'late', status: 'ended', endedAtMs: T0 + 2000 }),
        call({ id: 'live', status: 'ended', endedAtMs: T0 + 1500 }),
      ],
      state: first.nextState,
      pollStartedAt: T0 + 120_000,
    });
    expect(second.emit.map((c) => c['id'])).toEqual(['live']);
  });

  it('prunes dedupe state outside the lookback window', () => {
    const result = selectNewCalls({
      calls: [],
      state: { enabledAt: 0, lastPollAt: T0, emitted: [{ id: 'old', endedAt: T0 - 2 * LOOKBACK_MS }, { id: 'new', endedAt: T0 }] },
      pollStartedAt: T0 + 1000,
    });
    expect(result.nextState.emitted).toEqual([{ id: 'new', endedAt: T0 }]);
  });
});

describe('call_ended trigger', () => {
  it('keeps the checkpoint on republish and resets it when the flow is turned off and on', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    const store = makeStore();
    const context = { auth: { secret_text: 'k' }, propsValue: {}, store, files: {}, server: {}, setSchedule: () => undefined };
    await invoke({ fn: callEnded.onEnable, context });
    const saved = { enabledAt: T0, lastPollAt: T0 + 5000, emitted: [{ id: 'c1', endedAt: T0 + 1000 }] };
    await store.put('vapi_call_ended_state', saved);
    vi.setSystemTime(T0 + 60_000);
    await invoke({ fn: callEnded.onDisable, context: { ...context, isRepublish: true } });
    await invoke({ fn: callEnded.onEnable, context: { ...context, isRepublish: true } });
    expect(store.data.get('vapi_call_ended_state')).toEqual(saved);
    await invoke({ fn: callEnded.onDisable, context: { ...context, isRepublish: undefined } });
    await invoke({ fn: callEnded.onEnable, context: { ...context, isRepublish: undefined } });
    expect(store.data.get('vapi_call_ended_state')).toEqual(saved);
    await invoke({ fn: callEnded.onDisable, context: { ...context, isRepublish: undefined } });
    vi.setSystemTime(T0 + 300_000);
    await invoke({ fn: callEnded.onEnable, context: { ...context, isRepublish: undefined } });
    expect(store.data.get('vapi_call_ended_state')).toEqual({ enabledAt: T0 + 300_000, lastPollAt: T0 + 300_000, emitted: [] });
    await invoke({ fn: callEnded.onDisable, context: { ...context, isRepublish: false } });
    await invoke({ fn: callEnded.onEnable, context: { ...context, isRepublish: true } });
    expect(store.data.get('vapi_call_ended_state')).toEqual({ enabledAt: T0 + 300_000, lastPollAt: T0 + 300_000, emitted: [] });
    await invoke({ fn: callEnded.onDisable, context: { ...context, isRepublish: false } });
    await invoke({ fn: callEnded.onEnable, context: { ...context, isRepublish: false } });
    expect(store.data.get('vapi_call_ended_state')).toMatchObject({ emitted: [] });
  });

  it('throws instead of dropping calls when 1000+ calls share one createdAt in a millisecond', async () => {
    const tied = new Date(T0 + 1000).toISOString();
    const all = Array.from({ length: 1500 }, (_, i) => ({ id: `s${i}`, status: 'ended', endedAt: tied, updatedAt: tied, createdAt: tied }));
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => ({ status: 200, headers: {}, body: all.slice(0, Number(req.queryParams?.['limit'])) }));
    await expect(callEndedInternals.fetchCallsUpdatedSince({ apiKey: 'k', since: T0 + 1000, until: T0 + 1001 })).rejects.toThrow('same millisecond');
  });

  it('keeps state only when re-enabled within 60 seconds of a disable with no republish flag', async () => {
    vi.useFakeTimers();
    for (const [gap, kept] of [[60_000, true], [60_001, false]] as const) {
      vi.setSystemTime(T0);
      const store = makeStore();
      const context = { auth: { secret_text: 'k' }, propsValue: {}, store, files: {}, server: {}, setSchedule: () => undefined };
      const saved = { enabledAt: T0 - 5000, lastPollAt: T0 - 1000, emitted: [{ id: 'c1', endedAt: T0 - 2000 }] };
      await store.put('vapi_call_ended_state', saved);
      await invoke({ fn: callEnded.onDisable, context });
      vi.setSystemTime(T0 + gap);
      await invoke({ fn: callEnded.onEnable, context });
      expect(store.data.get('vapi_call_ended_state')).toEqual(kept ? saved : { enabledAt: T0 + gap, lastPollAt: T0 + gap, emitted: [] });
    }
  });

  it('reads every call of a millisecond past 1000 by paging on createdAt', async () => {
    const tied = new Date(T0 + 1000).toISOString();
    const all = Array.from({ length: 2500 }, (_, i) => ({ id: `t${i}`, status: 'ended', endedAt: tied, updatedAt: tied, createdAt: new Date(T0 - i).toISOString() }));
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
      const q = req.queryParams ?? {};
      const ge = Date.parse(String(q['updatedAtGe'])); const le = Date.parse(String(q['updatedAtLe']));
      const before = q['createdAtLe'] ? Date.parse(String(q['createdAtLe'])) : Infinity;
      const body = all.filter((c) => Date.parse(c.updatedAt) >= ge && Date.parse(c.updatedAt) <= le && Date.parse(c.createdAt) <= before).slice(0, Number(q['limit']));
      return { status: 200, headers: {}, body };
    });
    const result = await callEndedInternals.fetchCallsUpdatedSince({ apiKey: 'k', since: T0 + 1000, until: T0 + 1001 });
    expect(new Set(result.calls.map((c) => c['id'])).size).toBe(2500);
  });

  it('outputSchema covers every sampleData key', () => {
    const trigger = vapi.triggers()['call_ended'];
    const keys = trigger.outputSchema?.fields.map((field) => field.key) ?? [];
    for (const key of Object.keys(trigger.sampleData ?? {})) {
      expect(keys, key).toContain(key);
    }
  });

  it('polls with updatedAtGe = last poll minus lookback, emits once, and keeps state on failure', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    const store = makeStore();
    const context = { auth: { secret_text: 'k' }, propsValue: {}, store, files: {}, server: {}, setSchedule: () => undefined };
    await invoke({ fn: callEnded.onEnable, context });
    vi.setSystemTime(T0 + 60_000);
    const spy = vi
      .spyOn(httpClient, 'sendRequest')
      .mockResolvedValue({ status: 200, headers: {}, body: [call({ id: 'c1', status: 'ended', endedAtMs: T0 + 30_000 })] });
    spy.mockResolvedValue({
      status: 200,
      headers: {},
      body: [{ ...call({ id: 'c1', status: 'ended', endedAtMs: T0 + 30_000 }), artifact: { presignedMonoUrl: 'x', recordingUrl: 'r' } }],
    });
    const out = await invoke({ fn: callEnded.run, context });
    expect(out).toHaveLength(1);
    expect(Array.isArray(out) ? out[0]['artifact'] : null).toEqual({ recordingUrl: 'r' });
    expect(spy.mock.calls[0][0].queryParams).toEqual({
      updatedAtGe: new Date(T0 - LOOKBACK_MS).toISOString(),
      updatedAtLe: new Date(T0 + 60_000).toISOString(),
      limit: '100',
    });
    const again = await invoke({ fn: callEnded.run, context });
    expect(again).toEqual([]);
    const before = store.data.get('vapi_call_ended_state');
    spy.mockRejectedValue(new Error('down'));
    await expect(invoke({ fn: callEnded.run, context })).rejects.toThrow();
    expect(store.data.get('vapi_call_ended_state')).toEqual(before);
  });

  it('splits a full window in halves regardless of sort order and keeps every call', async () => {
    const full = Array.from({ length: 100 }, (_, i) => call({ id: `a${i}`, status: 'ended', endedAtMs: T0 + i }));
    const spy = vi
      .spyOn(httpClient, 'sendRequest')
      .mockResolvedValueOnce({ status: 200, headers: {}, body: full })
      .mockResolvedValueOnce({ status: 200, headers: {}, body: [call({ id: 'late', status: 'ended', endedAtMs: T0 + 900 })] })
      .mockResolvedValueOnce({ status: 200, headers: {}, body: [call({ id: 'early', status: 'ended', endedAtMs: T0 + 10 })] });
    const { calls, reachedUntil } = await callEndedInternals.fetchCallsUpdatedSince({ apiKey: 'k', since: T0, until: T0 + 1000 });
    expect(calls.map((c) => c['id']).sort()).toEqual(['early', 'late']);
    expect(reachedUntil).toBe(T0 + 1000);
    expect(spy.mock.calls[1][0].queryParams).toMatchObject({
      updatedAtGe: new Date(T0).toISOString(),
      updatedAtLe: new Date(T0 + 500).toISOString(),
    });
    expect(spy.mock.calls[2][0].queryParams).toMatchObject({
      updatedAtGe: new Date(T0 + 501).toISOString(),
      updatedAtLe: new Date(T0 + 1000).toISOString(),
    });
  });

  it('refetches a one-millisecond window that fills a page with the larger limit', async () => {
    const tied = Array.from({ length: 150 }, (_, i) => call({ id: `t${i}`, status: 'ended', endedAtMs: T0 }));
    const spy = vi
      .spyOn(httpClient, 'sendRequest')
      .mockResolvedValueOnce({ status: 200, headers: {}, body: tied.slice(0, 100) })
      .mockResolvedValueOnce({ status: 200, headers: {}, body: tied });
    const { calls } = await callEndedInternals.fetchCallsUpdatedSince({ apiKey: 'k', since: T0, until: T0 + 1 });
    expect(calls).toHaveLength(150);
    expect(spy.mock.calls[1][0].queryParams).toMatchObject({ limit: '1000' });
  });

  it('stops at the page budget and keeps the lookback before the first window it did not read', async () => {
    const full = Array.from({ length: 100 }, (_, i) => call({ id: `a${i}`, status: 'ended', endedAtMs: T0 }));
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: full });
    const { reachedUntil } = await callEndedInternals.fetchCallsUpdatedSince({ apiKey: 'k', since: T0, until: T0 + 10_000_000 });
    expect(reachedUntil).toBeGreaterThan(T0);
    expect(reachedUntil).toBeLessThan(T0 + 10_000_000);
    const result = selectNewCalls({
      calls: [],
      state: { enabledAt: T0, lastPollAt: T0, emitted: [] },
      pollStartedAt: T0 + 10_000_000,
      reachedUntil,
    });
    expect(result.nextState.lastPollAt).toBe(T0);
    expect(result.nextState.resumeFrom).toBe(reachedUntil);
  });

  it('keeps at most 5000 ids, newest first, so the stored state stays under the store limit', () => {
    const calls = Array.from({ length: 6000 }, (_, i) => call({ id: `c${i}`, status: 'ended', endedAtMs: T0 + 1000 + i }));
    const state = { enabledAt: T0, lastPollAt: T0 + 60_000, emitted: [] };
    const result = selectNewCalls({ calls, state, pollStartedAt: T0 + 120_000, reachedUntil: T0 + 30_000 });
    expect(result.emit).toHaveLength(6000);
    expect(result.nextState.emitted).toHaveLength(5000);
    expect(result.nextState.emitted[0].id).toBe('c5999');
    const done = selectNewCalls({ calls, state, pollStartedAt: T0 + 120_000 });
    expect(done.nextState.emitted).toHaveLength(5000);
  });

  it('moves the scan cursor forward on every budget stop, even inside a busy lookback', () => {
    const state = { enabledAt: T0, lastPollAt: T0 + 600_000, emitted: [] };
    const first = selectNewCalls({ calls: [], state, pollStartedAt: T0 + 660_000, reachedUntil: T0 + 100_000 });
    const second = selectNewCalls({ calls: [], state: first.nextState, pollStartedAt: T0 + 720_000, reachedUntil: T0 + 200_000 });
    expect(first.nextState.resumeFrom).toBe(T0 + 100_000);
    expect(second.nextState.resumeFrom).toBe(T0 + 200_000);
    const done = selectNewCalls({ calls: [], state: second.nextState, pollStartedAt: T0 + 780_000 });
    expect(done.nextState).toEqual({ enabledAt: T0, lastPollAt: T0 + 780_000, emitted: [] });
  });

  it('emits next poll a call that ended before the cut-off but was updated after it', () => {
    const cutOff = T0 + 600_000;
    const first = selectNewCalls({ calls: [], state: { enabledAt: T0, lastPollAt: T0, emitted: [] }, pollStartedAt: T0 + 900_000, reachedUntil: cutOff });
    const late = call({ id: 'late', status: 'ended', endedAtMs: cutOff - 5_000 });
    const second = selectNewCalls({ calls: [late], state: first.nextState, pollStartedAt: T0 + 960_000 });
    expect(second.emit.map((c) => c['id'])).toEqual(['late']);
  });
});
