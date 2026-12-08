import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { AppConnectionValueForAuthProperty, Store } from '@activepieces/pieces-framework';
import { frontAuth } from './auth';
import { BASE_URL } from './client';

const STATE_KEY = 'cursor_v2';
const OLD_STATE_KEYS = ['lastPoll'];
const LEGACY_CURSOR_KEY = 'lastPoll';
const PAGE_SIZE = 15;
const MAX_EVENTS_PER_POLL = 300;
const MAX_PAGES_PER_POLL = 30;
const MAX_RESUME_PAGES_PER_POLL = 20;
const MAX_TEST_PAGES = 5;
const TEST_SAMPLE_SIZE = 5;
const REQUEST_TIMEOUT_MS = 20000;
const POLL_DEADLINE_MS = 40000;
const MIN_REQUEST_TIMEOUT_MS = 1000;
const LATE_ARRIVAL_WINDOW_MS = 2 * 60 * 60 * 1000;
const TEST_WINDOWS_MS = [LATE_ARRIVAL_WINDOW_MS, 7 * 24 * 60 * 60 * 1000, null];
const MAX_DELIVERED_IDS = 5000;
const MAX_DELIVERED_IDS_WHILE_HELD = 15000;
const TEST_DEADLINE_MS = 120000;
const FULL_SCAN_INTERVAL_MS = 15 * 60 * 1000;
const MAX_BASELINE_LINK_FAILURES = 5;

function toEpochMs(emittedAt: unknown): number | null {
  const value = Number(emittedAt);
  if (!Number.isFinite(value) || value <= 0) {
    return null;
  }
  return Math.round(value * 1000);
}

function buildPropsKey(filter: FrontEventFilter): string {
  return JSON.stringify({
    types: [...filter.types].sort(),
    inboxId: filter.inboxId ?? null,
    conversationId: filter.conversationId ?? null,
  });
}

function isMatch({ event, filter }: { event: FrontEvent; filter: FrontEventFilter }): boolean {
  if (!filter.types.includes(event.type)) {
    return false;
  }
  return filter.conversationId === undefined || event.conversation?.id === filter.conversationId;
}

function buildQuery({ filter, afterMs, beforeMs }: { filter: FrontEventFilter; afterMs: number | null; beforeMs?: number }): string {
  const params = new URLSearchParams();
  for (const type of filter.types) {
    params.append('q[types]', type);
  }
  if (filter.inboxId) {
    params.append('q[inboxes]', filter.inboxId);
  }
  if (afterMs !== null && afterMs > 0) {
    params.append('q[after]', (afterMs / 1000).toFixed(3));
  }
  if (beforeMs !== undefined) {
    params.append('q[before]', (beforeMs / 1000).toFixed(3));
  }
  params.append('sort_by', 'created_at');
  params.append('sort_order', 'desc');
  params.append('limit', String(PAGE_SIZE));
  return params.toString();
}

async function fetchPage({ auth, url, timeoutMs = REQUEST_TIMEOUT_MS }: { auth: FrontAuthValue; url: string; timeoutMs?: number }): Promise<FrontEventPage> {
  if (!isFrontApiUrl(url)) {
    throw new Error('Front returned a next-page link outside the Front API; stopped paging so the API token is not sent elsewhere.');
  }
  const response = await httpClient.sendRequest<FrontEventPage>({
    method: HttpMethod.GET,
    url,
    headers: {
      Authorization: `Bearer ${auth.secret_text}`,
      Accept: 'application/json',
    },
    timeout: timeoutMs,
  });
  return response.body;
}

function toTimedEvents(page: FrontEventPage): TimedEvent[] {
  return (page._results ?? []).flatMap((event) => {
    const epochMs = toEpochMs(event.emitted_at);
    return epochMs === null || typeof event.id !== 'string' ? [] : [{ epochMs, event }];
  });
}

