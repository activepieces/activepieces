import { httpClient, HttpError, HttpMethod } from '@activepieces/pieces-common';

export const happyScribeApi = {
  BASE_URL: 'https://www.happyscribe.com/api/v1',
  call,
  putBytes,
  download,
  waitUntil,
  organizationId,
  isRecord,
  records,
  text,
  strings,
  field,
  numericId,
  list,
};

async function call({
  apiKey,
  method,
  path,
  query,
  body,
}: {
  apiKey: string;
  method: HttpMethod;
  path: string;
  query?: Record<string, string | string[] | undefined>;
  body?: Record<string, unknown>;
}): Promise<unknown> {
  const search = new URLSearchParams(
    Object.entries(query ?? {}).flatMap(([key, value]) =>
      value === undefined ? [] : Array.isArray(value) ? value.map((item) => [`${key}[]`, item]) : [[key, value]]
    )
  ).toString();
  try {
    const response = await httpClient.sendRequest({
      method,
      url: `${happyScribeApi.BASE_URL}${path}${search === '' ? '' : `?${search}`}`,
      headers: { Authorization: `Bearer ${apiKey}` },
      body,
      timeout: REQUEST_TIMEOUT_MS,
    });
    return response.body;
  } catch (error) {
    if (!(error instanceof HttpError)) {
      throw error;
    }
    throw new HappyScribeApiError({
      message: describeFailure({ status: error.response.status, body: error.response.body }),
      status: error.response.status,
    });
  }
}

async function putBytes({ url, data }: { url: string; data: Buffer }): Promise<void> {
  try {
    await httpClient.sendRequest({
      method: HttpMethod.PUT,
      url,
      headers: { 'Content-Type': 'application/octet-stream' },
      body: data,
      redactBodyInErrors: true,
      timeout: TRANSFER_TIMEOUT_MS,
    });
  } catch (error) {
    if (!(error instanceof HttpError)) {
      throw error;
    }
    throw new HappyScribeApiError({
      message: `The file could not be sent to HappyScribe's storage (HTTP ${error.response.status}). The upload link is short-lived; run the step again.`,
      status: error.response.status,
    });
  }
}

async function download({ url }: { url: string }): Promise<Buffer> {
  try {
    const response = await httpClient.sendRequest({
      method: HttpMethod.GET,
      url,
      headers: { Accept: '*/*' },
      responseType: 'arraybuffer',
      timeout: TRANSFER_TIMEOUT_MS,
    });
    return Buffer.isBuffer(response.body) ? response.body : Buffer.alloc(0);
  } catch (error) {
    if (!(error instanceof HttpError)) {
      throw error;
    }
    throw new HappyScribeApiError({
      message: `The file could not be downloaded from HappyScribe (HTTP ${error.response.status}). Download links expire; use Get Export for a fresh one or run the step again.`,
      status: error.response.status,
    });
  }
}

async function waitUntil<T>({
  read,
  isDone,
}: {
  read: () => Promise<T>;
  isDone: (value: T) => boolean;
}): Promise<{ value: T; timedOut: boolean }> {
  const deadline = Date.now() + WAIT_LIMIT_MS;
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    const value = await read();
    if (isDone(value)) {
      return { value, timedOut: false };
    }
    if (Date.now() + POLL_INTERVAL_MS > deadline) {
      return { value, timedOut: true };
    }
  }
}

async function organizationId({ apiKey, given }: { apiKey: string; given: unknown }): Promise<string> {
  const chosen = text(given);
  if (chosen !== undefined) {
    return chosen;
  }
  const body = await call({ apiKey, method: HttpMethod.GET, path: '/organizations' });
  const ids = records(isRecord(body) ? body['organizations'] : undefined).flatMap((organization) => text(organization['id']) ?? []);
  if (ids.length === 1) {
    return ids[0];
  }
  throw new Error(
    ids.length === 0
      ? 'This HappyScribe API key belongs to no organization. Check the account the key was made in.'
      : `This HappyScribe API key belongs to ${ids.length} organizations. Choose one in the Organization field.`
  );
}

