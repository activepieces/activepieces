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
  it('emits the oldest 500 of a 510 burst first and the newest 10 on the next poll', async () => {
    const base = Date.parse('2026-11-10T00:00:00.000Z');
    const all = Array.from({ length: 510 }, (_, i) => ({ id: `c${i}`, createdAt: new Date(base - i * 1000).toISOString() }));
    const burst = () =>
      Array.from({ length: 6 }, (_, p) => ({
        conversations: all.slice(p * 100, p * 100 + 100),
        next: p < 5 ? `c${p + 1}` : undefined,
      }));
    const start = { lastCreatedAt: base - 600 * 1000, seenIds: [] };
    pages({ list: burst() });
    const first = await pollNewConversations({ auth, storedState: start });
    expect(first.items).toHaveLength(500);
    expect(first.items[0].id).toBe('c509');
    expect(first.items[499].id).toBe('c10');
    pages({ list: burst() });
    const second = await pollNewConversations({ auth, storedState: first.state });
    expect(second.items.map((c) => c.id)).toEqual(['c9', 'c8', 'c7', 'c6', 'c5', 'c4', 'c3', 'c2', 'c1', 'c0']);
    expect(new Set([...first.items, ...second.items].map((c) => c.id)).size).toBe(510);
  });

  it('scans a backlog past 20 pages and emits its oldest 500 first', async () => {
    const base = Date.parse('2026-11-10T00:00:00.000Z');
    const list = Array.from({ length: 21 }, (_, p) => ({
      conversations: Array.from({ length: 100 }, (_, i) => ({ id: `p${p}-${i}`, createdAt: new Date(base - (p * 100 + i) * 1000).toISOString() })),
      next: p < 20 ? `c${p + 1}` : undefined,
    }));
    const fn = pages({ list });
    const result = await pollNewConversations({ auth, storedState: { lastCreatedAt: Date.parse(T1), seenIds: [] } });
    expect(fn).toHaveBeenCalledTimes(21);
    expect(result.items).toHaveLength(500);
    expect(result.items[0].id).toBe('p20-99');
    expect(result.items[499].id).toBe('p16-0');
  });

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
    expect(sent).toMatchObject({ clientType: 'lead', sortBy: 'createdAt', sortOrder: 'desc', includeMessages: true });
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

describe('scan limit and baseline ties', () => {
  it('run() saves the moved checkpoint before it fails with the skipped-backlog message', async () => {
    const { newConversation } = await import('../src/lib/triggers/new-conversation');
    const { SKIPPED_BACKLOG_MESSAGE } = await import('../src/lib/triggers/conversation-poller');
    const base = Date.parse('2026-11-10T00:00:00.000Z');
    const list = Array.from({ length: 100 }, (_, p) => ({
      conversations: Array.from({ length: 100 }, (_, i) => ({ id: `r${p}-${i}`, createdAt: new Date(base - (p * 100 + i) * 1000).toISOString() })),
      next: `p${p + 1}`,
    }));
    pages({ list });
    const saved = new Map<string, unknown>([['denser_ai_new_conversation_state', { lastCreatedAt: base - 20_000_000, seenIds: [] }]]);
    const store = {
      get: async (key: string) => saved.get(key),
      put: async (key: string, value: unknown) => {
        saved.set(key, value);
        return value;
      },
      delete: async (key: string) => {
        saved.delete(key);
      },
    };
    const context = { auth: { props: auth }, store, propsValue: {} };
    await expect(Reflect.apply(newConversation.run, newConversation, [context])).rejects.toThrow(SKIPPED_BACKLOG_MESSAGE);
    expect(saved.get('denser_ai_new_conversation_state')).toMatchObject({ lastCreatedAt: base, seenIds: ['r0-0'] });
  });

  it('skips the backlog and moves the checkpoint to the newest conversation when more than 100 pages changed', async () => {
    const base = Date.parse('2026-11-10T00:00:00.000Z');
    const list = Array.from({ length: 100 }, (_, p) => ({
      conversations: Array.from({ length: 100 }, (_, i) => ({ id: `c${p}-${i}`, createdAt: new Date(base - (p * 100 + i) * 1000).toISOString() })),
      next: `p${p + 1}`,
    }));
    pages({ list });
    const result = await pollNewConversations({ auth, storedState: { lastCreatedAt: base - 20_000_000, seenIds: [] } });
    expect(result.skippedBacklog).toBe(true);
    expect(result.items).toEqual([]);
    expect(result.state.lastCreatedAt).toBe(base);
    expect(result.state.seenIds).toEqual(['c0-0']);
  });

  it('skips the backlog and moves to the newest conversation when the scan runs out of time', async () => {
    const base = Date.parse('2026-11-10T00:00:00.000Z');
    const list = Array.from({ length: 3 }, (_, p) => ({
      conversations: Array.from({ length: 100 }, (_, i) => ({ id: `d${p}-${i}`, createdAt: new Date(base - (p * 100 + i) * 1000).toISOString() })),
      next: `p${p + 1}`,
    }));
    pages({ list });
    const realNow = Date.now;
    let calls = 0;
    Date.now = () => realNow() + (calls++ > 1 ? 30_000 : 0);
    try {
      const result = await pollNewConversations({ auth, storedState: { lastCreatedAt: base - 20_000_000, seenIds: [] } });
      expect(result.skippedBacklog).toBe(true);
      expect(result.state.lastCreatedAt).toBe(base);
    } finally {
      Date.now = realNow;
    }
  });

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
