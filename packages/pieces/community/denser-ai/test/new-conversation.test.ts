import { afterEach, describe, expect, it, vi } from 'vitest';
import { initialState, pollNewConversations } from '../src/lib/triggers/new-conversation';
import { conversationPoller } from '../src/lib/triggers/conversation-poller';

const auth = { chatbotId: 'bot-1', apiKey: 'k' };

function pages({ list }: { list: Array<{ conversations: Array<{ id: string; createdAt: string }>; next?: string }> }) {
  const fn = vi.fn();
  for (const page of list) {
    fn.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true, data: { conversations: page.conversations, pagination: { nextCursor: page.next ?? null, hasMore: page.next !== undefined } } })),
    );
  }
  vi.stubGlobal('fetch', fn);
  return fn;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const T1 = '2026-11-01T00:00:00.000Z';
const T2 = '2026-11-02T00:00:00.000Z';

describe('new_conversation', () => {
  it('seeds state from the newest conversations', async () => {
    pages({ list: [{ conversations: [{ id: 'b', createdAt: T2 }, { id: 'a', createdAt: T1 }] }] });
    expect(await initialState({ auth })).toEqual({ lastCreatedAt: Date.parse(T2), seenIds: ['b'] });
  });

  it('emits ties on the boundary timestamp once', async () => {
    pages({ list: [{ conversations: [{ id: 'c', createdAt: T2 }, { id: 'b', createdAt: T2 }, { id: 'a', createdAt: T1 }] }] });
    const first = await pollNewConversations({ auth, storedState: { lastCreatedAt: Date.parse(T2), seenIds: ['b'] } });
    expect(first.items.map((c) => c.id)).toEqual(['c']);
    expect(first.state.seenIds.sort()).toEqual(['b', 'c']);
    pages({ list: [{ conversations: [{ id: 'c', createdAt: T2 }, { id: 'b', createdAt: T2 }] }] });
    const second = await pollNewConversations({ auth, storedState: first.state });
    expect(second.items).toEqual([]);
  });

  it('follows the cursor and emits oldest first', async () => {
    const fn = pages({ list: [
      { conversations: [{ id: 'd', createdAt: '2026-11-04T00:00:00.000Z' }], next: 'p2' },
      { conversations: [{ id: 'c', createdAt: '2026-11-03T00:00:00.000Z' }, { id: 'a', createdAt: T1 }] },
    ] });
    const result = await pollNewConversations({ auth, storedState: { lastCreatedAt: Date.parse(T1), seenIds: ['a'] } });
    expect(result.items.map((c) => c.id)).toEqual(['c', 'd']);
    expect(JSON.parse(fn.mock.calls[1][1].body).cursor).toBe('p2');
    expect(result.state).toEqual({ lastCreatedAt: Date.parse('2026-11-04T00:00:00.000Z'), seenIds: ['d'] });
  });

  it('does not produce state when a page fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 500 })));
    await expect(pollNewConversations({ auth, storedState: { lastCreatedAt: 0, seenIds: [] } })).rejects.toThrow('(500)');
  });
});

describe('new_conversation page cap and state edge cases', () => {
  it('keeps old seen ids when the newest item ties the watermark', async () => {
    pages({ list: [{ conversations: [{ id: 'x', createdAt: T2 }, { id: 'b', createdAt: T2 }] }] });
    const result = await pollNewConversations({ auth, storedState: { lastCreatedAt: Date.parse(T2), seenIds: ['b'] } });
    expect(result.items.map((c) => c.id)).toEqual(['x']);
    expect(result.state.seenIds.sort()).toEqual(['b', 'x']);
  });

  it('treats corrupt state as now and emits nothing older', async () => {
    pages({ list: [{ conversations: [{ id: 'old', createdAt: T1 }] }] });
    const result = await pollNewConversations({ auth, storedState: { foo: 1 } });
    expect(result.items).toEqual([]);
  });
});

