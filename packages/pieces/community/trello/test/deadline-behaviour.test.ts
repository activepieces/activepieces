import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { httpClient } from '@activepieces/pieces-common';
import { AppConnectionType, TriggerStrategy } from '@activepieces/pieces-framework';
import '../src';
import { deadlineTrigger } from '../src/lib/triggers/deadline';

type VendorCard = { id: string; name: string; due: string | null; dueComplete: boolean; closed: boolean; idList: string };

const MIN = 60_000;
const HOUR = 60 * MIN;
const STATE_KEY = 'trello_deadline_state_v1';
const DEFAULT_PROPS = { board_id: 'board1', time_before_due: 2, time_unit: 'hours' };

const vendor: { cards: VendorCard[]; fail: boolean; urls: string[] } = { cards: [], fail: false, urls: [] };
let clock = Date.parse('2026-11-01T10:00:00.000Z');

const at = (offsetMs: number) => new Date(clock + offsetMs).toISOString();
const advance = (ms: number) => {
  clock += ms;
};

function addCard({ id, due, idList = 'list1' }: { id: string; due: string | null; idList?: string }) {
  vendor.cards.push({ id, name: `Card ${id}`, due, dueComplete: false, closed: false, idList });
}

function findCard({ id }: { id: string }): VendorCard {
  const card = vendor.cards.find((candidate) => candidate.id === id);
  if (!card) {
    throw new Error(`missing card ${id}`);
  }
  return card;
}

type PollingTrigger = Extract<typeof deadlineTrigger, { type: TriggerStrategy.POLLING }>;
type PollingContext = Parameters<PollingTrigger['run']>[0];

function pollingTrigger(): PollingTrigger {
  if (deadlineTrigger.type === TriggerStrategy.POLLING) {
    return deadlineTrigger;
  }
  throw new Error('deadline must be a polling trigger');
}

const trigger = pollingTrigger();

function isShape<T>(value: unknown): value is T {
  return value !== undefined;
}

function idOf(value: unknown): string {
  return typeof value === 'object' && value !== null && 'id' in value && typeof value.id === 'string' ? value.id : '';
}

function keysOf(value: unknown): string[] {
  return typeof value === 'object' && value !== null ? Object.keys(value).sort() : [];
}

function installFakeVendor() {
  vi.spyOn(Date, 'now').mockImplementation(() => clock);
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
    vendor.urls.push(request.url);
    if (vendor.fail) {
      throw new Error('Trello 500');
    }
    const listMatch = /lists\/([^/]+)\/cards/.exec(request.url);
    const visible = vendor.cards.filter((card) => !card.closed && (!listMatch || card.idList === listMatch[1]));
    const response = { status: 200, headers: {}, body: visible.map((card) => ({ ...card })) };
    if (!isShape<Awaited<ReturnType<typeof httpClient.sendRequest>>>(response)) {
      throw new Error('unreachable');
    }
    return response;
  });
}

function memoryStore() {
  const data = new Map<string, string>();
  return {
    data,
    store: {
      put: async <T>(key: string, value: T) => {
        data.set(key, JSON.stringify(value));
        return value;
      },
      get: async <T>(key: string): Promise<T | null> => {
        const raw = data.get(key);
        if (raw === undefined) {
          return null;
        }
        const parsed: unknown = JSON.parse(raw);
        return isShape<T>(parsed) ? parsed : null;
      },
      delete: async (key: string) => {
        data.delete(key);
      },
    },
  };
}