async function scanWindow({ auth, filter, floorMs, beforeMs, startUrl, delivered, stopAtSeen = false, deadline = Date.now() + POLL_DEADLINE_MS, maxPages = MAX_PAGES_PER_POLL }: {
  auth: FrontAuthValue;
  filter: FrontEventFilter;
  floorMs: number;
  beforeMs?: number;
  startUrl?: string;
  delivered: Record<string, number>;
  stopAtSeen?: boolean;
  deadline?: number;
  maxPages?: number;
}): Promise<ScanResult> {
  const found = new Map<string, TimedEvent>();
  let url: string | null = startUrl ?? `${BASE_URL}/events?${buildQuery({ filter, afterMs: floorMs, beforeMs })}`;
  let pages = 0;
  let oldestReadMs: number | null = null;
  while (url) {
    const remainingMs = deadline - Date.now();
    if (pages >= maxPages || remainingMs < MIN_REQUEST_TIMEOUT_MS) {
      return { events: [...found.values()], complete: false, oldestReadMs, stoppedEarly: false, pages, nextUrl: url };
    }
    let page: FrontEventPage;
    try {
      page = await fetchPage({ auth, url, timeoutMs: Math.min(REQUEST_TIMEOUT_MS, remainingMs) });
    } catch (error) {
      if (pages === 0 || oldestReadMs === null || !isFrontApiUrl(url)) {
        throw error;
      }
      console.warn('Front trigger: a page request failed part-way through the scan; saving progress and continuing from the oldest event read on the next poll.');
      return { events: [...found.values()], complete: false, oldestReadMs, stoppedEarly: false, pages, nextUrl: url };
    }
    pages++;
    const items = toTimedEvents(page).filter((item) => item.epochMs > floorMs && (beforeMs === undefined || item.epochMs < beforeMs));
    if (stopAtSeen && items.length > 0 && items.every((item) => delivered[item.event.id] !== undefined)) {
      return { events: [...found.values()], complete: true, oldestReadMs, stoppedEarly: true, pages, nextUrl: null };
    }
    for (const item of items) {
      oldestReadMs = oldestReadMs === null ? item.epochMs : Math.min(oldestReadMs, item.epochMs);
      if (delivered[item.event.id] === undefined) {
        found.set(item.event.id, item);
      }
    }
    url = page._pagination?.next ?? null;
  }
  return { events: [...found.values()], complete: true, oldestReadMs, stoppedEarly: false, pages, nextUrl: null };
}

function nextResumeBound({ scan, leftovers, currentBoundMs }: {
  scan: ScanResult;
  leftovers: boolean;
  currentBoundMs: number | undefined;
}): number | undefined {
  if (leftovers) {
    return currentBoundMs;
  }
  if (scan.complete) {
    return undefined;
  }
  if (scan.oldestReadMs === null && currentBoundMs !== undefined) {
    return currentBoundMs;
  }
  if (scan.oldestReadMs === null) {
    throw new Error('Front trigger: could not read any event within the poll time limit; the next poll retries from the same point.');
  }
  const boundMs = scan.oldestReadMs + 1;
  if (scan.nextUrl !== null && isFrontApiUrl(scan.nextUrl)) {
    return currentBoundMs === undefined ? boundMs : Math.min(currentBoundMs, boundMs);
  }
  if (currentBoundMs !== undefined && boundMs >= currentBoundMs) {
    throw new Error('Front trigger: one poll could not page below the oldest event it had already read (too many events share one timestamp, or Front ignored the q[before] bound); the next poll retries from the same point without moving the cursor.');
  }
  return boundMs;
}

function compareTimed({ a, b }: { a: TimedEvent; b: TimedEvent }): number {
  if (a.epochMs !== b.epochMs) {
    return a.epochMs - b.epochMs;
  }
  return a.event.id < b.event.id ? -1 : a.event.id > b.event.id ? 1 : 0;
}

function pruneDelivered({ delivered, floorMs, held = false }: { delivered: Record<string, number>; floorMs: number; held?: boolean }): { delivered: Record<string, number>; floorMs: number } {
  const kept = Object.entries(delivered)
    .filter(([, epochMs]) => epochMs > floorMs)
    .sort((a, b) => b[1] - a[1]);
  const limit = held ? MAX_DELIVERED_IDS_WHILE_HELD : MAX_DELIVERED_IDS;
  if (kept.length <= limit) {
    return { delivered: Object.fromEntries(kept), floorMs };
  }
  if (held) {
    console.warn(`Front trigger: more than ${MAX_DELIVERED_IDS_WHILE_HELD} events are waiting in the late-arrival window while older events are still being paged; the cursor is raised and events older than the newest ${MAX_DELIVERED_IDS_WHILE_HELD} delivered ones are skipped so the trigger state stays under the 512 KB store limit.`);
  }
  const raisedFloorMs = kept[limit][1];
  return pruneDelivered({ delivered: Object.fromEntries(kept.slice(0, limit)), floorMs: raisedFloorMs, held });
}

