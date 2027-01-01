import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { newPinOnBoard } from '../src/lib/triggers/new-pin-on-board';
import { PinterestCall, pinterestTest, TestStore } from './pinterest-test-helpers';

const trigger = pinterestTest.asPolling(newPinOnBoard);
const originalZone = process.env['TZ'];
const START = '2026-01-02T10:00:00Z';

let pins: Pin[];
let store: TestStore;
let calls: PinterestCall[];

afterAll(() => {
  if (originalZone === undefined) {
    delete process.env['TZ'];
  } else {
    process.env['TZ'] = originalZone;
  }
});

describe.each(['UTC', 'America/Los_Angeles'])('PIE-1675 class: New Pin on Board on a worker in %s', (zone) => {
  beforeEach(() => {
    process.env['TZ'] = zone;
    vi.useFakeTimers({ now: Date.parse(START), toFake: ['Date'] });
    pins = [pin({ id: 'old', created_at: '2026-01-01T00:00:00' })];
    store = pinterestTest.memoryStore();
    calls = pinterestTest.mockList({ items: () => pins });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  test('a new Pin fires once', async () => {
    await trigger.onEnable(context());
    expect(await poll()).toEqual([]);
    later(5);
    pins = [pin({ id: 'new', created_at: '2026-01-02T10:03:00' }), ...pins];
    expect(await poll()).toEqual(['new']);
    expect(await poll()).toEqual([]);
  });

  test('a time without a zone is read as UTC', async () => {
    store = pinterestTest.memoryStore({ lastPoll: Date.parse(START) });
    pins = [pin({ id: 'old', created_at: '2026-01-02T09:00:00' })];
    expect(await poll()).toEqual([]);
  });

  test('two Pins created in the same second both fire, one check apart', async () => {
    await trigger.onEnable(context());
    later(5);
    pins = [pin({ id: 'x', created_at: '2026-01-02T10:03:00Z' }), ...pins];
    expect(await poll()).toEqual(['x']);
    pins = [pin({ id: 'y', created_at: '2026-01-02T10:03:00Z' }), ...pins];
    expect(await poll()).toEqual(['y']);
    expect(await poll()).toEqual([]);
  });

  test('a Pin without a date does not break the next check', async () => {
    await trigger.onEnable(context());
    later(5);
    pins = [pin({ id: 'undated', created_at: null }), pin({ id: 'n', created_at: '2026-01-02T10:03:00Z' }), ...pins];
    expect(await poll()).toEqual(['n']);
    pins = [pin({ id: 'z', created_at: '2026-01-02T10:04:00Z' }), ...pins];
    expect(await poll()).toEqual(['z']);
  });

  test('more new Pins than one check reads come out over two checks, each once', async () => {
    await trigger.onEnable(context());
    later(5);
    const added = Array.from({ length: 1050 }, (_, index) => pin({ id: `n${index}`, created_at: '2026-01-02T10:03:00Z' }));
    pins = [...added, ...pins];
    const first = await poll();
    const second = await poll();
    expect(first).toHaveLength(1000);
    expect(second).toHaveLength(50);
    expect(new Set([...first, ...second]).size).toBe(1050);
    expect(await poll()).toEqual([]);
  });

  test('a backlog started by 0.3.1 is finished without firing its first part again', async () => {
    store = pinterestTest.memoryStore({
      lastPoll: Date.parse(START),
      pendingBookmark: '100',
      pendingMaxEpoch: Date.parse('2026-01-02T10:03:00Z'),
    });
    later(5);
    pins = [
      ...Array.from({ length: 100 }, (_, index) => pin({ id: `fired${index}`, created_at: '2026-01-02T10:03:00Z' })),
      pin({ id: 'rest', created_at: '2026-01-02T10:02:00Z' }),
      ...pins,
    ];
    await trigger.onEnable(context({ isRepublish: true }));
    expect(await poll()).toEqual(['rest']);
    expect(await poll()).toEqual([]);
  });

  test('an outage in the middle of a backlog keeps the place where it stopped', async () => {
    await trigger.onEnable(context());
    later(5);
    pins = [...Array.from({ length: 1050 }, (_, index) => pin({ id: `n${index}`, created_at: '2026-01-02T10:03:00Z' })), ...pins];
    expect(await poll()).toHaveLength(1000);
    pinterestTest.mockPinterest(() => ({ status: 503, body: { code: 1, message: 'Down.' } }));
    await expect(poll()).rejects.toThrow(/Down\./);
    pinterestTest.mockList({ items: () => pins });
    expect(await poll()).toHaveLength(50);
    expect(await poll()).toEqual([]);
  });

  test.each([429, 500, 503])('one %s while resuming a backlog does not fire its first part again', async (status) => {
    await trigger.onEnable(context());
    later(5);
    pins = [...Array.from({ length: 1050 }, (_, index) => pin({ id: `n${index}`, created_at: '2026-01-02T10:03:00Z' })), ...pins];
    const first = await poll();
    failResumeOnce({ status, message: 'Try later.' });
    await expect(poll()).rejects.toThrow(/Try later\./);
    const second = await poll();
    expect(first).toHaveLength(1000);
    expect(second).toHaveLength(50);
    expect(new Set([...first, ...second]).size).toBe(1050);
    expect(await poll()).toEqual([]);
  });

  test('a bookmark that Pinterest no longer knows does not stop the trigger', async () => {
    store = pinterestTest.memoryStore({ lastPoll: Date.parse(START), pendingBookmark: 'gone' });
    later(5);
    pins = [pin({ id: 'n', created_at: '2026-01-02T10:03:00Z' }), ...pins];
    failResumeOnce({ status: 404, message: 'Bookmark not found.' });
    expect(await poll()).toEqual(['n']);
    expect(await poll()).toEqual([]);
  });

  test('the Pins of the chosen board are read', async () => {
    await trigger.onEnable(context({ boardId: '2' }));
    await poll({ boardId: '2' });
    expect(calls.at(-1)?.path).toBe('/boards/2/pins');
  });

  test('the sample shows the newest Pins first', async () => {
    pins = [1, 3, 2].map((day) => pin({ id: `d${day}`, created_at: `2025-01-0${day}T00:00:00` }));
    const sample = await trigger.test(context());
    expect(pinterestTest.valuesOf({ items: sample, key: 'id' })).toEqual(['d3', 'd2', 'd1']);
  });
});

function context({ isRepublish, boardId = '1' }: ContextInput = {}) {
  return pinterestTest.triggerContext({
    trigger,
    propsValue: { board_id: boardId, ad_account_id: undefined, creative_types: undefined },
    store,
    isRepublish,
  });
}

function failResumeOnce({ status, message }: { status: number; message: string }) {
  let failed = false;
  pinterestTest.mockPinterest(({ query }) => {
    if (!failed && query['bookmark'] !== undefined) {
      failed = true;
      return { status, body: { code: 1, message } };
    }
    const start = Number(query['bookmark'] ?? 0);
    const next = start + Number(query['page_size']);
    return { body: { items: pins.slice(start, next), bookmark: next < pins.length ? String(next) : null } };
  });
}

async function poll(input: ContextInput = {}) {
  return pinterestTest.valuesOf({ items: await trigger.run(context(input)), key: 'id' });
}

function later(minutes: number) {
  vi.setSystemTime(Date.now() + minutes * 60_000);
}

function pin({ id, created_at }: { id: string; created_at: string | null }): Pin {
  return { id, created_at };
}

type Pin = { id: string; created_at: string | null };

type ContextInput = { isRepublish?: boolean; boardId?: string };
