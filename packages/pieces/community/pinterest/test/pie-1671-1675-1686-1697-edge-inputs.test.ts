import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createPin } from '../src/lib/actions/create-pin';
import { newBoard } from '../src/lib/triggers/new-board';
import { newFollower } from '../src/lib/triggers/new-follower';
import { newPinOnBoard } from '../src/lib/triggers/new-pin-on-board';
import { pinInput } from './pin-input';
import { pinterestTest, TestStore } from './pinterest-test-helpers';

const follower = pinterestTest.asPolling(newFollower);
const board = pinterestTest.asPolling(newBoard);
const pinOnBoard = pinterestTest.asPolling(newPinOnBoard);
const START = Date.parse('2026-01-02T10:00:00Z');

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('PIE-1671 New Follower with answers that are not a clean list', () => {
  test('entries without a usable username are skipped, and a name listed twice fires once', async () => {
    const store = pinterestTest.memoryStore({ followers: { usernames: ['a'], complete: true } });
    const items = [null, 5, 'x', {}, { username: null }, { username: '' }, { username: 7 }, { username: 'b' }, { username: 'b' }, { username: 'a' }];
    mockFollowers({ items });
    expect(await pollFollowers(store)).toEqual([{ username: 'b' }]);
    expect(await pollFollowers(store)).toEqual([]);
  });

  test.each([null, [], 'html', { items: null }, { items: {} }])('the answer %j fails and keeps the saved names', async (body) => {
    const store = pinterestTest.memoryStore({ followers: { usernames: ['a'], complete: true } });
    const before = store.snapshot();
    mockFollowers(body);
    await expect(pollFollowers(store)).rejects.toThrow(/unexpected response/);
    expect(store.snapshot()).toEqual(before);
  });

  test('a network error fails and keeps the saved names', async () => {
    const store = pinterestTest.memoryStore({ followers: { usernames: ['a'], complete: true } });
    const before = store.snapshot();
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('fetch failed');
    });
    await expect(pollFollowers(store)).rejects.toThrow(/fetch failed/);
    expect(store.snapshot()).toEqual(before);
  });

  test.each([{ followers: 'x' }, { followers: null }, { lastItem: '' }, { lastItem: 5 }])(
    'saved state %j that can not be read starts from the current followers',
    async (state) => {
      const store = pinterestTest.memoryStore(state);
      mockFollowers({ items: [{ username: 'b' }, { username: 'a' }] });
      expect(await pollFollowers(store)).toEqual([]);
      mockFollowers({ items: [{ username: 'c' }, { username: 'b' }, { username: 'a' }] });
      expect(await pollFollowers(store)).toEqual([{ username: 'c' }]);
    }
  );
});

describe('PIE-1675 triggers when Pinterest does not answer', () => {
  test.each([
    { name: 'New Follower', seconds: 15, poll: () => pollFollowers(pinterestTest.memoryStore()) },
    { name: 'New Board', seconds: 15, poll: () => pollBoards(pinterestTest.memoryStore({ lastPoll: START })) },
    {
      name: 'New Pin on Board, with a page to resume and one retry',
      seconds: 30,
      poll: () => pollPins(pinterestTest.memoryStore({ lastPoll: START, pendingBookmark: 'p' })),
    },
  ])('$name gives up after $seconds seconds', async ({ seconds, poll }) => {
    vi.useFakeTimers({ now: START });
    vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
      return new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      });
    });
    const outcome = expect(poll()).rejects.toThrow(/timed out/);
    await vi.advanceTimersByTimeAsync(seconds * 1000);
    await outcome;
    expect(Date.now() - START).toBe(seconds * 1000);
  });
});

describe('PIE-1675 New Board with odd dates', () => {
  test('reads offsets and fractions, skips what is not a date, and fires each board once', async () => {
    vi.useFakeTimers({ now: START + 600_000, toFake: ['Date'] });
    const store = pinterestTest.memoryStore({ lastPoll: START });
    pinterestTest.mockPinterest(() => ({
      body: {
        items: [
          null,
          { id: 'number', created_at: START + 60_000 },
          { id: 'text', created_at: 'yesterday' },
          { id: 'empty', created_at: '' },
          { id: 'fraction', created_at: '2026-01-02T10:03:00.500Z' },
          { id: 'offset', created_at: '2026-01-02T03:04:00-07:00' },
          { id: 'offset-old', created_at: '2026-01-02T10:04:00+07:00' },
        ],
      },
    }));
    expect(pinterestTest.valuesOf({ items: await pollBoards(store), key: 'id' })).toEqual(['offset', 'fraction']);
    expect(await pollBoards(store)).toEqual([]);
  });

  test('a check without any saved state starts from now', async () => {
    vi.useFakeTimers({ now: START, toFake: ['Date'] });
    const store = pinterestTest.memoryStore();
    pinterestTest.mockPinterest(() => ({ body: { items: [{ id: 'old', created_at: '2020-01-01T00:00:00Z' }] } }));
    expect(await pollBoards(store)).toEqual([]);
    expect(store.read('lastPoll')).toBe(START);
  });
});