describe('new_lead_conversation', () => {
  it('sends the lead filter and handles ties', async () => {
    const { pollNewLeadConversations } = await import('../src/lib/triggers/new-lead-conversation');
    const fn = pages({ list: [{ conversations: [{ id: 'y', createdAt: T2 }, { id: 'x', createdAt: T2 }, { id: 'w', createdAt: T1 }] }] });
    const result = await pollNewLeadConversations({ auth, storedState: { watermark: Date.parse(T2), seenIds: ['x'] } });
    const sent = JSON.parse(fn.mock.calls[0][1].body);
    expect(sent).toMatchObject({ clientType: 'lead', sortBy: 'createdAt', sortOrder: 'asc', createdAfter: new Date(Date.parse(T2) - 1).toISOString(), includeMessages: true });
    expect(sent.createdBefore).toBeUndefined();
    expect(result.items.map((c) => c.id)).toEqual(['y']);
    expect(result.state.seenIds.sort()).toEqual(['x', 'y']);
  });

  it('baseline emits nothing and records the newest', async () => {
    const { leadBaseline } = await import('../src/lib/triggers/new-lead-conversation');
    pages({ list: [{ conversations: [{ id: 'y', createdAt: T2 }] }] });
    expect(await leadBaseline({ auth })).toEqual({ watermark: Date.parse(T2), seenIds: ['y'] });
  });
});

describe('conversation_updated', () => {
  const options = { includeMessages: false, status: 'any' };

  function conv({ id, updatedAt }: { id: string; updatedAt: string }) {
    return { id, createdAt: T1, updatedAt };
  }

  it('baseline then no repeat for the same updatedAt, refire on a new update', async () => {
    const { pollUpdatedConversations, updatedBaseline } = await import('../src/lib/triggers/conversation-updated');
    pages({ list: [{ conversations: [conv({ id: 'a', updatedAt: T2 })] }] });
    const base = await updatedBaseline({ auth, options });
    expect(base).toEqual({ watermark: Date.parse(T2), seenIds: [`a|${T2}`] });

    pages({ list: [{ conversations: [conv({ id: 'a', updatedAt: T2 }), conv({ id: 'b', updatedAt: T1 })] }] });
    const same = await pollUpdatedConversations({ auth, options, storedState: base });
    expect(same.items).toEqual([]);

    const T3 = '2026-11-03T00:00:00.000Z';
    pages({ list: [{ conversations: [conv({ id: 'a', updatedAt: T3 }), conv({ id: 'c', updatedAt: T2 })] }] });
    const next = await pollUpdatedConversations({ auth, options, storedState: same.state });
    expect(next.items.map((c) => c.id)).toEqual(['c', 'a']);
    expect(next.state).toEqual({ watermark: Date.parse(T3), seenIds: [`a|${T3}`] });
  });

  it('sends sortBy updatedAt, the status filter and includeMessages', async () => {
    const { pollUpdatedConversations } = await import('../src/lib/triggers/conversation-updated');
    const fn = pages({ list: [{ conversations: [] }] });
    await pollUpdatedConversations({ auth, options: { includeMessages: true, status: 'closed' }, storedState: { watermark: 0, seenIds: [] } });
    expect(JSON.parse(fn.mock.calls[0][1].body)).toMatchObject({ sortBy: 'updatedAt', sortOrder: 'desc', status: 'closed', includeMessages: true });
  });

  it('omits status when any', async () => {
    const { pollUpdatedConversations } = await import('../src/lib/triggers/conversation-updated');
    const fn = pages({ list: [{ conversations: [] }] });
    await pollUpdatedConversations({ auth, options, storedState: { watermark: 0, seenIds: [] } });
    const sent = JSON.parse(fn.mock.calls[0][1].body);
    expect(sent.status).toBeUndefined();
    expect(sent.includeMessages).toBe(true);
  });
});

