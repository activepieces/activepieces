import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { newBoard } from '../src/lib/triggers/new-board';
import { PinterestCall, pinterestTest, TestStore } from './pinterest-test-helpers';

const trigger = pinterestTest.asPolling(newBoard);
const originalZone = process.env['TZ'];
const START = '2026-01-02T10:00:00Z';

let boards: Board[];
let failOnPage: number | undefined;
let store: TestStore;
let calls: PinterestCall[];

afterAll(() => {
  if (originalZone === undefined) {
    delete process.env['TZ'];
  } else {
    process.env['TZ'] = originalZone;
  }
});

describe.each([
  { zone: 'UTC', offset: 0 },
  { zone: 'America/Los_Angeles', offset: 480 },
])('PIE-1675 New Board on a worker in $zone', ({ zone, offset }) => {
  beforeEach(() => {
    process.env['TZ'] = zone;
    vi.useFakeTimers({ now: Date.parse(START), toFake: ['Date'] });
    boards = oldBoards(3);
    failOnPage = undefined;
    store = pinterestTest.memoryStore();
    calls = pinterestTest.mockList({ items: () => boards, failOnPage: () => failOnPage });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  test('control: the worker really runs in this zone', () => {
    expect(new Date(START).getTimezoneOffset()).toBe(offset);
  });

  test.each([
    { place: 'first', index: 0 },
    { place: 'middle', index: 300 },
    { place: 'last', index: 600 },
  ])('a new board on the $place page fires once', async ({ index }) => {
    boards = oldBoards(600);
    await trigger.onEnable(context());
    expect(await poll()).toEqual([]);
    boards = [...boards.slice(0, index), board({ id: 'new', created_at: '2026-01-02T10:03:00Z' }), ...boards.slice(index)];
    later(5);
    expect(await poll()).toEqual(['new']);
    expect(await poll()).toEqual([]);
  });

  test('a new board past the old ten-page limit fires', async () => {
    boards = [...oldBoards(2900), board({ id: 'new', created_at: '2026-01-02T10:03:00Z' })];
    store = pinterestTest.memoryStore({ lastPoll: Date.parse(START) });
    later(5);
    expect(await poll()).toEqual(['new']);
  });

  test('asks for 250 boards per request, whatever Page Size says', async () => {
    boards = oldBoards(260);
    await trigger.onEnable(context());
    await poll();
    expect(calls.map(({ query }) => query)).toEqual([
      { page_size: '250' },
      { page_size: '250', bookmark: '250' },
    ]);
  });

  test('two boards created in the same second both fire, one check apart', async () => {
    await trigger.onEnable(context());
    later(5);
    boards = [...boards, board({ id: 'x', created_at: '2026-01-02T10:03:00Z' })];
    expect(await poll()).toEqual(['x']);
    boards = [...boards, board({ id: 'y', created_at: '2026-01-02T10:03:00Z' })];
    expect(await poll()).toEqual(['y']);
    expect(await poll()).toEqual([]);
  });

  test('a board created in the second the flow was turned on fires', async () => {
    vi.setSystemTime(Date.parse(START) + 400);
    await trigger.onEnable(context());
    boards = [...boards, board({ id: 'x', created_at: START })];
    expect(await poll()).toEqual(['x']);
    expect(await poll()).toEqual([]);
  });

  test('a time without a zone is read as UTC', async () => {
    store = pinterestTest.memoryStore({ lastPoll: Date.parse(START) });
    boards = [board({ id: 'old', created_at: '2026-01-02T09:00:00' })];
    expect(await poll()).toEqual([]);
    later(5);
    boards = [...boards, board({ id: 'new', created_at: '2026-01-02T10:03:00' })];
    expect(await poll()).toEqual(['new']);
    expect(await poll()).toEqual([]);
  });

  test('a board without a date, or with a date in the future, does not block the next one', async () => {
    await trigger.onEnable(context());
    boards = [board({ id: 'undated', created_at: null }), board({ id: 'future', created_at: '2030-01-01T00:00:00Z' }), board({ id: 'n', created_at: '2026-01-02T10:03:00Z' })];
    later(5);
    expect(await poll()).toEqual(['n']);
    boards = [...boards, board({ id: 'z', created_at: '2026-01-02T10:08:00Z' })];
    later(5);
    expect(await poll()).toEqual(['z']);
  });

  test('a renamed or edited board does not fire', async () => {
    await trigger.onEnable(context());
    boards = boards.map((item) => ({ ...item, name: 'renamed', board_pins_modified_at: '2026-01-02T10:03:00Z' }));
    later(5);
    expect(await poll()).toEqual([]);
  });

  test('an error on page 2 keeps the checkpoint', async () => {
    boards = [board({ id: 'new', created_at: '2026-01-02T10:03:00Z' }), ...oldBoards(300)];
    store = pinterestTest.memoryStore({ lastPoll: Date.parse(START) });
    later(5);
    failOnPage = 2;
    await expect(poll()).rejects.toThrow(/Something went wrong/);
    failOnPage = undefined;
    expect(await poll()).toEqual(['new']);
  });

  test('a list that takes too long fails before the engine stops the check, and keeps the checkpoint', async () => {
    store = pinterestTest.memoryStore({ lastPoll: Date.parse(START) });
    boards = [...oldBoards(2000), board({ id: 'new', created_at: '2026-01-02T10:03:00Z' })];
    later(5);
    calls = pinterestTest.mockPinterest(() => {
      vi.setSystemTime(Date.now() + 10_000);
      return { body: { items: [], bookmark: 'next' } };
    });
    await expect(poll()).rejects.toThrow(/took too long/);
    expect(calls).toHaveLength(5);
    pinterestTest.mockList({ items: () => boards });
    expect(await poll()).toEqual(['new']);
  });

  test('more than 5,000 boards fail with the limit and keep the checkpoint', async () => {
    await trigger.onEnable(context());
    const before = store.snapshot();
    boards = oldBoards(5001);
    await expect(poll()).rejects.toThrow(/up to 5,000 boards/);
    expect(store.snapshot()).toEqual(before);
    boards = oldBoards(5000);
    expect(await poll()).toEqual([]);
  });

  test('a board created during a republish fires once', async () => {
    await trigger.onEnable(context());
    later(5);
    boards = [...boards, board({ id: 'new', created_at: '2026-01-02T10:03:00Z' })];
    await trigger.onDisable(context({ isRepublish: true }));
    await trigger.onEnable(context({ isRepublish: true }));
    expect(await poll()).toEqual(['new']);
    await trigger.onEnable(context({ isRepublish: true }));
    expect(await poll()).toEqual([]);
  });

  test('turning off and on again skips the boards made in between', async () => {
    await trigger.onEnable(context());
    boards = [...boards, board({ id: 'between', created_at: '2026-01-02T10:03:00Z' })];
    await trigger.onDisable(context());
    later(5);
    await trigger.onEnable(context());
    expect(await poll()).toEqual([]);
  });

  test('the chosen ad account goes to Pinterest', async () => {
    await trigger.onEnable(context({ adAccountId: '77' }));
    await poll({ adAccountId: '77' });
    expect(calls.at(-1)?.query['ad_account_id']).toBe('77');
  });

  test('a flow from 0.3.1 fires the boards it missed once', async () => {
    store = pinterestTest.memoryStore({ lastPoll: Date.parse(START) + 123 });
    boards = [...oldBoards(300), board({ id: 'missed', created_at: '2026-01-02T10:03:00Z' })];
    later(60);
    await trigger.onEnable(context({ isRepublish: true }));
    expect(await poll()).toEqual(['missed']);
    expect(await poll()).toEqual([]);
  });

  test('a flow from 0.3.1 does not fire the board it saved last again', async () => {
    store = pinterestTest.memoryStore({ lastPoll: Date.parse('2026-01-02T09:59:00Z') });
    boards = [board({ id: 'seen', created_at: '2026-01-02T09:59:00Z' })];
    expect(await poll()).toEqual([]);
    expect(await poll()).toEqual([]);
  });

  test('the privacy filter goes to Pinterest, and All sends none', async () => {
    await trigger.onEnable(context());
    await poll({ privacy: 'SECRET' });
    await poll({ privacy: 'ALL' });
    expect(calls.map(({ query }) => query['privacy'])).toEqual(['SECRET', undefined]);
  });

  test('the sample shows the newest boards first and saves nothing', async () => {
    boards = [1, 2, 3, 4, 5, 6].map((day) => board({ id: `d${day}`, created_at: `2025-01-0${day}T00:00:00Z` }));
    const sample = await trigger.test(context());
    expect(pinterestTest.valuesOf({ items: sample, key: 'id' })).toEqual(['d6', 'd5', 'd4', 'd3', 'd2']);
    expect(store.snapshot()).toEqual({});
  });

  test('the sample shows the error Pinterest gave', async () => {
    failOnPage = 1;
    await expect(trigger.test(context())).rejects.toThrow(/Something went wrong/);
  });
});

function context({ isRepublish, adAccountId, privacy }: ContextInput = {}) {
  return pinterestTest.triggerContext({
    trigger,
    propsValue: { ad_account_id: adAccountId, privacy_filter: privacy, page_size: 25 },
    store,
    isRepublish,
  });
}

async function poll(input: ContextInput = {}) {
  return pinterestTest.valuesOf({ items: await trigger.run(context(input)), key: 'id' });
}

function later(minutes: number) {
  vi.setSystemTime(Date.now() + minutes * 60_000);
}

function board({ id, created_at }: { id: string; created_at: string | null }): Board {
  return { id, name: id, created_at };
}

function oldBoards(count: number): Board[] {
  return Array.from({ length: count }, (_, index) => board({ id: `old${index}`, created_at: '2020-01-01T20:10:40-00:00' }));
}

type Board = { id: string; name: string; created_at: string | null };

type ContextInput = { isRepublish?: boolean; adAccountId?: string; privacy?: string };
