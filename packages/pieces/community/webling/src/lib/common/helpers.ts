import { weblingAuth } from '../auth';
import {
  httpClient,
  HttpMethod,
  HttpRequest,
} from '@activepieces/pieces-common';
import { AppConnectionValueForAuthProperty, Store } from '@activepieces/pieces-framework';
import { CalendarObject, EventDrain, WeblingCalendarEvent, WeblingChanges } from './types';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const EVENT_ID_CHUNK_SIZE = 100;
const LEGACY_LAST_POLL_KEY = 'lastPoll';
const MAX_EVENT_IDS_PER_POLL = 20 * EVENT_ID_CHUNK_SIZE;
const EVENT_FETCH_BUDGET_MS = 30_000;
const EVENT_REQUEST_TIMEOUT_MS = 20_000;
const MAX_PENDING_EVENT_IDS = 40_000;
const MAX_CARRIED_CHANGE_SET_BYTES = 256 * 1024;

export async function callApi<Type>(
  authProp: AppConnectionValueForAuthProperty<typeof weblingAuth>,
  request: string,
  timeout?: number,
) {
  const httpRequest: HttpRequest = {
    method: HttpMethod.GET,
    url: `https://${authProp.props.baseUrl}/api/1/${request}`,
    headers: {
      apikey: authProp.props.apikey,
    },
    timeout,
  };
  const response = await httpClient.sendRequest<Type>(httpRequest);
  return response;
}

export async function getChanges({
  auth,
  sinceEpochMS,
  timeout,
}: {
  auth: AppConnectionValueForAuthProperty<typeof weblingAuth>;
  sinceEpochMS: number;
  timeout?: number;
}): Promise<WeblingChanges> {
  const effectiveSinceMS =
    sinceEpochMS === 0 ? Date.now() - SEVEN_DAYS_MS : sinceEpochMS;
  const response = await callApi<WeblingChanges>(
    auth,
    `changes/${Math.floor(effectiveSinceMS / 1000)}`,
    timeout
  );
  return response.body;
}

export async function getCalendars(
  authProp: AppConnectionValueForAuthProperty<typeof weblingAuth>
): Promise<CalendarObject[]> {
  const response = await callApi<CalendarObject[]>(
    authProp,
    'calendar?format=full'
  );
  return response.body;
}

export async function getAllEvents(
  authProp: AppConnectionValueForAuthProperty<typeof weblingAuth>,
  calendarId: string,
): Promise<WeblingCalendarEvent[]> {
  const response = await callApi<WeblingCalendarEvent[]>(
    authProp,
    `calendarevent?filter=$parents.$id=${calendarId}&format=full`
  );
  return response.body;
}

export async function getNewestEventsInCalendar({
  auth,
  calendarId,
  limit,
}: {
  auth: AppConnectionValueForAuthProperty<typeof weblingAuth>;
  calendarId: string;
  limit: number;
}): Promise<WeblingCalendarEvent[]> {
  const events = await getAllEvents(auth, calendarId);
  return [...events]
    .sort((a, b) => b.meta.lastmodified.localeCompare(a.meta.lastmodified))
    .slice(0, limit);
}

export async function getEventsById(
  authProp: AppConnectionValueForAuthProperty<typeof weblingAuth>,

  eventIds: string,
): Promise<WeblingCalendarEvent[]> {

  const request = `calendarevent/${eventIds}`

  const response = await callApi<WeblingCalendarEvent[]>(
    authProp,
    request
  );

  return response.body;
};

export async function getCurrentRevision({
  auth,
}: {
  auth: AppConnectionValueForAuthProperty<typeof weblingAuth>;
}): Promise<number> {
  const response = await callApi<{ revision: number }>(auth, 'replicate');
  const revision = parseRevision({ value: response.body.revision });
  if (revision === null || revision < 0) {
    throw new Error(
      `Webling did not return a valid change revision (got ${String(response.body.revision)}). Check that the API key still has read access, then turn the flow off and on again.`
    );
  }
  return revision;
}

