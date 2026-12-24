import { httpClient, HttpMethod, QueryParams } from '@activepieces/pieces-common';

export const fleetClient = {
  normaliseServerUrl,
  apiBaseUrl,
  authHeaders,
  request,
  validateConnection,
  getMajorVersion,
  parseMajorVersion,
  resolveHostId,
  fetchHost,
  readHostInput,
  withVersionFallback,
  describeError,
  assertHttpUrl,
  resolveCustomUrl,
  isRecord,
  readString,
  readNumber,
  readBoolean,
  sleep,
  verifiedTls,
};

export class FleetApiError extends Error {
  readonly status: number;
  readonly responseBody: unknown;

  constructor({ message, status, responseBody }: { message: string; status: number; responseBody: unknown }) {
    super(message);
    this.name = 'FleetApiError';
    this.status = status;
    this.responseBody = responseBody;
  }
}

export const LATEST_MAJOR_VERSION = 5;

function normaliseServerUrl(serverUrl: string): string {
  let url = stripQueryAndFragment(serverUrl.trim());
  while (url.endsWith('/')) {
    url = url.slice(0, -1);
  }
  for (const suffix of API_SUFFIXES) {
    if (url.toLowerCase().endsWith(suffix)) {
      url = url.slice(0, url.length - suffix.length);
      break;
    }
  }
  while (url.endsWith('/')) {
    url = url.slice(0, -1);
  }
  return url;
}

function apiBaseUrl(auth: FleetCredentials): string {
  return `${normaliseServerUrl(auth.serverUrl)}${API_PREFIX}`;
}

function authHeaders(auth: FleetCredentials): Record<string, string> {
  return {
    Authorization: `Bearer ${auth.apiToken.trim()}`,
    Accept: 'application/json',
  };
}

async function request<T>({ auth, method, path, queryParams, body, redactBody, timeoutMs = REQUEST_TIMEOUT_MS }: FleetRequestParams): Promise<FleetResponse<T>> {
  const baseUrl = apiBaseUrl(auth);
  assertHttpUrl(baseUrl);
  try {
    const response = await httpClient.sendRequest<T>({
      method,
      url: `${baseUrl}${path}`,
      headers: authHeaders(auth),
      followRedirects: false,
      timeout: timeoutMs,
      ...(queryParams === undefined ? {} : { queryParams: cleanQuery(queryParams) }),
      ...(body === undefined ? {} : { body }),
      ...(redactBody === true ? { redactBodyInErrors: true } : {}),
    }, { dispatcher: await verifiedTls() });
    if (response.status >= 300 && response.status < 400) {
      throw new FleetApiError({
        message: `Fleet answered with a redirect (HTTP ${response.status}). Set the connection's Server URL to the final Fleet address (for example https://fleet.example.com) so the API token is only sent to that host.`,
        status: response.status,
        responseBody: response.body,
      });
    }
    return { status: response.status, body: response.body };
  } catch (error) {
    if (error instanceof FleetApiError) {
      throw error;
    }
    const failure = readHttpFailure(error);
    if (failure !== null) {
      throw new FleetApiError({
        message: describeError({ error, timeoutMs }),
        status: failure.status,
        responseBody: failure.body,
      });
    }
    throw new Error(describeError({ error, timeoutMs }), { cause: error });
  }
}

async function validateConnection(auth: FleetCredentials): Promise<{ valid: true } | { valid: false; error: string }> {
  if (auth.serverUrl.trim().length === 0 || auth.apiToken.trim().length === 0) {
    return { valid: false, error: 'Enter both the Fleet server URL and an API token.' };
  }
  try {
    assertHttpUrl(apiBaseUrl(auth));
  } catch (error) {
    return { valid: false, error: error instanceof Error ? error.message : String(error) };
  }
  try {
    await request<unknown>({ auth, method: HttpMethod.GET, path: '/me' });
    return { valid: true };
  } catch (error) {
    if (error instanceof FleetApiError && (error.status === 401 || error.status === 403)) {
      return { valid: false, error: 'Fleet rejected the API token. Create a new token (an API-only user is recommended) and try again.' };
    }
    if (error instanceof FleetApiError && error.status === 404) {
      return {
        valid: false,
        error: `No Fleet API was found at ${normaliseServerUrl(auth.serverUrl)}. Check the server URL (for example https://fleet.example.com).`,
      };
    }
    const reason = error instanceof Error ? error.message : String(error);
    return { valid: false, error: `Could not reach Fleet at ${normaliseServerUrl(auth.serverUrl)}: ${reason}` };
  }
}

async function getMajorVersion(auth: FleetCredentials): Promise<number> {
  const response = await request<unknown>({ auth, method: HttpMethod.GET, path: '/version' });
  return parseMajorVersion(response.body);
}

