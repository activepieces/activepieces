import { httpClient, HttpError, HttpMethod } from '@activepieces/pieces-common';

export const enchargeApi = {
  BASE_URL: 'https://api.encharge.io/v1',
  INGEST_URL: 'https://ingest.encharge.io/v1',
  call,
  recordEvent,
  isApiKeyShape,
  person,
  peopleQuery,
  flat,
  rows,
  filled,
  isRecord,
  records,
  text,
  texts,
};

function call({
  apiKey,
  method,
  path,
  query,
  body,
}: {
  apiKey: string;
  method: HttpMethod;
  path: string;
  query?: Record<string, string>;
  body?: Record<string, unknown> | Record<string, unknown>[];
}): Promise<unknown> {
  return send({
    token: apiKey,
    method,
    url: `${enchargeApi.BASE_URL}${path}`,
    query,
    body,
    key: 'api',
  });
}

function recordEvent({
  writeKey,
  apiKey,
  body,
}: {
  writeKey: string | undefined;
  apiKey: string;
  body: Record<string, unknown>;
}): Promise<unknown> {
  return send({
    token: writeKey ?? apiKey,
    method: HttpMethod.POST,
    url: enchargeApi.INGEST_URL,
    body,
    key: writeKey === undefined ? 'apiForEvents' : 'write',
  });
}

function isApiKeyShape(value: string): boolean {
  return value.trim().split('.').length === 3;
}

function person({ by, value }: { by: unknown; value: unknown }): PersonIdentity {
  const key = IDENTIFIERS.find((item) => item === by);
  const id = text(value);
  if (key === undefined || id === undefined) {
    throw new Error('Say which person: choose Email, User ID or Encharge ID and fill in its value.');
  }
  return { key, value: id };
}

function peopleQuery({ key, value }: PersonIdentity): Record<string, string> {
  return { [`people[0][${key}]`]: value };
}

function flat({ value, prefix = '' }: { value: Record<string, unknown>; prefix?: string }): Record<string, unknown> {
  return Object.entries(value).reduce<Record<string, unknown>>(
    (row, [key, item]) => ({
      ...row,
      ...(isRecord(item) ? flat({ value: item, prefix: `${prefix}${snake(key)}_` }) : { [`${prefix}${snake(key)}`]: item }),
    }),
    {}
  );
}

function rows(items: Record<string, unknown>[]): Record<string, unknown>[] {
  const flatItems = items.map((value) => flat({ value }));
  const keys = [...new Set(flatItems.flatMap((item) => Object.keys(item)))];
  return flatItems.map((item) => Object.fromEntries(keys.map((key) => [key, item[key] ?? null])));
}

function filled(fields: unknown): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(isRecord(fields) ? fields : {}).flatMap(([key, value]) => {
      const kept = typeof value === 'string' ? text(value) : typeof value === 'number' || typeof value === 'boolean' ? value : undefined;
      return kept === undefined ? [] : [[key, kept]];
    })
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

function texts(value: unknown): string[] {
  const items = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
  return [...new Set(items.flatMap((item) => text(item) ?? []))];
}

async function send({
  token,
  method,
  url,
  query,
  body,
  key,
}: {
  token: string;
  method: HttpMethod;
  url: string;
  query?: Record<string, string>;
  body?: Record<string, unknown> | Record<string, unknown>[];
  key: KeyKind;
}): Promise<unknown> {
  try {
    const response = await httpClient.sendRequest({
      method,
      url,
      headers: { 'X-Encharge-Token': token },
      queryParams: query,
      body,
      timeout: REQUEST_TIMEOUT_MS,
    });
    return response.body;
  } catch (error) {
    if (!(error instanceof HttpError)) {
      throw error;
    }
    throw new EnchargeApiError({
      message: describeFailure({ status: error.response.status, body: error.response.body, key }),
      status: error.response.status,
    });
  }
}

function describeFailure({ status, body, key }: { status: number; body: unknown; key: KeyKind }): string {
  const reason = reasonOf(body);
  if (key === 'api' && reason !== undefined && NOT_AN_API_KEY.test(reason)) {
    return `Encharge did not accept the API key, because the value in the API Key field is not an API key. It may be the Write Key. The API key is the long key with two dots in it; copy it from ${KEYS_PAGE} into the API Key field of the connection.`;
  }
  if (status === 401 || (reason !== undefined && KEY_REFUSED.test(reason))) {
    return KEY_REFUSED_MESSAGES[key];
  }
  if (status === 429) {
    return 'Encharge rate limit reached. Try again in a minute.';
  }
  if (reason !== undefined) {
    return `Encharge refused the request: ${reason}`;
  }
  if (status === 402) {
    return 'Encharge refused the request because of the plan of the account. The account may have reached its people limit.';
  }
  if (status === 403) {
    return 'Encharge does not allow this key to do that.';
  }
  if (status === 404) {
    return 'Encharge could not find that. Check that the person, segment or tag still exists.';
  }
  return `Encharge answered with HTTP ${status}.`;
}

function reasonOf(body: unknown): string | undefined {
  if (!isRecord(body)) {
    return undefined;
  }
  const error = body['error'];
  return text(isRecord(error) ? error['message'] : error) ?? text(body['message']);
}

function snake(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .toLowerCase();
}

const REQUEST_TIMEOUT_MS = 30000;
const IDENTIFIERS = ['email', 'userId', 'id'] as const;
const KEYS_PAGE = 'Account > Account Info in Encharge (app.encharge.io/account/info)';
const NOT_AN_API_KEY = /should be JWT token/i;
const KEY_REFUSED = /not logged in|write key/i;
const KEY_REFUSED_MESSAGES: Record<KeyKind, string> = {
  api: `Encharge did not accept the API key. Copy the API key again from ${KEYS_PAGE} and update the connection.`,
  write: `Encharge did not accept the Write Key. Copy the Write Key, the short key and not the API key, from ${KEYS_PAGE} into the Write Key field of the connection.`,
  apiForEvents: `Encharge did not accept the API key for Record Event. Copy the Write Key, the short key, from ${KEYS_PAGE} into the Write Key field of the connection.`,
};

export class EnchargeApiError extends Error {
  readonly status: number;

  constructor({ message, status }: { message: string; status: number }) {
    super(message);
    this.name = 'EnchargeApiError';
    this.status = status;
  }
}

type KeyKind = 'api' | 'write' | 'apiForEvents';

export type PersonIdentity = { key: (typeof IDENTIFIERS)[number]; value: string };