export async function getChangesSinceRevision({
  auth,
  revision,
  timeout,
}: {
  auth: AppConnectionValueForAuthProperty<typeof weblingAuth>;
  revision: number;
  timeout?: number;
}): Promise<WeblingChanges> {
  const response = await callApi<WeblingChanges>(
    auth,
    `replicate/${revision}`,
    timeout
  );
  return response.body;
}

export async function pollEventChanges({
  auth,
  calendarId,
  store,
  storeKey,
  pendingKey,
  drainKey,
}: {
  auth: AppConnectionValueForAuthProperty<typeof weblingAuth>;
  calendarId: string;
  store: Store;
  storeKey: string;
  pendingKey: string;
  drainKey: string;
}): Promise<WeblingCalendarEvent[]> {
  const startedAt = Date.now();
  const stored = await store.get<number>(storeKey);
  if (stored === null || stored === undefined) {
    await store.put(storeKey, await getCurrentRevision({ auth }));
    return [];
  }
  const drain = await store.get<EventDrain>(drainKey);
  if (drain !== null && drain !== undefined) {
    return await drainEvents({ auth, calendarId, store, storeKey, pendingKey, drainKey, drain, startedAt });
  }
  const changes = await getChangesSinceRevision({
    auth,
    revision: stored,
    timeout: EVENT_REQUEST_TIMEOUT_MS,
  });
  const nextRevision = readRevision({ changes });
  if (nextRevision === -1) {
    await restartFromCurrentRevision({ auth, store, storeKey, pendingKey, drainKey, revision: stored });
    return [];
  }
  const deleted = new Set((changes.deleted ?? []).map(String));
  const newIds = uniqueIds({ ids: changedEventIds({ changes }) });
  const newIdSet = new Set(newIds);
  const pending = uniqueIds({
    ids: ((await store.get<string[]>(pendingKey)) ?? []).map(String),
  }).filter((id) => !deleted.has(id) && !newIdSet.has(id));
  if (pending.length + newIds.length <= MAX_PENDING_EVENT_IDS) {
    const queued = [...pending, ...newIds];
    const { events, fetched } = await fetchEventsInCalendar({ auth, calendarId, ids: queued, startedAt });
    await store.put(pendingKey, queued);
    await store.put(storeKey, nextRevision);
    await store.put(pendingKey, queued.slice(fetched));
    return events;
  }
  if (pending.length > 0) {
    const { events, fetched } = await fetchEventsInCalendar({ auth, calendarId, ids: pending, startedAt });
    await store.put(pendingKey, pending.slice(fetched));
    return events;
  }
  const newDrain: EventDrain = {
    fromRevision: stored,
    fromTimeMs: null,
    toRevision: nextRevision,
    afterId: null,
  };
  await store.put(pendingKey, []);
  await store.put(drainKey, newDrain);
  return await drainEvents({
    auth,
    calendarId,
    store,
    storeKey,
    pendingKey,
    drainKey,
    drain: newDrain,
    startedAt,
    fromChanges: changes,
  });
}

