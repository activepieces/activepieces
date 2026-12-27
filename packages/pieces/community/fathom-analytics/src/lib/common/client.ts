import { HttpMethod } from '@activepieces/pieces-common';
import {
  AGGREGATION_MAX_LIMIT,
  EVENT_AGGREGATES,
  FATHOM_API_BASE,
  FIELD_GROUPING_VALUES,
  FILTER_OPERATORS,
  PAGEVIEW_AGGREGATES,
  RETIRED_FIELD_GROUPINGS,
  SHARING_OPTIONS,
} from './constants';

const REQUEST_TIMEOUT_MS = 90000;
const LIST_PAGE_SIZE = 100;
const MAX_LIST_PAGES = 100;
const LIST_TIME_BUDGET_MS = 40_000;

class FathomApiError extends Error {
  readonly status: number;
  readonly responseBody: unknown;

  constructor({ message, status, responseBody }: { message: string; status: number; responseBody: unknown }) {
    super(message);
    this.name = 'FathomApiError';
    this.status = status;
    this.responseBody = responseBody;
  }
}

function buildUrl({ path, query }: { path: string[]; query?: Record<string, string | undefined> }): string {
  const badSegment = path.find((segment) => segment === '.' || segment === '..');
  if (badSegment !== undefined) {
    throw new Error(`"${badSegment}" is not a valid ID.`);
  }
  const url = new URL(`${FATHOM_API_BASE}/${path.map((segment) => encodeURIComponent(segment)).join('/')}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== '') {
        url.searchParams.set(key, value);
      }
    }
  }
  return url.toString();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function vendorMessage(body: unknown): string | undefined {
  if (typeof body === 'string' && body.trim() !== '') {
    return body.trim().slice(0, 500);
  }
  if (!isRecord(body)) {
    return undefined;
  }
  const { error, errors, message } = body;
  if (typeof error === 'string') {
    return error;
  }
  if (isRecord(error)) {
    const parts = [error['code'], error['message']].filter((part) => typeof part === 'string');
    if (parts.length > 0) {
      return parts.join(': ');
    }
  }
  if (isRecord(errors)) {
    const parts = Object.entries(errors).map(([field, messages]) =>
      Array.isArray(messages) ? `${field}: ${messages.map(describeVendorEntry).join(' ')}` : `${field}: ${describeVendorEntry(messages)}`,
    );
    if (parts.length > 0) {
      return parts.join('; ');
    }
  }
  if (typeof message === 'string') {
    return message;
  }
  return undefined;
}

function retryAfterText(header: string | null): string {
  if (header === null || header.trim() === '') {
    return 'Wait a moment and try again.';
  }
  const seconds = Number(header);
  if (Number.isFinite(seconds)) {
    return `Retry after ${Math.max(0, Math.ceil(seconds))} seconds.`;
  }
  return `Retry after ${header}.`;
}

function errorForStatus({
  status,
  body,
  retryAfter,
  operation,
}: {
  status: number;
  body: unknown;
  retryAfter: string | null;
  operation: string;
}): FathomApiError {
  const detail = vendorMessage(body);
  const suffix = detail ? ` Fathom said: ${detail}` : '';
  let message: string;
  switch (status) {
    case 400:
      message = `Fathom could not ${operation} (400). Check the inputs. Fathom also returns 400 when the API token lacks permission for this site or action (for example a read-only token used for a write), or when the account is locked.${suffix}`;
      break;
    case 401:
      message = `Fathom could not ${operation} (401): the API token is invalid or expired. Reconnect with a valid token.${suffix}`;
      break;
    case 403:
      message = `Fathom could not ${operation} (403): the account is not allowed to do this, for example it has reached its site limit.${suffix}`;
      break;
    case 404:
      message = `Fathom could not ${operation} (404): the resource was not found, or the API token has no access to it.${suffix}`;
      break;
    case 410:
      message = `Fathom could not ${operation} (410): Fathom has retired this endpoint.${suffix}`;
      break;
    case 422:
      message = `Fathom could not ${operation} (422): the request is not valid, for example the aggregates do not match the entity type.${suffix}`;
      break;
    case 429:
      message = `Fathom could not ${operation} (429): the account's API rate limit was reached. ${retryAfterText(retryAfter)}${suffix}`;
      break;
    case 503:
      message = `Fathom could not ${operation} (503): Fathom is temporarily unavailable. ${retryAfterText(retryAfter)}${suffix}`;
      break;
    default:
      message = `Fathom could not ${operation} (${status}).${suffix}`;
  }
  return new FathomApiError({ message, status, responseBody: body });
}