describe('enableState', () => {
  it('keeps a stored checkpoint on a republish so waiting items still fire', async () => {
    const saved = new Map<string, unknown>([['k', { watermark: 5, seenIds: ['a'] }]]);
    const store = { get: async (key: string) => saved.get(key), put: async (key: string, value: unknown) => saved.set(key, value) };
    const seed = vi.fn(async () => ({ watermark: 99, seenIds: [] }));
    await conversationPoller.enableState({ store, key: 'k', scope: 'bot-1', isState: conversationPoller.isState, seed });
    expect(seed).not.toHaveBeenCalled();
    expect(saved.get('k')).toEqual({ watermark: 5, seenIds: ['a'] });
  });

  it('seeds a baseline when nothing valid is stored', async () => {
    const saved = new Map<string, unknown>();
    const store = { get: async (key: string) => saved.get(key), put: async (key: string, value: unknown) => saved.set(key, value) };
    await conversationPoller.enableState({ store, key: 'k', scope: 'bot-1', isState: conversationPoller.isState, seed: async () => ({ watermark: 99, seenIds: [] }) });
    expect(saved.get('k')).toEqual({ watermark: 99, seenIds: [] });
  });

  it('seeds a fresh baseline when the chatbot changed', async () => {
    const saved = new Map<string, unknown>([['k', { watermark: 5, seenIds: ['a'] }], ['k_scope', 'bot-1']]);
    const store = { get: async (key: string) => saved.get(key), put: async (key: string, value: unknown) => saved.set(key, value) };
    await conversationPoller.enableState({ store, key: 'k', scope: 'bot-2', isState: conversationPoller.isState, seed: async () => ({ watermark: 99, seenIds: [] }) });
    expect(saved.get('k')).toEqual({ watermark: 99, seenIds: [] });
    expect(saved.get('k_scope')).toBe('bot-2');
  });
});

describe('baseline ties', () => {
  it('baseline records every conversation at the newest timestamp across pages', async () => {
    pages({ list: [
      { conversations: Array.from({ length: 100 }, (_, i) => ({ id: `t${i}`, createdAt: T2 })), next: 'p2' },
      { conversations: [{ id: 't100', createdAt: T2 }, { id: 'old', createdAt: T1 }], next: 'p3' },
    ] });
    const state = await initialState({ auth });
    expect(state.lastCreatedAt).toBe(Date.parse(T2));
    expect(state.seenIds).toHaveLength(101);
    expect(state.seenIds).toContain('t100');
  });
});

type FakeConversation = { id: string; createdAt: number; updatedAt: number };

function fakeVendor({ rows, onRequest }: { rows: FakeConversation[]; onRequest?: () => void }) {
  const requests: Array<Record<string, unknown>> = [];
  const fn = vi.fn(async (_url: string, init: { body: string }) => {
    onRequest?.();
    const body = JSON.parse(init.body);
    requests.push(body);
    const field: 'createdAt' | 'updatedAt' = body.sortBy === 'createdAt' ? 'createdAt' : 'updatedAt';
    const after = body.createdAfter === undefined ? undefined : Date.parse(body.createdAfter);
    let list = rows.filter((row) => after === undefined || row.createdAt >= after);
    list = [...list].sort((x, y) => x[field] - y[field] || x.id.localeCompare(y.id));
    if (body.sortOrder === 'desc') {
      list.reverse();
    }
    if (body.cursor !== undefined) {
      const at = Date.parse(body.cursor);
      list = list.filter((row) => (body.sortOrder === 'desc' ? row[field] < at : row[field] > at));
    }
    const page = list.slice(0, body.limit);
    const last = page[page.length - 1];
    const hasMore = list.length > page.length;
    return new Response(
      JSON.stringify({
        success: true,
        data: {
          conversations: page.map((row) => ({ id: row.id, createdAt: new Date(row.createdAt).toISOString(), updatedAt: new Date(row.updatedAt).toISOString() })),
          pagination: { nextCursor: hasMore && last ? new Date(last[field]).toISOString() : null, hasMore },
        },
      }),
    );
  });
  vi.stubGlobal('fetch', fn);
  return { fn, requests };
}

