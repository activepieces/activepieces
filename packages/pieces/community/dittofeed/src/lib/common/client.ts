import { httpClient, HttpError, HttpMethod } from '@activepieces/pieces-common';
import { randomUUID } from 'crypto';

function normalizeBaseUrl(baseUrl: string): string {
  let url = baseUrl.trim().replace(/\/+$/, '');
  if (url.toLowerCase().endsWith('/api')) {
    url = url.slice(0, -4);
  }
  if (!/^https?:\/\//i.test(url)) {
    url = `https://${url}`;
  }
  return url;
}

function authHeader(apiKey: string): string {
  const key = apiKey.trim();
  if (/^basic\s+/i.test(key)) {
    return key;
  }
  return `Basic ${key}`;
}

function adminAuthHeader(adminApiKey: string): string {
  const key = adminApiKey.trim().replace(/^bearer\s+/i, '');
  return ADMIN_API.authScheme ? `${ADMIN_API.authScheme} ${key}` : key;
}

function vendorMessage(body: unknown): string | undefined {
  if (typeof body === 'string' && body.length > 0) {
    return body.slice(0, 300);
  }
  if (body && typeof body === 'object' && 'message' in body && typeof body.message === 'string') {
    return body.message;
  }
  return undefined;
}

function toDittofeedError({ error, operation, mayHaveApplied, baseUrl }: { error: unknown; operation: string; mayHaveApplied: boolean; baseUrl: string }): Error {
  if (error instanceof HttpError) {
    const status = error.response.status;
    const detail = vendorMessage(error.response.body);
    const suffix = detail ? ` (${detail})` : '';
    if (status === 401 || status === 403) {
      return new DittofeedError({ message: `Dittofeed ${operation} was rejected: check the API key in the connection${suffix}.`, status, responseBody: error.response.body });
    }
    if (status === 404) {
      return new DittofeedError({ message: `Dittofeed ${operation} failed: not found at ${baseUrl}. Check the Base URL or the ID you passed${suffix}.`, status, responseBody: error.response.body });
    }
    if (status === 429) {
      return new DittofeedError({ message: `Dittofeed ${operation} was rate limited. Try again later.`, status, responseBody: error.response.body });
    }
    return new DittofeedError({ message: `Dittofeed ${operation} failed with status ${status}${suffix}.`, status, responseBody: error.response.body });
  }
  const reason = error instanceof Error ? error.message : 'unknown error';
  const applied = mayHaveApplied ? ' The request may still have been applied.' : '';
  return new DittofeedError({ message: `Dittofeed ${operation} could not reach ${baseUrl}: ${reason}.${applied}`, status: 0, responseBody: undefined });
}

async function publicRequest({ auth, path, body, operation }: { auth: DittofeedAuthValue; path: string; body: Record<string, unknown>; operation: string }): Promise<void> {
  const baseUrl = normalizeBaseUrl(auth.baseUrl);
  try {
    await httpClient.sendRequest({
      method: HttpMethod.POST,
      url: `${baseUrl}/api/public/apps/${path}`,
      headers: { Authorization: authHeader(auth.apiKey), Accept: 'application/json', 'Content-Type': 'application/json' },
      body,
      timeout: REQUEST_TIMEOUT_MS,
    });
  } catch (error) {
    throw toDittofeedError({ error, operation, mayHaveApplied: true, baseUrl });
  }
}

function requireAdminKey({ auth }: { auth: DittofeedAuthValue }): string {
  const key = auth.adminApiKey?.trim();
  if (!key) {
    throw new Error('This action needs an Admin API Key. Create one in Dittofeed under Settings → Admin API Key and add it to the connection.');
  }
  if (!auth.workspaceId?.trim()) {
    throw new Error(WORKSPACE_ID_REQUIRED);
  }
  return key;
}

async function adminRequest<T>({ auth, method, path, query, body, operation }: { auth: DittofeedAuthValue; method: HttpMethod; path: string; query?: Record<string, string | undefined>; body?: Record<string, unknown>; operation: string }): Promise<T> {
  const adminApiKey = requireAdminKey({ auth });
  const baseUrl = normalizeBaseUrl(auth.baseUrl);
  const workspaceId = auth.workspaceId?.trim();
  const queryParams: Record<string, string> = {};
  if (workspaceId) {
    queryParams['workspaceId'] = workspaceId;
  }
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== '') {
      queryParams[key] = value;
    }
  }
  const requestBody = body && workspaceId ? { workspaceId, ...body } : body;
  try {
    const response = await httpClient.sendRequest<T>({
      method,
      url: `${baseUrl}${ADMIN_API.pathPrefix}/${path}`,
      headers: { Authorization: adminAuthHeader(adminApiKey), Accept: 'application/json' },
      queryParams,
      body: requestBody,
      timeout: REQUEST_TIMEOUT_MS,
    });
    return response.body;
  } catch (error) {
    throw toDittofeedError({ error, operation, mayHaveApplied: method !== HttpMethod.GET, baseUrl });
  }
}

