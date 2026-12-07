import {
  createTrigger,
  TriggerStrategy,
  OAuth2PropertyValue,
  Store,
} from '@activepieces/pieces-framework';
import { hootsuiteAuth } from '../auth';
import { hootsuiteMessages } from '../common/messages';

export const newPublishedPostTrigger = createTrigger({
  auth: hootsuiteAuth,
  name: 'new_published_post',
  displayName: 'New Published Post',
  description: 'Triggers when a post is published (sent) in Hootsuite.',
  aiMetadata: {
    description:
      'Fires once per Hootsuite message id when it reaches the SENT state, representing content that has actually been published to its social networks.',
  },
  props: {},
  sampleData: {
    id: 'msg_xyz456',
    state: 'SENT',
    send_time: '2024-06-01T10:00:00Z',
    text: 'Check out our latest blog post!',
    post_url: 'https://twitter.com/example/status/123456',
    social_profile_ids: 'profile_1',
  },
  type: TriggerStrategy.POLLING,
  async test(context) {
    const now = Date.now();
    const { messages } = await hootsuiteMessages.listMessagesInWindow({
      auth: context.auth,
      state: 'SENT',
      startMs: now - TEST_LOOKBACK_MS,
      endMs: now,
      deadlineMs: now + hootsuiteMessages.POLL_DEADLINE_MS,
      maxPages: TEST_MAX_PAGES,
    });
    return sortByTime({ messages: validMessages({ messages, now }) })
      .reverse()
      .slice(0, TEST_LIMIT)
      .map(hootsuiteMessages.toPublishedOutput);
  },
  async onEnable(context) {
    if (context.isRepublish === true) {
      const existing = await context.store.get<CursorState>(STORE_KEY);
      if (existing) {
        return;
      }
    }
    await takeBaseline({ auth: context.auth, store: context.store });
  },
  async onDisable() {
    return;
  },
  async run(context) {
    const now = Date.now();
    const state = await context.store.get<CursorState>(STORE_KEY);
    if (!state) {
      await takeBaseline({ auth: context.auth, store: context.store });
      return [];
    }
    const previous = state;
    const { messages, complete } = await fetchSince({ auth: context.auth, state: previous, now });
    const valid = sortByTime({ messages: validMessages({ messages, now }) });
    const floorMs = previous.floorMs ?? Number.NEGATIVE_INFINITY;
    const fresh = valid.filter(
      (message) => !(message.id in previous.seen) && hootsuiteMessages.messageTimeMs(message) >= floorMs
    );
    await context.store.put<CursorState>(
      STORE_KEY,
      nextState({ previous, messages: valid, capped: !complete })
    );
    return fresh.map(hootsuiteMessages.toPublishedOutput);
  },
});

async function takeBaseline({
  auth,
  store,
}: {
  auth: OAuth2PropertyValue;
  store: Store;
}): Promise<void> {
  const now = Date.now();
  const startMs = now - OVERLAP_MS;
  const { messages, complete } = await hootsuiteMessages.listMessagesInWindow({
    auth,
    state: 'SENT',
    startMs,
    endMs: now,
    deadlineMs: now + hootsuiteMessages.POLL_DEADLINE_MS,
    maxPages: BASELINE_MAX_PAGES,
  });
  const valid = sortByTime({ messages: validMessages({ messages, now }) });
  await store.put<CursorState>(
    STORE_KEY,
    nextState({ previous: { cursorMs: startMs, seen: {}, capped: false, floorMs: startMs }, messages: valid, capped: !complete })
  );
}

async function fetchSince({
  auth,
  state,
  now,
}: {
  auth: OAuth2PropertyValue;
  state: CursorState;
  now: number;
}) {
  const desiredStart = state.capped ? state.cursorMs : state.cursorMs - OVERLAP_MS;
  const startMs = Math.max(desiredStart, state.floorMs ?? desiredStart, now - hootsuiteMessages.MAX_WINDOW_MS);
  return hootsuiteMessages.listMessagesInWindow({
    auth,
    state: 'SENT',
    startMs,
    endMs: now,
    deadlineMs: now + hootsuiteMessages.POLL_DEADLINE_MS,
    maxPages: POLL_MAX_PAGES,
  });
}

function validMessages({
  messages,
  now,
}: {
  messages: HootsuiteMessage[];
  now: number;
}): HootsuiteMessage[] {
  return messages.filter((message) => {
    const time = hootsuiteMessages.messageTimeMs(message);
    return !Number.isNaN(time) && time <= now + FUTURE_TOLERANCE_MS;
  });
}

function sortByTime({ messages }: { messages: HootsuiteMessage[] }): HootsuiteMessage[] {
  return [...messages].sort(
    (a, b) => hootsuiteMessages.messageTimeMs(a) - hootsuiteMessages.messageTimeMs(b)
  );
}

function nextState({
  previous,
  messages,
  capped,
}: {
  previous: CursorState;
  messages: HootsuiteMessage[];
  capped: boolean;
}): CursorState {
  const merged: Record<string, number> = { ...previous.seen };
  let cursorMs = previous.cursorMs;
  for (const message of messages) {
    const time = hootsuiteMessages.messageTimeMs(message);
    merged[message.id] = time;
    cursorMs = Math.max(cursorMs, time);
  }
  const cutoff = cursorMs - OVERLAP_MS;
  const recent = Object.entries(merged).filter(([, time]) => time >= cutoff);
  if (recent.length > MAX_SEEN) {
    console.warn(`Hootsuite New Published Post: ${recent.length} posts in the dedupe window, keeping the newest ${MAX_SEEN}`);
  }
  const kept = recent.sort((x, y) => y[1] - x[1]).slice(0, MAX_SEEN);
  const seen = Object.fromEntries(kept);
  const oldestKept = kept.length > 0 ? kept[kept.length - 1][1] : undefined;
  const floorMs =
    recent.length > MAX_SEEN && oldestKept !== undefined
      ? Math.max(previous.floorMs ?? oldestKept + 1, oldestKept + 1)
      : previous.floorMs;
  return { cursorMs, seen, capped, floorMs };
}

const STORE_KEY = 'hootsuite_new_published_post_cursor';
const OVERLAP_MS = 24 * 60 * 60 * 1000;
const MAX_SEEN = 5_000;
const FUTURE_TOLERANCE_MS = 5 * 60 * 1000;
const TEST_LOOKBACK_MS = 7 * 24 * 60 * 60 * 1000;
const TEST_MAX_PAGES = 5;
const TEST_LIMIT = 5;
const POLL_MAX_PAGES = 20;
const BASELINE_MAX_PAGES = 50;

type HootsuiteMessage = Parameters<typeof hootsuiteMessages.toPublishedOutput>[0];

type CursorState = {
  cursorMs: number;
  seen: Record<string, number>;
  capped: boolean;
  floorMs?: number;
};
