import { HttpError, HttpMethod, httpClient } from '@activepieces/pieces-common';

async function request<T>({ apiKey, method, path, query, body }: RequestParams): Promise<T> {
  const response = await httpClient.sendRequest<T>({
    method,
    url: `${LEADBOXER_BASE_URL}${path}`,
    headers: {
      'x-api-key': apiKey,
      'Content-Type': 'application/json',
    },
    queryParams: query,
    body,
  });
  return response.body;
}

async function lookup<T>(params: RequestParams): Promise<LookupResult<T>> {
  try {
    const data = await request<T>(params);
    return { found: true, data };
  } catch (error) {
    if (error instanceof HttpError && error.response.status === 404) {
      return { found: false, data: null };
    }
    throw error;
  }
}

export const LEADBOXER_BASE_URL = 'https://api.leadboxer.com/v1';

export const leadboxerApi = { request, lookup };

type RequestParams = {
  apiKey: string;
  method: HttpMethod;
  path: string;
  query?: Record<string, string>;
  body?: Record<string, unknown>;
};

export type LookupResult<T> = { found: true; data: T } | { found: false; data: null };