async function drainEvents({
  auth,
  calendarId,
  store,
  storeKey,
  pendingKey,
  drainKey,
  drain,
  startedAt,
  fromChanges,
}: {
  auth: AppConnectionValueForAuthProperty<typeof weblingAuth>;
  calendarId: string;
  store: Store;
  storeKey: string;
  pendingKey: string;
  drainKey: string;
  drain: EventDrain;
  startedAt: number;
  fromChanges?: WeblingChanges;
}): Promise<WeblingCalendarEvent[]> {
  const from =
    fromChanges ??
    (drain.fromRevision !== null
      ? await getChangesSinceRevision({
          auth,
          revision: drain.fromRevision,
          timeout: EVENT_REQUEST_TIMEOUT_MS,
        })
      : await getChanges({
          auth,
          sinceEpochMS: drain.fromTimeMs ?? Date.now() - SEVEN_DAYS_MS,
          timeout: EVENT_REQUEST_TIMEOUT_MS,
        }));
  if (drain.fromRevision !== null && readRevision({ changes: from }) === -1) {
    await restartFromCurrentRevision({ auth, store, storeKey, pendingKey, drainKey, revision: drain.fromRevision });
    return [];
  }
  const later = await getChangesSinceRevision({
    auth,
    revision: drain.toRevision,
    timeout: EVENT_REQUEST_TIMEOUT_MS,
  });
  if (readRevision({ changes: later }) === -1) {
    await restartFromCurrentRevision({ auth, store, storeKey, pendingKey, drainKey, revision: drain.toRevision });
    return [];
  }
  const handledLater = new Set([
    ...(later.deleted ?? []).map(String),
    ...(later.objects?.calendarevent ?? []).map(String),
  ]);
  const afterId = drain.afterId;
  const remaining = uniqueIds({ ids: changedEventIds({ changes: from }) })
    .filter((id) => !handledLater.has(id))
    .filter((id) => afterId === null || compareIds({ a: id, b: afterId }) > 0)
    .sort((a, b) => compareIds({ a, b }));
  const { events, fetched } = await fetchEventsInCalendar({ auth, calendarId, ids: remaining, startedAt });
  if (fetched >= remaining.length) {
    await store.put(storeKey, drain.toRevision);
    await store.delete(drainKey);
    return events;
  }
  if (fetched > 0) {
    await store.put(drainKey, { ...drain, afterId: remaining[fetched - 1] });
  }
  return events;
}

async function fetchEventsInCalendar({
  auth,
  calendarId,
  ids,
  startedAt,
}: {
  auth: AppConnectionValueForAuthProperty<typeof weblingAuth>;
  calendarId: string;
  ids: string[];
  startedAt: number;
}): Promise<{ events: WeblingCalendarEvent[]; fetched: number }> {
  const idsThisPoll = ids.slice(0, MAX_EVENT_IDS_PER_POLL);
  const events: WeblingCalendarEvent[] = [];
  let fetched = 0;
  while (
    fetched < idsThisPoll.length &&
    Date.now() - startedAt < EVENT_FETCH_BUDGET_MS
  ) {
    const chunk = idsThisPoll.slice(fetched, fetched + EVENT_ID_CHUNK_SIZE);
    const { list, done } = await fetchEventChunk({ auth, ids: chunk, startedAt });
    fetched += done;
    events.push(
      ...list.filter((event) =>
        (event.parents ?? []).map(String).includes(String(calendarId))
      )
    );
  }
  events.sort((a, b) => b.meta.lastmodified.localeCompare(a.meta.lastmodified));
  return { events, fetched };
}

async function fetchEventChunk({
  auth,
  ids,
  startedAt,
}: {
  auth: AppConnectionValueForAuthProperty<typeof weblingAuth>;
  ids: string[];
  startedAt: number;
}): Promise<{ list: WeblingCalendarEvent[]; done: number }> {
  try {
    const response = await callApi<WeblingCalendarEvent[] | WeblingCalendarEvent>(
      auth,
      `calendarevent/${ids.join(',')}?format=full`,
      EVENT_REQUEST_TIMEOUT_MS
    );
    const body = response.body;
    return { list: Array.isArray(body) ? body : [body], done: ids.length };
  } catch (error) {
    if (!isNotFound({ error })) {
      throw error;
    }
    if (ids.length === 1) {
      return { list: [], done: 1 };
    }
    return fetchEachEvent({ auth, ids, startedAt });
  }
}

