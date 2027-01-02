import { httpClient, HttpError, HttpMethod } from '@activepieces/pieces-common';

export const serveravatarApi = {
  BASE_URL: 'https://api.serveravatar.com',
  PAGED: { pagination: '1' },
  authHeaders,
  call,
  list,
  newest,
  items,
  one,
  flat,
  rows,
  defined,
  isRecord,
  records,
  text,
  number,
  strings,
  numericId,
};

function authHeaders(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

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
      url: `${serveravatarApi.BASE_URL}${path}`,
      headers: authHeaders(token),
      queryParams: query,
      body,
      timeout: REQUEST_TIMEOUT_MS,
      redactBodyInErrors: true,
      followRedirects: false,
    });
    if (response.status >= 300) {
      throw new ServeravatarApiError({
        message: describeFailure({ status: response.status, body: response.body }),
        status: response.status,
      });
    }
    return response.body;
  } catch (error) {
    if (!(error instanceof HttpError)) {
      throw error;
    }
    throw new ServeravatarApiError({
      message: describeFailure({ status: error.response.status, body: error.response.body }),
      status: error.response.status,
    });
  }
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
  let found: Record<string, unknown>[] = [];
  for (let page = 1; found.length < limit; page++) {
    const answer = await fetchPage({ token, path, query, page });
    found = [...found, ...answer.items];
    if (answer.items.length === 0 || page >= answer.lastPage) {
      break;
    }
  }
  return rows(found.slice(0, limit));
}

async function newest({
  token,
  path,
  query,
  afterId,
}: {
  token: string;
  path: string;
  query?: Record<string, string>;
  afterId: number | undefined;
}): Promise<Record<string, unknown>[]> {
  const first = await fetchPage({ token, path, query, page: 1 });
  const lastPage = first.lastPage;
  const last = lastPage > 1 ? await fetchPage({ token, path, query, page: lastPage }) : first;
  const newestFirst = highestId(first.items) >= highestId(last.items);
  const known = new Map([
    [1, first],
    [lastPage, last],
  ]);
  let found = newestFirst ? first.items : last.items;
  for (
    let step = 1;
    step < Math.min(lastPage, MAX_TRIGGER_PAGES) && afterId !== undefined && lowestId(found) > afterId;
    step++
  ) {
    const page = newestFirst ? 1 + step : lastPage - step;
    const answer = known.get(page) ?? (await fetchPage({ token, path, query, page }));
    found = [...found, ...answer.items];
  }
  return rows(
    found.filter((row) => afterId === undefined || idOf(row) > afterId).sort((a, b) => idOf(b) - idOf(a))
  );
}

async function fetchPage({
  token,
  path,
  query,
  page,
}: {
  token: string;
  path: string;
  query?: Record<string, string>;
  page: number;
}): Promise<{ items: Record<string, unknown>[]; lastPage: number }> {
  const body = await call({
    token,
    method: HttpMethod.GET,
    path,
    query: { ...query, per_page: PAGE_SIZE, ...(page > 1 ? { page: String(page) } : {}) },
  });
  return envelope(body);
}

function envelope(body: unknown): { items: Record<string, unknown>[]; lastPage: number } {
  if (Array.isArray(body)) {
    return { items: records(body), lastPage: 1 };
  }
  const outer = isRecord(body) ? body : {};
  const paginator = [outer, ...Object.values(outer).filter(isRecord)].find((candidate) => Array.isArray(candidate['data']));
  if (paginator !== undefined) {
    return { items: records(paginator['data']), lastPage: number(paginator['last_page']) ?? 1 };
  }
  return { items: records(Object.values(outer).find((value) => Array.isArray(value))), lastPage: 1 };
}

function items(body: unknown): Record<string, unknown>[] {
  return rows(envelope(body).items);
}

function one({ body, key }: { body: unknown; key?: string }): Record<string, unknown> {
  const outer = isRecord(body) ? body : {};
  const inner = (key ?? '').split('.').reduce<unknown>((value, part) => (isRecord(value) ? value[part] : undefined), outer);
  if (!isRecord(inner)) {
    return flat(outer);
  }
  const message = text(outer['message']);
  return { ...flat(inner), ...(message === undefined ? {} : { message }) };
}

function flat(record: Record<string, unknown>): Record<string, unknown> {
  return Object.entries(record).reduce<Record<string, unknown>>((row, [key, item]) => {
    const name = key.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
    if (SECRET_KEY.test(name)) {
      return row;
    }
    if (Array.isArray(item)) {
      return { ...row, [name]: item.map((entry) => (isRecord(entry) ? JSON.stringify(flat(entry)) : String(entry))).join(', ') };
    }
    if (isRecord(item)) {
      return { ...row, ...Object.fromEntries(Object.entries(flat(item)).map(([inner, value]) => [`${name}_${inner}`, value])) };
    }
    return { ...row, [name]: item ?? null };
  }, {});
}

function rows(found: Record<string, unknown>[]): Record<string, unknown>[] {
  const flatRows = found.map(flat);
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

function numericId(value: string): string | number {
  return /^\d+$/.test(value) ? Number(value) : value;
}

function idOf(row: Record<string, unknown>): number {
  return number(row['id']) ?? 0;
}

function highestId(found: Record<string, unknown>[]): number {
  return Math.max(0, ...found.map(idOf));
}

function lowestId(found: Record<string, unknown>[]): number {
  return found.length === 0 ? 0 : Math.min(...found.map(idOf));
}

function describeFailure({ status, body }: { status: number; body: unknown }): string {
  if (status === 401) {
    return 'ServerAvatar did not accept the API token. Open your Account page in ServerAvatar, copy the API token and paste it into the connection. Only one token is active at a time, so creating a new one turns the old one off.';
  }
  if (status === 429) {
    return 'ServerAvatar rate limit reached (120 to 210 requests a minute, by plan). Try again in a minute.';
  }
  const details = isRecord(body) ? body : {};
  const fieldErrors = Object.values(isRecord(details['errors']) ? details['errors'] : {}).flatMap((messages) =>
    strings(Array.isArray(messages) ? messages : [messages])
  );
  const reasons = fieldErrors.length > 0 ? fieldErrors : strings([details['message']]);
  if (reasons.length > 0) {
    return `ServerAvatar could not do that: ${reasons.map((reason) => (/[.!?]$/.test(reason) ? reason : `${reason}.`)).join(' ')}${HINTS[status] ?? ''}`;
  }
  return FALLBACKS[status] ?? `ServerAvatar answered with HTTP ${status}.`;
}

const REQUEST_TIMEOUT_MS = 120000;
const PAGE_SIZE = '100';
const MAX_TRIGGER_PAGES = 20;
const SECRET_KEY = /^(key|(?!public_key$).*_key|.*(password|secret|token))$/i;
const HINTS: Record<number, string> = {
  403: ' Check that the API token and your role in the organization allow this.',
  404: ' Check that it still exists and belongs to the chosen organization and server.',
};
const FALLBACKS: Record<number, string> = {
  403: 'ServerAvatar refused the request. Check that the API token and your role in the organization allow this.',
  404: 'ServerAvatar could not find that. Check that it still exists and belongs to the chosen organization and server.',
  422: 'ServerAvatar refused the values of the request. Check each field.',
  500: 'ServerAvatar could not do that and gave no reason. Check the values, and that the server is connected to ServerAvatar.',
  503: 'ServerAvatar is down for maintenance or too busy. Try again later.',
};

export class ServeravatarApiError extends Error {
  readonly status: number;

  constructor({ message, status }: { message: string; status: number }) {
    super(message);
    this.name = 'ServeravatarApiError';
    this.status = status;
  }
}
