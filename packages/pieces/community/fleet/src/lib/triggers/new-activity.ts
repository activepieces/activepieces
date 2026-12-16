import { createTrigger, Store, TriggerStrategy } from '@activepieces/pieces-framework';
import { fleetAuth } from '../auth';
import { ActivityFieldFilter, activityOutputSchema, activitySampleData, FleetActivity, fleetActivity } from '../common/activity';
import { FleetCredentials } from '../common/client';
import { fleetProps } from '../common/props';

export const newActivityTrigger = createTrigger({
  auth: fleetAuth,
  name: 'new_activity',
  classification: 'READ',
  displayName: 'New Activity',
  description: 'Checks Fleet every few minutes. No setup, and any number of flows can use it. Can filter by type, actor, host or details.',
  aiMetadata: {
    description:
      'Fires once per new Fleet audit activity (for example ran_script, locked_host, created_policy), polled from the activity feed and optionally filtered by activity type, actor, host and detail values; non-matching activities start no run. Each payload is one activity with its ID, type, actor and type-specific details.',
  },
  type: TriggerStrategy.POLLING,
  outputSchema: activityOutputSchema,
  props: {
    activity_types: fleetProps.activityTypes(),
    other_activity_types: fleetProps.otherActivityTypes(),
    actor: fleetProps.actorFilter(),
    host: fleetProps.hostFilter(),
    detail_matches: fleetProps.detailsFilter(),
  },
  sampleData: activitySampleData,
  async onEnable(context) {
    fleetActivity.buildFieldFilter({ actor: context.propsValue.actor, host: context.propsValue.host, details: context.propsValue.detail_matches });
    await enableCursor({ auth: context.auth.props, store: context.store, isRepublish: context.isRepublish });
  },
  async onDisable() {
    return;
  },
  async run(context) {
    const filter = fleetActivity.buildTypeFilter({ selected: context.propsValue.activity_types, other: context.propsValue.other_activity_types });
    const fieldFilter = fleetActivity.buildFieldFilter({ actor: context.propsValue.actor, host: context.propsValue.host, details: context.propsValue.detail_matches });
    return pollActivities({ auth: context.auth.props, store: context.store, filter, fieldFilter });
  },
  async test(context) {
    const filter = fleetActivity.buildTypeFilter({ selected: context.propsValue.activity_types, other: context.propsValue.other_activity_types });
    const fieldFilter = fleetActivity.buildFieldFilter({ actor: context.propsValue.actor, host: context.propsValue.host, details: context.propsValue.detail_matches });
    return fleetActivity.fetchLatestMatching({ auth: context.auth.props, filter, fieldFilter, limit: TEST_LIMIT });
  },
});

export const NEW_ACTIVITY_CURSOR_KEY = 'fleet_new_activity_last_id';

export const newActivityPolling = {
  pollActivities,
  enableCursor,
  CURSOR_KEY: NEW_ACTIVITY_CURSOR_KEY,
};

async function pollActivities({ auth, store, filter, fieldFilter = null }: { auth: FleetCredentials; store: Store; filter: Set<string> | null; fieldFilter?: ActivityFieldFilter | null }): Promise<FleetActivity[]> {
  const lastId = await readCursor(store);
  if (lastId === null) {
    await initialiseCursor({ auth, store });
    return [];
  }
  const result = await fleetActivity.collectActivitiesAfter({
    lastId,
    maxPages: MAX_PAGES_PER_POLL,
    perPage: PAGE_SIZE,
    fetchAfter: (afterId) => fleetActivity.fetchActivitiesAfter({ auth, afterId, perPage: PAGE_SIZE }),
  });
  await store.put(NEW_ACTIVITY_CURSOR_KEY, result.maxId);
  return result.activities.filter((activity) => fleetActivity.matchesTypes({ activity, filter }) && fleetActivity.matchesFields({ activity, filter: fieldFilter }));
}

async function enableCursor({ auth, store, isRepublish }: { auth: FleetCredentials; store: Store; isRepublish: boolean | undefined }): Promise<void> {
  if (isRepublish === true && (await readCursor(store)) !== null) {
    return;
  }
  await initialiseCursor({ auth, store });
}

async function initialiseCursor({ auth, store }: { auth: FleetCredentials; store: Store }): Promise<void> {
  const latest = await fleetActivity.fetchActivityPage({ auth, page: 0, perPage: 1 });
  const id = latest.activities[0]?.id ?? 0;
  await store.put(NEW_ACTIVITY_CURSOR_KEY, id);
}

async function readCursor(store: Store): Promise<number | null> {
  const value = await store.get<unknown>(NEW_ACTIVITY_CURSOR_KEY);
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

const PAGE_SIZE = 100;
const MAX_PAGES_PER_POLL = 5;
const TEST_LIMIT = 5;
