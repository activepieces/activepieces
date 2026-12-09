import {
  createTrigger,
  TriggerStrategy,
  OAuth2PropertyValue,
} from '@activepieces/pieces-framework';
import { hootsuiteAuth } from '../auth';
import { hootsuiteMessages } from '../common/messages';
import { seenIds, SeenBuckets } from '../common/seen-ids';

export const newScheduledPostTrigger = createTrigger({
  auth: hootsuiteAuth,
  name: 'new_scheduled_post',
  displayName: 'New Scheduled Post',
  description:
    'Triggers once for each post that is newly scheduled in Hootsuite. Posts scheduled more than 4 weeks ahead trigger once they are within 4 weeks of their send time.',
  aiMetadata: {
    description:
      'Fires once per Hootsuite message id when it is first seen in the SCHEDULED state within the next 4 weeks. Fires at scheduling time, not when the post sends; rescheduling or editing an already seen post within the 4-week window does not fire again; a post moved more than 4 weeks out can fire again when it comes back into the window.',
  },
  props: {},
  sampleData: {
    id: 'msg_abc123',
    state: 'SCHEDULED',
    scheduled_send_time: '2024-06-01T10:00:00Z',
    text: 'Check out our latest blog post!',
    social_profile_ids: 'profile_1',
  },
  type: TriggerStrategy.POLLING,
  async test(context) {
    const now = Date.now();
    const { messages } = await hootsuiteMessages.listMessagesInWindow({
      auth: context.auth,
      state: 'SCHEDULED',
      startMs: now - PAST_GRACE_MS,
      endMs: now - PAST_GRACE_MS + hootsuiteMessages.MAX_WINDOW_MS,
      deadlineMs: now + hootsuiteMessages.POLL_DEADLINE_MS,
      maxPages: TEST_MAX_PAGES,
    });
    return [...messages]
      .sort((a, b) => sortKey(b) - sortKey(a))
      .slice(0, TEST_LIMIT)
      .map(hootsuiteMessages.toScheduledOutput);
  },
  async onEnable(context) {
    if (context.isRepublish === true) {
      const existing = await context.store.get<SeenState>(STORE_KEY);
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
    const state = await context.store.get<SeenState>(STORE_KEY);
    if (!state) {
      await takeBaseline({ auth: context.auth, store: context.store });
      return [];
    }
    const seen = seenIds.decode(state.seen);
    const resume = state.resume;
    const startMs = resume ? resume.startMs : now - PAST_GRACE_MS;
    const endMs = resume ? resume.endMs : startMs + hootsuiteMessages.MAX_WINDOW_MS;
    const result = await hootsuiteMessages.listMessagesInWindow({
      auth: context.auth,
      state: 'SCHEDULED',
      startMs,
      endMs,
      deadlineMs: now + hootsuiteMessages.POLL_DEADLINE_MS,
      maxPages: POLL_MAX_PAGES,
      startCursor: resume?.cursor,
    }).catch(async (error: unknown) => {
      if (resume) {
        await context.store.put<SeenState>(STORE_KEY, {
          ...state,
          resume: { startMs: resume.startMs, endMs: resume.endMs },
        });
      }
      throw error;
    });
    const { messages, complete, nextCursor } = result;
    const seeding = state.seeding === true;
    const floor = state.floor;
    const fresh = seeding
      ? []
      : messages.filter(
          (message) =>
            !seen.has(seenIds.keyOf(message.id)) &&
            (floor === undefined || hourOf(hootsuiteMessages.messageTimeMs(message)) > floor)
        );
    const nextResume = !complete && nextCursor ? { startMs, endMs, cursor: nextCursor } : undefined;
    await context.store.put<SeenState>(STORE_KEY, {
      ...pruneSeen({ seen: mergeSeen({ seen, messages }), floor, now }),
      resume: nextResume,
      seeding: seeding && nextResume !== undefined ? true : undefined,
    });
    return fresh.map(hootsuiteMessages.toScheduledOutput);
  },
});

function sortKey(message: HootsuiteMessage): number {
  const time = hootsuiteMessages.messageTimeMs(message);
  return Number.isNaN(time) ? Number.NEGATIVE_INFINITY : time;
}

async function takeBaseline({
  auth,
  store,
}: {
  auth: OAuth2PropertyValue;
  store: { put: <T>(key: string, value: T) => Promise<T> };
}) {
  const now = Date.now();
  const startMs = now - PAST_GRACE_MS;
  const endMs = startMs + hootsuiteMessages.MAX_WINDOW_MS;
  const { messages, complete, nextCursor } = await hootsuiteMessages.listMessagesInWindow({
    auth,
    state: 'SCHEDULED',
    startMs,
    endMs,
    deadlineMs: now + hootsuiteMessages.POLL_DEADLINE_MS,
    maxPages: BASELINE_MAX_PAGES,
  });
  const resume = !complete && nextCursor ? { startMs, endMs, cursor: nextCursor } : undefined;
  await store.put<SeenState>(STORE_KEY, {
    ...pruneSeen({ seen: mergeSeen({ seen: new Map(), messages }), floor: undefined, now }),
    resume,
    seeding: resume ? true : undefined,
  });
}

function mergeSeen({
  seen,
  messages,
}: {
  seen: Map<string, number>;
  messages: HootsuiteMessage[];
}): Map<string, number> {
  const merged = new Map(seen);
  for (const message of messages) {
    const key = seenIds.keyOf(message.id);
    const hour = hourOf(hootsuiteMessages.messageTimeMs(message));
    const previous = merged.get(key);
    merged.set(key, Number.isNaN(hour) ? previous ?? Number.MAX_SAFE_INTEGER : Math.max(hour, previous ?? hour));
  }
  return merged;
}

function pruneSeen({
  seen,
  floor,
  now,
}: {
  seen: Map<string, number>;
  floor: number | undefined;
  now: number;
}): { seen: SeenBuckets; floor: number | undefined } {
  const cutoff = hourOf(now - PAST_GRACE_MS - PRUNE_MARGIN_MS);
  const pruned = seenIds.prune({ seen, cutoff, maxSize: MAX_SEEN });
  if (pruned.overflowFloor !== undefined) {
    console.warn(`Hootsuite New Scheduled Post: more than ${MAX_SEEN} scheduled posts in the window, posts scheduled at or before ${new Date(pruned.overflowFloor * HOUR_MS).toISOString()} are treated as already seen`);
  }
  const candidates = [floor, pruned.overflowFloor].filter(
    (value): value is number => value !== undefined && value >= cutoff
  );
  return {
    seen: seenIds.encode(pruned.seen),
    floor: candidates.length > 0 ? Math.max(...candidates) : undefined,
  };
}

function hourOf(timeMs: number): number {
  return Math.floor(timeMs / HOUR_MS);
}

const STORE_KEY = 'hootsuite_new_scheduled_post_seen';
const PAST_GRACE_MS = 60 * 60 * 1000;
const PRUNE_MARGIN_MS = 24 * 60 * 60 * 1000;
const MAX_SEEN = 30_000;
const HOUR_MS = 60 * 60 * 1000;
const POLL_MAX_PAGES = 20;
const BASELINE_MAX_PAGES = 100;
const TEST_LIMIT = 5;
const TEST_MAX_PAGES = 3;

type HootsuiteMessage = Parameters<typeof hootsuiteMessages.toScheduledOutput>[0];

type SeenState = {
  seen: SeenBuckets;
  floor?: number;
  resume?: { startMs: number; endMs: number; cursor?: string };
  seeding?: true;
};
