import {
  createTrigger,
  TriggerStrategy,
  Store,
  isNil,
} from '@activepieces/pieces-framework';
import { getAccessTokenOrThrow } from '@activepieces/pieces-common';
import {
  buildPath,
  isNonEmptyString,
  isRecord,
  POLL_BUDGET_MS,
  readAccount,
  readListPage,
  readListPages,
} from '../common';
import { pinterestAuth } from '../common/auth';
import { newFollowerTriggerOutputSchema } from '../output-schemas';

async function readFollowers({
  accessToken,
}: {
  accessToken: string;
}): Promise<FollowerRead> {
  const deadline = Date.now() + POLL_BUDGET_MS;
  const account = await readAccount({ accessToken, deadline });
  const { items, complete } = await readListPages({
    accessToken,
    path: FOLLOWERS_PATH,
    maxPages: MAX_PAGES,
    deadline,
  });
  const byUsername = new Map<string, Follower>();

  for (const data of items) {
    const username = data['username'];
    if (isNonEmptyString(username) && !byUsername.has(username)) {
      byUsername.set(username, { username, data });
    }
  }

  return {
    accountId: account.id,
    followerCount: account.followerCount,
    followers: [...byUsername.values()],
    complete,
  };
}

function findNewFollowers({
  current,
  previous,
  lastItem,
}: {
  current: FollowerRead;
  previous: SavedFollowers | null;
  lastItem: unknown;
}): Follower[] {
  const { followers } = current;

  if (previous === null) {
    const lastItemIndex = followers.findIndex(
      ({ username }) => username === lastItem
    );
    return lastItemIndex === -1 ? [] : followers.slice(0, lastItemIndex);
  }

  const accountIsKnown = previous.accountId !== undefined;
  if (accountIsKnown && previous.accountId !== current.accountId) {
    return [];
  }

  const known = new Set(previous.usernames);
  const unknown = followers.filter(({ username }) => !known.has(username));
  const nothingInCommon = known.size > 0 && unknown.length === followers.length;
  if (previous.complete) {
    return nothingInCommon && !accountIsKnown ? [] : unknown;
  }

  const oldestKnownIndex = followers.reduce(
    (oldest, { username }, index) => (known.has(username) ? index : oldest),
    -1
  );
  return followers
    .slice(0, Math.max(0, oldestKnownIndex))
    .filter(({ username }) => !known.has(username));
}

function isUnconfirmedEmptyList({
  followers,
  followerCount,
}: FollowerRead): boolean {
  return followers.length === 0 && followerCount !== 0;
}

async function readSaved({
  store,
}: {
  store: Store;
}): Promise<SavedFollowers | null> {
  const saved = await store.get<unknown>(FOLLOWERS_KEY);
  if (!isRecord(saved) || !Array.isArray(saved['usernames'])) {
    return null;
  }
  const accountId = saved['accountId'];
  return {
    accountId: isNonEmptyString(accountId) ? accountId : undefined,
    usernames: saved['usernames'].filter(isNonEmptyString),
    complete: saved['complete'] === true,
  };
}

async function save({
  store,
  current,
}: {
  store: Store;
  current: FollowerRead;
}): Promise<void> {
  await store.put<SavedFollowers>(FOLLOWERS_KEY, {
    accountId: current.accountId,
    usernames: current.followers.map(({ username }) => username),
    complete: current.complete,
  });
  await store.delete(LAST_ITEM_KEY);
}

export const newFollower = createTrigger({
  auth: pinterestAuth,
  name: 'newFollower',
  classification: 'READ',
  outputSchema: newFollowerTriggerOutputSchema,
  displayName: 'New Follower',
  description:
    'Fires when someone new follows the account. A follower who changes their username counts as new.',
  aiMetadata: {
    description:
      "Fires when the authenticated Pinterest account gains a new follower, emitting the follower's username and account type. Polls the followers list and compares usernames with the last check, because Pinterest gives no follow date and no id for a follower: a follower who changes their username, or unfollows and follows again, counts as new. After the connection is switched to another Pinterest account, the current followers of that account become the new starting point and nothing fires for them. Up to 5,000 followers are compared; on a larger account only the start of the list is watched, and when none of the followers from the last check are left there, the current ones become the new starting point.",
  },
  props: {},
  sampleData: {
    username: 'sample_username',
    type: 'user',
  },
  type: TriggerStrategy.POLLING,
  async test(context) {
    const page = await readListPage({
      accessToken: getAccessTokenOrThrow(context.auth),
      path: buildPath(FOLLOWERS_PATH, { page_size: SAMPLE_SIZE }),
      deadline: Date.now() + POLL_BUDGET_MS,
    });
    return page.items.slice(0, SAMPLE_SIZE);
  },
  async onEnable(context) {
    const { store, isRepublish } = context;
    if (
      isRepublish &&
      ((await readSaved({ store })) !== null ||
        !isNil(await store.get(LAST_ITEM_KEY)))
    ) {
      return;
    }

    const current = await readFollowers({
      accessToken: getAccessTokenOrThrow(context.auth),
    });
    const { followerCount } = current;
    if (
      current.followers.length === 0 &&
      followerCount !== undefined &&
      followerCount > 0
    ) {
      throw new Error(
        `Pinterest returned an empty follower list, but the account's follower count is ${followerCount}. Please turn the flow on again.`
      );
    }
    await save({ store, current });
  },
  async onDisable() {
    return;
  },
  async run(context) {
    const { store } = context;
    const current = await readFollowers({
      accessToken: getAccessTokenOrThrow(context.auth),
    });
    if (isUnconfirmedEmptyList(current)) {
      return [];
    }

    const previous = await readSaved({ store });
    const lastItem = await store.get<unknown>(LAST_ITEM_KEY);
    await save({ store, current });
    return findNewFollowers({ current, previous, lastItem }).map(
      ({ data }) => data
    );
  },
});

const FOLLOWERS_PATH = '/user_account/followers';
const FOLLOWERS_KEY = 'followers';
const LAST_ITEM_KEY = 'lastItem';
const MAX_PAGES = 20;
const SAMPLE_SIZE = 5;

type Follower = { username: string; data: Record<string, unknown> };

type FollowerRead = {
  accountId: string;
  followerCount: number | undefined;
  followers: Follower[];
  complete: boolean;
};

type SavedFollowers = {
  accountId: string | undefined;
  usernames: string[];
  complete: boolean;
};