function parseMajorVersion(body: unknown): number {
  const version = isRecord(body) ? readString(body['version']) : null;
  const match = version === null ? null : /^v?(\d+)\./.exec(version.trim());
  const major = match === null ? NaN : Number(match[1]);
  if (!Number.isFinite(major) || major < 4) {
    return LATEST_MAJOR_VERSION;
  }
  return major;
}

async function resolveHostId({ auth, host, majorVersion }: { auth: FleetCredentials; host: unknown; majorVersion?: number }): Promise<number> {
  const value = readHostInput(host);
  const forced = parseForcedHostId(value);
  if (forced !== null) {
    return forced;
  }
  const record = await fetchHost({ auth, host: value, majorVersion, queryParams: { exclude_software: 'true' } });
  const id = readNumber(record['id']);
  if (id === null) {
    throw new Error(`Fleet did not return a host for "${value}".`);
  }
  return id;
}

async function fetchHost({ auth, host, majorVersion, queryParams }: { auth: FleetCredentials; host: unknown; majorVersion?: number; queryParams: Record<string, string> }): Promise<Record<string, unknown>> {
  const value = readHostInput(host);
  const forced = parseForcedHostId(value);
  const version = majorVersion ?? (await getMajorVersion(auth));
  const get = (path: string) => request<unknown>({ auth, method: HttpMethod.GET, path, queryParams });
  const response =
    forced !== null
      ? await get(`/hosts/${forced}`)
      : version >= 5
        ? await get(`/hosts/${encodeURIComponent(value)}`)
        : await lookupFleet4Host({ value, get });
  const record = isRecord(response.body) ? response.body['host'] : undefined;
  if (!isRecord(record)) {
    throw new Error(`Fleet did not return a host for "${value}".`);
  }
  return record;
}

async function lookupFleet4Host({ value, get }: { value: string; get: (path: string) => Promise<FleetResponse<unknown>> }): Promise<FleetResponse<unknown>> {
  try {
    return await get(`/hosts/identifier/${encodeURIComponent(value)}`);
  } catch (error) {
    if (error instanceof FleetApiError && error.status === 404) {
      throw new FleetApiError({
        message: `No Fleet host has the serial number, UUID or hostname "${value}". To use a host ID, enter id:${/^\d+$/.test(value) ? value : '<host ID>'}.`,
        status: 404,
        responseBody: error.responseBody,
      });
    }
    throw error;
  }
}

async function withVersionFallback<T>({ majorVersion, v5, v4 }: { majorVersion: number; v5: () => Promise<T>; v4: () => Promise<T> }): Promise<T> {
  if (majorVersion < 5) {
    return v4();
  }
  try {
    return await v5();
  } catch (error) {
    if (error instanceof FleetApiError && (error.status === 404 || error.status === 410)) {
      try {
        return await v4();
      } catch {
        throw error;
      }
    }
    throw error;
  }
}

function readHostInput(host: unknown): string {
  const value = typeof host === 'string' ? host.trim() : typeof host === 'number' && Number.isFinite(host) ? String(host) : '';
  if (value.length === 0) {
    throw new Error('Choose a host, or map a serial number, UUID, hostname or id:<n>.');
  }
  return value;
}

function parseForcedHostId(value: string): number | null {
  const match = /^id:\s*(\d+)$/i.exec(value.trim());
  return match === null ? null : toSafeHostId(match[1]);
}

function toSafeHostId(digits: string): number {
  const id = Number(digits);
  if (!Number.isSafeInteger(id)) {
    throw new Error(`"${digits}" is too large to be a Fleet host ID.`);
  }
  return id;
}