function hookContext({ store, isRepublish, propsValue }: { store: ReturnType<typeof memoryStore>['store']; isRepublish?: boolean; propsValue?: Record<string, unknown> }): PollingContext {
  const props: Record<string, unknown> = { ...DEFAULT_PROPS, ...propsValue };
  return {
    auth: { type: AppConnectionType.BASIC_AUTH, username: 'api-key', password: 'token' },
    propsValue: {
      board_id: String(props.board_id),
      list_id_opt: typeof props.list_id_opt === 'string' ? props.list_id_opt : undefined,
      time_before_due: Number(props.time_before_due),
      time_unit: String(props.time_unit),
    },
    store,
    isRepublish,
    flows: {
      list: async () => ({ data: [], next: null, previous: null }),
      current: { id: 'test-flow-id', version: { id: 'test-flow-version-id' } },
    },
    step: { name: 'test-step' },
    project: { id: 'test-project-id', externalId: async () => undefined },
    connections: { get: async () => null },
    server: { apiUrl: 'http://localhost:3000', publicUrl: 'http://localhost:4200', token: 'test-token' },
    setSchedule: () => undefined,
    files: { write: async () => 'test-file-url', upload: async () => ({ id: 'test-file-id', url: 'test-file-url' }) },
  };
}

const ids = (events: unknown[]) => events.map(idOf);

function seenSize({ data }: { data: Map<string, string> }): number {
  const raw = data.get(STATE_KEY);
  return raw === undefined ? 0 : Object.keys(JSON.parse(raw).seen).length;
}

async function enabled(params?: { propsValue?: Record<string, unknown> }) {
  const memory = memoryStore();
  await trigger.onEnable(hookContext({ store: memory.store, propsValue: params?.propsValue }));
  const poll = async (propsValue?: Record<string, unknown>) => ids(await trigger.run(hookContext({ store: memory.store, propsValue })));
  return { ...memory, poll };
}

