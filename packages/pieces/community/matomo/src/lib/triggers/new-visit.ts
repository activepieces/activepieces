import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { matomoApi } from '../api';
import { MatomoAuthType, matomoAuth } from '../auth';
import { matomoProps, matomoUtils } from '../common/props';

export const newVisitTrigger = createTrigger({
  auth: matomoAuth,
  name: 'new_visit',
  displayName: 'New Visit',
  classification: 'READ',
  description: 'Triggers when a new visit is recorded on a Matomo site. Each check reads the 300 most recently active visits, so on a site with more than about 300 active visits between checks some new visits are skipped.',
  aiMetadata: {
    description: 'Fires once per new visit recorded on the chosen Matomo site (or the connection site), checked about every 5 minutes. Visits that existed when the trigger was turned on are not replayed. Each check reads at most the 300 most recently active visits, so on very busy sites some new visits are skipped. The payload is the visit: idVisit, visitor and device details, referrer, readable first and last action times, and the list of actions (page views, events, goal conversions).',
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
    const recent = await fetchPage({
      auth: context.auth.props,
      siteId: context.propsValue.siteId,
      minTimestamp: undefined,
      offset: 0,
      limit: PAGE_SIZE,
    });
    const state: PollState = { lastIdVisit: highestId({ visits: recent, floor: 0 }), lastTimestamp: nowSeconds() };
    await context.store.put(STORE_KEY, state);
  },
  async onDisable() {
    return;
  },
  async test(context) {
    const visits = await fetchPage({
      auth: context.auth.props,
      siteId: context.propsValue.siteId,
      minTimestamp: undefined,
      offset: 0,
      limit: TEST_LIMIT,
    });
    return visits.map(matomoUtils.toVisit);
  },
  async run(context) {
    const stored = await context.store.get<PollState>(STORE_KEY);
    const startedAt = nowSeconds();
    const state: PollState = stored ?? { lastIdVisit: 0, lastTimestamp: startedAt };
    const minTimestamp = Math.max(state.lastTimestamp - LOOKBACK_SECONDS, 0);
    const visits = await collectVisits({ auth: context.auth.props, siteId: context.propsValue.siteId, minTimestamp });
    const seen = new Set((state.seen ?? []).map(([id]) => id));
    const byId = new Map<number, Record<string, unknown>>();
    for (const visit of visits) {
      const id = visitId(visit) ?? 0;
      if (id > state.lastIdVisit && !seen.has(id)) {
        byId.set(id, visit);
      }
    }
    const fresh = [...byId.values()].sort((a, b) => (visitId(a) ?? 0) - (visitId(b) ?? 0));
    const remembered = rememberSeen({ previous: state.seen ?? [], read: visits, fresh, baseline: state.lastIdVisit, startedAt, keepAfter: startedAt - LOOKBACK_SECONDS });
    const nextState: PollState = { lastIdVisit: remembered.baseline, lastTimestamp: startedAt, seen: remembered.seen };
    await context.store.put(STORE_KEY, nextState);
    return fresh.map(matomoUtils.toVisit);
  },
});

async function collectVisits({ auth, siteId, minTimestamp }: CollectParams): Promise<Record<string, unknown>[]> {
  const pages: Record<string, unknown>[][] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const visits = await fetchPage({ auth, siteId, minTimestamp, offset: page * PAGE_SIZE, limit: PAGE_SIZE });
    pages.push(visits);
    if (visits.length < PAGE_SIZE) {
      break;
    }
  }
  return pages.flat();
}

function rememberSeen({ previous, read, fresh, baseline, startedAt, keepAfter }: RememberParams): { seen: SeenEntry[]; baseline: number } {
  const lastActionOf = (visit: Record<string, unknown>): number => matomoUtils.toNumber(visit['lastActionTimestamp']) ?? startedAt;
  const latest = new Map<number, number>(previous);
  for (const visit of [...read.filter((visit) => latest.has(visitId(visit) ?? 0)), ...fresh]) {
    const id = visitId(visit) ?? 0;
    latest.set(id, Math.max(latest.get(id) ?? 0, lastActionOf(visit)));
  }
  const ordered = [...latest.entries()].sort((a, b) => b[1] - a[1]);
  const kept = ordered.filter(([, lastAction]) => lastAction >= keepAfter).slice(0, MAX_SEEN);
  const keptIds = new Set(kept.map(([id]) => id));
  const dropped = ordered.filter(([id]) => !keptIds.has(id));
  return { seen: kept, baseline: dropped.reduce((max, [id]) => Math.max(max, id), baseline) };
}

function highestId({ visits, floor }: { visits: Record<string, unknown>[]; floor: number }): number {
  return visits.reduce((max, visit) => Math.max(max, visitId(visit) ?? 0), floor);
}

async function fetchPage({ auth, siteId, minTimestamp, offset, limit }: FetchPageParams): Promise<Record<string, unknown>[]> {
  const response = await matomoApi.call({
    auth,
    method: 'Live.getLastVisitsDetails',
    timeoutMs: PAGE_TIMEOUT_MS,
    idSite: siteId,
    params: {
      minTimestamp,
      filter_limit: limit,
      filter_offset: offset,
      filter_sort_order: 'desc',
    },
  });
  return matomoApi.toArray(response).filter(matomoApi.isRecord);
}

function visitId(visit: Record<string, unknown>): number | null {
  return matomoUtils.toNumber(visit['idVisit']);
}

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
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
const MAX_PAGES = 3;
const PAGE_TIMEOUT_MS = 15000;
const TEST_LIMIT = 5;
const LOOKBACK_SECONDS = 4 * 60 * 60;
const MAX_SEEN = 5000;

type SeenEntry = [number, number];

type PollState = { lastIdVisit: number; lastTimestamp: number; seen?: SeenEntry[] };

type RememberParams = {
  previous: SeenEntry[];
  read: Record<string, unknown>[];
  fresh: Record<string, unknown>[];
  baseline: number;
  startedAt: number;
  keepAfter: number;
};

type CollectParams = { auth: MatomoAuthType; siteId: string | undefined; minTimestamp: number };

type FetchPageParams = {
  auth: MatomoAuthType;
  siteId: string | undefined;
  minTimestamp: number | undefined;
  offset: number;
  limit: number;
};
