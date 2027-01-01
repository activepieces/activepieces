import { MarkdownVariant, Property, TriggerStrategy, createTrigger, isNil } from '@activepieces/pieces-framework';
import { makeClient, newestFirst, keepStoredCheckpoint, pollNewById } from '../common';
import { ClockodoClient } from '../common/client';
import { clockodoRequests } from '../common/requests';
import { clockodoOutputSchemas } from '../common/output-schemas';
import { Entry } from '../common/models/entry';
import { clockodoAuth } from '../auth';

const DAY_MS = 24 * 60 * 60 * 1000;
const LOOKBACK_DAYS = 90;
const LOOKAHEAD_DAYS = 30;
const STORE_KEY = 'clockodo_new_entry_last_id';
const SKIP_KEY = 'clockodo_new_entry_skip_ids';
const LEGACY_KEY = 'lastItem';
const UPGRADE_GRACE_MS = 60 * 60 * 1000;

async function fetchWindow(client: ClockodoClient): Promise<Entry[]> {
  const now = Date.now();
  return client.listAllEntries({
    time_since: clockodoRequests.toClockodoDateTime({
      value: new Date(now - LOOKBACK_DAYS * DAY_MS).toISOString(),
      field: 'time_since',
    }),
    time_until: clockodoRequests.toClockodoDateTime({
      value: new Date(now + LOOKAHEAD_DAYS * DAY_MS).toISOString(),
      field: 'time_until',
    }),
    tooManyPagesHint:
      'New Entry reads every entry dated in the last 90 days and the next 30 days, and this account has more than 100,000 entries in that window, which the trigger cannot read. Use a Clockodo user that sees fewer entries for the connection.',
  });
}

function createdBefore({ entry, cutoff }: { entry: Entry; cutoff: number }): boolean {
  const created = Date.parse(entry.time_insert ?? '');
  return Number.isFinite(created) && created < cutoff;
}

async function previousVersionView(client: ClockodoClient): Promise<Set<number>> {
  const year = new Date().getUTCFullYear();
  const window = { time_since: `${year - 1}-01-01T00:00:00Z`, time_until: `${year + 1}-12-31T23:59:59Z` };
  const first = await client.listEntries(window);
  const pages = first.paging?.count_pages ?? 1;
  const last = pages > 1 ? await client.listEntries({ ...window, page: pages }) : first;
  return new Set(last.items.map((entry) => entry.id));
}

export default createTrigger({
  auth: clockodoAuth,
  name: 'new_entry',
  classification: 'READ',
  displayName: 'New Entry',
  description:
    'Triggers when a new time entry is created (entries dated within the last 90 days or the next 30 days). Only entries of users the connection user can see in Clockodo are included.',
  aiMetadata: {
    description:
      'Fires once for each new time entry created in Clockodo, including back-dated entries whose start time is within the last 90 days and running clock entries. Emits the entry record with its customer, project, service, user, start/end time and billing flag.',
  },
  type: TriggerStrategy.POLLING,
  props: {
    info: Property.MarkDown({
      value: 'Finds new entries dated from 90 days ago to 30 days ahead. Only entries the connected user can see in Clockodo are included.',
      variant: MarkdownVariant.INFO,
    }),
  },
  outputSchema: clockodoOutputSchemas.entry,
  sampleData: {
    id: 158722301,
    type: 1,
    customers_id: 2194711,
    projects_id: 1786523,
    services_id: 803245,
    users_id: 349802,
    billable: 1,
    texts_id: 5521093,
    text: 'Sprint planning',
    time_since: '2026-11-20T09:00:00Z',
    time_until: '2026-11-20T10:30:00Z',
    time_insert: '2026-11-20T10:31:12Z',
    time_last_change: '2026-11-20T10:31:12Z',
    duration: 5400,
    hourly_rate: 85,
  },
  onEnable: async (context) => {
    const adopting =
      context.isRepublish === true &&
      isNil(await context.store.get<number>(STORE_KEY)) &&
      typeof (await context.store.get<unknown>(LEGACY_KEY)) === 'number';
    if (await keepStoredCheckpoint({ store: context.store, storeKey: STORE_KEY, isRepublish: context.isRepublish, adoptLegacy: true })) {
      const checkpoint = await context.store.get<number>(STORE_KEY);
      if (adopting && !isNil(checkpoint)) {
        const client = makeClient(context.auth.props);
        const items = await fetchWindow(client);
        const seen = await previousVersionView(client);
        const cutoff = Date.now() - UPGRADE_GRACE_MS;
        const skip = items
          .filter((item) => item.id > checkpoint && !seen.has(item.id) && createdBefore({ entry: item, cutoff }))
          .map((item) => item.id);
        if (skip.length > 0) {
          await context.store.put(SKIP_KEY, skip);
        }
      }
      return;
    }
    const items = await fetchWindow(makeClient(context.auth.props));
    await context.store.delete(STORE_KEY);
    await pollNewById({ store: context.store, storeKey: STORE_KEY, items });
  },
  onDisable: async () => {
    return;
  },
  run: async (context) => {
    const items = await fetchWindow(makeClient(context.auth.props));
    const skip = await context.store.get<number[]>(SKIP_KEY);
    const fresh = await pollNewById({ store: context.store, storeKey: STORE_KEY, items });
    if (isNil(skip)) {
      return fresh;
    }
    await context.store.delete(SKIP_KEY);
    const skipped = new Set(skip);
    return fresh.filter((item) => !skipped.has(item.id));
  },
  test: async (context) => {
    const items = await fetchWindow(makeClient(context.auth.props));
    return newestFirst({ items, limit: 5 });
  },
});