describe('backlogs are delivered across polls', () => {
  it('delivers a 10,000-conversation backlog fully, oldest first, with no duplicates', async () => {
    const base = Date.parse('2026-11-10T00:00:00.000Z');
    const rows = Array.from({ length: 10_000 }, (_, i) => ({ id: `n${i}`, createdAt: base + Math.floor(i / 3) * 1000, updatedAt: base }));
    const { requests } = fakeVendor({ rows });
    let state: unknown = { lastCreatedAt: base - 1000, seenIds: [] };
    const delivered: string[] = [];
    for (let poll = 0; poll < 30; poll++) {
      const result = await pollNewConversations({ auth, storedState: state });
      expect(result.items.length).toBeLessThanOrEqual(500);
      delivered.push(...result.items.map((c) => c.id));
      state = result.state;
    }
    expect(delivered).toHaveLength(10_000);
    expect(new Set(delivered).size).toBe(10_000);
    expect(delivered[0]).toBe('n0');
    expect(requests[0]).toMatchObject({ sortBy: 'createdAt', sortOrder: 'asc', createdAfter: new Date(base - 1001).toISOString(), limit: 100 });
    expect(requests.every((r) => r.createdBefore === undefined)).toBe(true);
  });

  it('continues a state saved by the previous version', async () => {
    const base = Date.parse('2026-11-10T00:00:00.000Z');
    const rows = [
      { id: 'old', createdAt: base, updatedAt: base },
      { id: 'tie', createdAt: base, updatedAt: base },
      { id: 'new', createdAt: base + 5, updatedAt: base },
    ];
    fakeVendor({ rows });
    const result = await pollNewConversations({ auth, storedState: { lastCreatedAt: base, seenIds: ['old'] } });
    expect(result.items.map((c) => c.id)).toEqual(['tie', 'new']);
    expect(result.state).toEqual({ lastCreatedAt: base + 5, seenIds: ['new'] });
  });

  it('run() returns items and saves the checkpoint without throwing on a large backlog', async () => {
    const { newConversation } = await import('../src/lib/triggers/new-conversation');
    const base = Date.parse('2026-11-10T00:00:00.000Z');
    fakeVendor({ rows: Array.from({ length: 2000 }, (_, i) => ({ id: `r${i}`, createdAt: base + i, updatedAt: base })) });
    const saved = new Map<string, unknown>([['denser_ai_new_conversation_state', { lastCreatedAt: base - 1, seenIds: [] }]]);
    const store = { get: async (key: string) => saved.get(key), put: async (key: string, value: unknown) => saved.set(key, value) };
    const items = await Reflect.apply(newConversation.run, newConversation, [{ auth: { props: auth }, store, propsValue: {} }]);
    expect(items).toHaveLength(500);
    expect(saved.get('denser_ai_new_conversation_state')).toEqual({ lastCreatedAt: base + 499, seenIds: ['r499'] });
  });

  it('conversation_updated completes a backlog over the budget, delivering updates made during the backfill', async () => {
    const { pollUpdatedConversations } = await import('../src/lib/triggers/conversation-updated');
    const options = { includeMessages: false, status: 'any' };
    const base = Date.parse('2026-11-10T00:00:00.000Z');
    const rows = Array.from({ length: 3000 }, (_, i) => ({ id: `u${i}`, createdAt: base, updatedAt: base + 1000 + Math.floor(i / 2) }));
    rows.push({ id: 'stale', createdAt: base, updatedAt: base - 5 });
    fakeVendor({ rows });
    let state: unknown = { watermark: base, seenIds: [] };
    const delivered: string[] = [];
    const realNow = Date.now;
    let clock = realNow();
    Date.now = () => (clock += 3000);
    try {
      for (let poll = 0; poll < 40; poll++) {
        if (poll === 3) {
          rows[0].updatedAt = base + 9000;
          rows[2999].updatedAt = base + 9001;
        }
        const result = await pollUpdatedConversations({ auth, options, storedState: state });
        expect(result.items.length).toBeLessThanOrEqual(500);
        delivered.push(...result.items.map((c) => `${c.id}|${c.updatedAt}`));
        state = result.state;
      }
    } finally {
      Date.now = realNow;
    }
    expect(new Set(delivered).size).toBe(delivered.length);
    const ids = new Set(delivered.map((k) => k.split('|')[0]));
    expect(ids.size).toBe(3000);
    expect(ids.has('stale')).toBe(false);
    expect(delivered).toContain(`u0|${new Date(base + 9000).toISOString()}`);
    expect(delivered).toContain(`u2999|${new Date(base + 9001).toISOString()}`);
    expect(state).toMatchObject({ watermark: base + 9001 });
  });
});

