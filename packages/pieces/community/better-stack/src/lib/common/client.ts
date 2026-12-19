import { httpClient, HttpError, HttpMethod } from '@activepieces/pieces-common';

export const betterStackApi = {
  BASE_URL: 'https://incidents.betterstack.com/api',
  PATHS: {
    monitors: '/v4/monitors',
    heartbeats: '/v4/heartbeats',
    incidents: '/v8/incidents',
    escalationPolicies: '/v5/escalation-policies',
    webhooks: '/v3/outgoing-webhook-integrations',
  },
  call,
  one,
  list,
  flat,
  rows,
  defined,
  isRecord,
  records,
  text,
  strings,
  number,
};

async function call({
  token,
  method,
  path,
  query,
  body,
}: {
  token: string;
  method: HttpMethod;
  path: string;
  query?: Record<string, string>;
  body?: Record<string, unknown>;
}): Promise<unknown> {
  try {
    const response = await httpClient.sendRequest({
      method,
      url: `${betterStackApi.BASE_URL}${path}`,
      headers: { Authorization: `Bearer ${token}` },
      queryParams: query,
      body,
      timeout: REQUEST_TIMEOUT_MS,
    });
    return response.body;
  } catch (error) {
    if (!(error instanceof HttpError)) {
      throw error;
    }
    throw new BetterStackApiError({
      message: describeFailure({ status: error.response.status, body: error.response.body }),
      status: error.response.status,
    });
  }
}

async function one(request: {
  token: string;
  method: HttpMethod;
  path: string;
  body?: Record<string, unknown>;
}): Promise<Record<string, unknown>> {
  const answer = await call(request);
  const data = isRecord(answer) ? answer['data'] : undefined;
  if (!isRecord(data)) {
    throw new Error('Better Stack answered without the record it was asked for.');
  }
  return flat(data);
}

async function list({
  token,
  path,
  query,
  limit,
}: {
  token: string;
  path: string;
  query?: Record<string, string>;
  limit: number;
}): Promise<Record<string, unknown>[]> {
  const pageSize = Math.min(limit, path === betterStackApi.PATHS.incidents ? INCIDENTS_PAGE_SIZE : PAGE_SIZE);
  let found: Record<string, unknown>[] = [];
  for (let page = 1; found.length < limit; page++) {
    const answer = await call({
      token,
      method: HttpMethod.GET,
      path,
      query: { ...query, page: String(page), per_page: String(pageSize) },
    });
    const result = isRecord(answer) ? answer : {};
    const items = records(result['data']);
    found = [...found, ...items];
    const pagination = isRecord(result['pagination']) ? result['pagination'] : {};
    if (items.length === 0 || typeof pagination['next'] !== 'string') {
      break;
    }
  }
  return rows(found.slice(0, limit));
}

function flat(record: Record<string, unknown>): Record<string, unknown> {
  const attributes = isRecord(record['attributes'])
    ? record['attributes']
    : Object.fromEntries(Object.entries(record).filter(([key]) => !ENVELOPE_KEYS.includes(key)));
  const related = Object.entries(isRecord(record['relationships']) ? record['relationships'] : {}).reduce<
    Record<string, unknown>
  >((ids, [name, relation]) => {
    const data = isRecord(relation) ? relation['data'] : undefined;
    return { ...ids, [`${name}_id`]: isRecord(data) ? (data['id'] ?? null) : null };
  }, {});
  return { id: record['id'] ?? null, ...related, ...flatten({ value: attributes, prefix: '' }) };
}

function rows(items: Record<string, unknown>[]): Record<string, unknown>[] {
  const flatRows = items.map(flat);
  const empty = Object.fromEntries(flatRows.flatMap((row) => Object.keys(row)).map((key) => [key, null]));
  return flatRows.map((row) => ({ ...empty, ...row }));
}