function parseBody(text: string): unknown {
  if (text.trim() === '') {
    return {};
  }
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function request<T>({ token, method, path, query, body, operation }: FathomRequestParams): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token.trim()}`,
    Accept: 'application/json',
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const url = buildUrl({ path, query });
  let response: Response;
  let text: string;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    text = await response.text();
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    const mayHaveApplied = method === HttpMethod.GET ? '' : ' The change may still have been applied; check Fathom before retrying.';
    const reason = timedOut
      ? `the request timed out after ${REQUEST_TIMEOUT_MS / 1000} seconds`
      : `a network error occurred (${error instanceof Error ? error.message : String(error)})`;
    throw new Error(`Fathom could not ${operation}: ${reason}.${mayHaveApplied}`);
  }
  if (!response.ok) {
    throw errorForStatus({
      status: response.status,
      body: parseBody(text),
      retryAfter: response.headers.get('retry-after'),
      operation,
    });
  }
  try {
    const result: T = JSON.parse(text.trim() === '' ? '{}' : text);
    return result;
  } catch {
    throw new FathomApiError({
      message: `Fathom could not ${operation}: the response was not valid JSON.`,
      status: response.status,
      responseBody: text.slice(0, 500),
    });
  }
}

async function listAll<T>({ token, path, operation, cursorOf, query, startAfter }: ListAllParams<T>): Promise<T[]> {
  const items: T[] = [];
  let startingAfter: string | undefined = startAfter;
  const startedAt = Date.now();
  for (let page = 0; page < MAX_LIST_PAGES; page++) {
    if (page > 0 && Date.now() - startedAt > LIST_TIME_BUDGET_MS) {
      throw new Error(
        `Fathom could not ${operation}: reading every page took longer than ${LIST_TIME_BUDGET_MS / 1000} seconds after ${items.length} items, so it stopped before the step's time limit. Try again later.`,
      );
    }
    const response = await request<FathomList<T>>({
      token,
      method: HttpMethod.GET,
      path,
      query: { ...query, limit: String(LIST_PAGE_SIZE), starting_after: startingAfter },
      operation,
    });
    const data = Array.isArray(response.data) ? response.data : [];
    items.push(...data);
    const last = data[data.length - 1];
    if (!response.has_more || last === undefined) {
      return items;
    }
    const next = cursorOf(last);
    if (next === startingAfter) {
      return items;
    }
    startingAfter = next;
  }
  throw new Error(`Fathom could not ${operation}: more than ${MAX_LIST_PAGES} pages were returned. Stopped to avoid an endless loop.`);
}

function normaliseDateTime({ value, label, endOfDay }: { value: string | undefined; label: string; endOfDay: boolean }): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  const trimmed = String(value).trim();
  if (trimmed === '') {
    return undefined;
  }
  const match = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.exec(trimmed);
  if (!match) {
    throw new Error(`${label} must look like YYYY-MM-DD or YYYY-MM-DD HH:MM:SS (an ISO date such as 2024-01-01T00:00:00Z is also accepted). Got "${trimmed}".`);
  }
  const [, day, hours, minutes, seconds] = match;
  if (!isRealDay(day)) {
    throw new Error(`${label} is not a real date: "${trimmed}".`);
  }
  if (hours === undefined) {
    return `${day} ${endOfDay ? '23:59:59' : '00:00:00'}`;
  }
  if (Number(hours) > 23 || Number(minutes) > 59 || Number(seconds ?? '0') > 59) {
    throw new Error(`${label} has a time that does not exist: "${trimmed}".`);
  }
  return `${day} ${hours}:${minutes}:${seconds ?? '00'}`;
}

function hasZone(value: unknown): boolean {
  return typeof value === 'string' && /T?\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/.test(value.trim());
}

async function siteTimezone({ token, siteId }: { token: string; siteId: string }): Promise<string> {
  const site = await request<FathomSite>({ token, method: HttpMethod.GET, path: ['sites', siteId], operation: 'read the site timezone (needed because a date has a time zone)' });
  return site.timezone || 'UTC';
}

function parseTimezone(value: unknown): string | undefined {
  const zone = typeof value === 'string' ? value.trim() : '';
  if (zone === '') {
    return undefined;
  }
  const invalid = new Error(`Timezone "${zone}" is not a valid IANA time zone name, such as "Europe/London".`);
  if (/^[+-]\d/.test(zone) || /^(UTC|GMT)\s*[+-]/i.test(zone)) {
    throw invalid;
  }
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: zone });
  } catch {
    throw invalid;
  }
  const lower = zone.toLowerCase();
  return [...Intl.supportedValuesOf('timeZone'), 'UTC'].find((name) => name.toLowerCase() === lower) ?? zone;
}