function resolveIdentity({ userId, anonymousId }: { userId?: string | null; anonymousId?: string | null }): { userId?: string; anonymousId?: string } {
  const user = userId?.trim() || undefined;
  const anonymous = anonymousId?.trim() || undefined;
  if (user && anonymous) {
    throw new Error('Provide either User ID or Anonymous ID, not both.');
  }
  if (!user && !anonymous) {
    throw new Error('Provide a User ID or an Anonymous ID.');
  }
  return user ? { userId: user } : { anonymousId: anonymous };
}

function resolveTimestamp({ timestamp }: { timestamp?: string | null }): string | undefined {
  const value = timestamp?.trim();
  if (!value) {
    return undefined;
  }
  const parsed = parseTimestamp({ value });
  if (Number.isNaN(parsed)) {
    throw new Error('Timestamp must be a date, for example 2026-01-31T12:00:00Z (ISO 8601), 01/31/2026 or epoch milliseconds.');
  }
  return new Date(parsed).toISOString();
}

function parseTimestamp({ value }: { value: string }): number {
  if (ISO_8601.test(value)) {
    return isRealCalendarDate({ value }) ? Date.parse(withUtcDefault({ value })) : Number.NaN;
  }
  if (/^\d{13}$/.test(value)) {
    return Number(value);
  }
  if (/^\d{10}$/.test(value)) {
    return Number(value) * 1000;
  }
  return /\d{4}/.test(value) ? Date.parse(value) : Number.NaN;
}

function withUtcDefault({ value }: { value: string }): string {
  const hasTime = /[T ]\d{2}:\d{2}/.test(value);
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value);
  return hasTime && !hasZone ? `${value.replace(' ', 'T')}Z` : value;
}

function isRealCalendarDate({ value }: { value: string }): boolean {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function resolveLimit({ limit }: { limit?: number | null }): number {
  if (limit === undefined || limit === null) {
    return DEFAULT_LIMIT;
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    throw new Error(`Limit must be a whole number from 1 to ${MAX_LIMIT}.`);
  }
  return limit;
}

function pickArray({ body, keys }: { body: unknown; keys: string[] }): unknown[] {
  if (Array.isArray(body)) {
    return body;
  }
  if (body && typeof body === 'object') {
    for (const key of keys) {
      const value: unknown = Reflect.get(body, key);
      if (Array.isArray(value)) {
        return value;
      }
    }
  }
  const shape = body === null || body === undefined || body === '' ? 'an empty response' : typeof body === 'string' ? 'text instead of JSON' : 'an object without a list';
  throw new Error(`Dittofeed returned ${shape} where a list was expected (looked for ${keys.join(', ')}). Check the API Base URL in the connection.`);
}

function parseUserIds({ value }: { value: unknown }): string[] {
  let list: unknown = value;
  if (typeof value === 'string') {
    const text = value.trim();
    if (text.length === 0) {
      return [];
    }
    try {
      list = JSON.parse(text);
    } catch {
      throw new Error('User IDs must be a list of strings, for example ["user-1","user-2"].');
    }
  }
  if (list === undefined || list === null) {
    return [];
  }
  if (!Array.isArray(list)) {
    throw new Error('User IDs must be a list of strings, for example ["user-1","user-2"].');
  }
  const present = list.filter((id) => id !== undefined && id !== null && id !== '');
  if (present.some((id) => typeof id !== 'string' && typeof id !== 'number')) {
    throw new Error('User IDs must be a list of strings, for example ["user-1","user-2"].');
  }
  return [...new Set(present.map((id) => String(id).trim()).filter((id) => id.length > 0))];
}

function messageId(): string {
  return randomUUID();
}

class DittofeedError extends Error {
  readonly status: number;
  readonly responseBody: unknown;
  constructor({ message, status, responseBody }: { message: string; status: number; responseBody: unknown }) {
    super(message);
    this.name = 'DittofeedError';
    this.status = status;
    this.responseBody = responseBody;
  }
}

const REQUEST_TIMEOUT_MS = 30000;
const ISO_8601 = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/i;

export const WORKSPACE_ID_REQUIRED = 'Workspace ID is required when an Admin API Key is set. Copy it from Dittofeed → Settings.';

export const ADMIN_API = {
  pathPrefix: '/api/admin',
  authScheme: 'Bearer',
};

export const DEFAULT_LIMIT = 25;
export const MAX_LIMIT = 100;
export const MAX_LIST_ITEMS = 500;
export const MAX_USER_IDS = 1000;

export const dittofeedClient = {
  publicRequest,
  adminRequest,
  authHeader,
  normalizeBaseUrl,
  requireAdminKey,
  resolveIdentity,
  resolveTimestamp,
  resolveLimit,
  pickArray,
  parseUserIds,
  messageId,
};

export type DittofeedAuthValue = {
  apiKey: string;
  baseUrl: string;
  adminApiKey?: string;
  workspaceId?: string;
};
