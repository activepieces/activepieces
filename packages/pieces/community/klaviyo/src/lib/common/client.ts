import { HttpError, HttpMethod, HttpRequest, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType, Store } from '@activepieces/pieces-framework';
import type { KlaviyoAuthValue } from './auth';

export class KlaviyoApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  readonly retryAfter: number | undefined;
  readonly responseBody: unknown;

  constructor({ method, path, status, responseBody, retryAfter, hint }: KlaviyoApiErrorParams) {
    const base = `Klaviyo ${method} ${path} failed (HTTP ${status}): ${vendorMessage(responseBody)}`;
    super(hint === undefined ? base : `${base} ${hint}`);
    this.name = 'KlaviyoApiError';
    this.status = status;
    this.code = firstError(responseBody)?.code;
    this.retryAfter = retryAfter;
    this.responseBody = responseBody;
  }
}

export class KlaviyoCapError extends Error {
  readonly maxItems: number;

  constructor({ what, maxItems }: { what: string; maxItems: number }) {
    super(`Klaviyo has more than ${maxItems} ${what}; stopped instead of returning a partial list. Narrow the search.`);
    this.name = 'KlaviyoCapError';
    this.maxItems = maxItems;
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function markupText(body: string): string {
  return body
    .replace(/<(style|script)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

export function vendorMessage(responseBody: unknown): string {
  if (typeof responseBody === 'string') {
    const text = responseBody.trim().startsWith('<') ? markupText(responseBody) : responseBody.trim();
    return text === '' ? 'no details returned' : text.slice(0, MAX_ERROR_TEXT);
  }
  const errors = isRecord(responseBody) && Array.isArray(responseBody['errors']) ? responseBody['errors'].filter(isRecord) : [];
  const parts = errors
    .map((error) => {
      const detail = textOf(error['detail']) ?? textOf(error['title']);
      const code = textOf(error['code']);
      const source = isRecord(error['source']) ? error['source'] : {};
      const field = textOf(source['pointer']) ?? textOf(source['parameter']);
      return [detail, code === undefined ? undefined : `(${code})`, field === undefined ? undefined : `at ${field}`].filter((part) => part !== undefined).join(' ');
    })
    .filter((text) => text !== '');
  if (parts.length > 0) {
    return parts.join('; ').slice(0, MAX_ERROR_TEXT);
  }
  const plain = isRecord(responseBody) ? textOf(responseBody['detail']) ?? textOf(responseBody['message']) : undefined;
  return plain === undefined ? 'no details returned' : plain.slice(0, MAX_ERROR_TEXT);
}

export function duplicateProfileId(responseBody: unknown): string | undefined {
  const errors = isRecord(responseBody) && Array.isArray(responseBody['errors']) ? responseBody['errors'].filter(isRecord) : [];
  for (const error of errors) {
    const meta = error['meta'];
    if (isRecord(meta)) {
      const id = textOf(meta['duplicate_profile_id']);
      if (id !== undefined) {
        return id;
      }
    }
  }
  return undefined;
}

export function authorizationOf(auth: KlaviyoAuthValue): string {
  if (auth.type === AppConnectionType.SECRET_TEXT) {
    return `Klaviyo-API-Key ${auth.secret_text.trim()}`;
  }
  return `Bearer ${auth.access_token}`;
}

export function requirePrivateKey({ auth, scopes }: { auth: KlaviyoAuthValue; scopes: string[] }): void {
  if (auth.type !== AppConnectionType.SECRET_TEXT) {
    throw new Error(privateKeyMessage(scopes));
  }
}

export function privateKeyMessage(scopes: string[]): string {
  const names = scopes.join(' and ');
  return `This needs a Klaviyo Private API Key connection (OAuth connections don't have the ${names} permission${scopes.length > 1 ? 's' : ''}).`;
}

export function pathFor(segments: string[]): string {
  return segments.map((segment) => `/${encodeURIComponent(segment)}`).join('');
}

export function quoteFilterValue(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

export function equalsFilter({ field, value }: { field: string; value: string }): string {
  return `equals(${field},${quoteFilterValue(value)})`;
}

export function joinFilters(filters: (string | undefined)[]): string | undefined {
  const parts = filters.filter((filter): filter is string => filter !== undefined && filter !== '');
  return parts.length === 0 ? undefined : parts.join(',');
}

export function buildUrl({ path, query }: { path: string; query?: KlaviyoQuery }): string {
  if (!path.startsWith('/') || path.startsWith('//') || path.split('/').some((part) => part === '..' || part === '.') || path.includes('?') || path.includes('#')) {
    throw new Error('Refusing to send a Klaviyo request to an unexpected path.');
  }
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== '') {
      params.append(key, String(value));
    }
  }
  const text = params.toString();
  return `${BASE_URL}${path}${text === '' ? '' : `?${text}`}`;
}

export function cursorFromNextLink(body: unknown): string | null {
  const links = isRecord(body) ? body['links'] : undefined;
  const next = isRecord(links) ? links['next'] : undefined;
  if (typeof next !== 'string' || next === '') {
    return null;
  }
  try {
    const cursor = new URL(next).searchParams.get('page[cursor]');
    return cursor === null || cursor === '' ? null : cursor;
  } catch {
    return null;
  }
}

export function resourcesOf(body: unknown): KlaviyoResource[] {
  const data = isRecord(body) ? body['data'] : undefined;
  if (!Array.isArray(data)) {
    return [];
  }
  return data.filter(isRecord).map(toResource);
}

export function resourceOf(body: unknown): KlaviyoResource | undefined {
  const data = isRecord(body) ? body['data'] : undefined;
  return isRecord(data) ? toResource(data) : undefined;
}

export function textOf(value: unknown): string | undefined {
  if (typeof value === 'string') {
    return value === '' ? undefined : value;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return undefined;
}

function idTextOf(item: unknown): string | undefined {
  const hasId = isRecord(item) && 'id' in item;
  const raw = hasId ? item['id'] : item;
  const text = textOf(raw);
  if (text === undefined && (hasId || (raw !== undefined && raw !== null && raw !== ''))) {
    throw new Error(`Expected each ID to be text, but got ${Array.isArray(item) ? 'a list' : typeof item === 'object' ? 'an object without a text id' : typeof item}.`);
  }
  return text?.trim();
}

export function normalizeProfileIds(value: unknown): string[] {
  if (Array.isArray(value)) {
    return [...new Set(value.flatMap((item) => (idTextOf(item) ?? '').split(',')).map((item) => item.trim()).filter((item) => item !== ''))];
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.startsWith('[')) {
      const parsed = safeJson(trimmed);
      if (Array.isArray(parsed)) {
        return normalizeProfileIds(parsed);
      }
    }
    return normalizeProfileIds(trimmed.split(','));
  }
  return [];
}

export async function fetchProfilesByIds({ auth, ids }: { auth: KlaviyoAuthValue; ids: string[] }): Promise<Map<string, Record<string, unknown>>> {
  const profileMap = new Map<string, Record<string, unknown>>();
  for (let i = 0; i < ids.length; i += PROFILE_CHUNK_SIZE) {
    const chunk = ids.slice(i, i + PROFILE_CHUNK_SIZE);
    const response = await klaviyoApi.send({
      auth,
      method: HttpMethod.GET,
      path: '/profiles',
      query: { filter: `any(id,${JSON.stringify(chunk)})`, 'page[size]': PROFILE_CHUNK_SIZE },
    });
    for (const profile of resourcesOf(response.body)) {
      profileMap.set(profile.id, profile.attributes);
    }
  }
  return profileMap;
}

export function subscribeJobBody({ profiles, listId, customSource, historicalImport, consentedAt }: SubscribeJobInput): Record<string, unknown> {
  const marketing = (): Record<string, unknown> => (historicalImport && consentedAt !== undefined ? { consent: 'SUBSCRIBED', consented_at: consentedAt } : { consent: 'SUBSCRIBED' });
  const attributes: Record<string, unknown> = {
    profiles: {
      data: profiles.map((profile) => {
        const subscriptions: Record<string, unknown> = {};
        if (profile.email !== undefined && profile.channels.includes('email')) {
          subscriptions['email'] = { marketing: marketing() };
        }
        if (profile.phone_number !== undefined && profile.channels.includes('sms')) {
          subscriptions['sms'] = { marketing: marketing() };
        }
        return {
          type: 'profile',
          ...(profile.id === undefined ? {} : { id: profile.id }),
          attributes: {
            ...(profile.email === undefined ? {} : { email: profile.email }),
            ...(profile.phone_number === undefined ? {} : { phone_number: profile.phone_number }),
            subscriptions,
          },
        };
      }),
    },
  };
  if (customSource !== undefined) {
    attributes['custom_source'] = customSource;
  }
  if (historicalImport) {
    attributes['historical_import'] = true;
  }
  return {
    data: {
      type: 'profile-subscription-bulk-create-job',
      attributes,
      ...(listId === undefined ? {} : { relationships: { list: { data: { type: 'list', id: listId } } } }),
    },
  };
}

export function unsubscribeJobBody({ profiles, listId }: UnsubscribeJobInput): Record<string, unknown> {
  return {
    data: {
      type: 'profile-subscription-bulk-delete-job',
      attributes: {
        profiles: {
          data: profiles.map((profile) => {
            const subscriptions: Record<string, unknown> = {};
            if (profile.email !== undefined && profile.channels.includes('email')) {
              subscriptions['email'] = { marketing: { consent: 'UNSUBSCRIBED' } };
            }
            if (profile.phone_number !== undefined) {
              const sms: Record<string, unknown> = {};
              if (profile.channels.includes('sms')) {
                sms['marketing'] = { consent: 'UNSUBSCRIBED' };
              }
              if (profile.channels.includes('sms_transactional')) {
                sms['transactional'] = { consent: 'UNSUBSCRIBED' };
              }
              if (Object.keys(sms).length > 0) {
                subscriptions['sms'] = sms;
              }
            }
            return {
              type: 'profile',
              ...(profile.id === undefined ? {} : { id: profile.id }),
              attributes: {
                ...(profile.email === undefined ? {} : { email: profile.email }),
                ...(profile.phone_number === undefined ? {} : { phone_number: profile.phone_number }),
                subscriptions,
              },
            };
          }),
        },
      },
      ...(listId === undefined ? {} : { relationships: { list: { data: { type: 'list', id: listId } } } }),
    },
  };
}

export async function consentProfiles({ auth, profileIds, channels }: { auth: KlaviyoAuthValue; profileIds: string[]; channels: ConsentChannel[] }): Promise<ConsentProfile[]> {
  const profileMap = await fetchProfilesByIds({ auth, ids: profileIds });
  const wantsEmail = channels.includes('email');
  const wantsSms = channels.includes('sms') || channels.includes('sms_transactional');
  const resolved = profileIds.map((profileId) => {
    const attributes = profileMap.get(profileId);
    return {
      id: profileId,
      email: wantsEmail ? textOf(attributes?.['email']) : undefined,
      phone_number: wantsSms ? textOf(attributes?.['phone_number']) : undefined,
      channels,
    };
  });
  const missing = [
    ...(wantsEmail ? [{ what: 'email address', ids: resolved.filter((profile) => profile.email === undefined).map((profile) => profile.id) }] : []),
    ...(wantsSms ? [{ what: 'phone number', ids: resolved.filter((profile) => profile.phone_number === undefined).map((profile) => profile.id) }] : []),
  ].filter((entry) => entry.ids.length > 0);
  if (missing.length > 0) {
    throw new Error(`Nothing was changed. These profiles were not found, or have no ${missing.map((entry) => `${entry.what} (${listIds(entry.ids)})`).join(' and no ')}. Untick that channel or remove these profiles.`);
  }
  return resolved;
}

function listIds(ids: string[]): string {
  const extra = ids.length > 10 ? ` and ${ids.length - 10} more` : '';
  return `${ids.slice(0, 10).join(', ')}${extra}`;
}

export function jobIdOf(body: unknown): string | null {
  const data = isRecord(body) ? body['data'] : undefined;
  return isRecord(data) ? textOf(data['id']) ?? null : null;
}

export const BASE_URL = 'https://a.klaviyo.com/api';

export const KLAVIYO_REVISION = '2026-10-15';

export const CUSTOM_API_CALL_REVISION = '2025-04-15';

export const klaviyoTransport = { getDispatcher: verifiedTlsDispatcher, sleep };

export const klaviyoApi = { request, send, listPage, listAll, pollAfter, clearPollCursor };

let verifiedTlsAgent: Promise<unknown> | undefined;

const REQUEST_TIMEOUT_MS = 60_000;

const MAX_RATE_LIMIT_RETRIES = 2;

const MAX_RETRY_WAIT_SECONDS = 10;

const FALLBACK_RETRY_WAIT_SECONDS = [2, 5];

const MAX_ERROR_TEXT = 500;

const PROFILE_CHUNK_SIZE = 100;

const POLL_HARD_CAP_FACTOR = 10;
const POLL_TIME_BUDGET_MS = 40_000;
const POLL_HARD_STOP_MS = 55_000;
const MIN_REQUEST_MS = 2_000;

const POLL_CURSOR_KEY = 'klaviyo_poll_cursor';

const JSON_API = 'application/vnd.api+json';

function verifiedTlsDispatcher(): Promise<unknown> {
  verifiedTlsAgent ??= import('undici').then(({ Agent }) => new Agent({ connect: { rejectUnauthorized: true } }));
  return verifiedTlsAgent;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function firstError(responseBody: unknown): { code: string | undefined } | undefined {
  if (!isRecord(responseBody) || !Array.isArray(responseBody['errors'])) {
    return undefined;
  }
  const first = responseBody['errors'].find(isRecord);
  return first === undefined ? undefined : { code: textOf(first['code']) };
}

function toResource(record: Record<string, unknown>): KlaviyoResource {
  return {
    type: textOf(record['type']) ?? '',
    id: textOf(record['id']) ?? '',
    attributes: isRecord(record['attributes']) ? record['attributes'] : {},
    relationships: isRecord(record['relationships']) ? record['relationships'] : {},
    ...(isRecord(record['links']) ? { links: record['links'] } : {}),
  };
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function retryAfterSeconds(raw: string | string[] | undefined): number | undefined {
  const text = Array.isArray(raw) ? raw[0] : raw;
  if (text === undefined) {
    return undefined;
  }
  const seconds = Number(text);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
}

function isTimeout(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  return error.name === 'TimeoutError' || error.name === 'AbortError';
}

function transportReason(error: unknown): string {
  if (!(error instanceof Error)) {
    return String(error).slice(0, 200);
  }
  const cause: unknown = error.cause;
  const code = isRecord(cause) ? textOf(cause['code']) : undefined;
  return (code ?? error.message).slice(0, 200);
}

function transportError({ method, path, error, timeoutMs }: { method: HttpMethod; path: string; error: unknown; timeoutMs: number }): Error {
  const mayHaveApplied = method !== HttpMethod.GET
    ? ' The request may still have been applied; check Klaviyo before running the step again.'
    : '';
  if (isTimeout(error)) {
    return new Error(`Klaviyo ${method} ${path} did not answer within ${Math.round(timeoutMs / 1000)} s.${mayHaveApplied}`);
  }
  return new Error(`Klaviyo ${method} ${path} could not reach a.klaviyo.com (${transportReason(error)}).${mayHaveApplied}`);
}

async function request({ authorization, method, path, query, body, revision = KLAVIYO_REVISION, timeoutMs = REQUEST_TIMEOUT_MS, stopAt }: KlaviyoRequest): Promise<KlaviyoResponse> {
  const headers: Record<string, string> = {
    Authorization: authorization,
    Accept: JSON_API,
    revision,
  };
  if (body !== undefined) {
    headers['Content-Type'] = JSON_API;
  }
  const httpRequest: HttpRequest = {
    method,
    url: buildUrl({ path, query }),
    headers,
    timeout: Math.max(1, Math.min(timeoutMs, REQUEST_TIMEOUT_MS)),
    followRedirects: false,
    responseType: 'text',
    redactBodyInErrors: true,
    retries: 0,
  };
  if (body !== undefined) {
    httpRequest.body = JSON.stringify(body);
  }
  const dispatcher = await klaviyoTransport.getDispatcher();
  for (let attempt = 0; ; attempt++) {
    if (stopAt !== undefined) {
      const left = stopAt - Date.now();
      if (left < MIN_REQUEST_MS) {
        throw new Error(`Klaviyo ${method} ${path} was not sent: Klaviyo answered too slowly to finish within the time limit. Try again later.`);
      }
      httpRequest.timeout = Math.min(timeoutMs, REQUEST_TIMEOUT_MS, left);
    }
    const response = await sendOnce({ request: httpRequest, dispatcher, method, path });
    if (response.status >= 200 && response.status < 300) {
      return { status: response.status, body: response.body };
    }
    if (response.status === 429 && method === HttpMethod.GET && attempt < MAX_RATE_LIMIT_RETRIES) {
      const waitMs = Math.min(response.retryAfter ?? FALLBACK_RETRY_WAIT_SECONDS[attempt], MAX_RETRY_WAIT_SECONDS) * 1000;
      if (stopAt === undefined || Date.now() + waitMs + MIN_REQUEST_MS < stopAt) {
        await klaviyoTransport.sleep(waitMs);
        continue;
      }
    }
    if (response.status >= 300 && response.status < 400) {
      throw new KlaviyoApiError({ method, path, status: response.status, responseBody: 'unexpected redirect, not followed' });
    }
    throw new KlaviyoApiError({ method, path, status: response.status, responseBody: response.body, retryAfter: response.retryAfter });
  }
}

async function sendOnce({ request, dispatcher, method, path }: { request: HttpRequest; dispatcher: unknown; method: HttpMethod; path: string }): Promise<RawResponse> {
  const watched = await watchRetryAfter(dispatcher);
  try {
    const response = await httpClient.sendRequest<string>(request, { dispatcher: watched.dispatcher });
    return { status: response.status, body: parseText(response.body), retryAfter: retryAfterSeconds(response.headers?.['retry-after']) };
  } catch (error) {
    if (error instanceof HttpError) {
      return { status: error.response.status, body: parseText(error.response.body), retryAfter: retryAfterSeconds(watched.retryAfter()) };
    }
    throw transportError({ method, path, error, timeoutMs: request.timeout ?? REQUEST_TIMEOUT_MS });
  }
}

type ComposableDispatcher = { compose: (interceptor: (dispatch: DispatchFn) => DispatchFn) => unknown };

type DispatchFn = (options: unknown, handler: unknown) => boolean;

function isComposable(value: unknown): value is ComposableDispatcher {
  return isRecord(value) && typeof value['compose'] === 'function';
}

async function watchRetryAfter(dispatcher: unknown): Promise<{ dispatcher: unknown; retryAfter: () => string | undefined }> {
  let seen: string | undefined;
  const record = (value: unknown): void => {
    seen = Array.isArray(value) ? String(value[0]) : typeof value === 'string' ? value : seen;
  };
  if (!isComposable(dispatcher)) {
    return { dispatcher, retryAfter: () => seen };
  }
  const watchedDispatcher = dispatcher.compose((dispatch) => (options, handler) => dispatch(options, retryAfterHandler({ handler, record })));
  return { dispatcher: watchedDispatcher, retryAfter: () => seen };
}

function retryAfterHandler({ handler, record }: { handler: unknown; record: (value: unknown) => void }): unknown {
  if (!isRecord(handler)) {
    return handler;
  }
  return new Proxy(handler, {
    get(target, property) {
      const value: unknown = Reflect.get(target, property, target);
      if (typeof value !== 'function') {
        return value;
      }
      if (property === 'onResponseStart') {
        return (...args: unknown[]) => {
          const headers = args[2];
          record(isRecord(headers) ? headers['retry-after'] : undefined);
          return value.apply(target, args);
        };
      }
      if (property === 'onHeaders') {
        return (...args: unknown[]) => {
          record(rawHeaderValue({ rawHeaders: args[1], name: 'retry-after' }));
          return value.apply(target, args);
        };
      }
      return value.bind(target);
    },
  });
}

function rawHeaderValue({ rawHeaders, name }: { rawHeaders: unknown; name: string }): string | undefined {
  if (!Array.isArray(rawHeaders)) {
    return undefined;
  }
  for (let index = 0; index + 1 < rawHeaders.length; index += 2) {
    if (String(rawHeaders[index]).toLowerCase() === name) {
      return String(rawHeaders[index + 1]);
    }
  }
  return undefined;
}

function parseText(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  return value === '' ? undefined : safeJson(value);
}

async function send({ auth, ...rest }: KlaviyoSendRequest): Promise<KlaviyoResponse> {
  return request({ authorization: authorizationOf(auth), ...rest });
}

async function listPage({ auth, path, query, cursor, stopAt }: KlaviyoPageRequest): Promise<KlaviyoPage> {
  const response = await send({
    auth,
    method: HttpMethod.GET,
    path,
    stopAt,
    query: { ...query, 'page[cursor]': cursor ?? undefined },
  });
  const nextCursor = cursorFromNextLink(response.body);
  const included = isRecord(response.body) && Array.isArray(response.body['included']) ? response.body['included'].filter(isRecord).map(toResource) : [];
  return { items: resourcesOf(response.body), included, next_cursor: nextCursor, has_more: nextCursor !== null };
}

async function listAll({ auth, path, query, maxItems, what, deadlineAt, stopAt }: KlaviyoListAllRequest): Promise<KlaviyoListAll> {
  const items: KlaviyoResource[] = [];
  const included: KlaviyoResource[] = [];
  let cursor: string | null = null;
  for (;;) {
    const page: KlaviyoPage = await listPage({ auth, path, query, cursor, stopAt });
    items.push(...page.items);
    included.push(...page.included);
    if (!page.has_more || page.items.length === 0) {
      return { items, included };
    }
    if (items.length >= maxItems) {
      throw new KlaviyoCapError({ what, maxItems });
    }
    if (deadlineAt !== undefined && Date.now() >= deadlineAt) {
      throw new KlaviyoCapError({ what, maxItems: items.length });
    }
    cursor = page.next_cursor;
  }
}

async function clearPollCursor(store: Store): Promise<void> {
  await store.delete(POLL_CURSOR_KEY);
}

async function pollAfter({ auth, path, field, since, cap, store }: KlaviyoPollRequest): Promise<KlaviyoPollResult> {
  const saved = await store.get<unknown>(POLL_CURSOR_KEY);
  const resume = isRecord(saved) && saved['path'] === path && typeof saved['cursor'] === 'string' && typeof saved['boundary'] === 'string' && typeof saved['since'] === 'string' ? { cursor: saved['cursor'], boundary: saved['boundary'], since: saved['since'] } : undefined;
  const filterSince = resume?.since ?? since;
  const deadline = Date.now() + POLL_TIME_BUDGET_MS;
  const stopAt = Date.now() + POLL_HARD_STOP_MS;
  const items: KlaviyoResource[] = [];
  let cursor: string | null = resume?.cursor ?? null;
  let boundary: string | undefined = resume?.boundary;
  for (;;) {
    const page: KlaviyoPage = await listPage({
      auth,
      path,
      query: { filter: `greater-than(${field},${filterSince})`, sort: field, 'page[size]': 100 },
      cursor,
      stopAt,
    });
    for (const item of page.items) {
      const value = textOf(item.attributes[field]) ?? '';
      if (boundary !== undefined && value !== boundary) {
        await store.delete(POLL_CURSOR_KEY);
        return { items, resumed: resume !== undefined };
      }
      items.push(item);
      if (boundary === undefined && (items.length >= cap || Date.now() >= deadline)) {
        boundary = value;
      }
    }
    if (!page.has_more || page.items.length === 0 || page.next_cursor === null) {
      await store.delete(POLL_CURSOR_KEY);
      return { items, resumed: resume !== undefined };
    }
    cursor = page.next_cursor;
    if (boundary !== undefined && (items.length >= cap * POLL_HARD_CAP_FACTOR || Date.now() >= deadline)) {
      await store.put(POLL_CURSOR_KEY, { path, cursor, boundary, since: filterSince });
      return { items, resumed: resume !== undefined };
    }
  }
}

export type KlaviyoQuery = Record<string, string | number | undefined | null>;

export type KlaviyoResource = {
  type: string;
  id: string;
  attributes: Record<string, unknown>;
  relationships: Record<string, unknown>;
  links?: Record<string, unknown>;
};

export type KlaviyoResponse = {
  status: number;
  body: unknown;
};

export type KlaviyoPage = {
  items: KlaviyoResource[];
  included: KlaviyoResource[];
  next_cursor: string | null;
  has_more: boolean;
};

export type KlaviyoListAll = {
  items: KlaviyoResource[];
  included: KlaviyoResource[];
};

type KlaviyoApiErrorParams = {
  method: HttpMethod;
  path: string;
  status: number;
  responseBody: unknown;
  retryAfter?: number;
  hint?: string;
};

export type KlaviyoRequest = {
  authorization: string;
  method: HttpMethod;
  path: string;
  query?: KlaviyoQuery;
  body?: unknown;
  revision?: string;
  timeoutMs?: number;
  stopAt?: number;
};

export type KlaviyoSendRequest = Omit<KlaviyoRequest, 'authorization'> & {
  auth: KlaviyoAuthValue;
};

export type KlaviyoPageRequest = {
  auth: KlaviyoAuthValue;
  path: string;
  query?: KlaviyoQuery;
  cursor?: string | null;
  stopAt?: number;
};

export type KlaviyoListAllRequest = {
  auth: KlaviyoAuthValue;
  path: string;
  query?: KlaviyoQuery;
  maxItems: number;
  what: string;
  deadlineAt?: number;
  stopAt?: number;
};

export type ConsentChannel = 'email' | 'sms' | 'sms_transactional';

export type ConsentProfile = {
  id?: string;
  email?: string;
  phone_number?: string;
  channels: ConsentChannel[];
};

export type SubscribeJobInput = {
  profiles: ConsentProfile[];
  listId?: string;
  customSource?: string;
  historicalImport: boolean;
  consentedAt?: string;
};

export type UnsubscribeJobInput = {
  profiles: ConsentProfile[];
  listId?: string;
};

export type KlaviyoPollRequest = {
  auth: KlaviyoAuthValue;
  path: string;
  field: string;
  since: string;
  cap: number;
  store: Store;
};

export type KlaviyoPollResult = {
  items: KlaviyoResource[];
  resumed: boolean;
};

type RawResponse = {
  status: number;
  body: unknown;
  retryAfter: number | undefined;
};