async function fetchEachEvent({
  auth,
  ids,
  startedAt,
}: {
  auth: AppConnectionValueForAuthProperty<typeof weblingAuth>;
  ids: string[];
  startedAt: number;
}): Promise<{ list: WeblingCalendarEvent[]; done: number }> {
  const results: WeblingCalendarEvent[][] = [];
  for (const id of ids) {
    if (Date.now() - startedAt >= EVENT_FETCH_BUDGET_MS) {
      break;
    }
    const { list } = await fetchEventChunk({ auth, ids: [id], startedAt });
    results.push(list);
  }
  return { list: results.flat(), done: results.length };
}

function isNotFound({ error }: { error: unknown }): boolean {
  if (!(error instanceof Error) || !('response' in error)) {
    return false;
  }
  const response: unknown = error.response;
  return (
    typeof response === 'object' &&
    response !== null &&
    'status' in response &&
    response.status === 404
  );
}

async function restartFromCurrentRevision({
  auth,
  store,
  storeKey,
  pendingKey,
  drainKey,
  revision,
}: {
  auth: AppConnectionValueForAuthProperty<typeof weblingAuth>;
  store: Store;
  storeKey: string;
  pendingKey: string;
  drainKey: string;
  revision: number;
}): Promise<void> {
  console.warn(
    `Webling returned revision -1 for revision ${revision}; restarting from the current revision without replaying changes.`
  );
  await store.put(storeKey, await getCurrentRevision({ auth }));
  await store.delete(pendingKey);
  await store.delete(drainKey);
}

function readRevision({ changes }: { changes: WeblingChanges }): number {
  const revision = parseRevision({ value: changes.revision });
  if (revision === null) {
    throw new Error(
      `Webling did not return a valid change revision (got ${String(changes.revision)}).`
    );
  }
  return revision;
}

function changedEventIds({ changes }: { changes: WeblingChanges }): string[] {
  const deleted = new Set((changes.deleted ?? []).map(String));
  return (changes.objects?.calendarevent ?? [])
    .map(String)
    .filter((id) => !deleted.has(id));
}

function uniqueIds({ ids }: { ids: string[] }): string[] {
  return [...new Set(ids)];
}

function compareIds({ a, b }: { a: string; b: string }): number {
  const byNumber = Number(a) - Number(b);
  if (Number.isFinite(byNumber) && byNumber !== 0) {
    return byNumber;
  }
  return a.localeCompare(b);
}

export async function pollByRevision<T>({
  auth,
  store,
  storeKey,
  collect,
}: {
  auth: AppConnectionValueForAuthProperty<typeof weblingAuth>;
  store: Store;
  storeKey: string;
  collect: (changes: WeblingChanges) => Promise<T[]>;
}): Promise<T[]> {
  const stored = await store.get<number>(storeKey);
  if (stored === null || stored === undefined) {
    await store.put(storeKey, await getCurrentRevision({ auth }));
    return [];
  }
  const changes = await getChangesSinceRevision({ auth, revision: stored });
  const nextRevision = parseRevision({ value: changes.revision });
  if (nextRevision === null) {
    throw new Error(
      `Webling did not return a valid change revision (got ${String(changes.revision)}).`
    );
  }
  if (nextRevision === -1) {
    console.warn(
      `Webling returned revision -1 for revision ${stored}; restarting from the current revision without replaying changes.`
    );
    await store.put(storeKey, await getCurrentRevision({ auth }));
    return [];
  }
  const items = await collect(changes);
  await store.put(storeKey, nextRevision);
  return items;
}

export async function storeCurrentRevision({
  auth,
  store,
  storeKey,
  isRepublish,
  pendingKey,
  drainKey,
}: {
  auth: AppConnectionValueForAuthProperty<typeof weblingAuth>;
  store: Store;
  storeKey: string;
  isRepublish?: boolean;
  pendingKey?: string;
  drainKey?: string;
}): Promise<void> {
  if (isRepublish === true) {
    const stored = await store.get<number>(storeKey);
    if (stored !== null && stored !== undefined) {
      return;
    }
  }
  await store.put(storeKey, await getCurrentRevision({ auth }));
  if (pendingKey !== undefined) {
    await store.delete(pendingKey);
  }
  if (drainKey !== undefined) {
    await store.delete(drainKey);
  }
}

