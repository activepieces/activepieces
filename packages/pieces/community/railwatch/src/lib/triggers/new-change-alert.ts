import {
  Property,
  TriggerStrategy,
  createTrigger,
} from '@activepieces/pieces-framework';
import { railwatchAuth } from '../common/auth';
import {
  DEFAULT_VERTICAL_SLUG,
  getRecentAlerts,
  type RailwatchAlertEvent,
} from '../common/client';
import { verticalDropdownProp, watchIdDropdownProp } from '../common/props';

const SEEN_IDS_KEY = 'railwatch_seen_event_ids';
const MAX_STORED_IDS = 500;
const MAX_FETCH_LIMIT = 25;

function clampLimit(value: unknown, fallback: number): number {
  const numeric = Number(value ?? fallback);
  if (!Number.isFinite(numeric)) {
    return fallback;
  }
  return Math.min(Math.max(Math.trunc(numeric), 1), MAX_FETCH_LIMIT);
}

function filterAlerts(
  events: RailwatchAlertEvent[],
  vertical?: string,
  watchId?: string,
): RailwatchAlertEvent[] {
  return events.filter((event) => {
    if (vertical && event.vertical !== vertical) {
      return false;
    }
    if (watchId && event.watchId !== watchId) {
      return false;
    }
    return Boolean(event.eventId);
  });
}

export const newChangeAlertTrigger = createTrigger({
  auth: railwatchAuth,
  name: 'new_change_alert',
  classification: 'READ',
  displayName: 'New Change Alert',
  description:
    'Triggers when RailWatch detects a new Wellfound startup job or a change to job title, role, locations, published salary band or listing URL.',
  aiMetadata: {
    description:
      'Fires once per new RailWatch change alert across watched Wellfound job searches, after polling the last recent alerts and deduplicating by event ID. One payload is one alert (new_job, price_increase, price_drop or details_changed).',
  },
  type: TriggerStrategy.POLLING,
  props: {
    vertical: verticalDropdownProp(false),
    watchId: watchIdDropdownProp(false),
    limit: Property.Number({
      displayName: 'Limit',
      description:
        'Maximum recent change alerts to fetch per poll (1 to 25; RailWatch caps this at 25).',
      required: false,
      defaultValue: 25,
    }),
  },
  sampleData: {
    id: 'evt_wellfound_sample_001',
    eventId: 'evt_wellfound_sample_001',
    watchId: 'wat_wellfound_sample_001',
    watchName: 'Berlin Software Engineer Jobs',
    vertical: DEFAULT_VERTICAL_SLUG,
    changeType: 'new_job',
    title: 'Senior Product Engineer, Event-Driven Systems',
    summary: 'New Wellfound job in Berlin: Capmo, Software Engineer, EUR 95k-115k',
    url: 'https://wellfound.com/jobs/4970025-senior-product-engineer-event-driven-systems',
    detectedAt: '2026-12-27T09:00:00Z',
  },
  async onEnable(context) {
    const stored = await context.store.get<string[]>(SEEN_IDS_KEY);
    if (context.isRepublish && stored !== null) {
      return;
    }
    const vertical = context.propsValue.vertical || DEFAULT_VERTICAL_SLUG;
    const watchId = context.propsValue.watchId || undefined;
    const limit = clampLimit(context.propsValue.limit, MAX_FETCH_LIMIT);
    const events = filterAlerts(
      await getRecentAlerts(context.auth.access_token, { watchId, limit }),
      vertical,
      watchId,
    );
    const seenIds = events.map((e) => e.eventId).slice(0, MAX_STORED_IDS);
    await context.store.put(SEEN_IDS_KEY, seenIds);
  },
  async onDisable(context) {
    if (context.isRepublish) {
      return;
    }
    await context.store.delete(SEEN_IDS_KEY);
  },
  async test(context) {
    const vertical = context.propsValue.vertical || DEFAULT_VERTICAL_SLUG;
    const watchId = context.propsValue.watchId || undefined;
    const limit = Math.min(clampLimit(context.propsValue.limit, 5), 5);
    const events = filterAlerts(
      await getRecentAlerts(context.auth.access_token, { watchId, limit }),
      vertical,
      watchId,
    );
    return events.slice(0, 5);
  },
  async run(context) {
    const vertical = context.propsValue.vertical || DEFAULT_VERTICAL_SLUG;
    const watchId = context.propsValue.watchId || undefined;
    const limit = clampLimit(context.propsValue.limit, MAX_FETCH_LIMIT);
    const stored = (await context.store.get<string[]>(SEEN_IDS_KEY)) || [];
    const seen = new Set(stored);

    const events = filterAlerts(
      await getRecentAlerts(context.auth.access_token, { watchId, limit }),
      vertical,
      watchId,
    );

    const fresh: RailwatchAlertEvent[] = [];
    for (const event of events) {
      if (!seen.has(event.eventId)) {
        fresh.push(event);
        seen.add(event.eventId);
      }
    }

    if (fresh.length > 0) {
      const nextStored = [...fresh.map((e) => e.eventId), ...stored].slice(0, MAX_STORED_IDS);
      await context.store.put(SEEN_IDS_KEY, nextStored);
    }

    return fresh.reverse();
  },
});