function withClock<T>({ step, run }: { step: number; run: () => Promise<T> }): Promise<T> {
  const realNow = Date.now;
  let clock = realNow();
  Date.now = () => (clock += step);
  return run().finally(() => {
    Date.now = realNow;
  });
}

describe('page boundaries inside ties and slow pages', () => {
  const base = Date.parse('2026-11-10T00:00:00.000Z');

  it('forward: a page ending inside a tie of 3 delivers all 3', async () => {
    const rows = Array.from({ length: 99 }, (_, i) => ({ id: `a${String(i).padStart(3, '0')}`, createdAt: base + i, updatedAt: base }));
    rows.push({ id: 't1', createdAt: base + 500, updatedAt: base }, { id: 't2', createdAt: base + 500, updatedAt: base }, { id: 't3', createdAt: base + 500, updatedAt: base });
    rows.push({ id: 'z', createdAt: base + 600, updatedAt: base });
    fakeVendor({ rows });
    const result = await pollNewConversations({ auth, storedState: { lastCreatedAt: base - 1, seenIds: [] } });
    const ids = result.items.map((c) => c.id);
    expect(ids).toHaveLength(103);
    expect(ids).toEqual(expect.arrayContaining(['t1', 't2', 't3', 'z']));
  });

  it('descending: a resumed backfill whose page ends inside a tie of 3 delivers all 3', async () => {
    const { pollUpdatedConversations } = await import('../src/lib/triggers/conversation-updated');
    const options = { includeMessages: false, status: 'any' };
    const rows = Array.from({ length: 99 }, (_, i) => ({ id: `b${String(i).padStart(3, '0')}`, createdAt: base, updatedAt: base + 1000 - i }));
    rows.push({ id: 't1', createdAt: base, updatedAt: base + 500 }, { id: 't2', createdAt: base, updatedAt: base + 500 }, { id: 't3', createdAt: base, updatedAt: base + 500 });
    rows.push({ id: 'low', createdAt: base, updatedAt: base + 10 });
    fakeVendor({ rows });
    const first = await withClock({ step: 30_000, run: () => pollUpdatedConversations({ auth, options, storedState: { watermark: base, seenIds: [] } }) });
    expect(first.state.backfill).toBeDefined();
    const second = await pollUpdatedConversations({ auth, options, storedState: first.state });
    const ids = [...first.items, ...second.items].map((c) => c.id);
    expect(ids).toHaveLength(103);
    expect(new Set(ids).size).toBe(103);
    expect(ids).toEqual(expect.arrayContaining(['t1', 't2', 't3', 'low']));
    expect(second.state).toMatchObject({ watermark: base + 1000, seenIds: [`b000|${new Date(base + 1000).toISOString()}`] });
    expect(second.state.backfill).toBeUndefined();
  });

  it('forward: a slow-page poll stops at the budget and the next poll continues with no loss', async () => {
    const rows = Array.from({ length: 450 }, (_, i) => ({ id: `s${i}`, createdAt: base + i, updatedAt: base }));
    const { requests } = fakeVendor({ rows });
    const first = await withClock({ step: 30_000, run: () => pollNewConversations({ auth, storedState: { lastCreatedAt: base - 1, seenIds: [] } }) });
    expect(requests).toHaveLength(1);
    expect(first.items).toHaveLength(100);
    expect(first.state).toEqual({ lastCreatedAt: base + 99, seenIds: ['s99'] });
    const second = await pollNewConversations({ auth, storedState: first.state });
    const ids = [...first.items, ...second.items].map((c) => c.id);
    expect(new Set(ids).size).toBe(450);
    expect(ids).toHaveLength(450);
  });
});
