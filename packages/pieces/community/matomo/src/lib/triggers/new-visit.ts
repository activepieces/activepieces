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
    const state: PollState = { lastIdVisit: await findHighestId({ auth: context.auth.props, siteId: context.propsValue.siteId }), seen: [] };
    await context.store.put(STORE_KEY, state);
  },
  async onDisable() {
    return;
  },
  async test(context) {
    const visits = await fetchPage({
      auth: context.auth.props,
      siteId: context.propsValue.siteId,
      afterId: undefined,
      minTimestamp: undefined,
      offset: 0,
      limit: TEST_LIMIT,
      order: 'desc',
    });
    return visits.map(matomoUtils.toVisit);
  },
  async run(context) {
    const stored = await context.store.get<PollState>(STORE_KEY);
    const state: PollState = { lastIdVisit: stored?.lastIdVisit ?? 0, cursor: stored?.cursor, seen: stored?.seen ?? [] };
    const { visits, complete } = await collectVisits({
      auth: context.auth.props,
      siteId: context.propsValue.siteId,
      afterId: state.lastIdVisit,
      minTimestamp: state.cursor === undefined ? undefined : state.cursor - 1,
    });
    const seen = new Set(state.seen);
    const fresh = visits.filter((visit) => !seen.has(visitId(visit) ?? 0)).sort((a, b) => (visitId(a) ?? 0) - (visitId(b) ?? 0));
    const readIds = visits.map((visit) => visitId(visit) ?? 0);
    const nextState: PollState = complete
      ? { lastIdVisit: [...readIds, ...state.seen].reduce((max, id) => Math.max(max, id), state.lastIdVisit), cursor: undefined, seen: [] }
      : {
          lastIdVisit: state.lastIdVisit,
          cursor: visits.reduce((max, visit) => Math.max(max, lastActionOf(visit)), state.cursor ?? 0),
          seen: [...new Set([...state.seen, ...readIds])].slice(-MAX_SEEN),
        };
    await context.store.put(STORE_KEY, nextState);
    return fresh.map(matomoUtils.toVisit);
  },
});

async function collectVisits({ auth, siteId, afterId, minTimestamp }: CollectParams): Promise<{ visits: Record<string, unknown>[]; complete: boolean }> {
  const byId = new Map<number, Record<string, unknown>>();
  for (let page = 0; page < MAX_PAGES; page++) {
    const visits = await fetchPage({ auth, siteId, afterId, minTimestamp, offset: page * (PAGE_SIZE - PAGE_OVERLAP), limit: PAGE_SIZE, order: 'asc' });
    for (const visit of visits) {
      byId.set(visitId(visit) ?? 0, visit);
    }
    if (visits.length < PAGE_SIZE) {
      return { visits: [...byId.values()], complete: true };
    }
  }
  return { visits: [...byId.values()], complete: false };
}

async function findHighestId({ auth, siteId }: { auth: MatomoAuthType; siteId: string | undefined }): Promise<number> {
  let highest = 0;
  for (let attempt = 0; attempt < MAX_PAGES; attempt++) {
    const visits = await fetchPage({ auth, siteId, afterId: attempt === 0 ? undefined : highest, minTimestamp: undefined, offset: 0, limit: PAGE_SIZE, order: 'desc' });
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

async function fetchPage({ auth, siteId, afterId, minTimestamp, offset, limit, order }: FetchPageParams): Promise<Record<string, unknown>[]> {
  const response = await matomoApi.call({
    auth,
    method: 'Live.getLastVisitsDetails',
    timeoutMs: PAGE_TIMEOUT_MS,
    idSite: siteId,
    params: {
      segment: afterId === undefined ? undefined : `visitId>${afterId}`,
      minTimestamp,
      filter_limit: limit,
      filter_offset: offset,
      filter_sort_order: order,
    },
  });
  return matomoApi.toArray(response).filter(matomoApi.isRecord);
}

function lastActionOf(visit: Record<string, unknown>): number {
  return matomoUtils.toNumber(visit['lastActionTimestamp']) ?? 0;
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
const PAGE_OVERLAP = 10;
const MAX_PAGES = 5;
const PAGE_TIMEOUT_MS = 15000;
const TEST_LIMIT = 5;
const MAX_SEEN = 20000;

type PollState = { lastIdVisit: number; cursor?: number; seen: number[] };

type CollectParams = { auth: MatomoAuthType; siteId: string | undefined; afterId: number; minTimestamp: number | undefined };

type FetchPageParams = {
  auth: MatomoAuthType;
  siteId: string | undefined;
  afterId: number | undefined;
  minTimestamp: number | undefined;
  offset: number;
  limit: number;
  order: 'asc' | 'desc';
};