async function baselineState({ auth, filter, propsKey }: {
  auth: FrontAuthValue;
  filter: FrontEventFilter;
  propsKey: string;
}): Promise<FrontState> {
  const floorMs = Date.now() - LATE_ARRIVAL_WINDOW_MS;
  const baseFilter = { types: filter.types, inboxId: filter.inboxId };
  const { events, complete, oldestReadMs, nextUrl } = await scanWindow({ auth, filter: baseFilter, floorMs, delivered: {} });
  const delivered = Object.fromEntries(events.map((item) => [item.event.id, item.epochMs]));
  const startFloorMs = complete || oldestReadMs === null ? floorMs : oldestReadMs - 1;
  const pruned = pruneDelivered({ delivered, floorMs: startFloorMs, held: !complete });
  if (complete) {
    return { propsKey, ...pruned, caughtUp: true, lastFullScanMs: Date.now() };
  }
  return nextUrl !== null && isFrontApiUrl(nextUrl) ? { propsKey, ...pruned, caughtUp: false, baselineNextUrl: nextUrl, baselineOldestMs: oldestReadMs ?? startFloorMs } : { propsKey, ...pruned, caughtUp: false };
}

async function readState({ store, propsKey, adoptAnyProps = false }: {
  store: Store;
  propsKey: string;
  adoptAnyProps?: boolean;
}): Promise<FrontState | null> {
  const stored = await store.get<FrontState>(STATE_KEY);
  if (stored && typeof stored.floorMs === 'number' && typeof stored.delivered === 'object' && stored.delivered !== null) {
    if (stored.propsKey === propsKey) {
      return stored;
    }
    return adoptAnyProps ? { ...stored, propsKey } : null;
  }
  const legacy = await store.get<number>(LEGACY_CURSOR_KEY);
  if (typeof legacy === 'number' && Number.isFinite(legacy)) {
    return { propsKey, floorMs: Math.max(legacy, Date.now() - LATE_ARRIVAL_WINDOW_MS), delivered: {} };
  }
  return null;
}

async function writeState({ store, state }: { store: Store; state: FrontState }): Promise<void> {
  await store.put(STATE_KEY, state);
  for (const key of OLD_STATE_KEYS) {
    await store.delete(key);
  }
}

async function onEnable({ auth, store, filter, isRepublish }: {
  auth: FrontAuthValue;
  store: Store;
  filter: FrontEventFilter;
  isRepublish?: boolean;
}): Promise<void> {
  const propsKey = buildPropsKey(filter);
  const existing = isRepublish === true ? await readState({ store, propsKey, adoptAnyProps: true }) : null;
  await writeState({ store, state: existing ?? (await baselineState({ auth, filter, propsKey })) });
}

async function onDisable({ store, isRepublish }: { store: Store; isRepublish?: boolean }): Promise<void> {
  if (isRepublish === false) {
    await store.delete(STATE_KEY);
    for (const key of OLD_STATE_KEYS) {
      await store.delete(key);
    }
  }
}