beforeEach(() => {
  vendor.cards = [];
  vendor.fail = false;
  vendor.urls = [];
  clock = Date.parse('2026-11-01T10:00:00.000Z');
  installFakeVendor();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Trello Card Deadline behaviour', () => {
  it('fires once when a card enters the window across polls', async () => {
    const { poll } = await enabled();
    expect(await poll()).toEqual([]);
    addCard({ id: 'A', due: at(HOUR) });
    expect(await poll()).toEqual(['A']);
    expect(await poll()).toEqual([]);
  });

  it('fires for a sooner card after a later card and for cards entering in reverse due order', async () => {
    const { poll } = await enabled();
    addCard({ id: 'late', due: at(110 * MIN) });
    expect(await poll()).toEqual(['late']);
    addCard({ id: 'soon', due: at(20 * MIN) });
    expect(await poll()).toEqual(['soon']);
    addCard({ id: 'c3', due: at(90 * MIN) });
    addCard({ id: 'c2', due: at(60 * MIN) });
    addCard({ id: 'c1', due: at(30 * MIN) });
    expect(await poll()).toEqual(['c1', 'c2', 'c3']);
    expect(await poll()).toEqual([]);
  });

  it('fires once a card created outside the window comes into it', async () => {
    const { poll } = await enabled();
    addCard({ id: 'A', due: at(5 * HOUR) });
    expect(await poll()).toEqual([]);
    advance(2 * HOUR);
    expect(await poll()).toEqual([]);
    advance(90 * MIN);
    expect(await poll()).toEqual(['A']);
    expect(await poll()).toEqual([]);
  });

  it('fires again when the due date changes and never when it stays the same', async () => {
    const { poll } = await enabled();
    addCard({ id: 'A', due: at(90 * MIN) });
    expect(await poll()).toEqual(['A']);
    expect(await poll()).toEqual([]);
    findCard({ id: 'A' }).due = at(30 * MIN);
    expect(await poll()).toEqual(['A']);
    findCard({ id: 'A' }).due = at(100 * MIN);
    expect(await poll()).toEqual(['A']);
    expect(await poll()).toEqual([]);
  });

  it('fires every card that shares a due timestamp, including one added later', async () => {
    const { poll } = await enabled();
    const due = at(HOUR);
    addCard({ id: 'tie-a', due });
    addCard({ id: 'tie-b', due });
    expect(await poll()).toEqual(['tie-a', 'tie-b']);
    addCard({ id: 'tie-c', due });
    expect(await poll()).toEqual(['tie-c']);
    expect(await poll()).toEqual([]);
  });

  it('never fires past-due cards and fires in-window cards once on the first poll', async () => {
    addCard({ id: 'past', due: at(-HOUR) });
    addCard({ id: 'inside', due: at(HOUR) });
    const { poll } = await enabled();
    expect(await poll()).toEqual(['inside']);
    expect(await poll()).toEqual([]);
  });

  it('skips completed, due-less and archived cards and keeps their entries until the due passes', async () => {
    const { poll, data } = await enabled();
    addCard({ id: 'A', due: at(HOUR) });
    addCard({ id: 'B', due: at(HOUR) });
    addCard({ id: 'C', due: at(HOUR) });
    expect(await poll()).toEqual(['A', 'B', 'C']);
    expect(seenSize({ data })).toBe(3);
    findCard({ id: 'A' }).dueComplete = true;
    findCard({ id: 'B' }).due = null;
    findCard({ id: 'C' }).closed = true;
    expect(await poll()).toEqual([]);
    expect(seenSize({ data })).toBe(2);
    findCard({ id: 'A' }).dueComplete = false;
    findCard({ id: 'C' }).closed = false;
    expect(await poll()).toEqual([]);
    findCard({ id: 'B' }).due = at(HOUR);
    expect(await poll()).toEqual(['B']);
  });

  it('does not re-fire a card moved out of the watched list and back with the same due', async () => {
    const props = { ...DEFAULT_PROPS, list_id_opt: 'todo' };
    const { poll } = await enabled({ propsValue: props });
    addCard({ id: 'T', due: at(HOUR), idList: 'todo' });
    expect(await poll(props)).toEqual(['T']);
    findCard({ id: 'T' }).idList = 'done';
    expect(await poll(props)).toEqual([]);
    findCard({ id: 'T' }).idList = 'todo';
    expect(await poll(props)).toEqual([]);
  });

  it('fires once when the due changes and prunes entries once their due passes', async () => {
    const { poll, data } = await enabled();
    addCard({ id: 'A', due: at(HOUR) });
    addCard({ id: 'gone', due: at(30 * MIN) });
    expect(await poll()).toEqual(['gone', 'A']);
    vendor.cards = vendor.cards.filter((card) => card.id !== 'gone');
    findCard({ id: 'A' }).due = at(90 * MIN);
    expect(await poll()).toEqual(['A']);
    expect(await poll()).toEqual([]);
    expect(seenSize({ data })).toBe(2);
    advance(31 * MIN);
    expect(await poll()).toEqual([]);
    expect(seenSize({ data })).toBe(1);
    advance(60 * MIN);
    expect(await poll()).toEqual([]);
    expect(seenSize({ data })).toBe(0);
  });


  it('skips an invalid due date and a far-future due without blocking other cards', async () => {
    const { poll } = await enabled();
    addCard({ id: 'bad', due: 'garbage' });
    addCard({ id: 'far', due: at(400 * 24 * HOUR) });
    addCard({ id: 'ok', due: at(HOUR) });
    expect(await poll()).toEqual(['ok']);
    addCard({ id: 'ok2', due: at(30 * MIN) });
    expect(await poll()).toEqual(['ok2']);
  });

  it('keeps state across a republish', async () => {
    const { poll, store } = await enabled();
    addCard({ id: 'A', due: at(HOUR) });
    expect(await poll()).toEqual(['A']);
    await trigger.onDisable(hookContext({ store, isRepublish: true }));
    await trigger.onEnable(hookContext({ store, isRepublish: true }));
    expect(await poll()).toEqual([]);
    addCard({ id: 'D', due: at(20 * MIN) });
    expect(await poll()).toEqual(['D']);
    expect(await poll()).toEqual([]);
  });

  it('keeps reminders across a props change so already-reminded cards do not re-fire', async () => {
    const { poll, store, data } = await enabled();
    addCard({ id: 'A', due: at(HOUR) });
    expect(await poll()).toEqual(['A']);
    const changed = { ...DEFAULT_PROPS, time_before_due: 3 };
    await trigger.onEnable(hookContext({ store, propsValue: changed }));
    expect(JSON.parse(data.get(STATE_KEY) ?? '{}').propsKey).toBe(JSON.stringify(['board1', null, 3, 'hours']));
    expect(await poll(changed)).toEqual([]);
    addCard({ id: 'B', due: at(150 * MIN) });
    expect(await poll(changed)).toEqual(['B']);
  });

  it('does not re-fire after a republish that changes lead time, unit or list', async () => {
    const { poll, store } = await enabled();
    addCard({ id: 'A', due: at(HOUR), idList: 'todo' });
    expect(await poll()).toEqual(['A']);
    const variants = [
      { ...DEFAULT_PROPS, time_before_due: 5 },
      { ...DEFAULT_PROPS, time_before_due: 90, time_unit: 'minutes' },
      { ...DEFAULT_PROPS, list_id_opt: 'todo' },
    ];
    for (const variant of variants) {
      await trigger.onDisable(hookContext({ store, isRepublish: true, propsValue: variant }));
      await trigger.onEnable(hookContext({ store, isRepublish: true, propsValue: variant }));
      expect(await poll(variant)).toEqual([]);
    }
  });


  it('scopes to the optional list', async () => {
    const props = { ...DEFAULT_PROPS, list_id_opt: 'todo' };
    const { poll } = await enabled({ propsValue: props });
    addCard({ id: 'T', due: at(HOUR), idList: 'todo' });
    addCard({ id: 'X', due: at(HOUR), idList: 'done' });
    expect(await poll(props)).toEqual(['T']);
    expect(vendor.urls.at(-1)).toContain('lists/todo/cards');
  });

  it('does not repeat reminders already sent by the legacy polling state on upgrade', async () => {
    const memory = memoryStore();
    addCard({ id: 'sent', due: at(30 * MIN) });
    addCard({ id: 'new', due: at(90 * MIN) });
    await memory.store.put('lastPoll', clock + 30 * MIN);
    await trigger.onEnable(hookContext({ store: memory.store, isRepublish: true }));
    expect(ids(await trigger.run(hookContext({ store: memory.store })))).toEqual(['new']);
    expect(memory.data.has('lastPoll')).toBe(false);
    findCard({ id: 'sent' }).due = at(40 * MIN);
    expect(ids(await trigger.run(hookContext({ store: memory.store })))).toEqual(['sent']);
  });

  it('applies the legacy cutoff when run() finds no new state', async () => {
    const memory = memoryStore();
    addCard({ id: 'sent', due: at(30 * MIN) });
    addCard({ id: 'new', due: at(90 * MIN) });
    await memory.store.put('lastPoll', clock + 30 * MIN);
    expect(ids(await trigger.run(hookContext({ store: memory.store })))).toEqual(['new']);
    expect(memory.data.has('lastPoll')).toBe(false);
  });

  it('uses the legacy cutoff only on the first poll after an upgrade, so a sooner card added later still fires', async () => {
    const memory = memoryStore();
    addCard({ id: 'sent', due: at(30 * MIN) });
    await memory.store.put('lastPoll', clock + 30 * MIN);
    expect(ids(await trigger.run(hookContext({ store: memory.store })))).toEqual([]);
    addCard({ id: 'sooner', due: at(10 * MIN) });
    expect(ids(await trigger.run(hookContext({ store: memory.store })))).toEqual(['sooner']);
    expect(ids(await trigger.run(hookContext({ store: memory.store })))).toEqual([]);
  });

  it('keeps entries of cards still on the board when the history is full', async () => {
    const { poll, data } = await enabled();
    for (let index = 0; index < 5000; index++) {
      addCard({ id: `away-${index}`, due: at(10 * MIN + index * 100) });
    }
    expect(await poll()).toHaveLength(5000);
    for (let index = 0; index < 5000; index++) {
      findCard({ id: `away-${index}` }).closed = true;
    }
    addCard({ id: 'soon', due: at(5 * MIN) });
    expect(await poll()).toEqual(['soon']);
    expect(seenSize({ data })).toBe(5000);
    expect(await poll()).toEqual([]);
  });

  it('test() returns raw cards like run(), works with nothing in the window and leaves the store alone', async () => {
    addCard({ id: 'far', due: at(10 * HOUR) });
    addCard({ id: 'farther', due: at(20 * HOUR) });
    addCard({ id: 'done', due: at(HOUR) });
    findCard({ id: 'done' }).dueComplete = true;
    const memory = memoryStore();
    const sample = await trigger.test(hookContext({ store: memory.store }));
    expect(ids(sample)).toEqual(['far', 'farther']);
    expect(sample[0]).toEqual(findCard({ id: 'far' }));
    expect(memory.data.size).toBe(0);
    addCard({ id: 'in', due: at(HOUR) });
    expect(ids(await trigger.test(hookContext({ store: memory.store })))).toEqual(['in']);
    const { poll } = await enabled();
    const fired = await trigger.run(hookContext({ store: memoryStore().store }));
    expect(keysOf(fired[0])).toEqual(keysOf(sample[0]));
    expect(await poll()).toEqual(['in']);
  });

  it('throws on a vendor error without touching the store and fires on the next poll', async () => {
    const { poll, data } = await enabled();
    addCard({ id: 'A', due: at(HOUR) });
    const before = data.get(STATE_KEY);
    vendor.fail = true;
    await expect(poll()).rejects.toThrow('Trello 500');
    expect(data.get(STATE_KEY)).toBe(before);
    vendor.fail = false;
    expect(await poll()).toEqual(['A']);
  });

  it('caps the stored set at 5000 entries', async () => {
    const { poll, data } = await enabled();
    for (let index = 0; index < 6000; index++) {
      addCard({ id: `card-${index}`, due: at(MIN + index * 1000) });
    }
    expect(await poll()).toHaveLength(6000);
    expect(seenSize({ data })).toBe(5000);
  });

  it('keeps state on disable so a re-enable with the same props does not re-fire', async () => {
    const { poll, store, data } = await enabled();
    addCard({ id: 'A', due: at(HOUR) });
    expect(await poll()).toEqual(['A']);
    await trigger.onDisable(hookContext({ store }));
    expect(data.has(STATE_KEY)).toBe(true);
    await trigger.onEnable(hookContext({ store }));
    expect(await poll()).toEqual([]);
    addCard({ id: 'B', due: at(30 * MIN) });
    expect(await poll()).toEqual(['B']);
  });

  it('does not re-fire on a republish from an old platform without isRepublish', async () => {
    const { poll, store } = await enabled();
    addCard({ id: 'A', due: at(HOUR) });
    expect(await poll()).toEqual(['A']);
    await trigger.onDisable(hookContext({ store, isRepublish: undefined }));
    await trigger.onEnable(hookContext({ store, isRepublish: undefined }));
    expect(await poll()).toEqual([]);
  });
  it('resets to a fresh baseline on a plain disable and enable', async () => {
    const { poll, store, data } = await enabled();
    addCard({ id: 'A', due: at(HOUR) });
    expect(await poll()).toEqual(['A']);
    await trigger.onDisable(hookContext({ store, isRepublish: false }));
    expect(data.has(STATE_KEY)).toBe(false);
    await trigger.onEnable(hookContext({ store, isRepublish: false }));
    expect(await poll()).toEqual(['A']);
    expect(await poll()).toEqual([]);
  });

  it('resets on enable with isRepublish false even when state is still stored', async () => {
    const { poll, store } = await enabled();
    addCard({ id: 'A', due: at(HOUR) });
    expect(await poll()).toEqual(['A']);
    await trigger.onEnable(hookContext({ store, isRepublish: false }));
    expect(await poll()).toEqual(['A']);
  });

  it('keeps state on a republish with isRepublish true', async () => {
    const { poll, store, data } = await enabled();
    addCard({ id: 'A', due: at(HOUR) });
    expect(await poll()).toEqual(['A']);
    await trigger.onDisable(hookContext({ store, isRepublish: true }));
    expect(data.has(STATE_KEY)).toBe(true);
    await trigger.onEnable(hookContext({ store, isRepublish: true }));
    expect(await poll()).toEqual([]);
  });
});
