import { createHash } from 'crypto';
import { HttpError, HttpMethod, httpClient, QueryParams } from '@activepieces/pieces-common';
import { Property } from '@activepieces/pieces-framework';

export type AutomatumAuthValue = {
  clientId: string;
  clientSecret: string;
  apiUrl?: string;
};

// A token gets only the scopes it asks for, so ask for all of them.
const SCOPES = [
  'read:customers',
  'write:customers',
  'read:entitlements',
  'read:analytics',
  'write:metering',
  'read:private-offers',
  'write:private-offers',
].join(' ');

type Envelope<T> = { code?: number; success?: boolean; message?: string; data?: T };

export function baseUrl(auth: AutomatumAuthValue): string {
  return (auth.apiUrl || 'https://api.automatum.io').replace(/\/$/, '');
}

function apiMessage(error: unknown): string {
  if (error instanceof HttpError) {
    const body = error.response.body as Envelope<unknown> | undefined;
    return body?.message ?? `Automatum API error (${error.response.status})`;
  }
  return error instanceof Error ? error.message : String(error);
}

// Each token the API issues is a stored record, so reuse a token until shortly before it expires.
const tokenCache = new Map<string, { token: string; expiresAt: number }>();
const REFRESH_MARGIN_MS = 5 * 60 * 1000;

/** Forgets cached tokens. Used by tests. */
export function clearTokenCache(): void {
  tokenCache.clear();
}

function cacheKey(auth: AutomatumAuthValue): string {
  const secretHash = createHash('sha256').update(auth.clientSecret).digest('hex');
  return `${baseUrl(auth)}|${auth.clientId}|${secretHash}`;
}

/** Returns an access token for the client ID and secret. Reuses a cached token unless `fresh` is set. */
export async function getAccessToken(auth: AutomatumAuthValue, fresh = false): Promise<string> {
  const key = cacheKey(auth);
  const cached = tokenCache.get(key);
  if (!fresh && cached && cached.expiresAt - REFRESH_MARGIN_MS > Date.now()) {
    return cached.token;
  }
  try {
    const response = await httpClient.sendRequest<Envelope<{ access_token?: string; expires_in?: number }>>({
      method: HttpMethod.POST,
      url: `${baseUrl(auth)}/oauth/token`,
      // The body holds the client secret; keep it out of error logs.
      redactBodyInErrors: true,
      body: {
        grant_type: 'client_credentials',
        client_id: auth.clientId,
        client_secret: auth.clientSecret,
        scope: SCOPES,
      },
    });
    const token = response.body.data?.access_token;
    if (!token) throw new Error('Automatum did not return an access token.');
    const expiresIn = response.body.data?.expires_in ?? 3600;
    tokenCache.set(key, { token, expiresAt: Date.now() + expiresIn * 1000 });
    return token;
  } catch (error) {
    tokenCache.delete(key);
    if (error instanceof HttpError && (error.response.status === 401 || error.response.status === 400)) {
      throw new Error('The Client ID or Client Secret is not valid.');
    }
    throw new Error(apiMessage(error));
  }
}

/** Calls the Automatum API and returns the `data` field of its {code, success, message, data} envelope. */
export async function automatumRequest<T>(
  auth: AutomatumAuthValue,
  method: HttpMethod,
  path: string,
  body?: Record<string, unknown>,
  queryParams?: QueryParams,
): Promise<T> {
  const send = async (token: string) =>
    httpClient.sendRequest<Envelope<T>>({
      method,
      url: `${baseUrl(auth)}${path}`,
      headers: { Authorization: `Bearer ${token}` },
      // Bodies can hold customer data and webhook secrets.
      redactBodyInErrors: true,
      body,
      queryParams,
    });
  try {
    let response;
    try {
      response = await send(await getAccessToken(auth));
    } catch (error) {
      // A cached token can be revoked early; get a new one once and retry.
      if (!(error instanceof HttpError && error.response.status === 401)) throw error;
      response = await send(await getAccessToken(auth, true));
    }
    if (response.body?.success === false) {
      throw new Error(response.body.message ?? 'Automatum API error');
    }
    return response.body?.data as T;
  } catch (error) {
    throw new Error(apiMessage(error));
  }
}

/** List endpoints return an array, or {items, nextCursor} when paginated. */
export function asList(data: unknown): Record<string, unknown>[] {
  if (Array.isArray(data)) return data as Record<string, unknown>[];
  const items = (data as { items?: unknown } | undefined)?.items;
  return Array.isArray(items) ? (items as Record<string, unknown>[]) : [];
}

/** Reads a list endpoint, following `nextCursor` until `limit` items or the end. */
export async function listAll(
  auth: AutomatumAuthValue,
  path: string,
  limit?: number,
): Promise<Record<string, unknown>[]> {
  const results: Record<string, unknown>[] = [];
  let cursor: string | undefined;
  do {
    const pageSize = limit === undefined ? 100 : Math.min(100, limit - results.length);
    const query: QueryParams = { limit: String(pageSize) };
    if (cursor) query['cursor'] = cursor;
    const data = await automatumRequest<unknown>(auth, HttpMethod.GET, path, undefined, query);
    results.push(...asList(data));
    cursor = (data as { nextCursor?: string } | undefined)?.nextCursor ?? undefined;
  } while (cursor && (limit === undefined || results.length < limit));
  return limit === undefined ? results : results.slice(0, limit);
}

export function customerLabel(customer: Record<string, unknown>): string {
  const details = (customer['details'] ?? {}) as { company?: { name?: string } };
  return String(details.company?.name || customer['cloudIdentifier'] || customer['id']);
}

export const PATHS = {
  customers: '/api/v1/customers',
  entitlements: '/api/v1/entitlements',
  privateOffers: '/api/v1/private-offers',
  metering: '/api/v1/metering',
  webhooks: '/webhooks',
} as const;

export const limitProp = Property.Number({
  displayName: 'Limit',
  description: 'The maximum number of records to return. Leave empty to return all.',
  required: false,
});