function stripQueryAndFragment(url: string): string {
  const cut = url.search(/[?#]/);
  return cut === -1 ? url : url.slice(0, cut);
}

function describeError({ error, timeoutMs }: { error: unknown; timeoutMs: number }): string {
  const failure = readHttpFailure(error);
  if (failure === null) {
    return describeNonHttpError({ error, timeoutMs });
  }
  const status = failure.status;
  const detail = readErrorMessage(failure.body);
  const base = `Fleet API error (HTTP ${status})${detail.length > 0 ? `: ${detail}` : ''}`;
  const hint = STATUS_HINTS[status];
  return hint === undefined ? base : `${base}. ${hint}`;
}

function readHttpFailure(error: unknown): { status: number; body: unknown } | null {
  if (error === null || typeof error !== 'object' || !('response' in error)) {
    return null;
  }
  const response: unknown = error.response;
  if (!isRecord(response) || typeof response['status'] !== 'number') {
    return null;
  }
  return { status: response['status'], body: response['body'] };
}

function describeNonHttpError({ error, timeoutMs }: { error: unknown; timeoutMs: number }): string {
  if (!(error instanceof Error)) {
    return String(error);
  }
  if (error.name === 'AbortError') {
    return `Fleet did not answer within ${timeoutMs / 1000} seconds.`;
  }
  const cause = error.cause;
  const code = cause !== null && typeof cause === 'object' && 'code' in cause && typeof cause.code === 'string' ? cause.code : undefined;
  if (error.message !== 'fetch failed' && code === undefined) {
    return error.message;
  }
  return `Could not reach the Fleet server (${code ?? error.message}). Check the server URL and that it is reachable from Activepieces.`;
}

function readErrorMessage(body: unknown): string {
  const parsed = typeof body === 'string' ? parseJson(body) : body;
  if (typeof parsed === 'string') {
    const text = parsed.trim();
    if (text.startsWith('<')) {
      return '';
    }
    return text.length > 300 ? `${text.slice(0, 300)}...` : text;
  }
  if (!isRecord(parsed)) {
    return '';
  }
  const message = readString(parsed['message']) ?? '';
  const errors = Array.isArray(parsed['errors'])
    ? parsed['errors']
        .filter(isRecord)
        .map((item) => {
          const name = readString(item['name']);
          const reason = readString(item['reason']) ?? '';
          if (reason.length === 0) {
            return '';
          }
          return name === null || name === 'base' ? reason : `${name}: ${reason}`;
        })
        .filter((text) => text.length > 0)
    : [];
  return [message, ...errors].filter((text) => text.length > 0).join(' - ');
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function assertHttpUrl(url: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('The Fleet server URL is not a valid URL. Use the address you open Fleet at, for example https://fleet.example.com.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('The Fleet server URL must start with https:// or http://.');
  }
  if (parsed.username.length > 0 || parsed.password.length > 0) {
    throw new Error('The Fleet server URL must not contain a username or password.');
  }
}

function resolveCustomUrl({ auth, value }: { auth: FleetCredentials; value: unknown }): string {
  const raw = value !== null && typeof value === 'object' && 'url' in value ? value.url : undefined;
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (text.length === 0) {
    throw new Error('URL is required.');
  }
  if (text.split(/[/?#]/).some((part) => part === '..' || part.toLowerCase() === '%2e%2e')) {
    throw new Error('The URL must not contain ".." segments.');
  }
  const baseUrl = apiBaseUrl(auth);
  assertHttpUrl(baseUrl);
  const base = new URL(baseUrl);
  const isAbsolute = /^[a-z][a-z0-9+.-]*:/i.test(text) || text.startsWith('//');
  const target = isAbsolute ? new URL(text) : new URL(`${baseUrl}/${text.replace(/^\/+/, '')}`);
  const insideApi = target.pathname === base.pathname || target.pathname.startsWith(`${base.pathname}/`);
  if (target.origin !== base.origin || !insideApi || target.username.length > 0 || target.password.length > 0) {
    throw new Error(`Custom API Call only sends this connection to ${base.origin}${base.pathname}. Use a path such as /hosts.`);
  }
  return target.toString();
}

function cleanQuery(query: Record<string, string | number | boolean | undefined>): QueryParams {
  const result: QueryParams = {};
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') {
      result[key] = String(value);
    }
  }
  return result;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function readString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function readNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value.trim())) {
    return Number(value);
  }
  return null;
}

function readBoolean(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

function verifiedTls(): Promise<unknown> {
  verifiedTlsAgent ??= import('undici').then(({ Agent }) => new Agent({ connect: { rejectUnauthorized: true } }));
  return verifiedTlsAgent;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

let verifiedTlsAgent: Promise<unknown> | undefined;

const STATUS_HINTS: Record<number, string> = {
  401: 'The API token is invalid or expired. Reconnect with a new token.',
  402: 'This feature requires Fleet Premium.',
  403: 'The API user is not allowed to do this. Use a user with the needed role (global admin covers every action), or this feature requires Fleet Premium.',
  404: 'Not found. Check the ID, and that the server URL points to Fleet.',
  409: 'Fleet reported a conflict with the current state of this resource.',
  410: 'This Fleet API path is gone. The server may run a different Fleet major version (4 vs 5) than expected.',
  422: 'Fleet rejected the request. Check the inputs; on Fleet 5 team parameters are named fleet_id.',
  429: 'Fleet is rate limiting requests. Try again later.',
};

const API_PREFIX = '/api/v1/fleet';
const API_SUFFIXES = ['/api/v1/fleet', '/api/v1', '/api'];
const REQUEST_TIMEOUT_MS = 25000;

export type FleetCredentials = {
  serverUrl: string;
  apiToken: string;
};

export type FleetResponse<T> = {
  status: number;
  body: T;
};

export type FleetRequestParams = {
  auth: FleetCredentials;
  method: HttpMethod;
  path: string;
  queryParams?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
  redactBody?: boolean;
  timeoutMs?: number;
};