export async function carryLegacyEventChanges({
  auth,
  store,
  storeKey,
  pendingKey,
  drainKey,
  isRepublish,
}: {
  auth: AppConnectionValueForAuthProperty<typeof weblingAuth>;
  store: Store;
  storeKey: string;
  pendingKey: string;
  drainKey: string;
  isRepublish?: boolean;
}): Promise<boolean> {
  const stored = await store.get<number>(storeKey);
  const lastPoll = await store.get<number>(LEGACY_LAST_POLL_KEY);
  if ((stored !== null && stored !== undefined) || typeof lastPoll !== 'number') {
    return false;
  }
  if (isRepublish !== true) {
    await store.delete(LEGACY_LAST_POLL_KEY);
    return false;
  }
  const sinceEpochMS = Math.max(lastPoll, Date.now() - SEVEN_DAYS_MS);
  const changes = await getChanges({ auth, sinceEpochMS });
  const changedIds = uniqueIds({ ids: changedEventIds({ changes }) });
  const revision = parseRevision({ value: changes.revision }) ?? -1;
  const toRevision = revision > 0 ? revision : await getCurrentRevision({ auth });
  if (changedIds.length > MAX_PENDING_EVENT_IDS) {
    const drain: EventDrain = {
      fromRevision: null,
      fromTimeMs: sinceEpochMS,
      toRevision,
      afterId: null,
    };
    await store.put(drainKey, drain);
    await store.put(pendingKey, []);
  } else {
    await store.put(pendingKey, changedIds);
  }
  await store.put(storeKey, toRevision);
  await store.delete(LEGACY_LAST_POLL_KEY);
  return true;
}

export async function carryLegacyChangeSet({
  auth,
  store,
  storeKey,
  pendingKey,
  isRepublish,
}: {
  auth: AppConnectionValueForAuthProperty<typeof weblingAuth>;
  store: Store;
  storeKey: string;
  pendingKey: string;
  isRepublish?: boolean;
}): Promise<boolean> {
  const stored = await store.get<number>(storeKey);
  const lastPoll = await store.get<number>(LEGACY_LAST_POLL_KEY);
  if ((stored !== null && stored !== undefined) || typeof lastPoll !== 'number') {
    return false;
  }
  if (isRepublish !== true) {
    await store.delete(LEGACY_LAST_POLL_KEY);
    return false;
  }
  const changes = await getChanges({
    auth,
    sinceEpochMS: Math.max(lastPoll, Date.now() - SEVEN_DAYS_MS),
  });
  const revision = parseRevision({ value: changes.revision }) ?? -1;
  if (hasAnyChange({ changes })) {
    const size = JSON.stringify(changes).length;
    if (size <= MAX_CARRIED_CHANGE_SET_BYTES) {
      await store.put(pendingKey, changes);
    } else {
      console.warn(
        `Webling: the changes made before the upgrade were skipped because they are too large to carry (${size} bytes, limit ${MAX_CARRIED_CHANGE_SET_BYTES}).`
      );
    }
  }
  await store.put(
    storeKey,
    revision > 0 ? revision : await getCurrentRevision({ auth })
  );
  await store.delete(LEGACY_LAST_POLL_KEY);
  return true;
}

export function hasAnyChange({ changes }: { changes: WeblingChanges }): boolean {
  const objectLists = Object.values(changes.objects ?? {});
  return (
    (changes.deleted ?? []).length > 0 ||
    (changes.definitions ?? []).length > 0 ||
    changes.settings === true ||
    objectLists.some((list) => Array.isArray(list) && list.length > 0)
  );
}

function parseRevision({ value }: { value: unknown }): number | null {
  if (typeof value === 'number' && Number.isInteger(value)) {
    return value;
  }
  if (typeof value === 'string' && /^-?\d+$/.test(value)) {
    return Number(value);
  }
  return null;
}
