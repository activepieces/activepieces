import { HttpMethod, httpClient, QueryParams } from '@activepieces/pieces-common';
import { AppConnectionValueForAuthProperty } from '@activepieces/pieces-framework';
import { quickSopAuth } from '../auth';

async function request<T>({ auth, method, path, query, body }: RequestParams): Promise<T> {
  const res = await httpClient.sendRequest<T>({
    method,
    url: `${QUICK_SOP_BASE_URL}${path}`,
    headers: { Authorization: `Bearer ${auth.secret_text}` },
    queryParams: toQuery({ query: query ?? {} }),
    body: body ? stripEmpty({ obj: body }) : undefined,
  });
  return res.body;
}

async function listAll<T>({ auth, path, query }: { auth: QuickSopAuth; path: string; query?: QueryInput }): Promise<T[]> {
  const page = await request<Page<T>>({ auth, method: HttpMethod.GET, path, query: { limit: 500, ...query } });
  return page.data;
}

function toQuery({ query }: { query: QueryInput }): QueryParams {
  return Object.fromEntries(
    Object.entries(query)
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => [k, String(v)]),
  );
}

function stripEmpty({ obj }: { obj: Record<string, unknown> }): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(obj).filter(
      ([, v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0),
    ),
  );
}

export const QUICK_SOP_BASE_URL = 'https://app.quicksophq.com';
export const quickSopClient = { request, listAll };
export type QuickSopAuth = AppConnectionValueForAuthProperty<typeof quickSopAuth>;
export type Page<T> = { data: T[]; next_cursor: string | null };
type QueryInput = Record<string, string | number | undefined | null>;
type RequestParams = {
  auth: QuickSopAuth;
  method: HttpMethod;
  path: string;
  query?: QueryInput;
  body?: Record<string, unknown>;
};