async function poll({ auth, store, filter }: {
  auth: FrontAuthValue;
  store: Store;
  filter: FrontEventFilter;
}): Promise<FrontEvent[]> {
  const propsKey = buildPropsKey(filter);
  const state = await readState({ store, propsKey });
  if (!state) {
    await writeState({ store, state: await baselineState({ auth, filter, propsKey }) });
    return [];
  }
  if (state.baselineNextUrl !== undefined) {
    return continueBaseline({ auth, store, filter, state, baselineNextUrl: state.baselineNextUrl });
  }
  const resuming = state.resumeBeforeMs !== undefined;
  const fullMode = !resuming && !(state.caughtUp === true && Date.now() - (state.lastFullScanMs ?? 0) < FULL_SCAN_INTERVAL_MS);
  const scan = resuming
    ? await scanHeadThenResume({ auth, filter, state })
    : await scanWindow({ auth, filter, floorMs: state.floorMs, delivered: state.delivered, stopAtSeen: !fullMode });
  const ordered = [...scan.events].sort((a, b) => compareTimed({ a, b }));
  const taken = ordered.slice(0, MAX_EVENTS_PER_POLL);
  const leftovers = ordered.length > taken.length;
  if (leftovers) {
    console.warn(`Front trigger: ${ordered.length} new events; delivering the oldest ${taken.length} now and the rest on the next poll.`);
  }
  const resumeBeforeMs = nextResumeBound({ scan, leftovers, currentBoundMs: state.resumeBeforeMs });
  const resumeNextUrl = resolveResumeNextUrl({ scan, leftovers, resumeBeforeMs, current: state.resumeNextUrl });
  if (!scan.complete && !leftovers) {
    console.warn('Front trigger: the late-arrival window holds more events than one poll can read; the floor is held and the next poll pages through the older events it could not reach.');
  }
  const delivered = { ...state.delivered, ...Object.fromEntries(taken.map((item) => [item.event.id, item.epochMs])) };
  const newestDeliveredMs = Object.values(delivered).reduce((newest, epochMs) => Math.max(newest, epochMs), state.floorMs);
  const floorMs = resolveFloor({ state, scan, resuming, leftovers, resumeBeforeMs, newestDeliveredMs });
  const held = leftovers || resumeBeforeMs !== undefined || !scan.complete;
  const caughtUp = !held;
  const { lastFullScanMs, chainFullScanMs } = resolveFullScanTimes({ state, scan, resuming, fullMode, held, resumeBeforeMs });
  if (taken.length > 0 || floorMs !== state.floorMs || resumeBeforeMs !== state.resumeBeforeMs || caughtUp !== (state.caughtUp === true) || lastFullScanMs !== state.lastFullScanMs || chainFullScanMs !== state.chainFullScanMs || resumeNextUrl !== state.resumeNextUrl) {
    const fullScanCompleted = !resuming && !held && !scan.stoppedEarly;
    const pruned = pruneDelivered({ delivered, floorMs, held: !fullScanCompleted });
    const base: FrontState = lastFullScanMs === undefined ? { propsKey, ...pruned, caughtUp } : { propsKey, ...pruned, caughtUp, lastFullScanMs };
    const withChain: FrontState = chainFullScanMs === undefined ? base : { ...base, chainFullScanMs };
    const withBound: FrontState = resumeBeforeMs === undefined ? withChain : { ...withChain, resumeBeforeMs };
    const nextState: FrontState = resumeNextUrl === undefined ? withBound : { ...withBound, resumeNextUrl };
    await writeState({ store, state: nextState });
  }
  return taken.filter((item) => isMatch({ event: item.event, filter })).map((item) => item.event);
}

async function continueBaseline({ auth, store, filter, state, baselineNextUrl }: {
  auth: FrontAuthValue;
  store: Store;
  filter: FrontEventFilter;
  state: FrontState;
  baselineNextUrl: string;
}): Promise<FrontEvent[]> {
  const deadline = Date.now() + POLL_DEADLINE_MS;
  const baseFilter = { types: filter.types, inboxId: filter.inboxId };
  const head = await scanWindow({ auth, filter: baseFilter, floorMs: state.floorMs, delivered: state.delivered, stopAtSeen: true, deadline, maxPages: MAX_PAGES_PER_POLL - MAX_RESUME_PAGES_PER_POLL });
  const headIds = new Set(head.events.map((item) => item.event.id));
  const failedRead: ScanResult = { events: [], complete: false, oldestReadMs: null, stoppedEarly: false, pages: 0, nextUrl: baselineNextUrl };
  const restarting = (state.baselineFailures ?? 0) >= MAX_BASELINE_LINK_FAILURES || !isFrontApiUrl(baselineNextUrl);
  if (restarting) {
    console.warn('Front trigger: the first scan\'s next-page link kept failing; the first scan restarts at the oldest event it had already read, so events listed later with a newer emitted_at still fire.');
  }
  const rest = await scanWindow({
    auth,
    filter: baseFilter,
    floorMs: state.floorMs,
    ...(restarting ? { beforeMs: (state.baselineOldestMs ?? state.floorMs + 1) + 1 } : { startUrl: baselineNextUrl }),
    delivered: state.delivered,
    deadline,
    maxPages: MAX_RESUME_PAGES_PER_POLL,
  }).catch((error: unknown) => {
    console.warn('Front trigger: the first scan could not read its next page; it is retried on the next poll.', error instanceof Error ? error.message : error);
    return failedRead;
  });
  const failures = rest === failedRead ? (restarting ? 0 : (state.baselineFailures ?? 0) + 1) : 0;
  const ordered = [...head.events].sort((a, b) => compareTimed({ a, b }));
  const taken = ordered.slice(0, MAX_EVENTS_PER_POLL);
  if (ordered.length > taken.length || !head.complete) {
    console.warn('Front trigger: more new events arrived than one poll can read while the first scan is still running; the rest are read on the next polls.');
  }
  const baselineIds = rest.events.filter((item) => !headIds.has(item.event.id));
  const delivered = {
    ...state.delivered,
    ...Object.fromEntries(baselineIds.map((item) => [item.event.id, item.epochMs])),
    ...Object.fromEntries(taken.map((item) => [item.event.id, item.epochMs])),
  };
  const nextBaselineUrl = !rest.complete && rest.nextUrl !== null && isFrontApiUrl(rest.nextUrl) ? rest.nextUrl : undefined;
  const pruned = pruneDelivered({ delivered, floorMs: state.floorMs, held: true });
  const { baselineNextUrl: _previousUrl, baselineFailures: _previousFailures, baselineOldestMs, ...withoutBaseline } = state;
  const base: FrontState = { ...withoutBaseline, ...pruned, caughtUp: false, lastFullScanMs: undefined };
  const pending: FrontState = nextBaselineUrl === undefined ? base : { ...base, baselineNextUrl: nextBaselineUrl, ...(baselineOldestMs === undefined ? {} : { baselineOldestMs }) };
  await writeState({ store, state: failures > 0 && nextBaselineUrl !== undefined ? { ...pending, baselineFailures: failures } : pending });
  return taken.filter((item) => isMatch({ event: item.event, filter })).map((item) => item.event);
}

