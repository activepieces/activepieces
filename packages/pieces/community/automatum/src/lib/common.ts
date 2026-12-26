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
  'read:webhooks',
  'write:webhooks',
].join(' ');

/** The connection Activepieces passes to actions and triggers. `access_token` comes from `refresh.generate`. */
export type AutomatumConnection = { props: AutomatumAuthValue; access_token?: string };

/** An Automatum API error that keeps the HTTP status. */
export class AutomatumApiError extends Error {
  constructor(message: string, public readonly status?: number) {
    super(message);
    this.name = 'AutomatumApiError';
  }
}

type Envelope<T> = { code?: number; success?: boolean; message?: string; data?: T };

export function baseUrl(auth: AutomatumAuthValue): string {
  const url = (auth.apiUrl?.trim() || 'https://api.automatum.io').replace(/\/$/, '');
  // The client secret and tokens go to this URL, so only HTTPS is allowed.
  if (!/^https:\/\/[^\s/]+/.test(url)) {
    throw new AutomatumApiError('The API URL must start with https://.');
  }
  return url;
}

function statusOf(error: unknown): number | undefined {
  return error instanceof HttpError ? error.response.status : undefined;
}

function apiMessage(error: unknown): string {
  if (error instanceof HttpError) {
    const body = error.response.body as Envelope<unknown> | undefined;
    return body?.message ?? `Automatum API error (${error.response.status})`;
  }
  return error instanceof Error ? error.message : String(error);
}

/** Exchanges the client ID and secret for an access token. */
export async function requestToken(auth: AutomatumAuthValue): Promise<{ access_token: string; expires_in: number }> {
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
    if (!token) throw new AutomatumApiError('Automatum did not return an access token.');
    return { access_token: token, expires_in: response.body.data?.expires_in ?? 3600 };
  } catch (error) {
    if (error instanceof AutomatumApiError) throw error;
    const status = statusOf(error);
    if (status === 401 || status === 400) {
      throw new AutomatumApiError('The Client ID or Client Secret is not valid.', status);
    }
    throw new AutomatumApiError(apiMessage(error), status);
  }
}

/**
 * Returns a token for the connection. Activepieces caches the token from `refresh.generate`
 * across workers and passes it as `access_token`; without it (or when `fresh`), get a new one.
 */
export async function getAccessToken(connection: AutomatumConnection, fresh = false): Promise<string> {
  if (!fresh && connection.access_token) return connection.access_token;
  return (await requestToken(connection.props)).access_token;
}

/** Calls the Automatum API and returns the `data` field of its {code, success, message, data} envelope. */
export async function automatumRequest<T>(
  connection: AutomatumConnection,
  method: HttpMethod,
  path: string,
  body?: Record<string, unknown>,
  queryParams?: QueryParams,
): Promise<T> {
  return sessionRequest<T>({ connection }, method, path, body, queryParams);
}

/** One token for a whole operation: a token minted here is reused by later calls. */
type Session = { connection: AutomatumConnection; token?: string };

async function sessionRequest<T>(
  session: Session,
  method: HttpMethod,
  path: string,
  body?: Record<string, unknown>,
  queryParams?: QueryParams,
): Promise<T> {
  const { connection } = session;
  const send = async (token: string) =>
    httpClient.sendRequest<Envelope<T>>({
      method,
      url: `${baseUrl(connection.props)}${path}`,
      headers: { Authorization: `Bearer ${token}` },
      // Bodies can hold customer data and webhook secrets.
      redactBodyInErrors: true,
      body,
      queryParams,
    });
  try {
    let response;
    try {
      session.token ??= await getAccessToken(connection);
      response = await send(session.token);
    } catch (error) {
      // A cached token can expire or be revoked early; get a new one once and retry.
      if (statusOf(error) !== 401) throw error;
      session.token = await getAccessToken(connection, true);
      response = await send(session.token);
    }
    if (response.body?.success === false) {
      throw new AutomatumApiError(response.body.message ?? 'Automatum API error', response.body.code);
    }
    return response.body?.data as T;
  } catch (error) {
    if (error instanceof AutomatumApiError) throw error;
    throw new AutomatumApiError(apiMessage(error), statusOf(error));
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
  connection: AutomatumConnection,
  path: string,
  limit?: number,
): Promise<Record<string, unknown>[]> {
  if (limit !== undefined && limit < 1) return [];
  const results: Record<string, unknown>[] = [];
  const session: Session = { connection };
  const seenCursors = new Set<string>();
  let cursor: string | undefined;
  do {
    // A cursor that repeats would loop forever; stop instead.
    if (cursor) {
      if (seenCursors.has(cursor)) break;
      seenCursors.add(cursor);
    }
    const pageSize = limit === undefined ? 100 : Math.min(100, limit - results.length);
    const query: QueryParams = { limit: String(pageSize) };
    if (cursor) query['cursor'] = cursor;
    const data = await sessionRequest<unknown>(session, HttpMethod.GET, path, undefined, query);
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
