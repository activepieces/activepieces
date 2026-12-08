import {
  createTrigger,
  TriggerStrategy,
  OAuth2PropertyValue,
  Store,
} from '@activepieces/pieces-framework';
import { hootsuiteAuth } from '../auth';
import { hootsuiteMessages } from '../common/messages';
import { seenIds, SeenBuckets } from '../common/seen-ids';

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
    const window = state.resume ?? openWindow({ state, now });
    const { messages, complete, nextCursor } = await hootsuiteMessages.listMessagesInWindow({
      auth: context.auth,
      state: 'SENT',
      startMs: window.startMs,
      endMs: window.endMs,
      deadlineMs: now + hootsuiteMessages.POLL_DEADLINE_MS,
      maxPages: POLL_MAX_PAGES,
      startCursor: state.resume?.cursor,
    }).catch(async (error: unknown) => {
      if (state.resume) {
        await context.store.put<CursorState>(STORE_KEY, {
          ...state,
          resume: {
            startMs:
              state.seeding === true
                ? state.resume.startMs
                : Math.min(Math.max(state.resume.startMs, state.cursorMs - OVERLAP_MS), state.resume.endMs),
            endMs: state.resume.endMs,
          },
        });
      }
      throw error;
    });
    const valid = sortByTime({ messages: validMessages({ messages, now }) });
    const seen = seenIds.decode(state.seen);
    const floor = state.floor;
    const horizon = bucketOf(state.cursorMs - OVERLAP_MS);
    const seeding = state.seeding === true;
    const fresh = seeding ? [] : valid.filter((message) => {
      const bucket = bucketOf(hootsuiteMessages.messageTimeMs(message));
      return (
        !seen.has(seenIds.keyOf(message.id)) &&
        bucket >= horizon &&
        (floor === undefined || bucket > floor)
      );
    });
    const resume = !complete && nextCursor ? { startMs: window.startMs, endMs: window.endMs, cursor: nextCursor } : undefined;
    await context.store.put<CursorState>(STORE_KEY, nextState({ previous: state, messages: valid, resume, seeding: seeding && resume !== undefined }));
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
  const { messages, complete, nextCursor } = await hootsuiteMessages.listMessagesInWindow({
    auth,
    state: 'SENT',
    startMs,
    endMs: now,
    deadlineMs: now + hootsuiteMessages.POLL_DEADLINE_MS,
    maxPages: BASELINE_MAX_PAGES,
  });
  const valid = sortByTime({ messages: validMessages({ messages, now }) });
  const resume = !complete && nextCursor ? { startMs, endMs: now, cursor: nextCursor } : undefined;
  await store.put<CursorState>(
    STORE_KEY,
    nextState({
      previous: { cursorMs: startMs, seen: {}, notBeforeMs: startMs },
      messages: valid,
      resume,
      seeding: resume !== undefined,
    })
  );
}

function openWindow({ state, now }: { state: CursorState; now: number }): { startMs: number; endMs: number } {
  const startMs = Math.max(
    state.cursorMs - OVERLAP_MS,
    state.notBeforeMs ?? Number.NEGATIVE_INFINITY,
    now - hootsuiteMessages.MAX_WINDOW_MS
  );
  return { startMs, endMs: now };
}

function bucketOf(timeMs: number): number {
  return Math.floor(timeMs / BUCKET_MS);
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
  resume,
  seeding,
}: {
  previous: CursorState;
  messages: HootsuiteMessage[];
  resume: CursorState['resume'];
  seeding: boolean;
}): CursorState {
  const merged = seenIds.decode(previous.seen);
  let cursorMs = previous.cursorMs;
  for (const message of messages) {
    const time = hootsuiteMessages.messageTimeMs(message);
    merged.set(seenIds.keyOf(message.id), bucketOf(time));
    cursorMs = Math.max(cursorMs, time);
  }
  const cutoff = bucketOf(cursorMs - OVERLAP_MS);
  const { seen, overflowFloor } = seenIds.prune({ seen: merged, cutoff, maxSize: MAX_SEEN });
  if (overflowFloor !== undefined) {
    console.warn(`Hootsuite New Published Post: more than ${MAX_SEEN} posts in the dedupe window, posts sent at or before ${new Date(overflowFloor * BUCKET_MS).toISOString()} are treated as already seen`);
  }
  const candidates = [previous.floor, overflowFloor].filter(
    (value): value is number => value !== undefined && value >= cutoff
  );
  const floor = candidates.length > 0 ? Math.max(...candidates) : undefined;
  return {
    cursorMs,
    seen: seenIds.encode(seen),
    floor,
    resume,
    seeding: seeding ? true : undefined,
    notBeforeMs: previous.notBeforeMs,
  };
}

const STORE_KEY = 'hootsuite_new_published_post_cursor';
const OVERLAP_MS = 24 * 60 * 60 * 1000;
const MAX_SEEN = 30_000;
const BUCKET_MS = 60 * 1000;
const FUTURE_TOLERANCE_MS = 5 * 60 * 1000;
const TEST_LOOKBACK_MS = 7 * 24 * 60 * 60 * 1000;
const TEST_MAX_PAGES = 5;
const TEST_LIMIT = 5;
const POLL_MAX_PAGES = 20;
const BASELINE_MAX_PAGES = 50;

type HootsuiteMessage = Parameters<typeof hootsuiteMessages.toPublishedOutput>[0];

type CursorState = {
  cursorMs: number;
  seen: SeenBuckets;
  floor?: number;
  resume?: { startMs: number; endMs: number; cursor?: string };
  seeding?: true;
  notBeforeMs?: number;
};