async function scanHeadThenResume({ auth, filter, state }: {
  auth: FrontAuthValue;
  filter: FrontEventFilter;
  state: FrontState;
}): Promise<ScanResult> {
  const deadline = Date.now() + POLL_DEADLINE_MS;
  const boundScan = () => scanWindow({ auth, filter, floorMs: state.floorMs, beforeMs: state.resumeBeforeMs, delivered: state.delivered, deadline, maxPages: MAX_RESUME_PAGES_PER_POLL });
  const savedUrl = state.resumeNextUrl !== undefined && isFrontApiUrl(state.resumeNextUrl) ? state.resumeNextUrl : undefined;
  const rest = savedUrl === undefined
    ? await boundScan()
    : await scanWindow({ auth, filter, floorMs: state.floorMs, startUrl: savedUrl, delivered: state.delivered, deadline, maxPages: MAX_RESUME_PAGES_PER_POLL }).catch((error: unknown) => {
      console.warn('Front trigger: the saved next-page link could not be read; resuming from the oldest event read instead.', error instanceof Error ? error.message : error);
      return boundScan();
    });
  const head = await scanWindow({
    auth,
    filter,
    floorMs: state.floorMs,
    delivered: state.delivered,
    stopAtSeen: true,
    deadline,
    maxPages: Math.max(0, MAX_PAGES_PER_POLL - rest.pages),
  }).catch((error: unknown) => {
    if (error instanceof Error && error.message.includes('outside the Front API')) {
      throw error;
    }
    console.warn('Front trigger: reading the newest events failed while older events were being paged; they are read on the next poll.');
    return { events: [], complete: false, oldestReadMs: null, stoppedEarly: false, pages: 0, nextUrl: null };
  });
  const merged = new Map<string, TimedEvent>();
  for (const item of [...head.events, ...rest.events]) {
    merged.set(item.event.id, item);
  }
  return { events: [...merged.values()], complete: rest.complete, oldestReadMs: rest.oldestReadMs, stoppedEarly: false, pages: head.pages + rest.pages, nextUrl: rest.nextUrl };
}

function resolveResumeNextUrl({ scan, leftovers, resumeBeforeMs, current }: {
  scan: ScanResult;
  leftovers: boolean;
  resumeBeforeMs: number | undefined;
  current: string | undefined;
}): string | undefined {
  if (resumeBeforeMs === undefined) {
    return undefined;
  }
  if (leftovers) {
    return current;
  }
  return scan.nextUrl !== null && isFrontApiUrl(scan.nextUrl) ? scan.nextUrl : undefined;
}

function resolveFullScanTimes({ state, scan, resuming, fullMode, held, resumeBeforeMs }: {
  state: FrontState;
  scan: ScanResult;
  resuming: boolean;
  fullMode: boolean;
  held: boolean;
  resumeBeforeMs: number | undefined;
}): { lastFullScanMs: number | undefined; chainFullScanMs: number | undefined } {
  if (!resuming) {
    if (!held && !scan.stoppedEarly) {
      return { lastFullScanMs: Date.now(), chainFullScanMs: undefined };
    }
    if (resumeBeforeMs !== undefined) {
      return fullMode ? { lastFullScanMs: state.lastFullScanMs, chainFullScanMs: Date.now() } : { lastFullScanMs: undefined, chainFullScanMs: undefined };
    }
    return { lastFullScanMs: state.lastFullScanMs, chainFullScanMs: undefined };
  }
  if (resumeBeforeMs !== undefined) {
    return { lastFullScanMs: state.lastFullScanMs, chainFullScanMs: state.chainFullScanMs };
  }
  return { lastFullScanMs: state.chainFullScanMs, chainFullScanMs: undefined };
}

