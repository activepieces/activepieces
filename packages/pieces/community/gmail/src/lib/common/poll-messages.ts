import { Store, isNil, tryCatch } from '@activepieces/pieces-framework';
import { gmail_v1 } from '@googleapis/gmail';

async function poll<T>({
  store,
  gmail,
  query,
  labelIds,
  toEvents,
}: PollParams<T>): Promise<T[]> {
  const startedAt = Date.now();
  const enabledAt = (await store.get<number>(ENABLED_AT_KEY)) ?? 0;
  const stored = await store.get<unknown>(RECENT_KEY);
  const recent =
    isRecentMessages(stored) && stored.enabledAt === enabledAt
      ? stored
      : undefined;
  const cursor = recent?.cursor ?? enabledAt;
  const from = recent ? recent.from : cursor + 1;
  const seen = (recent?.seen ?? []).filter((entry) => entry.epoch >= from);
  const seenIds = new Set(seen.map((entry) => entry.id));

  const ids =
    cursor === 0
      ? await listNewestIds({ gmail, query, labelIds })
      : await listIdsSince({
          gmail,
          q: [...query, `after:${Math.floor(from / 1000) - 1}`].join(' '),
          labelIds,
          collected: [],
        });
  const pending = ids.filter((id) => !seenIds.has(id)).reverse();

  const handled: SeenEntry[] = [];
  const skippedIds: string[] = [];
  const events: T[] = [];
  for (const id of pending) {
    const attempted = handled.length + skippedIds.length;
    if (attempted > 0 && Date.now() - startedAt > TIME_BUDGET_MS) {
      break;
    }
    const { data: result, error } = await tryCatch(() =>
      fetchEvents({ gmail, id, from, toEvents })
    );
    if (error) {
      if (isRateLimitError(error)) {
        break;
      }
      throw error;
    }
    if (result) {
      events.push(...result.events);
      handled.push({ id, epoch: result.epoch });
    } else {
      skippedIds.push(id);
    }
  }

  const cursorAfter = handled.reduce(
    (max, entry) => Math.max(max, entry.epoch),
    cursor
  );
  const recentAfter = boundRecent({
    enabledAt,
    cursor: cursorAfter,
    from: Math.max(from, cursorAfter - LOOKBACK_MS),
    seen: [
      ...seen,
      ...handled,
      ...skippedIds.map((id) => ({ id, epoch: Math.max(cursorAfter, from) })),
    ],
  });
  await store.put(RECENT_KEY, recentAfter);
  return events;
}

function boundRecent({
  enabledAt,
  cursor,
  from,
  seen,
}: RecentMessages): RecentMessages {
  const inWindow = seen
    .filter((entry) => entry.epoch >= from)
    .sort((a, b) => a.epoch - b.epoch);
  if (inWindow.length <= MAX_SEEN) {
    return { enabledAt, cursor, from, seen: inWindow };
  }
  const lastDropped = inWindow[inWindow.length - MAX_SEEN - 1];
  const narrowedFrom = lastDropped.epoch + 1;
  return {
    enabledAt,
    cursor,
    from: narrowedFrom,
    seen: inWindow.filter((entry) => entry.epoch >= narrowedFrom),
  };
}

async function newest<T>({
  gmail,
  query,
  labelIds,
  toEvents,
}: Omit<PollParams<T>, 'store'>): Promise<T[]> {
  const ids = await listNewestIds({ gmail, query, labelIds });
  const results = [];
  for (const id of ids.reverse()) {
    const { data: result, error } = await tryCatch(() =>
      fetchEvents({ gmail, id, from: 0, toEvents })
    );
    if (error) {
      if (isRateLimitError(error)) {
        break;
      }
      throw error;
    }
    results.push(result);
  }
  return results.flatMap((result) => result?.events ?? []);
}

async function fetchEvents<T>({
  gmail,
  id,
  from,
  toEvents,
}: {
  gmail: gmail_v1.Gmail;
  id: string;
  from: number;
  toEvents: PollParams<T>['toEvents'];
}): Promise<{ epoch: number; events: T[] } | null> {
  const { data: message } = await gmail.users.messages.get({
    userId: 'me',
    id,
    format: 'raw',
  });
  const epoch = Number(message.internalDate);
  if (!Number.isFinite(epoch) || epoch < from) {
    return null;
  }
  return { epoch, events: await toEvents(message) };
}

async function listIdsSince({
  gmail,
  q,
  labelIds,
  pageToken,
  collected,
}: {
  gmail: gmail_v1.Gmail;
  q: string;
  labelIds: string[] | undefined;
  pageToken?: string;
  collected: string[];
}): Promise<string[]> {
  const { data } = await gmail.users.messages.list({
    userId: 'me',
    q,
    maxResults: PAGE_SIZE,
    pageToken,
    ...(labelIds ? { labelIds } : {}),
  });
  const ids = [...collected, ...idsOf(data.messages)];
  if (data.nextPageToken) {
    return listIdsSince({
      gmail,
      q,
      labelIds,
      pageToken: data.nextPageToken,
      collected: ids,
    });
  }
  return ids;
}

async function listNewestIds({
  gmail,
  query,
  labelIds,
}: {
  gmail: gmail_v1.Gmail;
  query: string[];
  labelIds: string[] | undefined;
}): Promise<string[]> {
  const { data } = await gmail.users.messages.list({
    userId: 'me',
    q: query.join(' '),
    maxResults: FIRST_POLL_SIZE,
    ...(labelIds ? { labelIds } : {}),
  });
  return idsOf(data.messages);
}

function idsOf(messages: gmail_v1.Schema$Message[] | undefined): string[] {
  return (messages ?? []).flatMap((message) =>
    isNil(message.id) ? [] : [message.id]
  );
}

function isRateLimitError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('status' in error)) {
    return false;
  }
  const message = 'message' in error ? String(error.message) : '';
  return (
    error.status === 429 ||
    (error.status === 403 && /quota|rate.?limit/i.test(message))
  );
}

function isSeenEntry(value: unknown): value is SeenEntry {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'string' &&
    'epoch' in value &&
    typeof value.epoch === 'number'
  );
}

function isRecentMessages(value: unknown): value is RecentMessages {
  return (
    typeof value === 'object' &&
    value !== null &&
    'enabledAt' in value &&
    typeof value.enabledAt === 'number' &&
    'cursor' in value &&
    typeof value.cursor === 'number' &&
    'from' in value &&
    typeof value.from === 'number' &&
    'seen' in value &&
    Array.isArray(value.seen) &&
    value.seen.every(isSeenEntry)
  );
}

const ENABLED_AT_KEY = 'lastPoll';
const RECENT_KEY = 'recentMessages';
const LOOKBACK_MS = 10 * 60_000;
const TIME_BUDGET_MS = 40_000;
const PAGE_SIZE = 500;
const FIRST_POLL_SIZE = 5;
const MAX_SEEN = 5000;

export const gmailMessagePoll = { poll, newest };

type SeenEntry = { id: string; epoch: number };

type RecentMessages = {
  enabledAt: number;
  cursor: number;
  from: number;
  seen: SeenEntry[];
};

type PollParams<T> = {
  store: Store;
  gmail: gmail_v1.Gmail;
  query: string[];
  labelIds: string[] | undefined;
  toEvents: (message: gmail_v1.Schema$Message) => Promise<T[]>;
};