function defined<T>(values: Record<string, T | undefined>): Record<string, T> {
  return Object.fromEntries(
    Object.entries(values).flatMap(([key, value]) => (value === undefined ? [] : [[key, value] as const]))
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function text(value: unknown): string | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return undefined;
  }
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function strings(value: unknown): string[] {
  return (Array.isArray(value) ? value : []).flatMap((item) => text(item) ?? []);
}

function number(value: unknown): number | undefined {
  const parsed = typeof value === 'number' ? value : Number(text(value) ?? NaN);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function flatten({ value, prefix }: { value: Record<string, unknown>; prefix: string }): Record<string, unknown> {
  return Object.entries(value).reduce<Record<string, unknown>>((row, [key, item]) => {
    const name = `${prefix}${key}`;
    if (PEOPLE_KEYS.includes(key)) {
      const person = isRecord(item) ? item : { name: item };
      return { ...row, [`${name}_name`]: text(person['name']) ?? null, [`${name}_email`]: text(person['email']) ?? null };
    }
    if (key === HEADERS_KEY) {
      return { ...row, [`${prefix}request_header_names`]: records(item).flatMap((header) => text(header['name']) ?? []).join(', ') };
    }
    if (JSON_KEYS.includes(key)) {
      return { ...row, [name]: item === null || item === undefined ? null : JSON.stringify(item) };
    }
    if (Array.isArray(item)) {
      return {
        ...row,
        [name]: item.map((entry) => (typeof entry === 'object' && entry !== null ? JSON.stringify(entry) : String(entry))).join(', '),
      };
    }
    if (isRecord(item)) {
      return { ...row, ...flatten({ value: item, prefix: `${name}_` }) };
    }
    return { ...row, [name]: item ?? null };
  }, {});
}

function describeFailure({ status, body }: { status: number; body: unknown }): string {
  if (status === 401) {
    return 'Better Stack did not accept the API token. Open API tokens in Better Stack, copy a team-based token labeled Incidents, and paste it into the connection.';
  }
  const details = isRecord(body) ? body : {};
  const reasons = [
    ...reasonsOf(details['errors']),
    ...Object.values(isRecord(details['unauthorized_attributes']) ? details['unauthorized_attributes'] : {}).flatMap(
      (reason) => text(reason) ?? []
    ),
  ];
  if (reasons.length > 0) {
    return `Better Stack refused the request: ${reasons.map((reason) => (/[.!?]$/.test(reason) ? reason : `${reason}.`)).join(' ')}`;
  }
  return FALLBACKS[status] ?? `Better Stack answered with HTTP ${status}.`;
}

function reasonsOf(errors: unknown): string[] {
  if (!isRecord(errors)) {
    return strings(Array.isArray(errors) ? errors : [errors]);
  }
  return Object.entries(errors).flatMap(([field, messages]) =>
    strings(Array.isArray(messages) ? messages : [messages]).map((message) => (field === 'base' ? message : `${field} ${message}`))
  );
}

const REQUEST_TIMEOUT_MS = 30000;
const PAGE_SIZE = 250;
const INCIDENTS_PAGE_SIZE = 50;
const ENVELOPE_KEYS = ['id', 'type', 'attributes', 'relationships'];
const PEOPLE_KEYS = ['acknowledged_by', 'resolved_by'];
const JSON_KEYS = ['metadata', 'environment_variables'];
const HEADERS_KEY = 'request_headers';
const FALLBACKS: Record<number, string> = {
  403: 'Better Stack refused the request. The API token may be read-only, your role may not allow this, or your plan may not include this feature.',
  404: 'Better Stack could not find that. Check the ID, and that the API token belongs to the team that owns it.',
  409: 'Better Stack could not do that because the incident is already in that state, or is not confirmed yet.',
  422: 'Better Stack refused the values of the request. Check each field. A global API token that reaches several teams is also refused: use a team-based token.',
  429: 'Better Stack is busy with another change to your account. Try again in a minute.',
};

export class BetterStackApiError extends Error {
  readonly status: number;

  constructor({ message, status }: { message: string; status: number }) {
    super(message);
    this.name = 'BetterStackApiError';
    this.status = status;
  }
}