async function list({
  apiKey,
  path,
  query,
  limit,
  keep,
}: {
  apiKey: string;
  path: string;
  query: Record<string, string | string[] | undefined>;
  limit: number;
  keep?: (row: Record<string, unknown>) => boolean;
}): Promise<Record<string, unknown>[]> {
  const perPage = String(keep === undefined ? Math.min(limit, PAGE_SIZE) : PAGE_SIZE);
  const rows: Record<string, unknown>[] = [];
  let page: string | undefined = undefined;
  for (let request = 0; request < MAX_PAGES; request++) {
    const body: unknown = await call({ apiKey, method: HttpMethod.GET, path, query: { ...query, per_page: perPage, page } });
    const results = records(isRecord(body) ? body['results'] : undefined);
    rows.push(...(keep === undefined ? results : results.filter(keep)));
    page = nextPage(body);
    if (page === undefined || results.length === 0 || rows.length >= limit) {
      break;
    }
  }
  return rows.slice(0, limit);
}

function nextPage(body: unknown): string | undefined {
  const links = isRecord(body) && isRecord(body['_links']) ? body['_links'] : {};
  const url = isRecord(links['next']) ? text(links['next']['url']) : undefined;
  return url === undefined ? undefined : /[?&]page=(\d+)/.exec(url)?.[1];
}

function describeFailure({ status, body }: { status: number; body: unknown }): string {
  const details = parsed(body);
  const reason = reasonOf(details);
  const said = reason === undefined ? '' : ` HappyScribe said: ${reason}`;
  if (status === 401 && reason !== undefined && !/api key/i.test(reason)) {
    return `HappyScribe refused access to that. It may have been deleted, or the API key's user has no access to it.${said}`;
  }
  if (status === 401) {
    return `HappyScribe did not accept the API key, or the key's user has no access to this organization. Copy the key again from the Account page in HappyScribe and paste all of it.${said}`;
  }
  if (status === 403) {
    return `HappyScribe refused this: it is open to administrators of the organization only.${said}`;
  }
  if (status === 429) {
    const seconds = text(details['retry_in_seconds']);
    return `HappyScribe rate limit reached (200 requests an hour by default). Try again ${seconds === undefined ? 'in a few minutes' : `in ${seconds} seconds`}.`;
  }
  if (status === 404) {
    return reason === undefined || /^not found$/i.test(reason)
      ? 'HappyScribe could not find that. Check the ID, and that the API key belongs to a member of its organization.'
      : `HappyScribe could not find that: ${reason}`;
  }
  if (status === 409) {
    return `HappyScribe cannot do this in the current state of the item.${reason === undefined ? ' Wait a minute and try again.' : said}`;
  }
  if (reason !== undefined) {
    return `HappyScribe refused the request: ${reason}`;
  }
  return `HappyScribe answered with HTTP ${status}.`;
}

function parsed(body: unknown): Record<string, unknown> {
  if (isRecord(body)) {
    return body;
  }
  if (typeof body !== 'string') {
    return {};
  }
  try {
    const value: unknown = JSON.parse(body);
    return isRecord(value) ? value : {};
  } catch {
    return {};
  }
}

function reasonOf(details: Record<string, unknown>): string | undefined {
  const listed = (Array.isArray(details['errors']) ? details['errors'] : []).flatMap(
    (item: unknown) => text(isRecord(item) ? item['message'] : item) ?? []
  );
  if (listed.length > 0) {
    return listed.join('; ');
  }
  return text(details['error']) ?? text(details['message']);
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

function field({ item, key }: { item: Record<string, unknown>; key: string }): unknown {
  return item[key] ?? item[key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase())] ?? null;
}

function numericId(value: unknown): string | number | undefined {
  const id = text(value);
  return id !== undefined && /^\d+$/.test(id) ? Number(id) : id;
}

const REQUEST_TIMEOUT_MS = 30000;
const TRANSFER_TIMEOUT_MS = 600000;
const POLL_INTERVAL_MS = 5000;
const WAIT_LIMIT_MS = 120000;
const PAGE_SIZE = 100;
const MAX_PAGES = 50;

export class HappyScribeApiError extends Error {
  readonly status: number;

  constructor({ message, status }: { message: string; status: number }) {
    super(message);
    this.name = 'HappyScribeApiError';
    this.status = status;
  }
}