function resolveFloor({ state, scan, resuming, leftovers, resumeBeforeMs, newestDeliveredMs }: {
  state: FrontState;
  scan: ScanResult;
  resuming: boolean;
  leftovers: boolean;
  resumeBeforeMs: number | undefined;
  newestDeliveredMs: number;
}): number {
  if (leftovers || resumeBeforeMs !== undefined || !scan.complete || scan.stoppedEarly) {
    return state.floorMs;
  }
  const lateArrivalFloorMs = newestDeliveredMs - LATE_ARRIVAL_WINDOW_MS;
  if (resuming && state.resumeBeforeMs !== undefined) {
    return Math.max(state.floorMs, Math.min(state.resumeBeforeMs - 1, lateArrivalFloorMs));
  }
  return Math.max(state.floorMs, lateArrivalFloorMs);
}

async function sampleSince({ auth, filter, afterMs, deadline }: {
  auth: FrontAuthValue;
  filter: FrontEventFilter;
  afterMs: number | null;
  deadline: number;
}): Promise<TimedEvent[]> {
  const matches: TimedEvent[] = [];
  let url: string | null = `${BASE_URL}/events?${buildQuery({ filter, afterMs })}`;
  for (let pages = 0; url && pages < MAX_TEST_PAGES; pages++) {
    const remainingMs = deadline - Date.now();
    if (remainingMs < MIN_REQUEST_TIMEOUT_MS) {
      break;
    }
    const page: FrontEventPage = await fetchPage({ auth, url, timeoutMs: Math.min(REQUEST_TIMEOUT_MS, remainingMs) });
    matches.push(...toTimedEvents(page).filter((item) => isMatch({ event: item.event, filter })));
    url = page._pagination?.next ?? null;
  }
  return matches;
}

async function test({ auth, filter }: { auth: FrontAuthValue; filter: FrontEventFilter }): Promise<FrontEvent[]> {
  const deadline = Date.now() + TEST_DEADLINE_MS;
  for (const windowMs of TEST_WINDOWS_MS) {
    const matches = await sampleSince({ auth, filter, afterMs: windowMs === null ? null : Date.now() - windowMs, deadline });
    if (matches.length > 0) {
      return matches
        .sort((a, b) => b.epochMs - a.epochMs)
        .slice(0, TEST_SAMPLE_SIZE)
        .map((item) => item.event);
    }
  }
  return [];
}

type FrontAuthValue = AppConnectionValueForAuthProperty<typeof frontAuth>;

type FrontEvent = {
  id: string;
  type: string;
  emitted_at: number;
  conversation?: { id?: string };
  [key: string]: unknown;
};

type FrontEventPage = {
  _pagination?: { next?: string | null };
  _results?: FrontEvent[];
};

type TimedEvent = {
  epochMs: number;
  event: FrontEvent;
};

type FrontState = {
  propsKey: string;
  floorMs: number;
  delivered: Record<string, number>;
  resumeBeforeMs?: number;
  resumeNextUrl?: string;
  baselineNextUrl?: string;
  baselineOldestMs?: number;
  baselineFailures?: number;
  caughtUp?: boolean;
  lastFullScanMs?: number;
  chainFullScanMs?: number;
};

type ScanResult = {
  events: TimedEvent[];
  complete: boolean;
  oldestReadMs: number | null;
  stoppedEarly: boolean;
  pages: number;
  nextUrl: string | null;
};

type FrontEventFilter = {
  types: string[];
  inboxId?: string;
  conversationId?: string;
};

function isFrontApiUrl(url: string): boolean {
  const parsed = tryParseUrl(url);
  if (parsed === null || parsed.protocol !== 'https:') {
    return false;
  }
  return parsed.hostname === new URL(BASE_URL).hostname || parsed.hostname.endsWith(FRONT_COMPANY_HOST_SUFFIX);
}

function tryParseUrl(url: string): URL | null {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

const FRONT_COMPANY_HOST_SUFFIX = '.api.frontapp.com';

export const frontEventPoller = { onEnable, onDisable, poll, test };
export type { FrontEvent, FrontEventFilter };
