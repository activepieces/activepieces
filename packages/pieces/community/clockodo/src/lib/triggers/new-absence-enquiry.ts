import { MarkdownVariant, Property, TriggerStrategy, createTrigger, isNil } from '@activepieces/pieces-framework';
import { currentYear, makeClient, newestFirst, keepStoredCheckpoint, pollNewById } from '../common';
import { ClockodoClient } from '../common/client';
import { clockodoOutputSchemas } from '../common/output-schemas';
import { Absence } from '../common/models/absence';
import { clockodoAuth } from '../auth';

const STORE_KEY = 'clockodo_new_absence_last_id';
const SKIP_KEY = 'clockodo_new_absence_skip_ids';
const LEGACY_KEY = 'lastItem';
const DAY_MS = 24 * 60 * 60 * 1000;

function enquiredBefore({ absence, cutoffDay }: { absence: Absence; cutoffDay: string }): boolean {
  const day = absence.date_enquired ?? '';
  return /^\d{4}-\d{2}-\d{2}/.test(day) && day.slice(0, 10) < cutoffDay;
}

async function fetchAbsences(client: ClockodoClient): Promise<Absence[]> {
  const year = currentYear();
  const byId = new Map<number, Absence>();
  for (const y of [year - 1, year, year + 1]) {
    const absences = await client.listAbsences({ year: y });
    for (const absence of absences) {
      byId.set(absence.id, absence);
    }
  }
  return [...byId.values()];
}

export default createTrigger({
  auth: clockodoAuth,
  name: 'new_absence_enquiry',
  classification: 'READ',
  displayName: 'New Absence Enquiry',
  description:
    'Triggers when a new absence is created in Clockodo (any status). Only absences of users the connection user can see in Clockodo are included.',
  aiMetadata: {
    description:
      'Fires once for each new absence (vacation, sick day or other time off) of any status (requested or already approved) created in Clockodo whose dates fall in the previous, current or next calendar year, so requests across the year boundary are included. Emits the absence record with its type, status, date range and user.',
  },
  type: TriggerStrategy.POLLING,
  props: {
    info: Property.MarkDown({
      value: 'Finds new absences of any status that start last year, this year or next year. Only absences the connected user can see in Clockodo are included.',
      variant: MarkdownVariant.INFO,
    }),
  },
  outputSchema: clockodoOutputSchemas.absence,
  sampleData: {
    id: 4410923,
    users_id: 349802,
    date_since: '2026-12-28',
    date_until: '2027-01-02',
    status: 0,
    type: 1,
    note: 'Family trip',
    count_days: 4,
    half_day: false,
    count_hours: null,
    sick_note: false,
    date_enquired: '2026-11-20',
    date_approved: null,
    approved_by: null,
  },
  onEnable: async (context) => {
    const adopting =
      context.isRepublish === true &&
      isNil(await context.store.get<number>(STORE_KEY)) &&
      typeof (await context.store.get<unknown>(LEGACY_KEY)) === 'number';
    if (await keepStoredCheckpoint({ store: context.store, storeKey: STORE_KEY, isRepublish: context.isRepublish, adoptLegacy: true })) {
      const checkpoint = await context.store.get<number>(STORE_KEY);
      if (adopting && !isNil(checkpoint)) {
        const items = await fetchAbsences(makeClient(context.auth.props));
        const cutoffDay = new Date(Date.now() - DAY_MS).toISOString().slice(0, 10);
        const skip = items
          .filter((item) => item.id > checkpoint && enquiredBefore({ absence: item, cutoffDay }))
          .map((item) => item.id);
        if (skip.length > 0) {
          await context.store.put(SKIP_KEY, skip);
        }
      }
      return;
    }
    const items = await fetchAbsences(makeClient(context.auth.props));
    await context.store.delete(STORE_KEY);
    await pollNewById({ store: context.store, storeKey: STORE_KEY, items });
  },
  onDisable: async () => {
    return;
  },
  run: async (context) => {
    const items = await fetchAbsences(makeClient(context.auth.props));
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
    const items = await fetchAbsences(makeClient(context.auth.props));
    return newestFirst({ items, limit: 5 });
  },
});
