import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { newFollower } from '../src/lib/triggers/new-follower';
import { PinterestCall, PinterestReply, pinterestTest, TestStore } from './pinterest-test-helpers';

const trigger = pinterestTest.asPolling(newFollower);
const ACCOUNT_PATH = '/user_account';
const START = Date.parse('2026-01-02T10:00:00Z');

let names: string[];
let failOnPage: number | undefined;
let store: TestStore;
let accountId: string;
let followerCount: number | undefined;
let accountReply: PinterestReply | undefined;
let calls: PinterestCall[];

beforeEach(() => {
  names = ['c', 'b', 'a'];
  failOnPage = undefined;
  accountId = 'account-1';
  followerCount = undefined;
  accountReply = undefined;
  store = pinterestTest.memoryStore();
  calls = pinterestTest.mockList({
    items: () => names.map((username) => ({ username, type: 'user' })),
    failOnPage: () => failOnPage,
    account: answerAccount,
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('PIE-1671 New Follower over several checks', () => {
  test('a new follower on top fires once, with the item Pinterest returned', async () => {
    await enable();
    expect(await poll()).toEqual([]);
    names = ['d', ...names];
    expect(await trigger.run(context())).toEqual([{ username: 'd', type: 'user' }]);
    expect(await poll()).toEqual([]);
  });

  test.each(['c', 'b', 'a'])('an unfollow by %s fires nothing', async (gone) => {
    await enable();
    names = names.filter((name) => name !== gone);
    expect(await poll()).toEqual([]);
    expect(await poll()).toEqual([]);
  });

  test('a renamed follower fires only for the new name', async () => {
    await enable();
    names = ['c2', 'b', 'a'];
    expect(await poll()).toEqual(['c2']);
    expect(await poll()).toEqual([]);
  });

  test('an unfollow and a new follow in one check fire only the new one', async () => {
    await enable();
    names = ['d', 'b', 'a'];
    expect(await poll()).toEqual(['d']);
  });

  test('a follower who left and came back fires again', async () => {
    await enable();
    names = ['b', 'a'];
    await poll();
    names = ['c', 'b', 'a'];
    expect(await poll()).toEqual(['c']);
  });

  test('the first follower of an account without followers fires', async () => {
    names = [];
    await enable();
    expect(await poll()).toEqual([]);
    names = ['a'];
    expect(await poll()).toEqual(['a']);
    expect(await poll()).toEqual([]);
  });

  test('several new followers on more than one page all fire', async () => {
    await enable();
    const added = usernames({ prefix: 'n', count: 600 });
    names = [...added, ...names];
    expect(await poll()).toEqual(added);
    expect(await poll()).toEqual([]);
  });
});

describe('PIE-1671 another Pinterest account behind the same connection', () => {
  test.each([
    { name: 'nobody', list: (others: string[]) => others },
    { name: 'the oldest follower', list: (others: string[]) => [...others, 'a'] },
    { name: 'the newest follower', list: (others: string[]) => ['a', ...others] },
  ])('starts from its current followers when the two share $name', async ({ list }) => {
    await enable();
    accountId = 'account-2';
    names = list(usernames({ prefix: 'other', count: 600 }));
    expect(await poll()).toEqual([]);
    names = ['new', ...names];
    expect(await poll()).toEqual(['new']);
    expect(await poll()).toEqual([]);
  });

  test('starts from its current followers above 5,000 too', async () => {
    names = usernames({ prefix: 'first', count: 5100 });
    await enable();
    accountId = 'account-2';
    names = [...usernames({ prefix: 'other', count: 4000 }), 'first0', ...usernames({ prefix: 'more', count: 1100 })];
    expect(await poll()).toEqual([]);
    names = ['new', ...names];
    expect(await poll()).toEqual(['new']);
  });

  test('without followers, its first follower fires', async () => {
    await enable();
    accountId = 'account-2';
    names = [];
    expect(await poll()).toEqual([]);
    names = ['x'];
    expect(await poll()).toEqual(['x']);
  });

  test('one empty answer does not become its starting point', async () => {
    await enable();
    accountId = 'account-2';
    names = [];
    followerCount = 2;
    expect(await poll()).toEqual([]);
    names = ['y', 'x'];
    expect(await poll()).toEqual([]);
    names = ['z', ...names];
    expect(await poll()).toEqual(['z']);
  });
});

describe('PIE-1671 the same account with none of the saved followers left', () => {
  test('a new follower fires when the only known one left', async () => {
    names = ['a'];
    await enable();
    names = ['b'];
    expect(await poll()).toEqual(['b']);
    expect(await poll()).toEqual([]);
  });

  test('the only follower fires again after a rename', async () => {
    names = ['a'];
    await enable();
    names = ['a_renamed'];
    expect(await poll()).toEqual(['a_renamed']);
    expect(await poll()).toEqual([]);
  });

  test('the next follower fires after a time with follower_count 0', async () => {
    names = ['a'];
    await enable();
    names = [];
    for (let check = 0; check < 3; check++) {
      expect(await poll()).toEqual([]);
    }
    names = ['b'];
    expect(await poll()).toEqual(['b']);
    expect(await poll()).toEqual([]);
  });
});

describe('PIE-1671 an empty list that follower_count does not confirm', () => {
  test.each([{ follower_count: 3 }, {}, { follower_count: null }, { follower_count: '0' }])(
    'keeps the saved names when the account says %j',
    async (count) => {
      await enable();
      const before = store.snapshot();
      names = [];
      accountReply = { body: { id: accountId, ...count } };
      expect(await poll()).toEqual([]);
      expect(store.snapshot()).toEqual(before);
      accountReply = undefined;
      names = ['d', 'c', 'b', 'a'];
      expect(await poll()).toEqual(['d']);
      expect(await poll()).toEqual([]);
    }
  );

  test('fails while turning on, and leaves the store alone', async () => {
    await enable();
    const before = store.snapshot();
    names = [];
    followerCount = 3;
    await expect(enable()).rejects.toThrow(/empty follower list.*follower count is 3/);
    expect(store.snapshot()).toEqual(before);
  });

  test('is not the starting point of a flow without saved state', async () => {
    names = [];
    followerCount = 3;
    expect(await poll()).toEqual([]);
    names = ['c', 'b', 'a'];
    expect(await poll()).toEqual([]);
    names = ['d', ...names];
    expect(await poll()).toEqual(['d']);
  });

  test('keeps the name saved by 0.3.1', async () => {
    store = pinterestTest.memoryStore({ lastItem: 'c' });
    names = [];
    followerCount = 3;
    expect(await poll()).toEqual([]);
    names = ['d', 'c', 'b', 'a'];
    expect(await poll()).toEqual(['d']);
    expect(await poll()).toEqual([]);
  });
});

describe('PIE-1671 saved state without an account id', () => {
  test.each([
    { name: 'the name from 0.3.1', state: { lastItem: 'b' }, fired: ['c'] },
    { name: 'names of which one is left', state: { followers: { usernames: ['a', 'gone'], complete: true } }, fired: ['c', 'b'] },
    { name: 'names of which none is left', state: { followers: { usernames: ['gone'], complete: true } }, fired: [] },
  ])('$name: compares as before, then knows the account', async ({ state, fired }) => {
    store = pinterestTest.memoryStore(state);
    expect(await poll()).toEqual(fired);
    expect(store.read('followers')).toMatchObject({ accountId: 'account-1' });
    accountId = 'account-2';
    names = ['x', 'a'];
    expect(await poll()).toEqual([]);
    names = ['y'];
    expect(await poll()).toEqual(['y']);
  });
});

describe('PIE-1671 the account request', () => {
  test.each([
    { name: 'a refusal', reply: { status: 401, body: { code: 2, message: 'Authentication failed.' } }, error: /Pinterest said: Authentication failed\./ },
    { name: 'an outage', reply: { status: 500, body: { code: 1, message: 'Something went wrong on our end.' } }, error: /Something went wrong on our end\./ },
    { name: 'a message instead of an account', reply: { body: { code: 9, message: 'No account here.' } }, error: /did not return the id.*No account here\./ },
    { name: 'no id', reply: { body: { follower_count: 3 } }, error: /did not return the id/ },
    { name: 'an empty id', reply: { body: { id: '', follower_count: 3 } }, error: /did not return the id/ },
    { name: 'no object', reply: { body: null }, error: /did not return the id/ },
  ])('$name fails the check and turning on, and leaves the store alone', async ({ reply, error }) => {
    await enable();
    const before = store.snapshot();
    names = ['d', ...names];
    accountReply = reply;
    await expect(poll()).rejects.toThrow(error);
    await expect(enable()).rejects.toThrow(error);
    expect(store.snapshot()).toEqual(before);
    accountReply = undefined;
    expect(await poll()).toEqual(['d']);
  });

  test('counts toward the 45 seconds of a check', async () => {
    vi.useFakeTimers({ now: START });
    vi.stubGlobal('fetch', (input: string, init: RequestInit) => {
      const isAccount = new URL(input).pathname.endsWith(ACCOUNT_PATH);
      const body = isAccount ? { id: accountId, follower_count: 9000 } : { items: [{ username: 'a' }], bookmark: 'next' };
      return new Promise((resolve, reject) => {
        setTimeout(() => resolve(new Response(JSON.stringify(body))), isAccount ? 10_000 : 14_000);
        init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      });
    });
    let endedAt = 0;
    const outcome = expect(
      poll().finally(() => {
        endedAt = Date.now();
      })
    ).rejects.toThrow(/timed out/);
    await vi.advanceTimersByTimeAsync(120_000);
    await outcome;
    expect(endedAt - START).toBe(45_000);
  });
});

describe('PIE-1671 text for agents', () => {
  test('says what a switch of account does, and that only a larger account goes quiet without known followers', () => {
    const text = newFollower.aiMetadata?.description;
    expect(text).toMatch(/switched to another Pinterest account, .* nothing fires/);
    expect(text).toMatch(/larger account .* none of the followers from the last check/);
    expect(text).not.toMatch(/last check are left, for example/);
  });
});

describe('PIE-1671 more than 5,000 followers', () => {
  const crowd = usernames({ prefix: 'follower_with_a_long_name', count: 5100 });

  test('fires new ones, and not the old ones an unfollow moves into view', async () => {
    names = crowd;
    await enable();
    expect(await poll()).toEqual([]);
    names = ['new', ...crowd.filter((name) => name !== crowd[10] && name !== crowd[4000])];
    expect(await poll()).toEqual(['new']);
    expect(await poll()).toEqual([]);
  });

  test('takes a new baseline when no known follower is left', async () => {
    names = crowd;
    await enable();
    names = usernames({ prefix: 'other', count: 5100 });
    expect(await poll()).toEqual([]);
    names = ['new', ...names];
    expect(await poll()).toEqual(['new']);
  });

  test('stays quiet when the account drops below the limit', async () => {
    names = crowd;
    await enable();
    names = crowd.slice(200);
    expect(await poll()).toEqual([]);
    names = ['new', ...names];
    expect(await poll()).toEqual(['new']);
  });

  test('fires when the account grows past the limit', async () => {
    names = crowd.slice(0, 4999);
    await enable();
    names = ['n1', 'n2', 'n3', ...names];
    expect(await poll()).toEqual(['n1', 'n2', 'n3']);
    expect(await poll()).toEqual([]);
  });

  test('the saved names fit in the store', async () => {
    names = usernames({ prefix: 'x'.repeat(26), count: 5100 });
    await enable();
    expect(store.size('followers')).toBeLessThan(512 * 1024);
  });
});

describe('PIE-1671 turning on, republish and upgrade', () => {
  test('an API error while turning on fails instead of saving nothing', async () => {
    failOnPage = 1;
    await expect(enable()).rejects.toThrow(/Something went wrong on our end/);
    failOnPage = undefined;
    await enable();
    expect(await poll()).toEqual([]);
  });

  test('an API error in the middle of the pages keeps the saved names', async () => {
    names = usernames({ prefix: 'f', count: 600 });
    await enable();
    names = ['new', ...names];
    failOnPage = 2;
    await expect(poll()).rejects.toThrow(/Something went wrong/);
    failOnPage = undefined;
    expect(await poll()).toEqual(['new']);
  });

  test('a response without a list fails and keeps the saved names', async () => {
    await enable();
    pinterestTest.mockPinterest(({ path }) => (path === ACCOUNT_PATH ? answerAccount() : { body: {} }));
    await expect(poll()).rejects.toThrow(/unexpected response/);
    pinterestTest.mockList({ items: () => names.map((username) => ({ username })), account: answerAccount });
    expect(await poll()).toEqual([]);
  });

  test('a follower who arrives during a republish fires once', async () => {
    await enable();
    names = ['d', ...names];
    await trigger.onDisable(context({ isRepublish: true }));
    await trigger.onEnable(context({ isRepublish: true }));
    expect(await poll()).toEqual(['d']);
    expect(await poll()).toEqual([]);
  });

  test('a republish keeps the state without a request, and the next check sees the other account', async () => {
    await enable();
    const before = store.snapshot();
    const requests = calls.length;
    accountId = 'account-2';
    names = ['x', 'a'];
    await trigger.onDisable(context({ isRepublish: true }));
    await trigger.onEnable(context({ isRepublish: true }));
    expect(store.snapshot()).toEqual(before);
    expect(calls).toHaveLength(requests);
    expect(await poll()).toEqual([]);
    names = ['y', ...names];
    expect(await poll()).toEqual(['y']);
  });

  test('turning off and on again starts from the current followers', async () => {
    await enable();
    await trigger.onDisable(context());
    names = ['d', ...names];
    await enable();
    expect(await poll()).toEqual([]);
  });

  test('a flow from 0.3.1 fires what is above the saved name, once', async () => {
    store = pinterestTest.memoryStore({ lastItem: 'b' });
    await trigger.onEnable(context({ isRepublish: true }));
    expect(await poll()).toEqual(['c']);
    expect(await poll()).toEqual([]);
    expect(store.read('lastItem')).toBeNull();
  });

  test('a flow from 0.3.1 whose saved name is gone fires nothing', async () => {
    store = pinterestTest.memoryStore({ lastItem: 'gone' });
    await trigger.onEnable(context({ isRepublish: true }));
    expect(await poll()).toEqual([]);
    names = ['d', ...names];
    expect(await poll()).toEqual(['d']);
  });

  test('a flow from 0.3.1 without a saved name starts from the current followers', async () => {
    await trigger.onEnable(context({ isRepublish: true }));
    expect(await poll()).toEqual([]);
  });
});

describe('PIE-1671 sample', () => {
  test('returns the first five followers and saves nothing', async () => {
    names = usernames({ prefix: 's', count: 9 });
    const sample = await trigger.test(context());
    expect(pinterestTest.valuesOf({ items: sample, key: 'username' })).toEqual(names.slice(0, 5));
    expect(store.snapshot()).toEqual({});
  });

  test('shows the error Pinterest gave', async () => {
    pinterestTest.mockPinterest(() => ({ status: 401, body: { code: 2, message: 'Authentication failed.' } }));
    await expect(trigger.test(context())).rejects.toThrow(/Pinterest said: Authentication failed\./);
  });
});

function answerAccount(): PinterestReply {
  return accountReply ?? { body: { id: accountId, follower_count: followerCount ?? names.length } };
}

function context({ isRepublish }: { isRepublish?: boolean } = {}) {
  return pinterestTest.triggerContext({ trigger, propsValue: {}, store, isRepublish });
}

async function enable() {
  await trigger.onEnable(context());
}

async function poll() {
  return pinterestTest.valuesOf({ items: await trigger.run(context()), key: 'username' });
}

function usernames({ prefix, count }: { prefix: string; count: number }): string[] {
  return Array.from({ length: count }, (_, index) => `${prefix}${index}`);
}
