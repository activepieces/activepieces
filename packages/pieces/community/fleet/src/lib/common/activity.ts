import { HttpMethod } from '@activepieces/pieces-common';
import { OutputSchema } from '@activepieces/pieces-framework';
import { FleetCredentials, fleetClient } from './client';

export const fleetActivity = {
  normaliseActivity,
  buildTypeFilter,
  matchesTypes,
  buildFieldFilter,
  matchesFields,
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
    details: fleetClient.isRecord(details) ? redactSecrets(details) : {},
  };
}

function redactSecrets(details: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(details).map(([key, value]) => [key, redactValue(value)]));
}

function redactValue(value: unknown): unknown {
  if (typeof value === 'string') {
    return redactUrlSecret(value);
  }
  if (Array.isArray(value)) {
    return value.map(redactValue);
  }
  return fleetClient.isRecord(value) ? redactSecrets(value) : value;
}

function redactUrlSecret(value: string): string {
  const urlStarts = positions({ value, pattern: /https?:\/\//gi });
  const stops = positions({ value, pattern: /[&#\s"<>]/g });
  const marker = /[?&]secret=/gi;
  const parts: string[] = [];
  const cursor = { url: 0, stop: 0 };
  let copied = 0;
  for (let found = marker.exec(value); found !== null; found = marker.exec(value)) {
    const start = found.index + found[0].length;
    const end = secretEnd({ value, start, markerAt: found.index, urlStarts, stops, cursor });
    parts.push(value.slice(copied, start), REDACTED);
    copied = end;
    marker.lastIndex = Math.max(end, start);
  }
  return parts.join('') + value.slice(copied);
}

function positions({ value, pattern }: { value: string; pattern: RegExp }): number[] {
  return Array.from(value.matchAll(pattern), (match) => match.index ?? 0);
}

function secretEnd({
  value,
  start,
  markerAt,
  urlStarts,
  stops,
  cursor,
}: {
  value: string;
  start: number;
  markerAt: number;
  urlStarts: number[];
  stops: number[];
  cursor: { url: number; stop: number };
}): number {
  while (cursor.url < urlStarts.length && urlStarts[cursor.url] < start) {
    cursor.url++;
  }
  while (cursor.stop < stops.length && stops[cursor.stop] < start) {
    cursor.stop++;
  }
  let end = cursor.stop < stops.length ? stops[cursor.stop] : value.length;
  const nextUrl = cursor.url < urlStarts.length ? urlStarts[cursor.url] : value.length;
  const cutAtUrl = nextUrl < end;
  if (cutAtUrl) {
    end = nextUrl;
  }
  const ownUrl = cursor.url > 0 && urlStarts[cursor.url - 1] < markerAt ? urlStarts[cursor.url - 1] : -1;
  const closer = ownUrl > 0 ? URL_CLOSERS[value[ownUrl - 1]] : undefined;
  if (closer !== undefined) {
    for (let at = start; at < end; at++) {
      if (value[at] === closer) {
        end = at;
        break;
      }
    }
  }
  while (end > start && SENTENCE_END.includes(value[end - 1]) && (cutAtUrl || end === value.length || SECRET_STOP.test(value[end]))) {
    end--;
  }
  return end;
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

function buildFieldFilter({ actor, host, details }: { actor: unknown; host: unknown; details: unknown }): ActivityFieldFilter | null {
  const actorText = normaliseText(actor);
  const hostFilter = parseHostFilter(host);
  const detailPairs = fleetClient.isRecord(details)
    ? Object.entries(details).flatMap(([key, value]) => {
        const trimmedKey = normaliseText(key) ?? '';
        return trimmedKey.length === 0 || isBlank(value) ? [] : [{ key: trimmedKey, values: detailValues({ key: trimmedKey, value }) }];
      })
    : [];
  if (actorText === null && hostFilter === null && detailPairs.length === 0) {
    return null;
  }
  return { actor: actorText, host: hostFilter, details: detailPairs };
}

function matchesFields({ activity, filter }: { activity: FleetActivity; filter: ActivityFieldFilter | null }): boolean {
  if (filter === null) {
    return true;
  }
  if (filter.actor !== null && ![activity.actor_email, activity.actor_full_name].some((value) => normaliseText(value) === filter.actor)) {
    return false;
  }
  if (filter.host !== null && !matchesHost({ details: activity.details, host: filter.host })) {
    return false;
  }
  return filter.details.every(({ key, values }) => {
    const detailKey = Object.keys(activity.details).find((candidate) => normaliseText(candidate) === key);
    return detailKey !== undefined && values.some((value) => detailMatches({ detail: activity.details[detailKey], value }));
  });
}

function matchesHost({ details, host }: { details: Record<string, unknown>; host: HostFilter }): boolean {
  if (host.id !== null) {
    const ids = [details['host_id'], ...(Array.isArray(details['host_ids']) ? details['host_ids'] : [])];
    if (ids.some((value) => toComparable(value) === String(host.id))) {
      return true;
    }
    if (!host.matchName) {
      return false;
    }
  }
  const names = HOST_TEXT_KEYS.flatMap((key) => {
    const value = details[key];
    return Array.isArray(value) ? value : [value];
  });
  return names.some((value) => normaliseText(value) === host.text);
}

function parseHostFilter(value: unknown): HostFilter | null {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) {
    return { id: value, text: String(value), matchName: false };
  }
  const text = normaliseText(value);
  if (text === null) {
    return null;
  }
  const idMatch = /^id:\s*(\d+)$/.exec(text);
  if (idMatch !== null) {
    return { id: Number(idMatch[1]), text, matchName: false };
  }
  const nameMatch = /^name:\s*(.+)$/.exec(text);
  if (nameMatch !== null) {
    return { id: null, text: nameMatch[1], matchName: true };
  }
  return /^\d+$/.test(text) && Number.isSafeInteger(Number(text)) ? { id: Number(text), text, matchName: false } : { id: null, text, matchName: true };
}

function normaliseText(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const text = value
    .normalize('NFC')
    .replace(/[\uff01-\uff5e]/g, (char) => String.fromCharCode(char.charCodeAt(0) - FULL_WIDTH_OFFSET))
    .replace(/\s+/g, ' ')
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .trim()
    .toLowerCase();
  return text.length === 0 ? null : text;
}

function isBlank(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.every(isBlank);
  }
  return value === null || value === undefined || (typeof value === 'string' && value.trim().length === 0);
}

function detailValues({ key, value }: { key: string; value: unknown }): string[] {
  const items = (Array.isArray(value) ? value : [value]).filter((item) => !isBlank(item));
  const values = items.map(toComparable);
  if (values.length === 0 || values.some((item) => item === null)) {
    throw new Error(`Detail Matches: the value for "${key}" must be text, a number, true/false or a list of those, not a nested object.`);
  }
  return values.filter((item): item is string => item !== null);
}

function detailMatches({ detail, value }: { detail: unknown; value: string }): boolean {
  if (Array.isArray(detail)) {
    return detail.some((item) => sameValue({ detail: item, value }));
  }
  return sameValue({ detail, value });
}

function sameValue({ detail, value }: { detail: unknown; value: string }): boolean {
  if (typeof detail === 'number' && Number.isFinite(detail) && NUMBER_TEXT.test(value)) {
    return Number(value) === detail;
  }
  return toComparable(detail) === value;
}

function toComparable(value: unknown): string | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  if (typeof value === 'boolean') {
    return String(value);
  }
  return normaliseText(value);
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

async function fetchLatestMatching({ auth, filter, fieldFilter = null, limit }: { auth: FleetCredentials; filter: Set<string> | null; fieldFilter?: ActivityFieldFilter | null; limit: number }): Promise<FleetActivity[]> {
  const singleType = filter !== null && filter.size === 1 ? [...filter][0] : undefined;
  let matched: FleetActivity[] = [];
  let scannedAll = false;
  for (let page = 0; page < SAMPLE_MAX_PAGES && matched.length < limit; page++) {
    const result = await fetchActivityPage({ auth, page, perPage: SAMPLE_PAGE_SIZE, query: { activity_type: singleType } });
    matched = [...matched, ...result.activities.filter((activity) => matchesTypes({ activity, filter }) && matchesFields({ activity, filter: fieldFilter }))];
    if (!result.hasNext) {
      scannedAll = true;
      break;
    }
  }
  if (matched.length === 0 && (filter !== null || fieldFilter !== null) && !scannedAll) {
    const scanned = singleType === undefined ? 'Fleet activities' : `Fleet ${singleType} activities`;
    throw new Error(`None of the newest ${SAMPLE_PAGE_SIZE * SAMPLE_MAX_PAGES} ${scanned} match these filters. Test again after a matching activity happens in Fleet.`);
  }
  return matched.slice(0, limit);
}

const SAMPLE_PAGE_SIZE = 100;
const SAMPLE_MAX_PAGES = 3;
const REDACTED = 'REDACTED';
const NUMBER_TEXT = /^-?\d+(\.\d+)?$/;
const FULL_WIDTH_OFFSET = 0xfee0;
const SECRET_STOP = /[&#\s"<>]/;
const SENTENCE_END = '.,;:!?';
const URL_CLOSERS: Record<string, string> = { "'": "'", '(': ')', '[': ']', '{': '}', '`': '`' };
const HOST_TEXT_KEYS = ['host_display_name', 'host_display_names', 'host_serial', 'host_uuid', 'hostname', 'host_name'];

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

export type ActivityFieldFilter = {
  actor: string | null;
  host: HostFilter | null;
  details: { key: string; values: string[] }[];
};

type HostFilter = {
  id: number | null;
  text: string;
  matchName: boolean;
};
