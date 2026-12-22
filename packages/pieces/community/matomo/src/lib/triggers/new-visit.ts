import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { matomoApi } from '../api';
import { MatomoAuthType, matomoAuth } from '../auth';
import { matomoProps, matomoUtils } from '../common/props';

export const newVisitTrigger = createTrigger({
  auth: matomoAuth,
  name: 'new_visit',
  displayName: 'New Visit',
  classification: 'READ',
  description: 'Triggers when a new visit is recorded on a Matomo site.',
  aiMetadata: {
    description: 'Fires once per new visit recorded on the chosen Matomo site (or the connection site), checked about every 5 minutes. Visits that existed when the trigger was turned on are not replayed. On a very busy site a large backlog is spread over several checks; no visit is skipped. The payload is the visit: idVisit, visitor and device details, referrer, readable first and last action times, and the list of actions (page views, events, goal conversions).',
  },
  type: TriggerStrategy.POLLING,
  props: {
    siteId: matomoProps.siteIdDropdown(),
  },
  sampleData: matomoUtils.toVisit(SAMPLE_VISIT()),
  outputSchema: { fields: matomoUtils.visitFields },
  async onEnable(context) {
    const saved = await context.store.get(STORE_KEY);
    if (context.isRepublish && saved !== null && saved !== undefined) {
      return;
    }
    const state: PollState = { lastIdVisit: await findHighestId({ auth: context.auth.props, siteId: context.propsValue.siteId, floor: 0 }), window: START_WINDOW };
    await context.store.put(STORE_KEY, state);
  },
  async onDisable() {
    return;
  },
  async test(context) {
    const visits = await fetchPage({
      auth: context.auth.props,
      siteId: context.propsValue.siteId,
      segment: undefined,
      limit: TEST_LIMIT,
      order: 'desc',
      timeoutMs: PAGE_TIMEOUT_MS,
    });
    return visits.map(matomoUtils.toVisit);
  },
  async run(context) {
    const stored = await context.store.get<PollState>(STORE_KEY);
    const deadline = Date.now() + POLL_BUDGET_MS;
    const auth = context.auth.props;
    const siteId = context.propsValue.siteId;
    const startState: PollState = { lastIdVisit: stored?.lastIdVisit ?? 0, window: stored?.window ?? START_WINDOW };
    const highest = await findHighestId({ auth, siteId, floor: startState.lastIdVisit });
    const { visits, state, error } = await readWindows({ auth, siteId, highest, state: startState, deadline });
    await context.store.put(STORE_KEY, state);
    if (error !== undefined && visits.length === 0) {
      throw error;
    }
    return visits.sort((a, b) => (visitId(a) ?? 0) - (visitId(b) ?? 0)).map(matomoUtils.toVisit);
  },
});

async function readWindows({ auth, siteId, highest, state, deadline }: ReadParams): Promise<{ visits: Record<string, unknown>[]; state: PollState; error?: unknown }> {
  let current = state;
  const visits: Record<string, unknown>[] = [];
  while (current.lastIdVisit < highest && Date.now() < deadline) {
    const end = Math.min(current.lastIdVisit + current.window, highest);
    const result = await tryCatch(() =>
      fetchPage({ auth, siteId, segment: `visitId>${current.lastIdVisit};visitId<=${end}`, limit: -1, order: 'asc', timeoutMs: Math.max(Math.min(PAGE_TIMEOUT_MS, deadline - Date.now()), 1) }),
    );
    if (!result.ok) {
      return { visits, state: { ...current, window: Math.max(Math.floor(current.window / 2), MIN_WINDOW) }, error: result.error };
    }
    visits.push(...result.data);
    current = { lastIdVisit: end, window: nextWindow({ window: current.window, found: result.data.length }) };
  }
  return { visits, state: current };
}

async function tryCatch<T>(fn: () => Promise<T>): Promise<{ ok: true; data: T } | { ok: false; error: unknown }> {
  try {
    return { ok: true, data: await fn() };
  } catch (error) {
    return { ok: false, error };
  }
}

function nextWindow({ window, found }: { window: number; found: number }): number {
  if (found > BUSY_WINDOW) {
    return Math.max(Math.floor(window / 2), MIN_WINDOW);
  }
  if (found < QUIET_WINDOW) {
    return Math.min(window * 2, MAX_WINDOW);
  }
  return window;
}

async function findHighestId({ auth, siteId, floor }: { auth: MatomoAuthType; siteId: string | undefined; floor: number }): Promise<number> {
  let highest = floor;
  for (let attempt = 0; attempt < ENABLE_ATTEMPTS; attempt++) {
    const visits = await fetchPage({
      auth,
      siteId,
      segment: attempt === 0 && floor === 0 ? undefined : `visitId>${highest}`,
      limit: PAGE_SIZE,
      order: 'desc',
      timeoutMs: PAGE_TIMEOUT_MS,
    });
    const next = highestId({ visits, floor: highest });
    if (next === highest) {
      return highest;
    }
    highest = next;
  }
  return highest;
}

function highestId({ visits, floor }: { visits: Record<string, unknown>[]; floor: number }): number {
  return visits.reduce((max, visit) => Math.max(max, visitId(visit) ?? 0), floor);
}

async function fetchPage({ auth, siteId, segment, limit, order, timeoutMs }: FetchPageParams): Promise<Record<string, unknown>[]> {
  const response = await matomoApi.call({
    auth,
    method: 'Live.getLastVisitsDetails',
    timeoutMs,
    idSite: siteId,
    params: {
      segment,
      filter_limit: limit,
      filter_sort_order: order,
    },
  });
  return matomoApi.toArray(response).filter(matomoApi.isRecord);
}

function visitId(visit: Record<string, unknown>): number | null {
  return matomoUtils.toNumber(visit['idVisit']);
}

function SAMPLE_VISIT() {
  return {
    idVisit: '42',
    visitorId: 'a1b2c3d4e5f60718',
    userId: null,
    serverTimestamp: 1763452800,
    serverDate: '2025-11-18',
    firstActionTimestamp: 1763452800,
    lastActionTimestamp: 1763452860,
    visitDuration: 61,
    actions: '2',
    visitCount: '1',
    visitorType: 'new',
    referrerType: 'search',
    referrerName: 'Google',
    referrerUrl: 'https://google.com',
    country: 'Germany',
    city: 'Berlin',
    deviceType: 'Desktop',
    browserName: 'Chrome',
    operatingSystemName: 'Windows',
    actionDetails: [
      { type: 'action', url: 'https://example.com/pricing', pageTitle: 'Pricing', timestamp: 1763452800 },
      { type: 'event', url: 'https://example.com/pricing', eventCategory: 'Signup', eventAction: 'Submit', timestamp: 1763452860 },
    ],
  };
}

const STORE_KEY = 'matomo_new_visit_state';
const PAGE_SIZE = 100;
const ENABLE_ATTEMPTS = 3;
const PAGE_TIMEOUT_MS = 10000;
const POLL_BUDGET_MS = 40000;
const TEST_LIMIT = 5;
const START_WINDOW = 1000;
const MIN_WINDOW = 10;
const MAX_WINDOW = 100000;
const BUSY_WINDOW = 300;
const QUIET_WINDOW = 50;

type PollState = { lastIdVisit: number; window: number };

type ReadParams = { auth: MatomoAuthType; siteId: string | undefined; highest: number; state: PollState; deadline: number };

type FetchPageParams = {
  auth: MatomoAuthType;
  siteId: string | undefined;
  segment: string | undefined;
  limit: number;
  order: 'asc' | 'desc';
  timeoutMs: number;
};