describe('PIE-1686 Create Pin with other forms of a Base64 image', () => {
  test.each([
    'data:image/jpg;charset=utf-8;base64,/9j/4AAQ',
    'data:;base64,/9j/4AAQ',
    ' data:image/jpg;base64,/9j/\n4AAQ ',
    '_9j_4AAQ',
  ])('%j is sent as image/jpeg', async (media_url) => {
    const calls = pinterestTest.mockPinterest(() => ({ body: { id: '9' } }));
    await runCreatePin({ media_source_type: 'image_base64', media_url });
    expect(calls[0].body).toMatchObject({
      media_source: { source_type: 'image_base64', content_type: 'image/jpeg', data: '/9j/4AAQ' },
    });
  });

  test.each(['', '   ', 'data:image/jpg;base64,', 'data:image/jpg,abc', 'data:image/webp;base64,UklGRgAA'])(
    '%j is refused before any request',
    async (media_url) => {
      const calls = pinterestTest.mockPinterest(() => ({ body: { id: '9' } }));
      await expect(runCreatePin({ media_source_type: 'image_base64', media_url })).rejects.toThrow(/^Media /);
      expect(calls).toEqual([]);
    }
  );
});

describe('PIE-1697 Create Pin with mapped product tags', () => {
  test.each([
    { saved: '"5, 6"', sent: ['5', '6'] },
    { saved: '"5"', sent: ['5'] },
    { saved: '5', sent: ['5'] },
    { saved: '[5, "6"]', sent: ['5', '6'] },
    { saved: '[null, "", "5"]', sent: ['5'] },
  ])('$saved tags $sent', async ({ saved, sent }) => {
    const calls = pinterestTest.mockPinterest(() => ({ body: { id: '9' } }));
    const pin = await runCreatePin({ product_tags: JSON.parse(saved) });
    const product_tags = sent.map((pin_id) => ({ pin_id }));
    expect(calls.map(({ path }) => path)).toEqual(['/pins', '/pins/9/product_tags']);
    expect(calls[1].body).toEqual({ product_tags });
    expect(pin).toEqual({ id: '9', product_tags });
  });

  test.each(['null', '""', '" "', '[null]'])('%s sends no tags', async (saved) => {
    const calls = pinterestTest.mockPinterest(() => ({ body: { id: '9' } }));
    expect(await runCreatePin({ product_tags: JSON.parse(saved) })).toEqual({ id: '9' });
    expect(calls).toHaveLength(1);
  });

  test('when the network fails on the tags and on the delete, the error names the Pin', async () => {
    const replies = [new Response(JSON.stringify({ id: '9' }))];
    vi.stubGlobal('fetch', async () => {
      const reply = replies.shift();
      if (reply === undefined) {
        throw new TypeError('fetch failed');
      }
      return reply;
    });
    await expect(runCreatePin({ product_tags: ['5'] })).rejects.toThrow(/^Pin 9 was created.*fetch failed\. Running the step again creates another Pin\.$/);
  });

  test('a Pin that comes back without an ID says that the tags are missing', async () => {
    const calls = pinterestTest.mockPinterest(() => ({ body: {} }));
    await expect(runCreatePin({ product_tags: ['5'] })).rejects.toThrow(/returned no Pin ID, so the product tags were not added/);
    expect(calls).toHaveLength(1);
  });
});

function mockFollowers(body: unknown) {
  return pinterestTest.mockPinterest(({ path }) =>
    path === '/user_account' ? { body: { id: 'account-1', follower_count: 3 } } : { body }
  );
}

function pollFollowers(store: TestStore) {
  return follower.run(pinterestTest.triggerContext({ trigger: follower, propsValue: {}, store }));
}

function pollBoards(store: TestStore) {
  return board.run(
    pinterestTest.triggerContext({
      trigger: board,
      propsValue: { ad_account_id: undefined, privacy_filter: undefined, page_size: undefined },
      store,
    })
  );
}

function pollPins(store: TestStore) {
  return pinOnBoard.run(
    pinterestTest.triggerContext({
      trigger: pinOnBoard,
      propsValue: { board_id: '1', ad_account_id: undefined, creative_types: undefined },
      store,
    })
  );
}

function runCreatePin(input: { media_source_type?: string; media_url?: string; product_tags?: string[] }) {
  return createPin.run(pinterestTest.actionContext({ action: createPin, propsValue: { ...pinInput, ...input } }));
}