function toZoneWallClock({ value, zone }: { value: string; zone: string }): string {
  const instant = new Date(value.replace(' ', 'T'));
  if (Number.isNaN(instant.getTime())) {
    throw new Error(`Could not read the date "${value}".`);
  }
  let format: Intl.DateTimeFormat;
  try {
    format = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  } catch {
    throw new Error(`Timezone "${zone}" is not a valid time zone name, such as "Europe/London".`);
  }
  const parts = format.formatToParts(instant);
  const part = (type: string): string => parts.find((item) => item.type === type)?.value ?? '00';
  return `${part('year')}-${part('month')}-${part('day')} ${part('hour')}:${part('minute')}:${part('second')}`;
}

function isRealDay(day: string): boolean {
  const parsed = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day;
}

function describeVendorEntry(entry: unknown): string {
  if (typeof entry === 'string') {
    return entry;
  }
  if (isRecord(entry) && typeof entry['message'] === 'string') {
    return entry['message'];
  }
  return JSON.stringify(entry) ?? String(entry);
}

function toStringList(value: unknown): string[] {
  if (value === undefined || value === null) {
    return [];
  }
  const raw = Array.isArray(value) ? value : String(value).split(',');
  return raw
    .filter((item) => item !== undefined && item !== null)
    .map((item) => String(item).trim())
    .filter((item) => item !== '');
}

function parseFieldGrouping(value: unknown): string | undefined {
  const fields = toStringList(value);
  if (fields.length === 0) {
    return undefined;
  }
  for (const field of fields) {
    if (RETIRED_FIELD_GROUPINGS.includes(field)) {
      throw new Error(`Field grouping "${field}" is no longer supported by Fathom. Pick another field grouping, such as "browser".`);
    }
    if (!FIELD_GROUPING_VALUES.includes(field)) {
      throw new Error(`Field grouping "${field}" is not valid. Use one of: ${FIELD_GROUPING_VALUES.join(', ')}.`);
    }
  }
  return [...new Set(fields)].join(',');
}

function parseFilters(value: unknown): string | undefined {
  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) {
    return undefined;
  }
  let parsed: unknown = value;
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value);
    } catch {
      throw new Error('Filters must be a JSON array such as [{"property": "pathname", "operator": "is", "value": "/blog"}].');
    }
  }
  if (parsed === null || (isRecord(parsed) && Object.keys(parsed).length === 0)) {
    return undefined;
  }
  if (!Array.isArray(parsed)) {
    throw new Error('Filters must be an array of objects with property, operator and value.');
  }
  const filters = parsed.map((filter, index) => {
    if (!isRecord(filter)) {
      throw new Error(`Filter ${index + 1} must be an object with property, operator and value.`);
    }
    const { property, operator, value: filterValue } = filter;
    if (typeof property !== 'string' || property.trim() === '') {
      throw new Error(`Filter ${index + 1} needs a "property" string, for example "pathname".`);
    }
    if (typeof operator !== 'string' || !FILTER_OPERATORS.includes(operator)) {
      throw new Error(`Filter ${index + 1} has an invalid "operator". Use one of: ${FILTER_OPERATORS.join(', ')}.`);
    }
    if (typeof filterValue !== 'string' && typeof filterValue !== 'number' && typeof filterValue !== 'boolean') {
      throw new Error(`Filter ${index + 1} needs a "value" string.`);
    }
    if (String(filterValue).trim() === '') {
      throw new Error(`Filter ${index + 1} has an empty "value". Map a value or remove the filter.`);
    }
    return { property: property.trim(), operator, value: String(filterValue) };
  });
  return filters.length === 0 ? undefined : JSON.stringify(filters);
}

function parseLimit({ value, max, label }: { value: unknown; max: number; label: string }): string | undefined {
  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) {
    return undefined;
  }
  const limit = typeof value === 'number' ? value : typeof value === 'string' && /^\s*\d+(\.0+)?\s*$/.test(value) ? Number(value) : Number.NaN;
  if (!Number.isInteger(limit) || limit < 1 || limit > max) {
    throw new Error(`${label} must be a whole number between 1 and ${max}.`);
  }
  return String(limit);
}

function requireText({ value, label }: { value: unknown; label: string }): string {
  const text = value === undefined || value === null ? '' : String(value).trim();
  if (text === '') {
    throw new Error(`${label} is required.`);
  }
  return text;
}

function validateSharing({ sharing, sharePassword }: { sharing: string | undefined; sharePassword: string | undefined }): void {
  if (sharing && !SHARING_OPTIONS.some((option) => option.value === sharing)) {
    throw new Error(`Sharing must be one of: ${SHARING_OPTIONS.map((option) => option.value).join(', ')}.`);
  }
  if (sharing === 'private' && !sharePassword) {
    throw new Error('Share Password is required when Sharing is "Private".');
  }
  if (sharePassword && sharing && sharing !== 'private') {
    throw new Error('Share Password only applies when Sharing is "Private".');
  }
}

