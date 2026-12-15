import { HttpMethod } from '@activepieces/pieces-common';
import { OutputSchema } from '@activepieces/pieces-framework';
import { FleetCredentials, fleetClient } from './client';

export const fleetActivity = {
  normaliseActivity,
  buildTypeFilter,
  matchesTypes,
  fetchActivityPage,
  fetchActivitiesAfter,
  collectActivitiesAfter,
  fetchLatestMatching,
};

export const activityOutputSchema: OutputSchema = {
  fields: [
    { key: 'id', label: 'Activity ID', format: 'number', description: 'Null for webhook deliveries, which carry no ID.' },
    { key: 'type', label: 'Activity Type' },
    { key: 'created_at', label: 'Created At', format: 'datetime' },
    { key: 'actor_id', label: 'Actor ID', format: 'number' },
    { key: 'actor_full_name', label: 'Actor Name' },
    { key: 'actor_email', label: 'Actor Email', format: 'email' },
    { key: 'fleet_initiated', label: 'Initiated by Fleet', format: 'boolean' },
    { key: 'details', label: 'Details', description: 'Type-specific details, for example host_id, host_display_name, script_execution_id.' },
  ],
};

export const activitySampleData: FleetActivity = {
  id: 1234,
  type: 'ran_script',
  created_at: '2026-12-14T10:00:00Z',
  actor_id: 1,
  actor_full_name: 'Jane Admin',
  actor_email: 'jane@example.com',
  fleet_initiated: false,
  details: { host_id: 1, host_display_name: 'macbook-jane', script_execution_id: 'e797d6c6-3aae-11ee-be56-0242ac120002', async: true },
};

export const webhookActivitySampleData: FleetActivity = { ...activitySampleData, id: null };

function normaliseActivity(raw: unknown): FleetActivity | null {
  if (!fleetClient.isRecord(raw)) {
    return null;
  }
  const type = fleetClient.readString(raw['type']);
  if (type === null || type.length === 0) {
    return null;
  }
  const details = raw['details'];
  return {
    id: fleetClient.readNumber(raw['id']),
    type,
    created_at: fleetClient.readString(raw['created_at']) ?? fleetClient.readString(raw['timestamp']),
    actor_id: fleetClient.readNumber(raw['actor_id']),
    actor_full_name: fleetClient.readString(raw['actor_full_name']),
    actor_email: fleetClient.readString(raw['actor_email']),
    fleet_initiated: fleetClient.readBoolean(raw['fleet_initiated']) ?? false,
    details: fleetClient.isRecord(details) ? details : {},
  };
}

function buildTypeFilter({ selected, other }: { selected: unknown; other: unknown }): Set<string> | null {
  const fromSelected = Array.isArray(selected) ? selected.filter((value): value is string => typeof value === 'string') : [];
  const fromOther = typeof other === 'string' ? other.split(/[\s,]+/) : Array.isArray(other) ? other.filter((value): value is string => typeof value === 'string') : [];
  const types = [...fromSelected, ...fromOther].map((value) => value.trim().toLowerCase()).filter((value) => value.length > 0);
  return types.length === 0 ? null : new Set(types);
}

function matchesTypes({ activity, filter }: { activity: FleetActivity; filter: Set<string> | null }): boolean {
  return filter === null || filter.has(activity.type.toLowerCase());
}

async function fetchActivityPage({ auth, page, perPage, query }: { auth: FleetCredentials; page: number; perPage: number; query?: Record<string, string | undefined> }): Promise<ActivityPage> {
  const response = await fleetClient.request<unknown>({
    auth,
    method: HttpMethod.GET,
    path: '/activities',
    queryParams: { order_key: 'id', order_direction: 'desc', page, per_page: perPage, ...(query ?? {}) },
  });
  const body = response.body;
  if (!fleetClient.isRecord(body) || !Array.isArray(body['activities'])) {
    if (fleetClient.isRecord(body) && body['activities'] === null) {
      return { activities: [], hasNext: false };
    }
    throw new Error('Fleet returned an unexpected activities response. Check that the server URL points to Fleet.');
  }
  const meta = body['meta'];
  const hasNext = fleetClient.isRecord(meta) ? fleetClient.readBoolean(meta['has_next_results']) ?? false : false;
  const activities = body['activities'].map(normaliseActivity).filter((item): item is FleetActivity => item !== null);
  return { activities, hasNext: hasNext && activities.length > 0 };
}

async function fetchActivitiesAfter({ auth, afterId, perPage }: { auth: FleetCredentials; afterId: number; perPage: number }): Promise<ActivitiesAfterPage> {
  const response = await fleetClient.request<unknown>({
    auth,
    method: HttpMethod.GET,
    path: '/activities',
    queryParams: { order_key: 'id', order_direction: 'asc', after: afterId, per_page: perPage },
  });
  const body = response.body;
  if (!fleetClient.isRecord(body) || (body['activities'] !== null && !Array.isArray(body['activities']))) {
    throw new Error('Fleet returned an unexpected activities response. Check that the server URL points to Fleet.');
  }
  const raw: unknown[] = Array.isArray(body['activities']) ? body['activities'] : [];
  const activities = raw.map(normaliseActivity).filter((item): item is FleetActivity => item !== null);
  return { activities, rawCount: raw.length };
}

async function collectActivitiesAfter({ fetchAfter, lastId, maxPages, perPage }: { fetchAfter: (afterId: number) => Promise<ActivitiesAfterPage>; lastId: number; maxPages: number; perPage: number }): Promise<{ activities: FleetActivity[]; maxId: number; truncated: boolean }> {
  let cursor = lastId;
  let collected: FleetActivity[] = [];
  for (let page = 0; page < maxPages; page++) {
    const result = await fetchAfter(cursor);
    const fresh = result.activities.filter((item): item is FleetActivity & { id: number } => item.id !== null && item.id > cursor).sort((x, y) => x.id - y.id);
    collected = [...collected, ...fresh];
    cursor = fresh.reduce((max, item) => Math.max(max, item.id), cursor);
    if (result.rawCount < perPage || fresh.length === 0) {
      return { activities: collected, maxId: cursor, truncated: false };
    }
  }
  return { activities: collected, maxId: cursor, truncated: true };
}

async function fetchLatestMatching({ auth, filter, limit }: { auth: FleetCredentials; filter: Set<string> | null; limit: number }): Promise<FleetActivity[]> {
  const singleType = filter !== null && filter.size === 1 ? [...filter][0] : undefined;
  let matched: FleetActivity[] = [];
  for (let page = 0; page < SAMPLE_MAX_PAGES && matched.length < limit; page++) {
    const result = await fetchActivityPage({ auth, page, perPage: SAMPLE_PAGE_SIZE, query: { activity_type: singleType } });
    matched = [...matched, ...result.activities.filter((activity) => matchesTypes({ activity, filter }))];
    if (!result.hasNext) {
      break;
    }
  }
  return matched.slice(0, limit);
}

const SAMPLE_PAGE_SIZE = 100;
const SAMPLE_MAX_PAGES = 3;

export type FleetActivity = {
  id: number | null;
  type: string;
  created_at: string | null;
  actor_id: number | null;
  actor_full_name: string | null;
  actor_email: string | null;
  fleet_initiated: boolean;
  details: Record<string, unknown>;
};

export type ActivityPage = {
  activities: FleetActivity[];
  hasNext: boolean;
};

export type ActivitiesAfterPage = {
  activities: FleetActivity[];
  rawCount: number;
};
