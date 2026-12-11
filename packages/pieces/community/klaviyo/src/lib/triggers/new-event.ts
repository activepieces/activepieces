import {
  createTrigger,
  MarkdownVariant,
  Property,
  Store,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { klaviyoAuth, KlaviyoAuthValue } from '../common/auth';
import {
  equalsFilter,
  isRecord,
  joinFilters,
  klaviyoApi,
  KlaviyoApiError,
  KlaviyoPage,
  KlaviyoResource,
  textOf,
} from '../common/client';
import { metricOptions } from '../common/props';
import { klaviyoInputs } from '../common/ai-props';
import { klaviyoOutputSchemas } from '../common/output-schemas';

export const newEventTrigger = createTrigger({
  auth: klaviyoAuth,
  name: 'new_event',
  classification: 'READ',
  displayName: 'New Event',
  description: 'Triggers when Klaviyo records a new event for the chosen metric (for example Placed Order or Opened Email). Events whose time is more than 10 minutes before Klaviyo receives them are not caught; when more than 5,000 events land within 10 minutes, back-dated events older than the newest 5,000 are not caught either.',
  aiMetadata: {
    description: 'Fires once per new Klaviyo event of the chosen metric, optionally only for one profile, by polling events by their event time with a 10-minute look-back and de-duplicating by event ID. Events back-dated by more than 10 minutes when they reach Klaviyo are not caught; when more than 5,000 events land within 10 minutes, back-dated events older than the newest 5,000 are not caught either.',
  },
  props: {
    window_info: Property.MarkDown({
      value: 'Events dated more than 10 minutes before Klaviyo receives them are missed.',
      variant: MarkdownVariant.INFO,
    }),
    metric_id: Property.Dropdown({
      displayName: 'Metric',
      description: 'The event type to watch. Listing metrics needs a Private API Key connection.',
      required: true,
      auth: klaviyoAuth,
      refreshers: ['auth'],
      refreshOnSearch: true,
      options: async ({ auth }, { searchValue }) => metricOptions({ auth, searchValue }),
    }),
    profile_id: Property.ShortText({
      displayName: 'Profile ID',
      description: "Only fire for this profile's events. Find it with Find Profile by Email/Phone.",
      required: false,
    }),
  },
  outputSchema: klaviyoOutputSchemas.event,
  sampleData: {
    id: '5h7mTAsqb9S',
    uuid: 'd3e1b6a0-5c3f-11f0-8000-a2b3c4d5e6f7',
    datetime: '2026-11-11T09:30:00+00:00',
    timestamp: 1794389400,
    metric_id: 'UjCMsR',
    profile_id: '01JZTTZ2NNC8ZCP45SM4J84RG2',
    event_properties: {
      OrderId: '1001',
      $value: 49.9,
    },
  },
  type: TriggerStrategy.POLLING,
  async onEnable(context) {
    if (context.isRepublish && isState(await context.store.get<NewEventState>(STORE_KEY))) {
      return;
    }
    const enabledAt = new Date().toISOString();
    await context.store.put<NewEventState>(STORE_KEY, { since: enabledAt, checkpoint: enabledAt, recentIds: [] });
  },
  async onDisable() {
    return;
  },
  async test(context) {
    const page = await klaviyoApi.listPage({
      auth: context.auth,
      path: '/events',
      query: {
        filter: eventFilter({ metricId: context.propsValue.metric_id, profileId: context.propsValue.profile_id }),
        sort: '-datetime',
        'page[size]': TEST_ITEMS,
      },
    });
    return page.items.map(klaviyoInputs.flatEvent);
  },
  async run(context) {
    return pollNewEvents({
      auth: context.auth,
      store: context.store,
      metricId: context.propsValue.metric_id,
      profileId: context.propsValue.profile_id,
      now: Date.now(),
    });
  },
});

export async function pollNewEvents({ auth, store, metricId, profileId, now }: PollParams): Promise<Record<string, unknown>[]> {
  const state = await store.get<NewEventState>(STORE_KEY);
  const pollStartedAt = new Date(now).toISOString();
  if (!isState(state)) {
    await store.put<NewEventState>(STORE_KEY, { since: pollStartedAt, checkpoint: pollStartedAt, recentIds: [] });
    return [];
  }
  const since = textOf(state.since) ?? state.checkpoint;
  const sinceMs = Math.floor(Date.parse(since) / 1000) * 1000;
  const checkpointMs = Date.parse(state.checkpoint);
  const resumeFrom = textOf(state.resumeFrom);
  const floorMs = Date.parse(textOf(state.floor) ?? '');
  const lookbackStart = wholeSecond(Math.max(checkpointMs - LOOKBACK_MS, Number.isNaN(sinceMs) ? 0 : sinceMs));
  const resumeMs = Date.parse(resumeFrom ?? '');
  const baseMs = resumeFrom === undefined || Number.isNaN(resumeMs) ? lookbackStart : resumeMs;
  const floorWins = !Number.isNaN(floorMs) && floorMs > baseMs;
  const tie = tieOf(state.tie);
  let windowStart = tie?.windowStart ?? (floorWins ? new Date(floorMs).toISOString() : resumeFrom ?? new Date(lookbackStart).toISOString());
  const events: KlaviyoResource[] = [];
  let cursor: string | null = tie?.cursor ?? null;
  let boundary: string | undefined = tie?.boundary;
  let nextTie: NewEventTie | undefined;
  const deadline = Date.now() + POLL_TIME_BUDGET_MS;
  const stopAt = Date.now() + POLL_HARD_STOP_MS;
  for (;;) {
    let page: KlaviyoPage;
    try {
      page = await klaviyoApi.listPage({
        auth,
        path: '/events',
        query: {
          filter: joinFilters([eventFilter({ metricId, profileId }), `greater-or-equal(datetime,${windowStart})`]),
          sort: 'datetime',
          'page[size]': PAGE_SIZE,
        },
        cursor,
        stopAt,
      });
    } catch (error) {
      if (tie === undefined || cursor !== tie.cursor || !(error instanceof KlaviyoApiError) || error.status !== 400) {
        throw error;
      }
      windowStart = new Date(wholeSecond(Date.parse(tie.boundary)) + 1000).toISOString();
      cursor = null;
      boundary = undefined;
      continue;
    }
    events.push(...page.items);
    if (!page.has_more || page.items.length === 0) {
      break;
    }
    if (boundary === undefined && (events.length >= MAX_EVENTS_PER_POLL || Date.now() >= deadline)) {
      boundary = eventTime(events[events.length - 1]);
    }
    if (boundary !== undefined && eventTime(events[events.length - 1]) !== boundary) {
      break;
    }
    if (boundary !== undefined && page.next_cursor !== null && (events.length >= MAX_TIED_EVENTS || Date.now() >= deadline + TIE_EXTRA_MS)) {
      nextTie = { cursor: page.next_cursor, windowStart, boundary };
      break;
    }
    cursor = page.next_cursor;
  }
  const seen = seenOf({ state, checkpointMs });
  const fresh = events.filter((event) => event.id !== '' && seen[event.id] === undefined && !isBefore({ event, sinceMs }));
  for (const event of events) {
    if (event.id !== '') {
      seen[event.id] = eventMs(event) ?? checkpointMs;
    }
  }
  let resumeAt: string | undefined;
  if (boundary !== undefined) {
    resumeAt = nextTie === undefined ? eventTime(events[events.length - 1]) : boundary;
    if (resumeAt === undefined) {
      throw new Error('Klaviyo returned an event without a time; stopped instead of skipping events.');
    }
  }
  const nextCheckpoint = resumeAt === undefined ? pollStartedAt : state.checkpoint;
  const nextLookback = wholeSecond(Math.max(Date.parse(nextCheckpoint) - LOOKBACK_MS, Number.isNaN(sinceMs) ? 0 : sinceMs));
  const kept = boundedSeen({ seen, nextLookback, floorMs });
  await store.put<NewEventState>(STORE_KEY, {
    since,
    checkpoint: nextCheckpoint,
    seen: kept.seen,
    recentIds: [],
    ...(resumeAt === undefined ? {} : { resumeFrom: resumeAt }),
    ...(nextTie === undefined ? {} : { tie: nextTie }),
    ...(kept.floorMs === undefined ? {} : { floor: new Date(kept.floorMs).toISOString() }),
  });
  return fresh.map(klaviyoInputs.flatEvent);
}

function seenOf({ state, checkpointMs }: { state: NewEventState; checkpointMs: number }): Record<string, number> {
  const seen: Record<string, number> = {};
  for (const id of state.recentIds) {
    if (typeof id === 'string' && id !== '') {
      seen[id] = checkpointMs;
    }
  }
  if (isRecord(state.seen)) {
    for (const [id, value] of Object.entries(state.seen)) {
      if (typeof value === 'number') {
        seen[id] = value;
      }
    }
  }
  return seen;
}

function boundedSeen({ seen, nextLookback, floorMs }: { seen: Record<string, number>; nextLookback: number; floorMs: number }): { seen: Record<string, number>; floorMs: number | undefined } {
  const entries = Object.entries(seen).filter(([, value]) => value >= nextLookback);
  let floor = !Number.isNaN(floorMs) && floorMs > nextLookback ? floorMs : undefined;
  if (entries.length > MAX_SEEN_IDS) {
    const times = entries.map(([, value]) => value).sort((left, right) => right - left);
    const cutoff = times[MAX_SEEN_IDS] === times[MAX_SEEN_IDS - 1] ? wholeSecond(times[MAX_SEEN_IDS - 1]) + 1000 : times[MAX_SEEN_IDS - 1];
    floor = Math.max(floor ?? cutoff, cutoff);
  }
  return { seen: Object.fromEntries(floor === undefined ? entries : entries.filter(([, value]) => value >= floor)), floorMs: floor };
}

function wholeSecond(ms: number): number {
  return Math.floor(ms / 1000) * 1000;
}

function eventMs(event: KlaviyoResource): number | undefined {
  const value = Date.parse(String(event.attributes['datetime']));
  return Number.isNaN(value) ? undefined : value;
}

function eventFilter({ metricId, profileId }: { metricId: unknown; profileId: unknown }): string | undefined {
  const metric = klaviyoInputs.requireText({ value: metricId, label: 'Metric' });
  const profile = klaviyoInputs.optionalText(profileId);
  return joinFilters([
    equalsFilter({ field: 'metric_id', value: metric }),
    profile === undefined ? undefined : equalsFilter({ field: 'profile_id', value: profile }),
  ]);
}

function eventTime(event: KlaviyoResource | undefined): string | undefined {
  return textOf(event?.attributes['datetime']);
}

function isBefore({ event, sinceMs }: { event: KlaviyoResource; sinceMs: number }): boolean {
  const eventMs = Date.parse(String(event.attributes['datetime']));
  return !Number.isNaN(eventMs) && !Number.isNaN(sinceMs) && eventMs < sinceMs;
}

function tieOf(value: unknown): NewEventTie | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const cursor = textOf(value['cursor']);
  const windowStart = textOf(value['windowStart']);
  const boundary = textOf(value['boundary']);
  return cursor === undefined || windowStart === undefined || boundary === undefined ? undefined : { cursor, windowStart, boundary };
}

function isState(value: unknown): value is NewEventState {
  return isRecord(value)
    && textOf(value['checkpoint']) !== undefined
    && !Number.isNaN(Date.parse(String(value['checkpoint'])))
    && Array.isArray(value['recentIds']);
}

const STORE_KEY = 'klaviyo_new_event_state';

const LOOKBACK_MS = 10 * 60 * 1000;

const PAGE_SIZE = 200;

const MAX_EVENTS_PER_POLL = 2000;

const MAX_TIED_EVENTS = 10 * MAX_EVENTS_PER_POLL;
const POLL_TIME_BUDGET_MS = 40_000;
const POLL_HARD_STOP_MS = 55_000;
const TIE_EXTRA_MS = 10_000;

const MAX_SEEN_IDS = 5000;

const TEST_ITEMS = 5;

type NewEventState = {
  since?: string;
  checkpoint: string;
  resumeFrom?: string;
  floor?: string;
  tie?: NewEventTie;
  seen?: Record<string, number>;
  recentIds: string[];
};

type NewEventTie = {
  cursor: string;
  windowStart: string;
  boundary: string;
};

type PollParams = {
  auth: KlaviyoAuthValue;
  store: Store;
  metricId: unknown;
  profileId: unknown;
  now: number;
};