function siteOutput(site: FathomSite): FathomSite {
  const { id, object, name, sharing, timezone, created_at } = site;
  return { id, object, name, sharing, timezone, created_at };
}

function milestoneBody({ name, milestoneDate }: { name: unknown; milestoneDate: unknown }): Record<string, unknown> {
  const cleanName = requireText({ value: name, label: 'Name' });
  if (cleanName.length > 30) {
    throw new Error('Milestone name must be 30 characters or fewer.');
  }
  const date = requireText({ value: milestoneDate, label: 'Milestone Date' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !isRealDay(date)) {
    throw new Error(`Milestone Date must be a date like 2024-05-31. Got "${date}".`);
  }
  return { name: cleanName, milestone_date: date };
}

async function aggregate({ token, entity, siteId, eventName, aggregates, dateGrouping, fieldGrouping, dateFrom, dateTo, timezone, sortBy, limit, filters }: AggregateParams): Promise<Record<string, unknown>[]> {
  const metrics = toStringList(aggregates);
  if (metrics.length === 0) {
    throw new Error('Choose at least one aggregate.');
  }
  const allowed = entity === 'event' ? EVENT_AGGREGATES : PAGEVIEW_AGGREGATES;
  const wrong = metrics.filter((metric) => !allowed.includes(metric));
  if (wrong.length > 0) {
    throw new Error(`Aggregates ${wrong.join(', ')} do not apply to ${entity} reports. Use ${allowed.join(', ')}.`);
  }
  const query: Record<string, string | undefined> = {
    entity,
    aggregates: [...new Set(metrics)].join(','),
    date_grouping: dateGrouping || undefined,
    field_grouping: parseFieldGrouping(fieldGrouping),
    date_from: normaliseDateTime({ value: dateFrom, label: 'Date From', endOfDay: false }),
    date_to: normaliseDateTime({ value: dateTo, label: 'Date To', endOfDay: true }),
    timezone: parseTimezone(timezone),
    sort_by: sortBy || undefined,
    limit: parseLimit({ value: limit, max: AGGREGATION_MAX_LIMIT, label: 'Limit' }),
    filters: parseFilters(filters),
  };
  if (entity === 'event') {
    query['site_id'] = requireText({ value: siteId, label: 'Site ID' });
    query['entity_name'] = requireText({ value: eventName, label: 'Event name' });
  } else {
    query['entity_id'] = requireText({ value: siteId, label: 'Site ID (for Pageviews)' });
  }
  if (hasZone(dateFrom) || hasZone(dateTo)) {
    const zone = timezone?.trim() || (await siteTimezone({ token, siteId: String(siteId).trim() }));
    if (hasZone(dateFrom)) query['date_from'] = toZoneWallClock({ value: String(dateFrom).trim(), zone });
    if (hasZone(dateTo)) query['date_to'] = toZoneWallClock({ value: String(dateTo).trim(), zone });
  }
  const rows = await request<unknown>({ token, method: HttpMethod.GET, path: ['aggregations'], query, operation: 'run the aggregation' });
  return Array.isArray(rows) ? rows.filter(isRecord) : [];
}

const fathomClient = {
  request,
  listAll,
  aggregate,
};

const fathomInput = {
  normaliseDateTime,
  parseFieldGrouping,
  parseFilters,
  parseLimit,
  parseTimezone,
  requireText,
  toStringList,
  validateSharing,
  siteOutput,
  milestoneBody,
};

type FathomRequestParams = {
  token: string;
  method: HttpMethod;
  path: string[];
  query?: Record<string, string | undefined>;
  body?: Record<string, unknown>;
  operation: string;
};

type ListAllParams<T> = {
  token: string;
  path: string[];
  operation: string;
  cursorOf: (item: T) => string;
  query?: Record<string, string | undefined>;
  startAfter?: string;
};

type AggregateParams = {
  token: string;
  entity: 'pageview' | 'event';
  siteId: unknown;
  eventName?: unknown;
  aggregates: unknown;
  dateGrouping?: string;
  fieldGrouping?: unknown;
  dateFrom?: string;
  dateTo?: string;
  timezone?: string;
  sortBy?: string;
  limit?: unknown;
  filters?: unknown;
};

type FathomList<T> = {
  object?: string;
  url?: string;
  has_more?: boolean;
  data?: T[];
};

type FathomSite = {
  id: string;
  object: string;
  name: string;
  sharing: string;
  timezone?: string;
  created_at: string;
};

type FathomEvent = {
  object: string;
  name: string;
  currency: string | null;
  created_at: string | null;
};

type FathomMilestone = {
  id: string;
  object: string;
  name: string;
  milestone_date: string;
  created_at: string;
  updated_at: string;
};

export { fathomClient, fathomInput, FathomApiError, LIST_PAGE_SIZE };
export type { FathomList, FathomSite, FathomEvent, FathomMilestone };
